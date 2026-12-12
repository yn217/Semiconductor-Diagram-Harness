// LBL-001: bus label attribution. Unit cases on synthetic routes, a positive
// case on an automatic layout, and negative cases made by moving one label
// rect in a cloned layout (the layout itself is never edited by the engine).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from '../harness/model.js'
import { makeView, automatic } from '../harness/hierarchy.js'
import { registry } from '../harness/run.js'
import { judge, measureAll } from '../harness/rules.js'
import { labelIssues, crossingPoints } from '../harness/labels.js'

const read = (f) => JSON.parse(readFileSync(f))
const lab = (x, y) => ({ x, y, w: 30, h: 14 })
const route = (net_id, points, label) => ({ net_id, points, stroke: 1.7, label })

function drawing(name, mode) {
  const c = read('examples/' + name + '/circuit.json')
  const p = mode === 'auto' ? automatic(c.revision) : read('examples/' + name + '/placement.json')
  const top = inspect(c, p)
  const v = makeView(top, structuredClone(p))
  return { circuit: c, top, l: structuredClone(v.l), comparison: v.comparison }
}
function run(d) {
  const ctx = {
    artifact_hash: 'test',
    version: 'test',
    circuit: d.circuit,
    evidence: { 'RT-008': [] },
    views: measureAll(new Map([[d.top.id, d]])),
    operations: false,
    gates: false,
    expansion: false,
    analysis: false,
    macros: false,
  }
  const results = judge(registry(), ctx)
  return { get: (id) => results.find((r) => r.rule_id === id) }
}

test('LBL-001 unit: a label within reach of its own wire and clear of foreign wires is attributable', () => {
  const routes = [
    route('A', [[0, 100], [200, 100]], lab(80, 85)), // label 1 px above own wire
    route('B', [[0, 300], [200, 300]]),
  ]
  assert.deepEqual(labelIssues(routes, 'A', routes[0].label), [])
})

test('LBL-001 reject: a foreign wire lies in the gap between label and own wire', () => {
  const routes = [
    route('A', [[0, 100], [200, 100]]),
    route('B', [[0, 94], [200, 94]]), // parallel foreign wire between label and own wire
  ]
  const issues = labelIssues(routes, 'A', lab(80, 76)) // rect 76..90, own wire at 100
  assert.ok(issues.includes('foreign-in-gap'), issues.join(','))
  assert.ok(issues.includes('foreign-nearer'), issues.join(','))
})

test('LBL-001 reject: a label within 12 px of a crossing of two other nets', () => {
  const routes = [
    route('A', [[0, 100], [200, 100]]),
    route('B', [[50, 60], [50, 140]]), // crosses A at (50,100)
  ]
  assert.deepEqual(crossingPoints(routes).map((c) => c.point), [[50, 100]])
  const issues = labelIssues(routes, 'A', lab(55, 104)) // 4 px below A, 5 px from the crossing
  assert.ok(issues.includes('near-crossing'), issues.join(','))
})

test('LBL-001 reject: a label 30 px away from its own wire', () => {
  const routes = [route('A', [[0, 100], [200, 100]]), route('B', [[0, 300], [200, 300]])]
  assert.deepEqual(labelIssues(routes, 'A', lab(80, 130)), ['too-far'])
})

test('LBL-001 positive: automatic detail layout keeps every bus label attributable', () => {
  const d = drawing('detail', 'auto')
  assert.equal(run(d).get('LBL-001').status, 'PASS')
})

test('LBL-001 reject: hand detail layout with a label moved onto a foreign wire', () => {
  const d = drawing('detail', 'hand')
  assert.equal(run(d).get('LBL-001').status, 'PASS')
  const r = d.l.routes.find((x) => x.label)
  const foreign = d.l.routes.find((x) => x.net_id !== r.net_id)
  const [[ax, ay], [bx, by]] = foreign.points.slice(0, 2)
  r.label = { ...r.label, x: Math.min(ax, bx) + 2, y: Math.min(ay, by) + 2 }
  const got = run(d).get('LBL-001')
  assert.equal(got.status, 'FAIL')
  assert.ok(got.affected_ids.some((x) => x.includes(r.net_id)))
})

test('LBL-001 reject: hand detail layout with a label moved 30 px off its wire', () => {
  const d = drawing('detail', 'hand')
  const r = d.l.routes.find((x) => x.label)
  r.label = { ...r.label, x: r.label.x + 30, y: r.label.y + 30 }
  assert.equal(run(d).get('LBL-001').status, 'FAIL')
})
