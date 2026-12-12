import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect, key } from '../harness/model.js'
import { layout } from '../harness/layout.js'
import { choose } from '../harness/auto.js'
import { verifyRoutes } from '../harness/connectivity.js'
import { render } from '../harness/render.js'
import { reserveAll } from '../harness/arrows.js'

function sample(name = 'broadcast') {
  const read = (file) =>
    JSON.parse(readFileSync('examples/' + name + '/' + file + '.json'))
  const c = read('circuit'),
    p = read('placement')
  return { c, p, top: inspect(c, p) }
}
test('T04 RT-002 RT-008: four sinks, three junctions, one source', () => {
  const { top, p } = sample()
  const l = layout(top, p)
  const paths = l.routes.filter((r) => r.net_id === 'weight')
  const arrows = reserveAll(l)
  assert.ok(arrows.get(paths[0]).trunk)
  for (const path of paths) {
    const { start, end } = arrows.get(path)
    assert.equal(start[0], end[0])
    assert.ok(end[1] > start[1])
    assert.ok(Math.abs(end[0] - path.points.at(-1)[0]) <= 12)
  }
  assert.deepEqual(
    paths.map((r) => key(r.sink)).sort(),
    [0, 1, 2, 3].map((i) => 'mul' + i + '.in_weight'),
  )
  assert.deepEqual(
    paths.slice(1).map((r) => r.junction),
    [
      [145, 0],
      [320, 0],
      [495, 0],
    ],
  )
  const svg = render(top, l).base
  assert.equal(svg.match(/data-junction="weight"/g).length, 3)
  assert.equal(Object.keys(l.port_positions).length, 21)
  assert.equal(l.routes.length, 12)
})
test('T04 G03: reject moved dot, dangling branch, reused sink and wrong width', () => {
  const { top, c, p } = sample()
  const l = layout(top, p)
  for (const edit of [
    (r) => r.splice(1, 1),
    (r) => (r[1].junction = [17, 41]),
    (r) => (r[1].points[0] = [17, 0]),
    (r) => (r[1].sink = r[2].sink),
    (r) => r[2].points.at(-1)[1]--,
  ]) {
    const copy = structuredClone(l)
    edit(copy.routes)
    assert.throws(() => verifyRoutes(top, copy))
  }
  const m = top.instances.find((n) => n.id === 'mul2')
  m.ports.find((p) => p.id === 'in_weight').width_bits = 8
  assert.throws(() => inspect(c, p), /width/)
})
test('T04 T03: auto broadcast candidate keeps all destinations', () => {
  const { top, p } = sample()
  const attempts = []
  const l = choose(top, { ...p, centers: {}, via: {}, auto: true }, attempts)
  const selected = attempts.find((a) => a.selected)
  assert.equal(selected.crossings, 0)
  assert.equal(l.routes.filter((r) => r.junction).length, 3)
})
test('T02 RT-001: multiple pinned inputs, reject accidental short and unknown pin', () => {
  const { top, c, p } = sample('reduction')
  const l = choose(top, p, [])
  const a = l.port_positions['total.in_pair0'],
    b = l.port_positions['total.in_pair1']
  assert.equal(a[0], l.node_rects.total.x)
  assert.equal(b[0], a[0])
  assert.equal(b[1] - a[1], 20)
  p.pins['total.in_pair1'].offset = -10
  assert.throws(() => choose(top, p, []))
  p.pins['ghost.input'] = { side: 'bottom', offset: 0 }
  assert.throws(() => inspect(c, p), /unknown or hidden pin/)
})
