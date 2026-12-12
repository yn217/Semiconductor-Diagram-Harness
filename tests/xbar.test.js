import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from '../harness/model.js'
import { automatic, makeView } from '../harness/hierarchy.js'
import { planView, parseView } from '../harness/view.js'
import { xbarPlan } from '../harness/xbar.js'
import { drawingGate } from '../harness/hardgate.js'
import { labelReport } from '../harness/labels.js'

// The NOC5 router top: two arrays of five (Ingress, Egress) sharing the hub
// set {x (Crossbar), sa (Output RR)}. Boundary ports come from the view.
function top(id) {
  const c = JSON.parse(readFileSync('examples/' + id + '/circuit.json'))
  const plan = automatic(c.revision)
  return { top: planView(c, inspect(c, plan), parseView(null)), plan }
}

test('XBAR-001 NOC5 top: switch template places inputs left, outputs right, datapath hub on the centre line, control hub above', () => {
  const { top: t, plan } = top('noc5')
  const p = xbarPlan(t, { ...plan, centers: {}, via: {} })
  assert.ok(p, 'NOC5 top matches the switch template')
  const c = p.centers
  assert.equal(Object.keys(c).length, t.instances.length, 'every instance has a centre')
  assert.equal(c.x[0], 0, 'datapath hub on the centre line')
  const inputs = ['iN', 'iS', 'iW', 'iE', 'iL'].map((id) => c[id][0])
  const outputs = ['oN', 'oS', 'oW', 'oE', 'oL'].map((id) => c[id][0])
  assert.ok(inputs.every((x) => x < 0) && outputs.every((x) => x > 0), 'inputs left, outputs right')
  assert.ok(c.sa[1] < c.x[1], 'control hub above the datapath hub')
  // Member order = declaration order: rows top to bottom follow the declared order.
  const rows = ['iN', 'iS', 'iW', 'iE', 'iL'].map((id) => c[id][1])
  assert.deepEqual([...rows].sort((a, b) => a - b), rows)
})

test('XBAR-002 NOC5 top: the switch template is a feasible candidate; the Pareto choice is straight and legal', () => {
  const { top: t, plan } = top('noc5')
  const r = makeView(t, plan)
  // The xbar candidates are feasible (the structured placer may dominate
  // them once it succeeds too; docs/33 Pareto selection then picks it).
  assert.ok(r.attempts.some((a) => a.variant === 'xbar' && !a.error))
  for (const k of ['crossings', 'bends', 'detours']) assert.equal(r.comparison.selected[k], 0, k)
  assert.equal(drawingGate(t, r.l).legal, true, 'hard gate on the rendered drawing')
  assert.ok(labelReport(r.l.routes).every((x) => x.issues.length === 0), 'LBL-001 holds for every label')
})

test('XBAR-003 L2C (one bank array, comb case): the switch template does not match', () => {
  const { top: t } = top('l2c')
  assert.equal(xbarPlan(t, { auto: true, centers: {}, via: {} }), null)
})
