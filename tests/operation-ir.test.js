import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdtempSync, cpSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRegistry } from '../harness/agent/tools.js'
import { toolAllowed } from '../harness/agent/subagents.js'
import { readOperationTrace } from '../harness/operation-ir.js'
import { operationPathColor, operationPathColors, operationSharedPathColor } from '../harness/operation-presentation.js'

const root = mkdtempSync(join(tmpdir(), 'operation-ir-'))
const cli = (...args) => spawnSync(process.execPath, ['harness/cli.js', ...args], { encoding: 'utf8' })
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const base = join(root, 'base')
const circuitDir = join(root, 'input')
mkdirSync(circuitDir)
cpSync('examples/detail/circuit.json', join(circuitDir, 'circuit.json'))
cpSync('examples/detail/placement.json', join(circuitDir, 'placement.json'))

test('semantic color mapping resolves preferred-slot collisions independent of ID order', () => {
  const ids = ['collision-route-12', 'collision-route-34']
  assert.equal(operationPathColor(ids[0]), operationPathColor(ids[1]))
  const first = operationPathColors(ids), reordered = operationPathColors([...ids].reverse())
  assert.notEqual(first[ids[0]], first[ids[1]])
  assert.deepEqual(first, reordered)
})

test('compile generic trace and render over immutable saved layout', () => {
  const generated = cli('generate', circuitDir, base)
  assert.equal(generated.status, 2, generated.stderr)
  const before = readFileSync(join(base, 'diagram.svg'), 'utf8')
  const trace = join(circuitDir, 'trace.json'), bindings = join(circuitDir, 'bindings.json'), irFile = join(root, 'op.json')
  writeFileSync(trace, JSON.stringify({
    id: 'mac-step', timebase: 'cycle', events: [
      { id: 'e1', time: 3, kind: 'transfer', instances: ['mul'], signals: ['product'], path_groups: [{ id: 'mac-product', label: 'MAC product', signals: ['product'] }], ports: ['mulOut'], states: { stall: true, backpressure: true }, resource_states: [{ instance: 'mul', values: { fifo_level: 2, credit: 0 }, status: 'stall', status_detail: 'VC0' }], label: 'Product held' },
      { id: 'e2', time: 4, kind: 'resume', instances: ['mul'], signals: ['product'], path_groups: [{ id: 'mac-product-retry', label: 'MAC product retry', signals: ['product'] }], ports: ['mulOut'], states: { stall: false }, predecessors: ['e1'], label: 'Product resumes' },
      { id: 'e3', time: 5, kind: 'credit-wait', instances: ['mul'], signals: ['mode', 'product'], path_groups: [{ id: 'mac-product', label: 'MAC product', signals: ['product'] }, { id: 'mac-control', label: 'MAC control', signals: ['mode'] }], net_states: [{ signal: 'product', status: 'blocked', status_detail: 'credit=0' }], states: { credit: 0 }, label: 'Credit wait' },
    ], provenance: { kind: 'reference_model', tool: 'test-model', version: '1', scenario: 'fifo-state' },
  }))
  writeFileSync(bindings, JSON.stringify({
    module_id: 'dot', instances: { mul: 'mul0' }, nets: { product: 'product0', mode: 'mode' }, ports: { mulOut: 'mul0.qproduct0' },
  }))
  const compiled = cli('operation-ir', base, trace, bindings, irFile)
  assert.equal(compiled.status, 0, compiled.stderr)
  const ir = json(irFile)
  assert.equal(ir.schema_version, '0.2')
  assert.equal(ir.provenance.kind, 'reference_model')
  assert.equal(ir.provenance.tool, 'test-model')
  assert.match(ir.provenance.artifact_sha256, /^[0-9a-f]{64}$/)
  assert.equal(ir.events.length, 3)
  assert.equal(ir.events[0].states.stall, true)
  assert.equal(ir.events[0].states.backpressure, true)
  assert.equal(ir.events[0].resource_states[0].status, 'stall')
  assert.equal(ir.events[0].resource_states[0].status_detail, 'VC0')
  assert.deepEqual(ir.events[0].path_groups, [{ id: 'mac-product', label: 'MAC product', net_refs: ['product0'], control_net_refs: [] }])
  assert.deepEqual(ir.events[2].control_net_refs, ['mode'])
  assert.deepEqual(ir.events[2].net_states, [{ net_ref: 'product0', status: 'blocked', status_detail: 'credit=0' }])
  assert.equal(Object.hasOwn(ir, 'base_layout_hash'), false)
  const overlayDir = join(root, 'overlay')
  const result = cli('overlay', base, overlayDir, irFile)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(join(base, 'diagram.svg'), 'utf8'), before)
  assert.equal(json(join(overlayDir, 'manifest.json')).placement_recomputed, false)
  const svg = readFileSync(join(overlayDir, 'overlay.svg'), 'utf8')
  const syntheticPathColors = operationPathColors(['mac-product', 'mac-product-retry', 'mac-control'])
  assert.match(svg, /STEP 1 OF 3/)
  assert.match(svg, /@ 3/)
  assert.match(svg, /stall=true/)
  assert.match(svg, /backpressure=true/)
  assert.match(svg, /(?:MUL 0|mul0): STALL · fifo_level=2, credit=0/)
  assert.match(svg, /class="op-state" data-instance="mul0" data-steps="1,2,3"/)
  assert.match(svg, /class="op-port-marker" data-port="mul0\.qproduct0"/)
  assert.match(svg, /class="op-port-leader" data-port="mul0\.qproduct0"/)
  assert.match(svg, /class="op-resource-status" data-instance="mul0" data-status="stall" data-step="1"/)
  assert.match(svg, /data-placement="outside-upper-left"/)
  assert.match(svg, /data-placement="outside-upper-right"/)
  assert.match(svg, /Credit wait/)
  assert.match(svg, /data-net="mode"/)
  assert.match(svg, /class="op-arrow op-full-route" data-net="product0"/)
  assert.ok(svg.includes('data-path-groups="mac-product,mac-product-retry"'))
  assert.ok(svg.includes(`stroke="${operationSharedPathColor(['mac-product', 'mac-product-retry'], syntheticPathColors)}"`))
  assert.match(svg, /PATH mac-product · MAC product/)
  assert.match(svg, /class="op-arrow op-full-route" data-net="mode"[^>]*>[\s\S]*?<polyline class="op-active" data-control="1"/)
  const blockedOverlayDir = join(root, 'blocked-overlay')
  assert.equal(cli('overlay', base, blockedOverlayDir, irFile, '--event', 'e3').status, 0)
  const blockedSvg = readFileSync(join(blockedOverlayDir, 'overlay.svg'), 'utf8')
  assert.match(blockedSvg, /class="op-active" data-net="product0"[^>]*data-net-state="blocked"[^>]*stroke-dasharray="7 5"/)
  assert.match(blockedSvg, /data-net="product0"[^>]*data-path-group="mac-product"[^>]*data-path-groups="mac-product"[^>]*data-net-state="blocked"/)
  assert.ok(blockedSvg.includes(`stroke="${syntheticPathColors['mac-product']}"`))
  const stateCaption = svg.match(/<g class="op-caption" data-event="e1">([\s\S]*?)<\/g>/)?.[1]
  assert.ok((stateCaption?.match(/<text /g) ?? []).length >= 1)
  assert.doesNotMatch(svg, /Ports: mul0|mode=active/)
  assert.match(svg, /Credit wait/)
  assert.ok(readFileSync(join(overlayDir, 'overlay.png')).length > 0)

  const longText = Array(18).fill('credit wait state remains associated with the selected FIFO and grant').join(' ')
  const longTrace = join(circuitDir, 'long-caption-trace.json'), longIr = join(root, 'long-caption-op.json')
  writeFileSync(longTrace, JSON.stringify({ id: 'long-caption', events: [
    { id: 'long-caption-event', time: 9, kind: 'transfer', instances: ['mul'], signals: ['product'], states: { note: longText }, label: longText },
  ] }))
  assert.equal(cli('operation-ir', base, longTrace, bindings, longIr).status, 0)
  const longOverlay = join(root, 'long-caption-overlay')
  const longResult = cli('overlay', base, longOverlay, longIr, '--event', 'long-caption-event')
  assert.equal(longResult.status, 0, longResult.stderr)
  const longSvg = readFileSync(join(longOverlay, 'overlay.svg'), 'utf8')
  const captionLines = longSvg.match(/<g class="op-caption" data-event="long-caption-event">/g) ?? []
  assert.ok(captionLines.length > 1)
  assert.equal(readFileSync(join(base, 'diagram.svg'), 'utf8'), before)

  const selectedDir = join(root, 'overlay-e1')
  const selected = cli('overlay', base, selectedDir, irFile, '--event', 'e1')
  assert.equal(selected.status, 0, selected.stderr)
  const selectedManifest = json(join(selectedDir, 'manifest.json'))
  assert.equal(selectedManifest.selected_event_id, 'e1')
  assert.equal(selectedManifest.base_diagram_hash, json(join(overlayDir, 'manifest.json')).base_diagram_hash)
  const selectedSvg = readFileSync(join(selectedDir, 'overlay.svg'), 'utf8')
  assert.match(selectedSvg, /STEP 1 · EVENT e1 @ 3 · Product held/)
  assert.doesNotMatch(selectedSvg, /STEP 1 OF 1/)
  assert.match(selectedSvg, /Product held/)
  assert.doesNotMatch(selectedSvg, /Credit wait|Product resumes/)
  assert.match(selectedSvg, /data-steps="1"/)

  const registry = createRegistry()
  assert.equal(registry.stateOf('operation_overlay'), null)
  assert.equal(toolAllowed('designer', 'operation_overlay'), true)
  const agentContext = {
    circuitDir, runDir: base, current: { id: 'test-candidate', dir: base, status: 'RENDERED' },
  }
  const premature = registry.call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'premature' }, agentContext)
  assert.equal(premature.status, 'REFUSED')
  assert.match(premature.reason, /validate the current candidate/)
  assert.equal(registry.call('validate', {}, agentContext).status, 'OK')
  const agentResult = registry.call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'agent-replay' }, agentContext)
  assert.equal(agentResult.status, 'OK', agentResult.reason)
  assert.equal(agentResult.placement_recomputed, false)
  assert.ok(readFileSync(join(agentResult.overlay_dir, 'overlay.png')).length > 0)
  agentContext.current = { id: 'next-candidate', dir: base, status: 'RENDERED' }
  const staleValidation = registry.call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'stale-candidate' }, agentContext)
  assert.equal(staleValidation.status, 'REFUSED')
  assert.match(staleValidation.reason, /validate the current candidate/)
})

test('reuse one Operation IR across distinct frozen layouts of the same Circuit IR', () => {
  const inputA = join(root, 'reuse-input-a'), inputB = join(root, 'reuse-input-b')
  const baseA = join(root, 'reuse-base-a'), baseB = join(root, 'reuse-base-b')
  mkdirSync(inputA, { recursive: true })
  cpSync('examples/detail/circuit.json', join(inputA, 'circuit.json'))
  cpSync('examples/detail/placement.json', join(inputA, 'placement.json'))
  cpSync(inputA, inputB, { recursive: true })
  const alternatePlacement = json(join(inputB, 'placement.json'))
  alternatePlacement.centers.mul0[0] += 40
  writeFileSync(join(inputB, 'placement.json'), JSON.stringify(alternatePlacement))

  for (const [input, baseDir] of [[inputA, baseA], [inputB, baseB]]) {
    const generated = cli('generate', input, baseDir)
    assert.equal(generated.status, 2, generated.stderr)
  }
  const trace = join(inputA, 'reuse-trace.json'), bindings = join(inputA, 'reuse-bindings.json')
  writeFileSync(trace, JSON.stringify({ id: 'layout-reuse', events: [
    { id: 'transfer', kind: 'transfer', instances: ['mul'], signals: ['product'], ports: ['mulOut'], label: 'Product transfer' },
  ] }))
  writeFileSync(bindings, JSON.stringify({ module_id: 'dot', instances: { mul: 'mul0' }, nets: { product: 'product0' }, ports: { mulOut: 'mul0.qproduct0' } }))
  const operationIr = join(root, 'layout-reuse-operation-ir.json')
  assert.equal(cli('operation-ir', baseA, trace, bindings, operationIr).status, 0)
  const baseBefore = [readFileSync(join(baseA, 'diagram.svg'), 'utf8'), readFileSync(join(baseB, 'diagram.svg'), 'utf8')]
  const overlayA = join(root, 'reuse-overlay-a'), overlayB = join(root, 'reuse-overlay-b')
  assert.equal(cli('overlay', baseA, overlayA, operationIr).status, 0)
  assert.equal(cli('overlay', baseB, overlayB, operationIr).status, 0)
  const manifestA = json(join(overlayA, 'manifest.json')), manifestB = json(join(overlayB, 'manifest.json'))
  assert.equal(manifestA.operation_ir_hash, manifestB.operation_ir_hash)
  assert.deepEqual(json(join(overlayA, 'operation-ir.json')), json(join(overlayB, 'operation-ir.json')))
  assert.notEqual(manifestA.base_layout_hash, manifestB.base_layout_hash)
  assert.notEqual(manifestA.base_diagram_hash, manifestB.base_diagram_hash)
  assert.deepEqual([readFileSync(join(baseA, 'diagram.svg'), 'utf8'), readFileSync(join(baseB, 'diagram.svg'), 'utf8')], baseBefore)
})

test('Operation IR compiler rejects duplicate events and invalid or cyclic predecessor links', () => {
  const bindings = join(circuitDir, 'bindings.json')
  writeFileSync(bindings, JSON.stringify({ module_id: 'dot', instances: {}, nets: {}, ports: {} }))
  const trace = join(circuitDir, 'causality-trace.json')
  const out = join(root, 'causality-operation.json')
  const compile = (events) => {
    writeFileSync(trace, JSON.stringify({ id: 'causality', events }))
    return cli('operation-ir', base, trace, bindings, out)
  }
  assert.notEqual(compile([{ id: 'same', kind: 'state' }, { id: 'same', kind: 'state' }]).status, 0)
  assert.notEqual(compile([{ id: 'event', kind: 'state', predecessors: ['missing'] }]).status, 0)
  assert.notEqual(compile([
    { id: 'first', kind: 'state', predecessors: ['second'] },
    { id: 'second', kind: 'state', predecessors: ['first'] },
  ]).status, 0)
})

test('reject an unmapped trace resource instead of guessing', () => {
  const run = join(root, 'base')
  const trace = join(circuitDir, 'bad-trace.json'), bindings = join(circuitDir, 'bindings.json')
  writeFileSync(trace, JSON.stringify({ events: [{ id: 'bad', kind: 'event', instances: ['unknown'] }] }))
  const result = cli('operation-ir', run, trace, bindings, join(root, 'bad-op.json'))
  assert.equal(result.status, 1)
  assert.match(result.stderr, /unresolved instance source ref unknown/)
})

test('reject a mapped Port that is not an endpoint of an event Net', () => {
  const run = join(root, 'wrong-port-base')
  const generated = cli('generate', circuitDir, run)
  assert.equal(generated.status, 2, generated.stderr)
  const trace = join(circuitDir, 'wrong-port-trace.json'), bindings = join(circuitDir, 'wrong-port-bindings.json')
  writeFileSync(trace, JSON.stringify({ id: 'wrong-port', events: [
    { id: 'transfer', kind: 'transfer', signals: ['product'], ports: ['wrong_port'] },
  ] }))
  writeFileSync(bindings, JSON.stringify({ module_id: 'dot', instances: {}, nets: { product: 'product0' }, ports: { wrong_port: 'mul0.operand' } }))
  const result = cli('operation-ir', run, trace, bindings, join(root, 'wrong-port-operation.json'))
  assert.equal(result.status, 1)
  assert.match(result.stderr, /port ref mul0\.operand is not an endpoint of any event signal/)
})

test('DMA2 reference model emits a provenance-tagged, invariant-checked pair-lock trace', () => {
  const trace = join(root, 'dma2-reference-trace.json')
  const model = spawnSync(process.execPath, ['examples/dma2/model/run-reference-model.mjs', trace], { encoding: 'utf8' })
  assert.equal(model.status, 0, model.stderr)
  const log = json(trace)
  assert.deepEqual(log, json('examples/dma2/model/trace.json'))
  assert.equal(log.provenance.kind, 'reference_model')
  assert.equal(log.provenance.tool_sha256, createHash('sha256').update(readFileSync('examples/dma2/model/run-reference-model.mjs')).digest('hex'))
  assert.equal(log.events.length, 4)
  assert.deepEqual(log.events.map((e) => e.time), [0, 1, 2, 3])
  assert.equal(log.events[0].resource_states.find((r) => r.instance === 'write_arbiter').values.grant, 'ch0')
  assert.equal(log.events[0].resource_states.find((r) => r.instance === 'write_arbiter').values.wait, 'ch1')
  assert.deepEqual(log.events[0].signals, ['channel0_pair', 'write_command'])
  assert.ok(!log.events[0].instances.includes('stream1'))
  assert.equal(log.events[1].resource_states.find((r) => r.instance === 'write_arbiter').values.lock, false)
  assert.equal(log.events[2].resource_states.find((r) => r.instance === 'write_arbiter').values.grant, 'ch1')
  const operation = json('examples/dma2/model/operation-ir.json')
  assert.deepEqual(operation.events[0].net_refs, ['beat0', 'send'])
  assert.equal(operation.events[0].resource_states[0].values.wait, 'ch1')
  const manifests = [0, 1, 2, 3].map((cycle) => json(`samples/dma2/operation-overlays/write-pair/cycle_${cycle}/manifest.json`))
  assert.equal(new Set(manifests.map((m) => m.base_layout_hash)).size, 1)
  assert.equal(new Set(manifests.map((m) => m.base_diagram_hash)).size, 1)
  assert.ok(manifests.every((m, cycle) => m.placement_recomputed === false && m.selected_event_id === `cycle_${cycle}`))
  const stateSvg = readFileSync('samples/dma2/operation-overlays/write-pair/cycle_0/overlay.svg', 'utf8')
  assert.match(stateSvg, /data-net="beat0"/)
  assert.doesNotMatch(stateSvg, /data-net="beat1"/)
  assert.match(stateSvg, /wa\.wait=ch1/)
})

test('Agent Core Operation IR path also maps an authored NoC operation without inventing runtime state', () => {
  const nocBase = join(root, 'noc5-agent-base')
  cpSync('samples/noc5/operation-overlays/agent-core/base-run', nocBase, { recursive: true })
  const beforeSvg = readFileSync(join(nocBase, 'diagram.svg'), 'utf8')
  const beforeLayout = readFileSync(join(nocBase, 'layout.json'), 'utf8')
  const registry = createRegistry()
  const context = {
    circuitDir: 'examples/noc5', runDir: root,
    current: { id: 'noc5-authored', dir: nocBase, status: 'RENDERED' },
  }
  const validation = registry.call('validate', {}, context)
  assert.equal(validation.status, 'OK')
  assert.equal(validation.validation_status, 'BLOCKED')
  const result = registry.call('operation_overlay', {
    trace: 'model/transit-trace.json', bindings: 'model/transit-bindings.json', id: 'noc-transit',
  }, context)
  assert.equal(result.status, 'OK', result.reason)
  assert.equal(result.placement_recomputed, false)
  const ir = json(result.operation_ir)
  assert.equal(ir.provenance.kind, 'authored')
  assert.deepEqual(ir.events.map((e) => e.net_refs), [['rxW'], ['headW'], ['outE'], ['txE']])
  assert.ok(ir.events.every((e) => !('time' in e) && !e.resource_states?.length))
  assert.equal(readFileSync(join(nocBase, 'diagram.svg'), 'utf8'), beforeSvg)
  assert.equal(readFileSync(join(nocBase, 'layout.json'), 'utf8'), beforeLayout)
  assert.ok(readFileSync(join(result.overlay_dir, 'overlay.png')).length > 0)
})

test('NOC5 r2 credit reference trace compiles and overlays hidden controls on its frozen auto layout', () => {
  const base = join(root, 'noc5-r2-base')
  cpSync('samples/noc5-v2-r2/operation-overlays/credit-stall/base-run', base, { recursive: true })
  const beforeSvg = readFileSync(join(base, 'diagram.svg'), 'utf8')
  const beforeLayout = readFileSync(join(base, 'layout.json'), 'utf8')
  const circuitInput = join(root, 'noc5-r2-input')
  cpSync('examples/noc5-v2-r2', circuitInput, { recursive: true })
  const modelDir = join(circuitInput, 'model')
  const model = spawnSync(process.execPath, ['examples/noc5-v2-r2/model/credit-stall-reference-model.mjs', modelDir], { encoding: 'utf8' })
  assert.equal(model.status, 0, model.stderr)
  const trace = join(modelDir, 'credit-stall-trace.jsonl')
  const bindings = join(modelDir, 'credit-stall-bindings.json')
  const traceJson = readOperationTrace(trace)
  assert.equal(traceJson.provenance.kind, 'reference_model')
  assert.equal(traceJson.provenance.tool_sha256, createHash('sha256').update(readFileSync('examples/noc5-v2-r2/model/credit-stall-reference-model.mjs')).digest('hex'))
  assert.deepEqual(traceJson.events.map((e) => e.time), [0, 1, 2, 3, 4])
  assert.equal(traceJson.events[0].resource_states.find((state) => state.instance === 'ouE')?.status, 'credit-wait')
  assert.equal(traceJson.events[2].resource_states[0].status, 'credit-return')
  const nocPathColors = operationPathColors(traceJson.events.flatMap((event) => (event.path_groups ?? []).map((group) => group.id)))
  const registry = createRegistry()
  const context = {
    circuitDir: circuitInput, runDir: root,
    current: { id: 'noc5-r2-reference', dir: base, status: 'RENDERED' },
  }
  const validated = registry.call('validate', {}, context)
  assert.equal(validated.status, 'OK')
  assert.equal(validated.validation_status, 'BLOCKED')
  const manifests = []
  const semanticPathColors = []
  for (const [event, id] of [['vc1-flit-through-east', 'vc1-transfer'], ['east-vc0-credit-return', 'credit'], ['vc0-flit-through-east', 'vc0-transfer']]) {
    const rendered = registry.call('operation_overlay', {
      trace: 'model/credit-stall-trace.jsonl', bindings: 'model/credit-stall-bindings.json',
      id: 'credit-stall-' + id, event_id: event,
    }, context)
    assert.equal(rendered.status, 'OK', rendered.reason)
    assert.equal(rendered.placement_recomputed, false)
    const ir = json(rendered.operation_ir)
    assert.equal(ir.module_id, 'NOC5')
    assert.ok(ir.events[0].control_net_refs.includes('sagntW'))
    assert.ok(ir.events[2].control_net_refs.includes('cinE'))
    if (id.endsWith('transfer')) {
      const grouped = ir.events.filter((step) => step.path_groups?.some((group) => group.id === 'w-to-e-flit'))
      assert.deepEqual(grouped.map((step) => step.id), ['vc1-flit-through-east', 'vc0-flit-through-east'])
      assert.ok(grouped.every((step) => step.path_groups.find((group) => group.id === 'w-to-e-flit').net_refs.includes('xinW')))
    }
    const expectedIr = json('samples/noc5-v2-r2/operation-overlays/credit-stall/operation-ir.json')
    assert.equal(ir.id, expectedIr.id)
    assert.deepEqual(ir.events, expectedIr.events)
    const manifest = json(join(rendered.overlay_dir, 'manifest.json'))
    manifests.push(manifest)
    assert.equal(manifest.placement_recomputed, false)
    assert.equal(manifest.provenance.kind, 'reference_model')
    const svg = readFileSync(join(rendered.overlay_dir, 'overlay.svg'), 'utf8')
    assert.match(svg, /data-control="1" stroke-dasharray="7 5"/)
    if (id.endsWith('transfer')) {
      assert.ok(svg.includes(`data-path-group="w-to-e-flit"`))
      assert.ok(svg.includes(`stroke="${nocPathColors['w-to-e-flit']}"`))
      semanticPathColors.push(nocPathColors['w-to-e-flit'])
    }
    if (id === 'credit') {
      assert.match(svg, /data-net="cinE"/)
      assert.match(svg, /class="op-port-marker" data-port="@\.cinE"/)
    }
    assert.ok(readFileSync(join(rendered.overlay_dir, 'overlay.png')).length > 0)
  }
  assert.deepEqual(semanticPathColors, [nocPathColors['w-to-e-flit'], nocPathColors['w-to-e-flit']])
  assert.equal(new Set(manifests.map((m) => m.base_layout_hash)).size, 1)
  assert.equal(new Set(manifests.map((m) => m.base_diagram_hash)).size, 1)
  assert.equal(readFileSync(join(base, 'diagram.svg'), 'utf8'), beforeSvg)
  assert.equal(readFileSync(join(base, 'layout.json'), 'utf8'), beforeLayout)
})

test('L2C semantic path groups keep one color across separate frozen-base event overlays', () => {
  const trace = json('samples/l2c-operation-agent/trace.json')
  const paths = {
    'hit-request': ['client-0-read', 'in0', 'req0'],
    'hit-response': ['client-0-read', 'rsp0', 'out0'],
    'miss-request': ['client-1-read-miss', 'in1', 'req2'],
    'miss-command': ['client-1-read-miss', 'cmd2', 'memory'],
    'refill-arrival': ['client-1-read-miss', 'response', 'fill2'],
    'refill-response': ['client-1-read-miss', 'rsp2', 'out1'],
  }
  for (const event of trace.events) {
    const [id, ...signals] = paths[event.id]
    event.path_groups = [{ id, label: id === 'client-0-read' ? 'Client 0 read' : 'Client 1 read miss', transaction_id: id, signals }]
  }
  const traceFile = join(root, 'l2c-path-group-trace.jsonl')
  const records = [
    { record: 'trace', schema_version: 'operation-trace/0.1', id: trace.id, timebase: trace.timebase, provenance: trace.provenance },
    ...trace.events.map((event) => ({ ...event, record: 'event' })),
  ]
  writeFileSync(traceFile, records.map((record) => JSON.stringify(record)).join('\n') + '\n')
  const irFile = join(root, 'l2c-path-groups.operation-ir.json')
  const compiled = cli('operation-ir', 'samples/l2c-operation-agent', traceFile, 'samples/l2c-operation-agent/bindings.json', irFile)
  assert.equal(compiled.status, 0, compiled.stderr)
  const ir = json(irFile)
  assert.equal(ir.events.length, 6)
  assert.ok(ir.events.every((event) => event.path_groups?.length === 1))
  const l2cPathColors = operationPathColors(ir.events.flatMap((event) => (event.path_groups ?? []).map((group) => group.id)))
  assert.notEqual(l2cPathColors['client-0-read'], l2cPathColors['client-1-read-miss'])

  const base = join(root, 'l2c-path-group-frozen-base')
  cpSync('samples/l2c-operation-agent/base-run', base, { recursive: true })
  const beforeSvg = readFileSync(join(base, 'diagram.svg'), 'utf8')
  const hashes = new Set()
  const colors = new Map()
  for (const id of Object.keys(paths)) {
    const out = join(root, 'l2c-path-group-' + id)
    const rendered = cli('overlay', base, out, irFile, '--event', id)
    assert.equal(rendered.status, 0, rendered.stderr)
    const event = ir.events.find((item) => item.id === id)
    const group = event.path_groups[0]
    const color = l2cPathColors[group.id]
    const svg = readFileSync(join(out, 'overlay.svg'), 'utf8')
    assert.ok(svg.includes(`data-path-group="${group.id}"`), id)
    assert.ok(svg.includes(`stroke="${color}"`), id)
    if (colors.has(group.id)) assert.equal(colors.get(group.id), color)
    colors.set(group.id, color)
    const manifest = json(join(out, 'manifest.json'))
    hashes.add(manifest.base_diagram_hash)
    assert.equal(manifest.placement_recomputed, false)
    assert.ok(readFileSync(join(out, 'overlay.png')).length > 0)
  }
  assert.deepEqual([...colors.keys()].sort(), ['client-0-read', 'client-1-read-miss'])
  assert.equal(hashes.size, 1)
  assert.equal(readFileSync(join(base, 'diagram.svg'), 'utf8'), beforeSvg)
})

test('render a submodule Operation IR on the exact saved hierarchical base', () => {
  const base = join(root, 'tile-base')
  const generated = cli('generate', 'examples/tile', base)
  assert.equal(generated.status, 2, generated.stderr)
  const prefix = 'modules/m-6d616350697065'
  const baseSvg = readFileSync(join(base, prefix + '.svg'), 'utf8')
  const trace = join(root, 'tile-trace.json'), bindings = join(root, 'tile-bindings.json')
  writeFileSync(trace, JSON.stringify({
    id: 'macpipe-cycle', timebase: 'cycle', events: [
      { id: 'multiply', time: 2, kind: 'transfer', instances: ['mul'], signals: ['prod'], label: 'Multiplier produces partial product' },
    ],
  }))
  writeFileSync(bindings, JSON.stringify({
    module_id: 'macPipe', instances: { mul: 'mul' }, nets: { prod: 'prod' }, ports: {},
  }))
  const irFile = join(root, 'tile-operation-ir.json')
  const compiled = cli('operation-ir', base, trace, bindings, irFile)
  assert.equal(compiled.status, 0, compiled.stderr)
  const out = join(root, 'tile-operation-overlay')
  const rendered = cli('overlay', base, out, irFile)
  assert.equal(rendered.status, 0, rendered.stderr)
  const manifest = json(join(out, 'manifest.json'))
  assert.equal(manifest.module_id, 'macPipe')
  assert.equal(manifest.placement_recomputed, false)
  assert.equal(readFileSync(join(base, prefix + '.svg'), 'utf8'), baseSvg)
  assert.match(readFileSync(join(out, 'overlay.svg'), 'utf8'), /data-net="prod"/)
  assert.ok(readFileSync(join(out, 'overlay.png')).length > 0)
})
