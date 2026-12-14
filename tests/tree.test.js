// docs/32 reduction tree template: an in-tree with 2+ multi-input nodes is
// laid out by depth, inner nodes at the mean height of their inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from '../harness/model.js'
import { automatic } from '../harness/hierarchy.js'
import { treePlan } from '../harness/tree.js'
import { layout } from '../harness/layout.js'
import { evaluate } from '../harness/quality.js'

const load = (ex) => {
  const c = JSON.parse(readFileSync(`examples/${ex}/circuit.json`))
  const p = automatic(c.revision)
  return { top: inspect(c, p), p }
}

test('tree: the adder tree places symmetrically and legally', () => {
  const { top, p } = load('reduction')
  const plan = treePlan(top, p)
  const c = plan.centers
  // Leaves in one column, inner nodes to the right of their inputs.
  for (const id of ['src1', 'src2', 'src3']) assert.equal(c[id][0], c.src0[0])
  assert.ok(c.add0[0] > c.src0[0] && c.total[0] > c.add0[0] && c.reg[0] > c.total[0])
  // Each inner node at the mean height of its inputs; the root level with the sum.
  assert.equal(c.add0[1], Math.round((c.src0[1] + c.src1[1]) / 2))
  assert.equal(c.total[1], Math.round((c.add0[1] + c.add1[1]) / 2))
  const r = evaluate(top, layout(top, plan))
  assert.equal(r.hard.legal, true, JSON.stringify(r.hard.violations))
  assert.equal(r.metrics.crossings, 0)
  assert.equal(r.metrics.detours, 0)
})

test('tree: not a tree (fanout or no reducers) gives no plan', () => {
  for (const ex of ['l2c', 'noc']) {
    const { top, p } = load(ex)
    assert.equal(treePlan(top, p), null)
  }
})
