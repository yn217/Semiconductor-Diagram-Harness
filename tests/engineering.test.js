import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyze, bandwidth } from '../harness/performance.js'
import { pipeline } from '../harness/physical.js'
import { build } from '../harness/run.js'
import { inspect } from '../harness/model.js'
const read = (name) =>
  JSON.parse(readFileSync('examples/memory/' + name + '.json'))
const fixture = () => [read('circuit'), read('analysis')]
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
test('T07 BW-001/002/003: payload, simultaneous demand, exclusive access and unknowns', () => {
  const [c, a] = fixture(),
    nets = c.modules[0].nets
  const host = bandwidth(nets[3])
  assert.equal(host.physical_bits, 576)
  assert.equal(host.peak_GBps, 96)
  close(host.effective_GBps, 76.8)
  close(host.latency_ns, 4 / 3)
  const r = analyze(c, a)
  assert.equal(r.warnings.length, 1)
  close(r.warnings[0].deficit_GBps, 19.2)
  assert.equal(r.merges[1].shortage, false)
  close(r.merges[1].margin_GBps, 28.8)
  a.merges[0].concurrency = 'unknown'
  assert.equal(analyze(c, a).merges[0].shortage, null)
  delete nets[0].required_GBps
  assert.equal(analyze(c, a).merges[1].required_GBps, null)
  delete nets[2].efficiency
  assert.equal(bandwidth(nets[2]).effective_GBps, null)
  a.merges[0].inputs = ['read0', 'hostData']
  assert.throws(() => analyze(c, a), /merge input/)
})
test('T07 BW-004: explicitly named round trip excludes processing latency', () => {
  const [c, a] = fixture()
  delete a.physical
  const net = c.modules[0].nets[0]
  const port = { id: 'reply', kind: 'data', width_bits: 576 }
  for (const node of c.modules[0].instances.filter((n) =>
    ['mux', 'bank0'].includes(n.id),
  ))
    node.ports.push({ ...port, direction: node.id === 'mux' ? 'out' : 'in' })
  c.modules[0].nets.push({
    ...net,
    id: 'returnPath',
    source: { instance_id: 'mux', port_id: 'reply' },
    sinks: [{ instance_id: 'bank0', port_id: 'reply' }],
    latency_cycles: 3,
  })
  inspect(c, read('placement'))
  a.round_trips = [{ id: 'rr', request: 'read0', response: 'returnPath' }]
  assert.equal(analyze(c, a).round_trips[0].declared_transfer_ns, 2)
  a.round_trips[0].response = 'read1'
  assert.throws(() => analyze(c, a), /round trip endpoints/)
})
test('T08 PHY-005 PL-006: 5 mm at 2 GHz, 1 mm and mirrored detour; circuit remains immutable', () => {
  const [c, a] = fixture(),
    snapshot = structuredClone(c)
  const r = analyze(c, a)
  const [central, local, mirror] = r.physical.layouts.map((p) => p.paths[0])
  assert.equal(central.route_mm, 5)
  assert.deepEqual(central.timing, {
    delay_ps: 900,
    period_ps: 500,
    budget_ps: 320,
    stages: 3,
    intermediate_ff: 2,
    transfer_ns: 1.5,
  })
  assert.equal(central.locations.length, 2)
  close(central.locations[0][0], 1.5 + 5 / 3)
  assert.equal(central.ff_bits, 1152)
  assert.equal(central.ff_area_um2, null)
  assert.equal(local.timing.stages, 1)
  assert.equal(mirror.manhattan_mm, 2)
  assert.equal(mirror.route_mm, 5)
  assert.equal(mirror.timing.stages, 3)
  assert.deepEqual(c, snapshot)
  a.physical.technology.wire_ps_per_mm = 100
  const updated = analyze(c, a)
  assert.equal(updated.physical.layouts[0].paths[0].timing.stages, 2)
  assert.notEqual(updated.analysis_hash, r.analysis_hash)
  assert.equal(pipeline(5, null, a.physical.technology).stages, null)
  a.physical.macros[0].clock_domain = 'other'
  assert.equal(analyze(c, a).physical.layouts[0].paths[0].timing.stages, null)
})
test('T08 PL-002/007: reject invalid budget, missing provenance, bad orientation, pin, halo and die', () => {
  for (const [change, expected] of [
    [(p) => (p.technology.overhead_ps = 500), /timing budget/],
    [(p) => delete p.technology.unknown_reason, /PVT/],
    [(p) => (p.layouts[0].locations.bank0.orientation = 'R90'), /orientation/],
    [(p) => (p.macros[0].pins.out_read0 = [0.5, 0.5]), /pin not on edge/],
    [(p) => (p.layouts[0].locations.bank0.x = -1), /outside die/],
    [(p) => (p.layouts[0].locations.bank0.x = 5.45), /halo/],
    [
      (p) => (p.layouts[0].locations.host = { x: 2, y: 3, orientation: 'R0' }),
      /fixed macro/,
    ],
    [
      (p) => (p.layouts[2].via['read0/mux.in_read0'] = []),
      /illegal physical path/,
    ],
    [(p) => (p.layouts[1].id = 'central'), /duplicate physical/],
  ]) {
    const [c, a] = fixture()
    change(a.physical)
    assert.throws(() => analyze(c, a), expected)
  }
})
test('T08 PHY-003: um inputs agree with mm and preserve the placement scale', () => {
  const [c, a] = fixture(),
    p = a.physical
  function scale(o) {
    if (Array.isArray(o)) {
      return o.map((v) => (typeof v === 'number' ? 1000 * v : scale(v)))
    }
    if (o && typeof o === 'object')
      for (const k in o)
        o[k] = ['x', 'y', 'w', 'h', 'halo'].includes(k)
          ? 1000 * o[k]
          : scale(o[k])
    return o
  }
  scale(p)
  p.units = 'um'
  const plans = analyze(c, a).physical.layouts
  assert.deepEqual(
    plans.map((l) => l.paths[0].route_mm),
    [5, 1, 5],
  )
  assert.equal(plans[0].die_area_mm2, 72)
})
test('T07/T08: report and logical diagram are separate, warnings do not imply validation failure', () => {
  const files = build('examples/memory')
  const validation = JSON.parse(files['validation.json'])
  assert.equal(validation.status, 'BLOCKED')
  assert.equal(validation.metrics.design_warnings[0].kind, 'merge')
  assert.equal(
    JSON.parse(files['performance.json']).physical.technology.pvt,
    null,
  )
  assert.ok(files['performance.html'].includes('19.2'))
  assert.ok(!files['diagram.svg'].includes('proposed FF'))
  assert.equal(
    Object.keys(files).filter((k) => k.startsWith('physical/')).length,
    3,
  )
})
