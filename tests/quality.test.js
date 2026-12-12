import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect, hash } from '../harness/model.js'
import { automatic, makeView } from '../harness/hierarchy.js'
import { evaluate, acceptGeometry } from '../harness/quality.js'
import { build } from '../harness/run.js'

function sample(id, manual = false) {
  const read = (f) =>
    JSON.parse(readFileSync('examples/' + id + '/' + f + '.json'))
  const circuit = read('circuit')
  const plan = manual ? read('placement') : automatic(circuit.revision)
  const top = inspect(circuit, plan)
  return { top, plan, ...makeView(top, plan) }
}
test('T03 CMP-007 T10: dense candidate with identical topology and four parallel arrows', () => {
  const files = build('examples/vector')
  const q = JSON.parse(files['quality.json']).definitions[0]
  // v0.10: the structure-aware optimisation loop replaced uniform rescaling
  // for this sample. The selected plan must beat every legacy candidate on
  // the placement objective with the same topology (CMP-007).
  assert.equal(q.layout_hash, hash(files['layout.json']))
  const selected = q.attempts.find((a) => a.selected)
  assert.equal(selected.variant, 'structured')
  const legacy = q.attempts.filter((a) => a.variant !== 'structured' && a.objective != null)
  assert.ok(legacy.length >= 4)
  assert.ok(legacy.every((a) => a.objective > selected.objective))
  assert.ok(q.attempts.filter((a) => a.variant === 'structured' && a.params).length >= 10)
  assert.equal(q.after.missingArrows, 0)
  assert.equal(q.after.crossings, 0)
  assert.equal(q.after.bends, 0)
  assert.equal(q.after.closeGroups, 0)
  assert.equal(q.nodes.length, 20)
  assert.equal(q.groups.length, 4)
  assert.equal(
    files['overlays/op-Compute.svg'].match(/class="op-arrow"[^>]*opacity="0\.82"/g).length,
    16,
  )
  assert.equal(JSON.parse(files['validation.json']).score, null)
  assert.match(files['quality.html'], /調整前/)
})
test('T03 LAY-003: reject clip, wire label collision, arrow cap and dropped resource', () => {
  const { top, l } = sample('mac')
  for (const [change, pattern] of [
    [(copy) => (copy.node_rects.ram0.w = 12), /文字のはみ出し/],
    [
      (copy) => Object.assign(copy.routes[0].label, copy.node_rects.reg),
      /文字と図形/,
    ],
    [
      (copy) =>
        (copy.routes[0].points[0] = [
          copy.routes[0].points.at(-1)[0] - 2,
          copy.routes[0].points.at(-1)[1],
        ]),
      /矢印先端/,
    ],
    [(copy) => delete copy.node_rects.reg, /resource set/],
    [(copy) => copy.routes.pop(), /net set/],
  ]) {
    const copy = structuredClone(l)
    change(copy)
    assert.throws(() => acceptGeometry(evaluate(top, copy)), pattern)
  }
})
test('T03 LAY-007: fixed centers and explicit routes remain unchanged', () => {
  const { plan, l, comparison } = sample('cache', true)
  assert.deepEqual(comparison.before, l)
  for (const [id, [x, y]] of Object.entries(plan.centers)) {
    const r = l.node_rects[id]
    assert.deepEqual([r.x + r.w / 2, r.y + r.h / 2], [x, y])
  }
  for (const [id, via] of Object.entries(plan.via))
    assert.deepEqual(
      l.routes.find((r) => r.net_id === id).points.slice(1, -1),
      via,
    )
})
