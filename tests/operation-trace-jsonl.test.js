import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, cpSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readOperationTrace } from '../harness/operation-ir.js'
import { createRegistry } from '../harness/agent/tools.js'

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
    JSON.stringify({ record: 'event', id: 'cycle_0', time: 0, kind: 'transfer', instances: ['bank0'], signals: ['bank0_rsp'], ports: ['bank0_rsp_port'], resource_states: [{ instance: 'bank0', values: { fifo_occupancy: 1 }, status: 'ready' }] }),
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
  assert.equal(ir.events[0].port_refs[0], 'mul0.qproduct0')
  assert.equal(ir.events[0].resource_states[0].values.fifo_occupancy, 1)
  assert.equal(JSON.parse(readFileSync(irPath, 'utf8')).events.length, 1)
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
    [JSON.stringify({ record: 'trace', schema_version: '0.0' }) + '\n', /must be an operation-trace\/0.1 header/],
    [JSON.stringify({ record: 'trace', schema_version: 'operation-trace/0.1', id: 'run43', timebase: 'cycle' }) + '\n', /requires provenance/],
  ]) {
    writeFileSync(path, contents)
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

  const modelTrace = JSON.parse(readFileSync('examples/dma2-v2-r2/model/aw-w-trace.json', 'utf8'))
  const tracePath = join(input, 'aw-w.jsonl')
  const records = [
    { record: 'trace', schema_version: 'operation-trace/0.1', id: modelTrace.id, timebase: modelTrace.timebase, provenance: modelTrace.provenance },
    ...modelTrace.events.map((event) => ({ record: 'event', ...event })),
  ]
  writeFileSync(tracePath, records.map((record) => JSON.stringify(record)).join('\n') + '\n')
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
  assert.equal(manifest.provenance.kind, 'reference_model')
  assert.equal(manifest.placement_recomputed, false)
  assert.equal(manifest.geometry_modified, false)
  assert.equal(ir.events.length, modelTrace.events.length)
  assert.ok(readFileSync(join(result.overlay_dir, 'overlay.png')).length > 0)
})
