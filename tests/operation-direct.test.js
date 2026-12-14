import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, cpSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runAgent } from '../harness/agent/loop.js'
import { fixtureModel } from '../harness/agent/model.js'
import { drawApply } from '../harness/draw/index.js'
import { generate } from '../harness/run.js'
import { OPERATION_SHARED_NET_COLOR, operationNetColor, operationPathColors, operationSharedPathColor } from '../harness/operation-presentation.js'

const call = (name, input = {}) => ({ name, input })
const fixture = (name) => JSON.parse(readFileSync('tests/fixtures/tiny/' + name, 'utf8'))
const approve = { name: 'fixture-reviewer', real_ai: false, complete: () => ({ text: JSON.stringify({ verdict: 'approve', answers: ['q1', 'q2', 'q3', 'q4'].map((id) => ({ id, answer: 'yes' })), findings: [] }), tool_calls: [] }) }

test('direct Agent Core compiles generic state trace into overlay on frozen drawing geometry', () => {
  const input = mkdtempSync(join(tmpdir(), 'direct-op-input-'))
  const directPathColors = operationPathColors(['payload-path', 'input-path', 'payload-wait'])
  cpSync('tests/fixtures/tiny/circuit.json', join(input, 'circuit.json'))
  writeFileSync(join(input, 'trace.json'), JSON.stringify({ id: 'tiny-runtime', timebase: 'cycle', provenance: { kind: 'reference_model', tool: 'fixture', version: '1' }, events: [
    { id: 'fifo-write', time: 7, kind: 'transfer', instances: ['queue'], signals: ['payload', 'top_input'], path_groups: [{ id: 'payload-path', label: 'Payload', signals: ['payload'] }, { id: 'input-path', label: 'Input', signals: ['top_input'] }], ports: ['sink', 'topInput'], states: { stall: false, backpressure: false }, resource_states: [{ instance: 'queue', values: { occupancy: 3, full: false }, status: 'ready', status_detail: 'write accepted' }], label: 'Write accepted' },
    { id: 'credit-wait', time: 8, kind: 'credit-wait', instances: ['queue', 'register'], signals: ['payload'], path_groups: [{ id: 'payload-wait', label: 'Payload waiting', signals: ['payload'] }], net_states: [{ signal: 'payload', status: 'waiting', status_detail: 'credit=0' }], states: { stall: true, backpressure: true }, resource_states: [
      { instance: 'queue', values: { occupancy: 4, full: true, credit: 0 }, status: 'full', status_detail: 'credit=0' },
      { instance: 'register', values: { available_credits: 0 }, status: 'credit-wait', status_detail: 'VC0 has no downstream credit' },
    ], label: 'Blocked at full FIFO' },
  ] }))
  writeFileSync(join(input, 'bindings.json'), JSON.stringify({ module_id: 'T', instances: { queue: 'q', register: 'r' }, nets: { payload: 'n_q', top_input: 'n_in' }, ports: { sink: 'r.d', topInput: '@.din' } }))
  const spec = fixture('spec-1sheet.json')
  const patch = { candidate_id: 'tiny-direct-op', reset: true, sheet_def: { id: 'main', size: spec.sheets[0].size, title: spec.sheets[0].title }, set: {
    blocks: spec.sheets[0].blocks, pins: spec.sheets[0].pins, wires: spec.sheets[0].wires,
  } }
  const turns = [
    { tool_calls: [call('read_circuit', { module: 'T' })] },
    { tool_calls: [call('write_concept', { text: 'Direct drawing, one frozen base' })] },
    { tool_calls: [call('draw_patch', patch)] },
    { tool_calls: [call('draw_apply')] },
    { tool_calls: [call('validate')] },
    { tool_calls: [call('validate')] }, // Current Claude Agent Core requests one more validation after the first candidate.
    { tool_calls: [call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'fifo-op', event_id: 'fifo-write' })] },
    { tool_calls: [call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'fifo-op', event_id: 'credit-wait' })] },
    { tool_calls: [call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'fifo-op' })] },
    { tool_calls: [call('finish', { summary: 'Overlay generated' })] },
  ]
  const out = process.env.OPERATION_DIRECT_OUT || join(mkdtempSync(join(tmpdir(), 'direct-op-run-')), 'run')
  const result = runAgent(input, out, { model: fixtureModel(turns), reviewerModel: approve, method: 'direct', maxSteps: 10 })
  const overlayStep = result.steps.find((s) => s.tool === 'operation_overlay')
  assert.equal(overlayStep?.tool_status, 'OK', JSON.stringify(overlayStep))
  const candidate = result.candidates[0].dir
  const overlay = join(candidate, 'operation-overlays', 'fifo-op-fifo-write')
  const sourceSvg = readFileSync(join(candidate, 'sheets/main.svg'), 'utf8')
  const outputSvg = readFileSync(join(overlay, 'overlay.svg'), 'utf8')
  assert.match(outputSvg, /data-net="n_q"/)
  assert.ok(outputSvg.includes(`data-net="n_q" data-path-group="payload-path"`))
  assert.ok(outputSvg.includes(`data-net="n_in" data-path-group="input-path"`))
  assert.ok(outputSvg.includes(`stroke="${directPathColors['payload-path']}"`))
  assert.ok(outputSvg.includes(`stroke="${directPathColors['input-path']}"`))
  assert.notEqual(directPathColors['payload-path'], directPathColors['input-path'])
  assert.equal(operationNetColor('n_q'), operationNetColor('n_q'))
  assert.equal(operationSharedPathColor(['aw', 'w']), operationSharedPathColor(['w', 'aw']))
  assert.match(outputSvg, /PATH payload-path · Payload/)
  assert.match(outputSvg, /PATH input-path · Input/)
  assert.match(outputSvg, /data-event="fifo-write"/)
  assert.match(outputSvg, /class="op-port-marker" data-event="fifo-write" data-port="r\.d"/)
  assert.match(outputSvg, /class="op-port-marker" data-event="fifo-write" data-port="@\.din"/)
  assert.match(outputSvg, /Input FIFO: READY write accepted · occupancy=3/)
  assert.match(outputSvg, /@ 7/)
  assert.match(outputSvg, /viewBox="0 -\d+ /)
  assert.match(outputSvg, /class="op-state-panel"/)
  assert.ok(existsSync(join(overlay, 'overlay.png')))
  assert.equal(readFileSync(join(candidate, 'sheets/main.svg'), 'utf8'), sourceSvg)
  const manifest = JSON.parse(readFileSync(join(overlay, 'manifest.json'), 'utf8'))
  assert.equal(manifest.geometry_modified, false)
  assert.equal(manifest.placement_recomputed, false)
  assert.equal(manifest.routing_recomputed, false)
  const stateOverlay = join(candidate, 'operation-overlays', 'fifo-op-credit-wait')
  const stateSvg = readFileSync(join(stateOverlay, 'overlay.svg'), 'utf8')
  assert.match(stateSvg, /data-instance="q"/)
  assert.match(stateSvg, /credit=0/)
  assert.match(stateSvg, /Input FIFO: FULL credit=0/)
  assert.match(stateSvg, /Input FIFO: FULL credit=0 · occupancy=4, full=true, credit=0/)
  assert.match(stateSvg, /Hold register: CREDIT WAIT VC0 has no downstream credit · available_credits=0/)
  assert.match(stateSvg, /class="op-resource-status" data-event="credit-wait" data-instance="r" data-status="credit-wait"/)
  assert.match(stateSvg, /class="op-resource-status" data-event="credit-wait" data-instance="q" data-status="full"/)
  assert.match(stateSvg, /class="op-active" data-control="false" data-net="n_q" data-path-group="payload-wait"[^>]*data-net-state="waiting"[^>]*stroke="#[0-9a-f]{6}"[^>]*stroke-dasharray="7 5"/)
  assert.ok(stateSvg.includes(`stroke="${directPathColors['payload-wait']}"`))
  assert.match(stateSvg, /stroke="#c54b09" stroke-width="3"/)
  assert.equal(JSON.parse(readFileSync(join(stateOverlay, 'manifest.json'), 'utf8')).geometry_modified, false)
  const combinedSvg = readFileSync(join(candidate, 'operation-overlays/fifo-op/overlay.svg'), 'utf8')
  assert.match(combinedSvg, /data-net="n_q" data-path-groups="payload-path,payload-wait"/)
  assert.ok(combinedSvg.includes(`stroke="${OPERATION_SHARED_NET_COLOR}"`))
  assert.match(combinedSvg, /data-net="n_q"[^>]*data-net-state="waiting"[^>]*stroke-dasharray="7 5"/)
  assert.equal(result.subagents.filter((s) => s.role === 'operation_image_reviewer').length, 0) // Reviewer orchestration remains Claude-owned and is not part of this adapter test.
})

test('Agent Core adopts an externally rendered SVG and overlays Operation IR without geometry changes', () => {
  const input = mkdtempSync(join(tmpdir(), 'direct-svg-import-'))
  cpSync('tests/fixtures/tiny/circuit.json', join(input, 'circuit.json'))
  writeFileSync(join(input, 'trace.json'), JSON.stringify({ id: 'tiny-runtime', timebase: 'cycle', provenance: { kind: 'reference_model', tool: 'fixture', version: '1' }, events: [
    { id: 'fifo-write', time: 7, kind: 'transfer', instances: ['queue'], signals: ['payload'], ports: ['sink'], resource_states: [{ instance: 'queue', values: { occupancy: 3 } }], label: 'Write accepted' },
  ] }))
  writeFileSync(join(input, 'bindings.json'), JSON.stringify({ module_id: 'T', instances: { queue: 'q' }, nets: { payload: 'n_q' }, ports: { sink: 'r.d' } }))
  const source = join(input, 'source')
  const rendered = drawApply(input, fixture('spec-1sheet.json'), source)
  assert.equal(rendered.errors_total, 0, JSON.stringify(rendered.errors))
  const turns = [
    { tool_calls: [call('read_circuit', { module: 'T' })] },
    { tool_calls: [call('write_concept', { text: 'Import latest direct drawing, preserve its base geometry' })] },
    { tool_calls: [call('adopt_direct_svg', { svg: 'source/sheets/main.svg', png: 'source/sheets/main.png', id: 'imported-base', module: 'T' })] },
    { tool_calls: [call('validate')] },
    { tool_calls: [call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'imported-op', event_id: 'fifo-write' })] },
    { tool_calls: [call('finish', { summary: 'Imported overlay generated' })] },
  ]
  const out = join(mkdtempSync(join(tmpdir(), 'direct-svg-import-run-')), 'run')
  const result = runAgent(input, out, { model: fixtureModel(turns), reviewerModel: approve, method: 'direct', maxSteps: 6 })
  assert.equal(result.steps.find((s) => s.tool === 'adopt_direct_svg')?.tool_status, 'RENDERED', JSON.stringify(result.steps))
  const step = result.steps.find((s) => s.tool === 'operation_overlay')
  assert.equal(step?.tool_status, 'OK', JSON.stringify(step))
  const candidate = result.candidates[0].dir
  const sourceSvg = readFileSync(join(input, 'source/sheets/main.svg'), 'utf8')
  assert.equal(readFileSync(join(candidate, 'sheets/base.svg'), 'utf8'), sourceSvg)
  const overlayDir = join(candidate, 'operation-overlays/imported-op-fifo-write')
  assert.match(readFileSync(join(overlayDir, 'overlay.svg'), 'utf8'), /data-net="n_q"/)
  assert.equal(JSON.parse(readFileSync(join(overlayDir, 'manifest.json'), 'utf8')).geometry_modified, false)
})

test('Agent Core imports Claude L2C r4 sheets and overlays one indexed Bank member without changing the base', () => {
  const input = 'examples/l2c-v2-r4'
  const turns = JSON.parse(readFileSync(join(input, 'model/agent-operation-script.json'), 'utf8'))
  const out = process.env.OPERATION_DIRECT_OUT || join(mkdtempSync(join(tmpdir(), 'l2c-r4-multisheet-op-run-')), 'run')
  const result = runAgent(input, out, { model: fixtureModel(turns), method: 'direct', maxSteps: 6 })
  assert.equal(result.steps.find((s) => s.tool === 'adopt_direct_sheets')?.tool_status, 'RENDERED', JSON.stringify(result.steps))
  assert.equal(result.steps.find((s) => s.tool === 'operation_overlay')?.tool_status, 'OK', JSON.stringify(result.steps))
  const candidate = result.candidates[0].dir
  const overlay = join(candidate, 'operation-overlays/l2c-r4-read-hit-read-hit-cycle-3')
  const baseManifest = JSON.parse(readFileSync(join(candidate, 'manifest.json'), 'utf8'))
  const operationManifest = JSON.parse(readFileSync(join(overlay, 'manifest.json'), 'utf8'))
  assert.deepEqual(Object.keys(baseManifest.source_sheet_sha256), ['overview', 'front', 'mem'])
  assert.deepEqual(operationManifest.base_sheet_hashes, baseManifest.source_sheet_sha256)
  assert.equal(operationManifest.geometry_modified, false)
  assert.equal(operationManifest.placement_recomputed, false)
  assert.equal(operationManifest.routing_recomputed, false)
  const overview = readFileSync(join(overlay, 'sheets/overview.svg'), 'utf8')
  assert.match(overview, /class="op-active" data-net="t_b1req" data-bundle-index="1"/)
  assert.match(overview, /class="op-active" data-net="t_b1rsp" data-bundle-index="1"/)
  assert.match(overview, /Bank 1: READY authored read-hit scenario/)
  assert.match(overview, /Response arb: SELECTED client 0/)
  assert.doesNotMatch(overview, /class="op-instance" data-instance="b1"/)
  assert.match(overview, /only the selected Net\/index tap is active/)
  const front = readFileSync(join(overlay, 'sheets/front.svg'), 'utf8')
  assert.match(front, /data-status="ready"/)
  assert.ok(existsSync(join(overlay, 'overlay.png')))
  for (const sheet of ['overview', 'front', 'mem']) assert.equal(
    readFileSync(join(candidate, `sheets/${sheet}.svg`), 'utf8'),
    readFileSync(join(input, `direct/${sheet}.svg`), 'utf8'),
  )
})

test('direct SVG Operation Overlay temporarily routes an omitted control Net from frozen ports', () => {
  const input = mkdtempSync(join(tmpdir(), 'direct-hidden-control-'))
  cpSync('tests/fixtures/tiny/circuit.json', join(input, 'circuit.json'))
  writeFileSync(join(input, 'trace.json'), JSON.stringify({ id: 'tiny-control-model', timebase: 'cycle', provenance: { kind: 'reference_model', tool: 'fixture', version: '1' }, events: [
    { id: 'mux-select', time: 1, kind: 'selection', instances: ['mux'], signals: ['select'], states: { selected_input: 0 } },
  ] }))
  writeFileSync(join(input, 'bindings.json'), JSON.stringify({ module_id: 'T', instances: { mux: 'm' }, nets: { select: 'c_sel' }, ports: {} }))
  const spec = fixture('spec-1sheet.json')
  spec.candidate_id = 'tiny-hidden-control'
  spec.sheets[0].wires = spec.sheets[0].wires.filter((wire) => wire.net !== 'c_sel')
  spec.sheets[0].omitted = [{ id: 'base-control-hidden', items: ['c_sel', 'pin:m.sel'], reason: 'display only when selected by an Operation IR event' }]
  const rendered = drawApply(input, spec, join(input, 'source'))
  assert.equal(rendered.checkers['check-direct-svg'], 0, JSON.stringify(rendered.errors))
  const turns = [
    { tool_calls: [call('read_circuit', { module: 'T' })] },
    { tool_calls: [call('write_concept', { text: 'Keep the control wire omitted in the base and show it only in the selected operation event.' })] },
    { tool_calls: [call('adopt_direct_svg', { svg: 'source/sheets/main.svg', png: 'source/sheets/main.png', id: 'control-base', module: 'T' })] },
    { tool_calls: [call('validate')] },
    { tool_calls: [call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'control-overlay', event_id: 'mux-select' })] },
    { tool_calls: [call('finish', { summary: 'Temporarily routed hidden control Net over frozen geometry' })] },
  ]
  const out = join(mkdtempSync(join(tmpdir(), 'direct-hidden-control-run-')), 'run')
  const result = runAgent(input, out, { model: fixtureModel(turns), reviewerModel: approve, method: 'direct', maxSteps: 6 })
  const step = result.steps.find((s) => s.tool === 'operation_overlay')
  assert.equal(step?.tool_status, 'OK', JSON.stringify(step))
  const candidate = result.candidates[0].dir
  const baseSvg = readFileSync(join(candidate, 'sheets/base.svg'), 'utf8')
  assert.doesNotMatch(baseSvg, /data-net="c_sel"/)
  const overlayDir = join(candidate, 'operation-overlays/control-overlay-mux-select')
  const overlaySvg = readFileSync(join(overlayDir, 'overlay.svg'), 'utf8')
  assert.match(overlaySvg, /data-net="c_sel" data-kind="control"/)
  assert.match(overlaySvg, /data-control="true"[^>]*points=/)
  assert.match(overlaySvg, /stroke-dasharray="7 5"/)
  assert.equal(readFileSync(join(candidate, 'sheets/base.svg'), 'utf8'), baseSvg)
  const manifest = JSON.parse(readFileSync(join(overlayDir, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.temporary_control_routes, ['c_sel'])
  assert.equal(manifest.temporary_control_route_count, 1)
  assert.equal(manifest.geometry_modified, false)
})

test('direct Operation Overlay separates concurrent data Nets from control references and names resource status', () => {
  const input = mkdtempSync(join(tmpdir(), 'direct-op-styles-'))
  cpSync('tests/fixtures/tiny/circuit.json', join(input, 'circuit.json'))
  writeFileSync(join(input, 'trace.json'), JSON.stringify({ id: 'typed-operation', timebase: 'cycle', provenance: { kind: 'reference_model', tool: 'fixture', version: '1' }, events: [
    { id: 'parallel-transfer', time: 12, kind: 'transfer', instances: ['queue'], signals: ['payload', 'select', 'top_input'], states: { stall: false }, resource_states: [{ instance: 'queue', values: { occupancy: 2 }, status: 'ready' }], label: 'Parallel transfer and selection' },
  ] }))
  writeFileSync(join(input, 'bindings.json'), JSON.stringify({ module_id: 'T', instances: { queue: 'q' }, nets: { payload: 'n_q', select: 'c_sel', top_input: 'n_in' }, ports: {} }))
  const spec = fixture('spec-1sheet.json')
  spec.candidate_id = 'direct-op-styles'
  spec.sheets[0].wires = spec.sheets[0].wires.filter((wire) => wire.net !== 'c_sel')
  spec.sheets[0].omitted = [{ id: 'base-control-hidden', items: ['c_sel', 'pin:m.sel'], reason: 'shown for operation event' }]
  const rendered = drawApply(input, spec, join(input, 'source'))
  assert.equal(rendered.checkers['check-direct-svg'], 0, JSON.stringify(rendered.errors))
  const turns = [
    { tool_calls: [call('read_circuit', { module: 'T' })] },
    { tool_calls: [call('write_concept', { text: 'Show simultaneous data and control activity on a frozen base.' })] },
    { tool_calls: [call('adopt_direct_svg', { svg: 'source/sheets/main.svg', png: 'source/sheets/main.png', id: 'style-base', module: 'T' })] },
    { tool_calls: [call('validate')] },
    { tool_calls: [call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'style-operation', event_id: 'parallel-transfer' })] },
    { tool_calls: [call('finish', { summary: 'Separated operation styles' })] },
  ]
  const result = runAgent(input, join(mkdtempSync(join(tmpdir(), 'direct-op-styles-run-')), 'run'), { model: fixtureModel(turns), reviewerModel: approve, method: 'direct', maxSteps: 6 })
  assert.equal(result.steps.find((step) => step.tool === 'operation_overlay')?.tool_status, 'OK')
  const svg = readFileSync(join(result.candidates[0].dir, 'operation-overlays/style-operation-parallel-transfer/overlay.svg'), 'utf8')
  assert.match(svg, /data-net="n_q"[^>]*points="[^"]+"[^>]*stroke="#c54b09"/)
  assert.match(svg, /data-net="n_in"[^>]*points="[^"]+"[^>]*stroke="#c54b09"/)
  assert.equal((svg.match(/class="op-marker" data-event="parallel-transfer"/g) ?? []).length, 1)
  assert.match(svg, /class="op-marker" data-event="parallel-transfer" data-instance="q"/)
  assert.match(svg, /orange outline=participating/)
  assert.match(svg, /number=STEP index/)
  assert.match(svg, /STEP 1 OF 1 · EVENT parallel-transfer/)
  assert.match(svg, /id="base-readable-labels" opacity="0\.78" pointer-events="none"/)
  assert.match(svg, /class="op-caption"[^>]*>amber=credit return, green=ready\/resumed\/selected<\/text><text class="op-caption"/)
  assert.match(svg, /data-control="true" data-net="c_sel"[^>]*stroke="#7046a3"[^>]*stroke-width="2\.8"[^>]*stroke-dasharray="7 5"/)
  assert.match(svg, /data-net="c_sel"[^>]*fill="#7046a3"/)
  assert.match(svg, /dots: red=stall or backpressure, brown=credit wait, purple=full,/)
  assert.match(svg, /amber=credit return, green=ready\/resumed\/selected/)
  assert.match(svg, /data-status="ready"[\s\S]*?>READY<\/text>/)
})

test('Agent Core adopts a byte-replayable standard base for frozen Operation IR overlays', () => {
  const input = mkdtempSync(join(tmpdir(), 'frozen-base-agent-input-'))
  cpSync('examples/cache/circuit.json', join(input, 'circuit.json'))
  cpSync('examples/cache/placement.json', join(input, 'placement.json'))
  const base = join(input, 'base-run')
  assert.equal(generate(input, base), 'FAIL') // Rendered base; its unresolved quality gates must stay blocked.
  writeFileSync(join(input, 'trace.json'), JSON.stringify({ id: 'frozen-base-state', timebase: 'cycle', provenance: { kind: 'authored', scenario: 'fixture state render' }, events: [
    { id: 'cache-request', time: 7, kind: 'lookup', instances: ['index'], signals: ['request'], resource_states: [{ instance: 'index', values: { request_valid: true }, status: 'ready', status_detail: 'request accepted' }], label: 'Lookup request' },
  ] }))
  writeFileSync(join(input, 'bindings.json'), JSON.stringify({ module_id: 'cache', instances: { index: 'idx' }, nets: { request: 'requested' }, ports: {} }))
  const turns = [
    { tool_calls: [call('read_circuit', { module: 'cache' })] },
    { tool_calls: [call('write_concept', { text: 'Adopt a saved and replay-verified base.' })] },
    { tool_calls: [call('plan_patch', { candidate_id: 'frozen-base', reset: true, patch: { schema: 'layout-plan/0.1', circuit_revision: 'demo1', module: 'cache', candidate_id: 'frozen-base', restart: 'cold', strategy: 'adopt-frozen-base', blocks: {} } })] },
    { tool_calls: [call('adopt_frozen_base', { candidate_dir: 'base-run', id: 'frozen-base' })] },
    { tool_calls: [call('validate')] },
    { tool_calls: [call('operation_overlay', { trace: 'trace.json', bindings: 'bindings.json', id: 'frozen-operation', event_id: 'cache-request' })] },
    { tool_calls: [call('finish', { summary: 'Frozen overlay generated; full base gates remain unresolved.' })] },
  ]
  const out = join(mkdtempSync(join(tmpdir(), 'frozen-base-agent-run-')), 'run')
  const result = runAgent(input, out, { model: fixtureModel(turns), method: 'plan', maxSteps: 7 })
  assert.equal(result.steps.find((s) => s.tool === 'adopt_frozen_base')?.tool_status, 'RENDERED')
  const validation = result.steps.find((s) => s.tool === 'validate')
  assert.equal(validation?.tool_status, 'OK')
  assert.equal(validation?.verdict, 'BLOCKED')
  const overlay = result.steps.find((s) => s.tool === 'operation_overlay')
  assert.equal(overlay?.tool_status, 'OK')
  const candidate = result.candidates[0].dir
  assert.equal(readFileSync(join(candidate, 'diagram.svg'), 'utf8'), readFileSync(join(base, 'diagram.svg'), 'utf8'))
  assert.equal(readFileSync(join(candidate, 'layout.json'), 'utf8'), readFileSync(join(base, 'layout.json'), 'utf8'))
  const eventDir = join(candidate, 'operation-overlays', 'frozen-operation-cache-request')
  const eventManifest = JSON.parse(readFileSync(join(eventDir, 'manifest.json'), 'utf8'))
  assert.equal(eventManifest.geometry_modified, false)
  assert.equal(eventManifest.placement_recomputed, false)
  assert.equal(eventManifest.routing_recomputed, false)
  assert.equal(JSON.parse(readFileSync(join(candidate, 'candidate-adoption.json'), 'utf8')).replay_verified, true)
  assert.equal(result.verdict, 'BLOCKED')
})
