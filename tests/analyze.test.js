// Wiring analysis (harness/analyze.js): facts for a Designer before placing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { analyzeModule, analyze } from '../harness/analyze.js'
import { createRegistry } from '../harness/agent/tools.js'

const port = (id, direction, width = 8, kind = 'data') => ({ id, direction, kind, width_bits: width })
const inst = (id, type, ports, extra = {}) => ({ id, type, label: id, ports, ...extra })
const net = (id, s, d, w = 8, kind = 'data') => {
  const ep = (x) => (x.includes('.') ? { instance_id: x.split('.')[0], port_id: x.split('.')[1] } : { instance_id: null, port_id: x })
  return { id, kind, payload_width_bits: w, physical_width_bits: w, source: ep(s), sinks: (Array.isArray(d) ? d : [d]).map(ep) }
}
const circuit = (instances, nets, ports = []) => ({ revision: 'r', top_module_id: 'T', modules: [{ id: 'T', ports, instances, nets, groups: [] }] })
const run = (c, plan) => analyzeModule(c, c.modules[0], plan)

test('real circuit: every net accounted for exactly once across connections and fanout', () => {
  const c = JSON.parse(readFileSync('examples/l2c-v2-r4/circuit.json'))
  for (const m of c.modules.filter((x) => !x.black_box)) {
    const a = analyzeModule(c, m)
    const seen = [...a.connections.flatMap((x) => [...x.a_to_b.nets, ...x.b_to_a.nets]), ...a.fanout_nets.map((f) => f.net)]
    assert.equal(seen.length, m.nets.length, m.id)
    assert.deepEqual([...seen].sort(), m.nets.map((n) => n.id).sort(), m.id)
  }
})

test('l2c-v2-r4: banks repeat with the net per index k', () => {
  const c = JSON.parse(readFileSync('examples/l2c-v2-r4/circuit.json'))
  const a = analyzeModule(c, c.modules.find((m) => m.id === 'L2C2'))
  const s = a.repetition.find((r) => r.module === 'Bank2')
  assert.deepEqual(s.members, ['b0', 'b1', 'b2', 'b3'])
  assert.equal(s.status, 'REGULAR')
  assert.deepEqual(s.ports.req.nets, ['t_b0req', 't_b1req', 't_b2req', 't_b3req'])
  assert.deepEqual(s.ports.rd_gnt.nets, ['t_b0rdg', 't_b1rdg', 't_b2rdg', 't_b3rdg'])
  assert.deepEqual(s.nets_per_index[2].filter((n) => n.startsWith('t_b2')).length, s.nets_per_index[2].length)
  const q = a.repetition.find((r) => r.members.join() === 'rq0,rq1')
  assert.ok(q)
})

test('misleading names: structure, not names, decides repetition and index', () => {
  const lane = (id) => inst(id, 'compute', [port('i', 'in'), port('o', 'out')])
  const other = (id) => inst(id, 'memory', [port('i', 'in'), port('o', 'out')])
  const src = inst('src', 'compute', [port('a', 'out'), port('b', 'out'), port('c', 'out')])
  const snk = inst('snk', 'compute', [port('a', 'in'), port('b', 'in'), port('c', 'in')])
  // declared order foo, bar, lane_1 ; "x_0" and "x_1" differ in type, so they are NOT a repeated set
  const c = circuit(
    [src, snk, lane('foo'), lane('bar'), lane('lane_1'), lane('lane_0'), other('x_0'), lane('x_1')],
    [net('n1', 'src.a', 'foo.i'), net('n2', 'src.b', 'bar.i'), net('n3', 'src.c', 'lane_1.i'), net('n4', 'foo.o', 'snk.a'), net('n5', 'bar.o', 'snk.b'), net('n6', 'lane_1.o', 'snk.c'),
      net('m1', 'lane_0.o', 'x_0.i'), net('m2', 'x_0.o', 'x_1.i'), net('m3', 'x_1.o', 'lane_0.i')],
  )
  const a = run(c)
  const s = a.repetition.find((r) => r.members.includes('foo'))
  assert.deepEqual(s.members, ['foo', 'bar', 'lane_1'])
  assert.deepEqual(s.ports.i.nets, ['n1', 'n2', 'n3'])
  assert.deepEqual(s.ports.o.nets, ['n4', 'n5', 'n6'])
  assert.deepEqual(s.nets_per_index[2].sort(), ['n3', 'n6'])
  assert.ok(!a.repetition.some((r) => r.members.includes('x_0')))
  assert.ok(a.repetition_irregular.some((r) => r.members.includes('lane_0') && r.members.includes('foo')), 'same-type neighbours that differ are reported, not merged')
})

test('ambiguous index order is reported, not guessed', () => {
  const lane = (id) => inst(id, 'compute', [port('o', 'out'), port('p', 'out')])
  const mux = inst('mux', 'switch', [port('in0', 'in'), port('in1', 'in'), port('jn0', 'in'), port('jn1', 'in')])
  // port o: lane0->in0, lane1->in1 ; port p: lane0->jn1, lane1->jn0 (crossed)
  const c = circuit([lane('l0'), lane('l1'), mux], [net('a0', 'l0.o', 'mux.in0'), net('a1', 'l1.o', 'mux.in1'), net('b0', 'l0.p', 'mux.jn1'), net('b1', 'l1.p', 'mux.jn0')])
  const s = run(c).repetition[0]
  assert.equal(s.status, 'AMBIGUOUS')
  assert.ok(s.ambiguity.some((t) => t.includes('differently')), s.ambiguity.join())
})

test('opposite-direction grant stays in the interface with its direction; fan-out is listed separately', () => {
  const c = circuit(
    [inst('A', 'compute', [port('req', 'out', 32), port('v', 'out', 1, 'control'), port('gnt', 'in', 1, 'control'), port('side', 'out', 32)]),
      inst('B', 'compute', [port('req', 'in', 32), port('v', 'in', 1, 'control'), port('gnt', 'out', 1, 'control'), port('side', 'in', 32)]),
      inst('C', 'compute', [port('side', 'in', 32)])],
    [net('req', 'A.req', 'B.req', 32), net('v', 'A.v', 'B.v', 1, 'control'), net('gnt', 'B.gnt', 'A.gnt', 1, 'control'), net('side', 'A.side', ['B.side', 'C.side'], 32)],
  )
  const a = run(c)
  assert.equal(a.interface_candidates.length, 1)
  const f = a.interface_candidates[0]
  const by = Object.fromEntries(f.members.map((m) => [m.net, m]))
  assert.equal(by.req.role, 'payload')
  assert.equal(by.v.role, 'companion_same_direction')
  assert.equal(by.gnt.role, 'companion_opposite_direction')
  assert.equal(by.gnt.direction, 'B>A')
  assert.equal(by.req.direction, 'A>B')
  assert.ok(!by.side)
  assert.deepEqual(a.fanout_nets.map((x) => x.net), ['side'])
  assert.deepEqual(f.related_fanout_nets, ['side'])
  assert.equal(a.demand.as_interfaces.units, 2)
  assert.equal(a.demand.individual.nets, 4)
})

test('cuts: crossing nets versus free lanes on a hand-checked plan', () => {
  const p = (...xs) => xs
  const box = (id, ins, outs) => inst(id, 'compute', [...ins.map((i) => port(i, 'in')), ...outs.map((o) => port(o, 'out'))])
  const c = circuit(
    [box('A', [], ['o1', 'o2', 'o3', 'o4']), box('B', ['i1', 'i2', 'i3'], ['o']), box('C', ['i', 'j'], [])],
    [net('ab1', 'A.o1', 'B.i1'), net('ab2', 'A.o2', 'B.i2'), net('ab3', 'A.o3', 'B.i3'), net('ac', 'A.o4', 'C.i'), net('bc', 'B.o', 'C.j')],
  )
  const plan = { schema: 'layout-plan/0.1', circuit_revision: 'r', module: 'T', candidate_id: 'p', blocks: { A: { x: 100, y: 100 }, B: { x: 500, y: 100 }, C: { x: 900, y: 100 } } }
  const a = run(c, plan)
  const cuts = a.demand.cuts
  assert.ok(cuts)
  const v = cuts.list.filter((x) => x.kind === 'vertical_cut').sort((x, y) => x.at - y.at)
  assert.equal(v.length, 2)
  // cut A|B: ab1 ab2 ab3 ac cross ; cut B|C: ac bc cross
  assert.equal(v[0].crossing_nets_drawn, 4)
  assert.equal(v[1].crossing_nets_drawn, 2)
  const b = cuts.boxes
  assert.equal(v[0].free_gap_px, b.B.x - (b.A.x + b.A.w))
  assert.equal(v[0].free_lanes, Math.floor(v[0].free_gap_px / 8))
  assert.equal(v[0].overflow_if_drawn_individually, 4 > v[0].free_lanes)
  assert.ok(cuts.list.every((x) => x.kind !== 'horizontal_cut'), 'all boxes share one row: no horizontal channel')
  // a narrower plan makes the first cut congested
  const tight = { ...plan, blocks: { A: { x: 100, y: 100 }, B: { x: 100 + b.A.w / 2 + b.B.w / 2 + 16, y: 100 }, C: { x: 900, y: 100 } } }
  const t = run(c, tight).demand.cuts.list.filter((x) => x.kind === 'vertical_cut').sort((x, y) => x.at - y.at)[0]
  assert.equal(t.free_lanes, 2)
  assert.equal(t.overflow_if_drawn_individually, true)
})

test('analyze command writes analysis.json and analysis.md; the registry tool returns compact output', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'an-')), 'o')
  const r = analyze('examples/l2c-v2-r4', out)
  assert.ok(existsSync(join(out, 'analysis.json')) && existsSync(join(out, 'analysis.md')))
  assert.ok(r.modules.L2C2.top)
  const reg = createRegistry()
  const res = reg.call('analyze', {}, { circuitDir: 'examples/l2c-v2-r4', runDir: join(out, 'run') })
  assert.equal(res.status, 'OK')
  assert.equal(res.module, 'L2C2')
  assert.ok(JSON.stringify(res).length < 60000)
  assert.equal(reg.call('analyze', { module: 'nope' }, { circuitDir: 'examples/l2c-v2-r4', runDir: out }).status, 'REFUSED')
})
