// L2C sub-hierarchy (docs/32 comb): the way array of leaf RAMs places as one
// row; the set address is one broadcast trunk; the input feeding both sides
// sits level with the array.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { project } from '../harness/model.js'
import { arrayOf } from '../harness/array.js'
import { automatic, makeView } from '../harness/hierarchy.js'

const c = JSON.parse(readFileSync('examples/l2c/circuit.json'))
const top = project(c.modules.find((m) => m.id === 'Arrays'))

test('Arrays: leaf RAMs of one type form an array by connections', () => {
  const a = arrayOf(top)
  assert.deepEqual([...a.members].sort(), ['data0', 'data1', 'tag0', 'tag1'])
  assert.deepEqual([...a.drivers].sort(), ['split', 'steer'])
  assert.deepEqual(a.receivers, ['join'])
})

test('Arrays: automatic placement uses one row, drivers above, receivers below', () => {
  const { l } = makeView(top, automatic(c.revision))
  const n = l.node_rects, cy = (id) => n[id].y + n[id].h / 2
  for (const id of ['data0', 'tag1', 'data1']) assert.equal(cy(id), cy('tag0'))
  assert.ok(cy('steer') < cy('tag0') && cy('split') < cy('tag0'))
  assert.ok(cy('join') > cy('tag0'))
  // The query input reaches both sides: level with the array, left of it.
  assert.ok(Math.abs(cy('boundary_query') - cy('tag0')) < n.tag0.h)
  assert.ok(n.boundary_query.x + n.boundary_query.w < n.tag0.x)
  // Set broadcast: one root route plus junction branches, all straight drops.
  const set = l.routes.filter((r) => r.net_id === 'set')
  assert.equal(set.length, 4)
  assert.equal(set.filter((r) => r.junction).length, 3)
  for (const r of set.filter((r) => r.junction)) assert.equal(r.points.length, 2)
})
