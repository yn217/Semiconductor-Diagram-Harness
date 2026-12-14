import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, readFileSync, cpSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readOperationTrace, stringifyOperationTraceJsonl } from '../harness/operation-ir.js'
import { createRegistry } from '../harness/agent/tools.js'
import { operationPathColors } from '../harness/operation-presentation.js'

const dir = mkdtempSync(join(tmpdir(), 'operation-trace-jsonl-'))
const bindings = join(dir, 'bindings.json')
writeFileSync(bindings, JSON.stringify({
  module_id: 'dot',
  instances: { bank0: 'mul0' },
  nets: { bank0_rsp: 'product0' },
  ports: { bank0_rsp_port: 'mul0.qproduct0' },
}))

test('compile JSONL event records through explicit Circuit ID bindings', () => {
  const trace = join(dir, 'observed.jsonl')
  writeFileSync(trace, [
    JSON.stringify({ record: 'trace', schema_version: 'operation-trace/0.1', id: 'run42', timebase: 'cycle', provenance: { kind: 'rtl_simulation', tool: 'sim-test', version: '1', scenario: 'response' } }),
    JSON.stringify({ record: 'event', id: 'cycle_0', time: 0, kind: 'transfer', instances: ['bank0'], signals: ['bank0_rsp'], path_groups: [{ id: 'response', label: 'Bank response', signals: ['bank0_rsp'] }], ports: ['bank0_rsp_port'], resource_states: [{ instance: 'bank0', values: { fifo_occupancy: 1 }, status: 'ready' }] }),
  ].join('\n') + '\n')

  const irPath = join(dir, 'operation-ir.json')
  const cli = spawnSync(process.execPath, ['harness/cli.js', 'operation-ir', 'examples/detail', trace, bindings, irPath], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /Operation IR:/)
  const ir = JSON.parse(readFileSync(irPath, 'utf8'))
  assert.equal(ir.id, 'run42')
  assert.equal(ir.provenance.kind, 'rtl_simulation')
  assert.equal(ir.events[0].instance_refs[0], 'mul0')
  assert.equal(ir.events[0].net_refs[0], 'product0')
  assert.deepEqual(ir.events[0].path_groups, [{ id: 'response', label: 'Bank response', net_refs: ['product0'], control_net_refs: [] }])
  assert.equal(ir.events[0].port_refs[0], 'mul0.qproduct0')
  assert.equal(ir.events[0].resource_states[0].values.fifo_occupancy, 1)
  assert.equal(JSON.parse(readFileSync(irPath, 'utf8')).events.length, 1)
})

test('JSONL writer round-trips every supported event field and rejects malformed annotations', () => {
  const trace = {
    id: 'writer-roundtrip', timebase: 'cycle',
    provenance: { kind: 'rtl_simulation', tool: 'sim-test', version: '2', scenario: 'backpressure', tool_sha256: 'a'.repeat(64) },
    events: [{
      id: 'cycle_0', time: 0, kind: 'transfer', instances: ['bank0'], signals: ['bank0_rsp'], ports: ['bank0_rsp_port'],
      path_groups: [{ id: 'response', label: 'Bank response', transaction_id: 'txn-0', signals: ['bank0_rsp'] }],
      states: { stall: true }, net_states: [{ signal: 'bank0_rsp', status: 'waiting', status_detail: 'credit=0' }],
      resource_states: [{ instance: 'bank0', values: { fifo_occupancy: 4 }, status: 'full', status_detail: 'backpressure' }],
      predecessors: [], concurrent_group: 'flit-0', label: 'Response waits for credit',
    }],
  }
  const text = stringifyOperationTraceJsonl(trace)
  const file = join(dir, 'writer-roundtrip.jsonl')
  writeFileSync(file, text)
  assert.deepEqual(readOperationTrace(file), trace)
  assert.throws(() => stringifyOperationTraceJsonl({ ...trace, events: [{ ...trace.events[0], label: 7 }] }), /label must be a non-empty string/)
  assert.throws(() => stringifyOperationTraceJsonl({ ...trace, provenance: { ...trace.provenance, source_name: 'unsupported' } }), /provenance has unsupported fields/)
})

test('reject empty, header-only, malformed and unsupported JSONL records', () => {
  const path = join(dir, 'bad.jsonl')
  const header = JSON.stringify({ record: 'trace', schema_version: 'operation-trace/0.1', id: 'run43', timebase: 'cycle', provenance: { kind: 'behavioral_model' } })
  for (const [contents, message] of [
    ['', /JSONL is empty/],
    [header + '\n', /no event records/],
    [header + '\n{bad json}\n', /line 2 is invalid JSON/],
    [header + '\n' + JSON.stringify({ record: 'summary' }) + '\n', /line 2 must be an event record/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', fifo_state: 2 }) + '\n', /line 2 has unsupported event fields/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', signals: 'net0' }) + '\n', /field signals must be an array/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', signals: ['a', 'b'], path_groups: [{ id: 'only-a', label: 'Only A', signals: ['a'] }] }) + '\n', /must partition event signals/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', resource_states: [{ instance: 'bank0', values: {}, extra_status: true }] }) + '\n', /resource state has unsupported fields/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', resource_states: [{ instance: 'bank0', values: {}, status: 'waiting' }] }) + '\n', /resource state status is unsupported/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', resource_states: [{ instance: 'bank0', values: { occupancy: 1 }, status: 'ready' }, { instance: 'bank0', values: { occupancy: 4 }, status: 'full' }] }) + '\n', /resource_states must not duplicate targets/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', signals: ['bank0_rsp'], net_states: [{ signal: 'bank0_rsp', status: 'active' }, { signal: 'bank0_rsp', status: 'blocked' }] }) + '\n', /net_states must not duplicate targets/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', states: { occupancy: [0, 1] } }) + '\n', /state values must be scalar/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', label: 7 }) + '\n', /label must be a non-empty string/],
    [header + '\n' + JSON.stringify({ record: 'event', id: 'event0', kind: 'transfer', concurrent_group: '' }) + '\n', /concurrent_group must be a non-empty string/],
    [JSON.stringify({ record: 'trace', schema_version: '0.0' }) + '\n', /must be an operation-trace\/0.1 header/],
    [JSON.stringify({ record: 'trace', schema_version: 'operation-trace/0.1', id: 'run43', timebase: 'cycle' }) + '\n', /requires provenance/],
    [JSON.stringify({ record: 'trace', schema_version: 'operation-trace/0.1', id: 'run43', timebase: 'cycle', provenance: { kind: 'rtl_simulation', source_name: 'unknown' } }) + '\n', /provenance has unsupported fields/],
    [JSON.stringify({ record: 'trace', schema_version: 'operation-trace/0.1', id: 'run43', timebase: 'cycle', provenance: { kind: 'rtl_simulation', tool_sha256: 'bad' } }) + '\n', /tool_sha256 must be a lowercase SHA-256 hex digest/],
  ]) {
    writeFileSync(path, contents)
    assert.throws(() => readOperationTrace(path), message)
  }
})

test('JSON trace input rejects unsupported fields and malformed metadata', () => {
  const path = join(dir, 'bad.json')
  const base = { id: 'run44', provenance: { kind: 'authored' }, events: [{ id: 'event0', kind: 'transfer', resource_states: [{ instance: 'bank0', values: { occupancy: 1 } }] }] }
  for (const [trace, message] of [
    [{ ...base, guessed_summary: 'ignore me' }, /unsupported fields/],
    [{ ...base, events: [{ ...base.events[0], resource_states: [{ instance: 'bank0', values: {}, invented: true }] }] }, /resource state has unsupported fields/],
    [{ ...base, events: [{ ...base.events[0], resource_states: [{ instance: 'bank0', values: { occupancy: 1 }, status: 'ready' }, { instance: 'bank0', values: { occupancy: 4 }, status: 'full' }] }] }, /resource_states must not duplicate targets/],
    [{ ...base, events: [{ ...base.events[0], signals: ['bank0_rsp'], net_states: [{ signal: 'bank0_rsp', status: 'active' }, { signal: 'bank0_rsp', status: 'blocked' }] }] }, /net_states must not duplicate targets/],
    [{ ...base, events: [{ ...base.events[0], label: 7 }] }, /label must be a non-empty string/],
    [{ ...base, events: [{ ...base.events[0], concurrent_group: '' }] }, /concurrent_group must be a non-empty string/],
    [{ ...base, provenance: { kind: 'authored', source_name: 'unsupported' } }, /provenance has unsupported fields/],
    [{ ...base, provenance: { kind: 'authored', tool_sha256: 'bad' } }, /tool_sha256 must be a lowercase SHA-256 hex digest/],
  ]) {
    writeFileSync(path, JSON.stringify(trace))
    assert.throws(() => readOperationTrace(path), message)
  }
})

test('Agent Core Operation Overlay consumes JSONL on the frozen DMA2 direct base', () => {
  const root = mkdtempSync(join(tmpdir(), 'operation-jsonl-agent-'))
  const input = join(root, 'input'), run = join(root, 'run'), base = join(input, 'base')
  mkdirSync(input); mkdirSync(run)
  cpSync('examples/dma2-v2-r2/circuit.json', join(input, 'circuit.json'))
  cpSync('samples/dma2-v2-r2-operation-agent/candidates/001-dma2-v2-r2-claude-base', base, { recursive: true })
  cpSync('examples/dma2-v2-r2/model/aw-w-bindings.json', join(input, 'bindings.json'))

  const tracePath = join(input, 'aw-w.jsonl')
  const modeled = spawnSync(process.execPath, ['examples/dma2-v2-r2/model/run-reference-model.mjs', tracePath], { encoding: 'utf8' })
  assert.equal(modeled.status, 0, modeled.stderr || modeled.stdout)
  const before = readFileSync(join(base, 'sheets', 'base.svg'), 'utf8')
  const registry = createRegistry({ method: 'direct' })
  const context = {
    circuitDir: input, runDir: run, executions: 0,
    current: { id: 'dma2-frozen', dir: base, status: 'RENDERED', method: 'direct' },
  }
  assert.equal(registry.call('validate', {}, context).status, 'OK')
  const result = registry.call('operation_overlay', {
    trace: 'aw-w.jsonl', bindings: 'bindings.json', id: 'jsonl-agent', event_id: 'cycle_0',
  }, context)
  assert.equal(result.status, 'OK', result.reason)
  assert.equal(result.placement_recomputed, false)
  assert.equal(readFileSync(join(base, 'sheets', 'base.svg'), 'utf8'), before)
  const manifest = JSON.parse(readFileSync(join(result.overlay_dir, 'manifest.json'), 'utf8'))
  const ir = JSON.parse(readFileSync(result.operation_ir, 'utf8'))
  const pathColors = operationPathColors(ir.events.flatMap((event) => (event.path_groups ?? []).map((group) => group.id)))
  assert.equal(manifest.provenance.kind, 'reference_model')
  assert.equal(manifest.placement_recomputed, false)
  assert.equal(manifest.geometry_modified, false)
  assert.equal(ir.events.length, readOperationTrace(tracePath).events.length)
  assert.deepEqual(ir.events[0].port_refs, ['aw_arb.o', '@.m_aw'])
  assert.match(readFileSync(join(result.overlay_dir, 'overlay.svg'), 'utf8'), /class="op-port-marker" data-event="cycle_0" data-port="@\.m_aw"/)
  assert.ok(readFileSync(join(result.overlay_dir, 'overlay.png')).length > 0)
  const cycle1 = registry.call('operation_overlay', {
    trace: 'aw-w.jsonl', bindings: 'bindings.json', id: 'jsonl-agent', event_id: 'cycle_1',
  }, context)
  assert.equal(cycle1.status, 'OK', cycle1.reason)
  const cycle0Svg = readFileSync(join(result.overlay_dir, 'overlay.svg'), 'utf8')
  const cycle1Svg = readFileSync(join(cycle1.overlay_dir, 'overlay.svg'), 'utf8')
  assert.ok(cycle0Svg.includes(`stroke="${pathColors.aw}"`))
  assert.ok(cycle1Svg.includes(`stroke="${pathColors.aw}"`))
  assert.ok(cycle1Svg.includes(`stroke="${pathColors.w}"`))
  assert.notEqual(pathColors.aw, pathColors.w)
  assert.equal(readFileSync(join(base, 'sheets', 'base.svg'), 'utf8'), before)
})

test('Agent Core reuses one authored L2C JSONL trace across six frozen-base overlays', () => {
  const root = mkdtempSync(join(tmpdir(), 'operation-jsonl-l2c-agent-'))
  const input = join(root, 'input'), run = join(root, 'run')
  mkdirSync(input); mkdirSync(run)
  for (const file of ['circuit.json', 'bindings.json', 'trace.json', 'trace.jsonl', 'agent-operation-script.json'])
    cpSync(join('samples/l2c-operation-agent', file), join(input, file))
  cpSync('samples/l2c-operation-agent/base-run', join(input, 'base-run'), { recursive: true })
  const trace = readOperationTrace(join(input, 'trace.jsonl'))
  assert.equal(trace.provenance.kind, 'authored')
  assert.equal(trace.events.length, 6)
  assert.deepEqual(trace, JSON.parse(readFileSync(join(input, 'trace.json'), 'utf8')))

  const result = spawnSync(process.execPath, [
    'harness/cli.js', 'agent', input, run, '--method', 'plan', '--model', 'fixture',
    '--script', join(input, 'agent-operation-script.json'), '--max', '1', '--max-calls', '20',
  ], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 })
  assert.notEqual(result.status, null, result.error?.message)
  assert.match(result.stdout, /BLOCKED:/)
  const manifest = JSON.parse(readFileSync(join(run, 'manifest.json'), 'utf8'))
  assert.equal(manifest.verdict, 'BLOCKED')
  const candidate = manifest.candidates[0]
  const overlays = join(candidate.dir, 'operation-overlays')
  const expectedEvents = trace.events.map((event) => event.id).sort()
  const actualDirs = readdirSync(overlays).filter((name) => name.startsWith('l2c-read-refill-')).sort()
  assert.deepEqual(actualDirs.map((name) => name.slice('l2c-read-refill-'.length)), expectedEvents)

  const expectedLayout = '326a60fc03cac8c0106568f0e3575131c79ffad1e45d21ce800c2f77dfc4517f'
  const expectedDiagram = '50fda4342bbdee6aa94c05087e7c67dc7302b8d95001d648c7fc3f581846bfc8'
  let operationHash
  for (const eventId of expectedEvents) {
    const dir = join(overlays, 'l2c-read-refill-' + eventId)
    const overlayManifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
    const review = JSON.parse(readFileSync(join('samples/l2c-operation-agent/agent-run-4/candidates/001-l2c-read-refill-overlay/operation-overlays', 'l2c-read-refill-' + eventId, 'independent-image-review.json'), 'utf8'))
    const pngHash = createHash('sha256').update(readFileSync(join(dir, 'overlay.png'))).digest('hex')
    assert.equal(overlayManifest.base_layout_hash, expectedLayout)
    assert.equal(overlayManifest.base_diagram_hash, expectedDiagram)
    assert.equal(overlayManifest.placement_recomputed, false)
    assert.equal(overlayManifest.geometry_modified, false)
    assert.equal(overlayManifest.routing_recomputed, false)
    operationHash ??= overlayManifest.operation_ir_hash
    assert.equal(overlayManifest.operation_ir_hash, operationHash)
    assert.equal(review.verdict, 'approve')
    assert.equal(pngHash, review.image_sha256)
  }
})
