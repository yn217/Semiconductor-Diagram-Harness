// GL-007 (gate-level views draw no arrows) and SYM-005 (DFF 1:1.15).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from '../harness/model.js'
import { layout } from '../harness/layout.js'
import { render, svg } from '../harness/render.js'
import { hardGate } from '../harness/hardgate.js'
import { arrowPolicy } from '../harness/view.js'
import { DFF, gateSize } from '../harness/gates.js'
import { measureAll, VALIDATORS } from '../harness/rules.js'

const load = (ex) => {
  const c = JSON.parse(readFileSync('examples/' + ex + '/circuit.json'))
  const plan = JSON.parse(readFileSync('examples/' + ex + '/placement.json'))
  const top = inspect(c, plan)
  return { top, l: layout(top, plan) }
}
const ctxOf = (top, l) => ({ views: measureAll(new Map([[top.id, { top, l }]])) })

test('GL-007 FLOW-001: the gate-level view draws no arrow heads; a datapath view keeps one per sink', () => {
  const g = load('gates')
  assert.equal(arrowPolicy(g.top), 'none')
  const src = svg(render(g.top, g.l))
  assert.equal((src.match(/rotate\(/g) ?? []).length, 0)
  assert.equal(hardGate(g.top, g.l, src).legal, true)
  const ctx = ctxOf(g.top, g.l)
  assert.equal(VALIDATORS['GL-007'](ctx).status, 'PASS')
  assert.equal(VALIDATORS['FLOW-001'](ctx).status, 'PASS')
  const d = load('detail')
  assert.equal(arrowPolicy(d.top), 'sink')
  const dctx = ctxOf(d.top, d.l)
  assert.equal(dctx.views[0].arrow_heads, d.l.routes.length)
  assert.equal(VALIDATORS['GL-007'](dctx).status, 'PASS')
})

test('GL-007 rejects arrow heads drawn in a gate-level view', () => {
  const g = load('gates')
  // The same drawing rendered as if it were a datapath view.
  const withArrows = svg(render({ ...g.top, arrow_policy: 'sink' }, g.l))
  const r = hardGate(g.top, g.l, withArrows)
  assert.ok(r.violations.some((v) => v.rule === 'HG-007' && /GL-007/.test(v.message)))
})

test('SYM-005: the library DFF is 1:1.15 with D/Q at mid-height', () => {
  assert.deepEqual(gateSize({ gate: 'DFF' }), { w: DFF.w, h: DFF.h })
  assert.ok(Math.abs(DFF.h / DFF.w - 1.15) < 0.001)
  const g = load('gates')
  const ctx = ctxOf(g.top, g.l)
  assert.equal(VALIDATORS['SYM-005'](ctx).status, 'PASS')
  assert.deepEqual(VALIDATORS['SYM-005'](ctx).measured.sizes, ['40x46'])
})

test('SYM-005 rejects the old landscape FF, mixed sizes and D/Q off mid-height', () => {
  const g = load('gates')
  const l = structuredClone(g.l)
  const ffs = g.top.instances.filter((n) => n.gate === 'DFF')
  // Old 44 x 40 outline for one FF, same centre.
  const r = l.node_rects[ffs[0].id]
  l.node_rects[ffs[0].id] = { x: r.x - 2, y: r.y + 3, w: 44, h: 40 }
  // Q of another FF moved off the D level.
  const q = ffs[1].ports.find((p) => p.direction === 'out')
  l.port_positions[ffs[1].id + '.' + q.id][1] += 4
  const v = VALIDATORS['SYM-005'](ctxOf(g.top, l))
  assert.equal(v.status, 'FAIL')
  const text = v.affected_ids.join(' ')
  assert.match(text, /ratio 0\.909/)
  assert.match(text, /D\/Q not at mid-height/)
  assert.match(text, /DFF sizes differ/)
})

test('SYM-006: gate outlines come from the library table; a stretched gate fails', async () => {
  const { GATE_SIZES } = await import('../harness/gates.js')
  assert.deepEqual(GATE_SIZES.AND, { w: 40, h: 32 })
  assert.deepEqual(GATE_SIZES.DFF, { w: 40, h: 46 })
  const g = load('gates')
  assert.equal(VALIDATORS['SYM-006'](ctxOf(g.top, g.l)).status, 'PASS')
  const l = structuredClone(g.l)
  const and = g.top.instances.find((n) => n.gate === 'AND')
  l.node_rects[and.id] = { ...l.node_rects[and.id], h: 48 }
  const v = VALIDATORS['SYM-006'](ctxOf(g.top, l))
  assert.equal(v.status, 'FAIL')
  assert.match(v.affected_ids[0], /AND 40x48 \(library 40x32\)/)
  // Vector MAC's 2:1 selectors are library SEL symbols too.
  const d = load('detail')
  assert.equal(VALIDATORS['SYM-006'](ctxOf(d.top, d.l)).status, 'PASS')
  const c = load('cache')
  assert.equal(VALIDATORS['SYM-006'](ctxOf(c.top, c.l)).status, 'NOT_APPLICABLE')
})
