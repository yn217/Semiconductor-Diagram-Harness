import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect, visible } from '../harness/model.js'
import { choose } from '../harness/auto.js'
import { overlaps, strip, segments } from '../harness/geometry.js'

function sample(id) {
  const c = JSON.parse(readFileSync('examples/' + id + '/circuit.json'))
  const plan = {
    schema_version: '0.1',
    auto: true,
    id: 'auto',
    circuit_revision: c.revision,
    centers: {},
    via: {},
  }
  return { top: inspect(c, plan), plan }
}
test('T03 CMP-007 LAY-007: preserve partial lock and endpoints', () => {
  const { top, plan } = sample('mac')
  plan.centers.mul0 = [500, 130]
  const attempts = []
  const l = choose(top, plan, attempts)
  const r = l.node_rects.mul0
  assert.deepEqual([r.x + r.w / 2, r.y + r.h / 2], [500, 130])
  assert.equal(attempts.filter((a) => a.selected && a.pareto).length, 1)
  assert.equal(Object.keys(l.node_rects).length, 8)
  assert.deepEqual(
    l.routes.map((r) => r.net_id).sort(),
    top.nets
      .filter(visible)
      .map((n) => n.id)
      .sort(),
  )
  assert.deepEqual(choose(top, plan, []), l)
  plan.centers.mul1 = [500, 130]
  assert.throws(() => choose(top, plan, []), /node overlap/)
})
test('T04 RT-001: detour around a fixed obstacle and reject an impossible locked straight line', () => {
  const { top, plan } = sample('mac')
  top.groups = []
  top.instances = top.instances.filter((n) =>
    ['ram0', 'ff0', 'mul0'].includes(n.id),
  )
  top.nets = top.nets.filter((n) => n.id === 'pair0')
  plan.centers = { ram0: [0, 0], ff0: [320, 0], mul0: [160, 0] }
  const l = choose(top, plan, [])
  const path = l.routes[0].points
  assert.equal(path.length, 4)
  for (const pair of segments(path))
    assert.ok(!overlaps(strip(pair, 2), l.node_rects.mul0))
  plan.via.pair0 = []
  assert.throws(() => choose(top, plan, []), /wire collision/)
})
test('T03 LAY-001: orthogonal four-arm hub without bends', () => {
  const { top, plan } = sample('noc')
  const attempts = []
  const l = choose(top, plan, attempts)
  assert.equal(l.routes.length, 8)
  assert.ok(l.routes.every((r) => r.points.length === 2))
  assert.equal(attempts.find((a) => a.selected).variant, 'radial')
})
