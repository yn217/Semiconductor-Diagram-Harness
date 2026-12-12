// docs/33: visual measures. The indexed single-line bundle view of L2C uses
// less ink and is less concentrated than the per-net view of the same IR.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { visualMetrics } from '../harness/visual.js'

const m = (f) => visualMetrics(JSON.parse(readFileSync(f)))

test('visual metrics: indexed bundle view saves ink and density on L2C', () => {
  const a = m('samples/l2c/after-comb.layout.json'), b = m('samples/l2c/after-indexed.layout.json')
  assert.ok(b.ink < a.ink * 0.8)
  assert.ok(b.peakDensity < a.peakDensity)
  assert.equal(a.ambiguousLabels, 0)
  assert.equal(b.ambiguousLabels, 0)
  assert.equal(b.detours, 0)
})

test('visual metrics: a detour and a doubled stroke are measured', () => {
  const straight = { routes: [{ net_id: 'a', points: [[0, 0], [100, 0]], stroke: 1 }] }
  const detour = { routes: [{ net_id: 'a', points: [[0, 0], [0, -200], [100, -200], [100, 0]], stroke: 1 }] }
  assert.equal(visualMetrics(straight).detours, 0)
  assert.equal(visualMetrics(detour).detours, 1)
  const thick = { routes: [{ net_id: 'a', points: [[0, 0], [100, 0]], stroke: 2 }] }
  assert.equal(visualMetrics(thick).ink, 2 * visualMetrics(straight).ink)
  assert.equal(visualMetrics(straight).straight, 1)
})
