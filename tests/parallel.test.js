// docs/32 parallel lane template: split -> lanes -> merge with the same
// inner arrangement in every lane.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { project } from '../harness/model.js'
import { automatic } from '../harness/hierarchy.js'
import { parallelPlan } from '../harness/parallel.js'
import { layout } from '../harness/layout.js'
import { evaluate } from '../harness/quality.js'

const c = JSON.parse(readFileSync('examples/noc5/circuit.json'))

test('parallel: NOC5 Ingress lanes share one inner arrangement and route legally', () => {
  const top = project(c.modules.find((m) => m.id === 'Ingress'))
  const p = parallelPlan(top, automatic(c.revision))
  const k = p.centers
  assert.deepEqual([k.xy0[0] - k.q0[0], k.xy0[1] - k.q0[1]], [k.xy1[0] - k.q1[0], k.xy1[1] - k.q1[1]])
  assert.ok(k.demux[0] < k.q0[0] && k.q0[0] < k.mux[0])
  assert.equal(k.demux[1], k.mux[1])
  const r = evaluate(top, layout(top, p))
  assert.equal(r.hard.legal, true, JSON.stringify(r.hard.violations))
  assert.equal(r.metrics.crossings, 0)
  assert.equal(r.metrics.detours, 0)
})

test('parallel: no split/lanes/merge structure gives no plan', () => {
  const l2 = JSON.parse(readFileSync('examples/l2c/circuit.json'))
  assert.equal(parallelPlan(project(l2.modules.find((m) => m.id === 'Arrays')), automatic(l2.revision)), null)
})
