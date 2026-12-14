import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readOperationTrace } from '../harness/operation-ir.js'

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
    [JSON.stringify({ record: 'trace', schema_version: '0.0' }) + '\n', /must be an operation-trace\/0.1 header/],
    [JSON.stringify({ record: 'trace', schema_version: 'operation-trace/0.1', id: 'run43', timebase: 'cycle' }) + '\n', /requires provenance/],
  ]) {
    writeFileSync(path, contents)
    assert.throws(() => readOperationTrace(path), message)
  }
})
