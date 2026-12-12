import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspect, performance } from '../harness/model.js'
import { layout, pen } from '../harness/layout.js'
import { generate, verify } from '../harness/run.js'

const read = (name) => JSON.parse(readFileSync(name))
const sample = () => [
  read('examples/cache/circuit.json'),
  read('examples/cache/placement.json'),
]
test('T01 SC-001 rejects invalid IR', () => {
  for (const [change, error] of [
    [(m) => m.instances.push(m.instances[0]), /duplicate/],
    [(m) => (m.nets[0].source.port_id = 'missing'), /missing/],
    [(m) => (m.nets[0].physical_width_bits = 64), /width/],
    [(m) => (m.nets[0].payload_width_bits = '40'), /integer/],
    [(m) => (m.instances[0].ports[0].direction = 'in'), /direction/],
    [
      (m) =>
        Object.assign(m.instances[0], { type: 'module', module_ref: m.id }),
      /cycle/,
    ],
    [(m) => m.nets.pop(), /unconnected/],
    [(m) => m.groups[0].member_ids.push('out'), /group member/],
  ]) {
    const [c, p] = sample()
    change(c.modules[0])
    assert.throws(() => inspect(c, p), error)
  }
})
test('T02 T04 RT-003 LAY-003', () => {
  assert.deepEqual(
    [1, 8, 32, 64, 128, 512].map(pen),
    [1, 1.25, 1.5, 1.8, 1.8, 2.5], // 2026-12-13 widths (docs/01 §4)
  )
  const [c, p] = sample()
  const top = inspect(c, p)
  p.centers.req = p.centers.idx
  assert.throws(() => layout(top, p), /node overlap/)
  p.centers.req = [0, 0]
  p.via.allocate = [
    [0, -122],
    [315, -122],
    [315, 120],
  ]
  assert.throws(() => layout(top, p), /wire collision/)
})
test('T07 BW-001 independent channel', () => {
  const m = performance({
    payload_width_bits: 512,
    clock_frequency_mhz: 1500,
    transfers_per_cycle: 1,
    parallel_channels: 1,
    efficiency: 0.8,
    required_GBps: 80,
  })
  assert.equal(m.peak_GBps, 96)
  assert.ok(Math.abs(m.effective_GBps - 76.8) < 1e-8)
  assert.equal(m.shortage, true)
  assert.equal(performance({}).peak_GBps, null)
})
test('T06 T09 G06 OP-006 QA-004', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'diagram-')), 'review')
  // The cache fixture forces two long detours with manual via points
  // (requested, allocate). LAY-002 reports them; artifacts are still written.
  assert.equal(generate('examples/cache', dir), 'FAIL')
  const report = read(join(dir, 'validation.json'))
  assert.equal(report.status, 'FAIL')
  assert.ok(report.unresolved.includes('LAY-002'))
  assert.ok(report.unresolved.includes('G08'))
  const base = readFileSync(join(dir, 'diagram.svg'), 'utf8')
  const group = base.slice(base.indexOf('<g id="base">'), -6)
  assert.ok(!base.includes('net-hit') && !base.includes('id="operation"'))
  for (const id of ['Read', 'Write', 'Retry'])
    assert.ok(
      readFileSync(join(dir, 'overlays/op-' + id + '.svg'), 'utf8').includes(
        group,
      ),
    )
  assert.throws(() => generate('examples/cache', dir), /exists/)
  writeFileSync(join(dir, 'layout.json'), '{}')
  assert.throws(() => verify(dir), /stale artifact/)
})
