// Repeated-structure consistency (docs/31-lane-consistency.md, review §5).
// The same block order is not enough: each compared attribute is perturbed in
// one lane and must lower the score and be named in the mismatch list.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from '../harness/model.js'
import { automatic } from '../harness/hierarchy.js'
import { recognize } from '../harness/structure.js'
import { laneConsistency } from '../harness/lanes.js'

const c = JSON.parse(readFileSync('examples/detail/circuit.json'))
const top = inspect(c, automatic(c.revision))
const structure = recognize(top)
const committed = JSON.parse(readFileSync('samples/placement/detail-auto.layout.json'))

// Baseline: the committed automatic layout with lane 3's coefficient label
// moved to the same lane-relative place as the other lanes (the one
// difference the metric finds in it, see the §5 finding test below).
function baseline() {
  const l = structuredClone(committed)
  const lab = (lane) => l.routes.find((r) => r.net_id === 'weight' && r.sink?.instance_id === 'mul' + lane).label
  const dy = l.group_rects.lane3.y - l.group_rects.lane2.y
  Object.assign(lab(3), { ...lab(2), y: lab(2).y + dy })
  return l
}
const measure = (l) => laneConsistency(top, l, structure)[0]
const route = (l, net, sink) => l.routes.find((r) => r.net_id === net && (!sink || r.sink?.instance_id + '.' + r.sink?.port_id === sink))

function expectOnly(l, attrs) {
  const m = measure(l)
  assert.equal(m.consistency, 0.75, JSON.stringify(m.mismatches))
  assert.deepEqual([...new Set(m.mismatches.map((x) => x.lane))], ['lane2'])
  assert.deepEqual([...new Set(m.mismatches.map((x) => x.attribute))].sort(), attrs.sort())
}

test('LC-001 lane consistency: identical lanes score 1.0, also after translating the whole drawing', () => {
  const l = baseline()
  const m = measure(l)
  assert.equal(m.consistency, 1, JSON.stringify(m.mismatches))
  assert.equal(m.structural.length, 0)
  // The last lane ends the broadcast trunk: listed, not scored.
  assert.deepEqual(m.allowed.map((x) => [x.lane, x.reason]), [['lane3', 'trunk_end']])
  const t = structuredClone(l)
  const mv = (p) => [p[0] + 37, p[1] - 11]
  for (const r of [...Object.values(t.node_rects), ...Object.values(t.group_rects), ...Object.values(t.heading_rects)]) {
    r.x += 37
    r.y -= 11
  }
  for (const k of Object.keys(t.port_positions)) t.port_positions[k] = mv(t.port_positions[k])
  for (const r of t.routes) {
    r.points = r.points.map(mv)
    if (r.junction) r.junction = mv(r.junction)
    if (r.label) Object.assign(r.label, { x: r.label.x + 37, y: r.label.y - 11 })
  }
  assert.equal(measure(t).consistency, 1)
})

test('LC-001 lane consistency rejects: a moved bend is a route_path and route_bends mismatch', () => {
  const l = baseline()
  const r = route(l, 'b2')
  r.points[1][0] += 4
  r.points[2][0] += 4
  expectOnly(l, ['route_path', 'route_bends'])
})

test('LC-001 lane consistency rejects: a different feedback shape is a feedback_shape mismatch', () => {
  const l = baseline()
  const r = route(l, 'total2', 'sum2.prev')
  r.points[2][1] += 6
  r.points[3][1] += 6
  expectOnly(l, ['route_path', 'route_bends', 'feedback_shape'])
})

test('LC-001 lane consistency rejects: a shifted bus label is a label_position mismatch', () => {
  const l = baseline()
  route(l, 'product2').label.x += 3
  expectOnly(l, ['label_position'])
})

test('LC-001 lane consistency rejects: a port on another side is a port_side mismatch', () => {
  const l = baseline()
  // mul2.w moved from the left edge to the top edge of MUL 2.
  const r = l.node_rects.mul2
  l.port_positions['mul2.w'] = [r.x + 10, r.y]
  const m = measure(l)
  assert.ok(m.consistency < 1)
  assert.ok(m.mismatches.some((x) => x.lane === 'lane2' && x.attribute === 'port_side'))
  assert.ok(m.mismatches.some((x) => x.lane === 'lane2' && x.attribute === 'port_order'))
})

test('LC-001 lane consistency rejects: swapped port order is a port_order mismatch', () => {
  const l = baseline()
  const [a, b] = [l.port_positions['sel2.a'], l.port_positions['sel2.b']]
  l.port_positions['sel2.a'] = b
  l.port_positions['sel2.b'] = a
  const m = measure(l)
  assert.equal(m.consistency, 0.75)
  assert.ok(m.mismatches.some((x) => x.lane === 'lane2' && x.attribute === 'port_order' && x.element === 'm2.left'))
})

test('LC-001 lane consistency rejects: a resized symbol is a node_size mismatch', () => {
  const l = baseline()
  l.node_rects.prod2.h += 4
  expectOnly(l, ['node_size'])
})

test('LC-001 lane consistency rejects: a resized frame is a frame_size mismatch', () => {
  const l = baseline()
  l.group_rects.lane2.h += 4
  expectOnly(l, ['frame_size'])
})

test('LC-001 lane consistency rejects: a changed boundary stub is a boundary_route mismatch', () => {
  const l = baseline()
  // Coefficient branch into MUL 2 gets a jog inside the lane frame.
  const r = route(l, 'weight', 'mul2.w')
  const [[x0, y0], [x1, y1]] = r.points
  r.points = [[x0, y0 - 4], [x1 - 12, y0 - 4], [x1 - 12, y1], [x1, y1]]
  r.junction = [x0, y0 - 4]
  expectOnly(l, ['boundary_route'])
})

test('LC-001 lane consistency: wiring outside the lane frame is not part of the lane', () => {
  const l = baseline()
  // Acc 2 -> reduction ADD: the bend outside the frame moves.
  const r = route(l, 'total2', 'pair1.a')
  r.points[1][0] += 3
  r.points[2][0] += 3
  assert.equal(measure(l).consistency, 1)
})

test('LC-001 lane consistency rejects: a missing intra-lane net is a structural mismatch', () => {
  const t = structuredClone(top)
  t.nets = t.nets.filter((n) => n.id !== 'product2')
  const l = baseline()
  l.routes = l.routes.filter((r) => r.net_id !== 'product2')
  const m = laneConsistency(t, l, structure)[0]
  assert.ok(m.consistency < 1)
  assert.deepEqual(m.structural.map((x) => x.missing), [['lane2']])
})

test('LC-001 lane consistency: committed Vector MAC auto layout, §5 finding (lane 3 coefficient label)', () => {
  const m = measure(committed)
  // Earlier definition reported 1.0. Lane 3's 16-bit coefficient label sits
  // on the shared trunk outside its frame; every other attribute matches.
  assert.equal(m.consistency, 0.75)
  assert.deepEqual(m.mismatches.map((x) => [x.lane, x.attribute]), [['lane3', 'label_position']])
})
