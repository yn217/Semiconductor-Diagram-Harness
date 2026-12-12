// QA-001..QA-003: rule judgement. Each validator gets a negative case made by
// mutating a known-good layout, so a FAIL is proven reachable.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from '../harness/model.js'
import { makeView } from '../harness/hierarchy.js'
import { registry } from '../harness/run.js'
import { judge, overall, measureAll, selfCheck } from '../harness/rules.js'

const read = (f) => JSON.parse(readFileSync(f))
function drawing(name) {
  const c = read('examples/' + name + '/circuit.json')
  const p = read('examples/' + name + '/placement.json')
  const top = inspect(c, p)
  const v = makeView(top, p)
  return { circuit: c, top, l: structuredClone(v.l), comparison: v.comparison }
}
function run(d, extra = {}) {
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
    ...extra,
  }
  const results = judge(registry(), ctx)
  return { results, get: (id) => results.find((r) => r.rule_id === id) }
}

test('QA-002 baseline mac: four statuses only, N/A has reasons, no MUST FAIL', () => {
  const { results, get } = run(drawing('mac'))
  for (const r of results) {
    assert.ok(['PASS', 'FAIL', 'NOT_APPLICABLE', 'NOT_CHECKED'].includes(r.status))
    if (r.status === 'NOT_APPLICABLE') assert.ok(r.reason)
    if (r.status === 'PASS') assert.notEqual(r.measured, null)
    if (r.status === 'NOT_CHECKED')
      assert.ok(['manual', 'unimplemented', 'input_missing', 'error', 'partial'].includes(r.method))
  }
  assert.deepEqual(
    results.filter((r) => r.status === 'FAIL' && r.severity === 'MUST'),
    [],
  )
  assert.equal(overall(results), 'BLOCKED')
  assert.equal(get('G08').method, 'manual')
  assert.equal(get('OP-002').status, 'NOT_APPLICABLE')
  for (const id of ['QA-001', 'QA-002', 'QA-003', 'QA-004'])
    assert.equal(get(id).status, 'PASS')
})

test('overall: MUST FAIL -> FAIL, SHOULD FAIL alone does not block', () => {
  const r = (rule_id, severity, status) => ({ rule_id, severity, status })
  assert.equal(overall([r('A', 'MUST', 'PASS'), r('B', 'SHOULD', 'FAIL')]), 'PASS')
  assert.equal(overall([r('A', 'MUST', 'NOT_CHECKED')]), 'BLOCKED')
  assert.equal(overall([r('A', 'MUST', 'FAIL'), r('B', 'MUST', 'NOT_CHECKED')]), 'FAIL')
  assert.equal(overall([r('A', 'MUST', 'NOT_APPLICABLE')]), 'PASS')
})

test('RT-002 two nets sharing a collinear segment', () => {
  const d = drawing('cache')
  const [a, b] = d.l.routes.filter((r, i, all) => all.findIndex((x) => x.net_id === r.net_id) === i)
  b.points = [...a.points.map((p) => [...p])]
  assert.equal(run(d).get('RT-002').status, 'FAIL')
})

test('RT-001 / G04 wire crossing a foreign resource', () => {
  const d = drawing('cache')
  const r = d.l.routes[0]
  const own = new Set([r.net_id])
  const net = d.top.nets.find((n) => n.id === r.net_id)
  const foreign = Object.entries(d.l.node_rects).find(
    ([id]) => id !== net.source.instance_id && !net.sinks.some((s) => s.instance_id === id),
  )[1]
  const c = [foreign.x + foreign.w / 2, foreign.y + foreign.h / 2]
  const [s, e] = [r.points[0], r.points.at(-1)]
  r.points = [s, [c[0], s[1]], [c[0], c[1]], [e[0], c[1]], e]
  assert.ok(own.size)
  const { get } = run(d)
  assert.equal(get('RT-001').status, 'FAIL')
  assert.equal(get('G04').status, 'FAIL')
})

test('RT-003 wider bus drawn thinner', () => {
  const d = drawing('cache')
  const widest = d.l.routes.reduce((a, b) => {
    const w = (r) => d.top.nets.find((n) => n.id === r.net_id).physical_width_bits
    return w(b) > w(a) ? b : a
  })
  widest.stroke = 0.5
  assert.equal(run(d).get('RT-003').status, 'FAIL')
})

test('RT-006 label placed on another net', () => {
  const d = drawing('cache')
  const [a, b] = d.l.routes.filter((r, i, all) => all.findIndex((x) => x.net_id === r.net_id) === i)
  const [x, y] = b.points[0]
  a.label = { ...a.label, x: x + 2, y: y - a.label.h / 2 }
  assert.equal(run(d).get('RT-006').status, 'FAIL')
})

test('FLOW-007 / RT-006 parallel buses with width-only labels', () => {
  const c = read('examples/h1/circuit.json')
  const p = read('examples/h1/placement.json')
  const top = inspect(c, p)
  const v = makeView(top, p)
  const d = { circuit: c, top, l: v.l, comparison: v.comparison }
  assert.equal(run(d).get('FLOW-007').status, 'PASS')
  for (const n of top.nets) delete n.label_name
  assert.equal(run(d).get('FLOW-007').status, 'FAIL')
})

test('CMP-001 oversized box padding', () => {
  const d = drawing('cache')
  // Pick a box whose ports are only on left/right (width is text-driven).
  const id = d.top.instances.find((n) => {
    const r = d.l.node_rects[n.id]
    return (
      !n.gate &&
      Object.entries(d.l.port_positions).every(
        ([k, [, y]]) =>
          !k.startsWith(n.id + '.') || (Math.abs(y - r.y) > 0.6 && Math.abs(y - r.y - r.h) > 0.6),
      )
    )
  }).id
  d.l.node_rects[id] = { ...d.l.node_rects[id], w: d.l.node_rects[id].w + 20 }
  const r = run(d).get('CMP-001')
  assert.equal(r.status, 'FAIL')
  assert.match(r.affected_ids.join(), new RegExp(id))
})

test('HIER-003 / G05 member outside its group, GRP-003 single-member group', () => {
  const d = drawing('cache')
  const g = d.top.groups[0]
  d.l.group_rects[g.id] = { ...d.l.group_rects[g.id], w: 1, h: 1 }
  const { get } = run(d)
  assert.equal(get('HIER-003').status, 'FAIL')
  assert.equal(get('G05').status, 'FAIL')
  const e = drawing('cache')
  e.top.groups[0] = { ...e.top.groups[0], member_ids: [e.top.groups[0].member_ids[0]] }
  assert.equal(run(e).get('GRP-003').status, 'FAIL')
})

test('FLOW-001 data resource without a drawn net; ARCH-003 control route drawn', () => {
  const d = drawing('cache')
  d.top.instances.push({
    id: 'orphan',
    label: 'Orphan',
    type: 'register',
    ports: [{ id: 'q', direction: 'out', kind: 'data', width_bits: 8 }],
  })
  assert.equal(run(d).get('FLOW-001').status, 'FAIL')
  const e = drawing('cache')
  const net = e.top.nets.find((n) => n.id === e.l.routes[0].net_id)
  net.kind = 'control'
  assert.equal(run(e).get('ARCH-003').status, 'FAIL')
})

test('QA-001 every MUST rule in docs is classified', () => {
  const { results } = run(drawing('cache'))
  const ids = registry().map((r) => r.rule_id)
  assert.deepEqual(results.map((r) => r.rule_id), ids)
  for (const r of results.filter((r) => r.status === 'NOT_CHECKED'))
    assert.match(r.reason, /manual review|not implemented|not provided|missing|confirm|recognised|alternatives/)
})

test('LAY-003 / G04 / RT-001: quality.js issues reach rule results instead of aborting', () => {
  const d = drawing('cache')
  const id = d.top.instances[0].id
  d.comparison = {
    report: {
      ...d.comparison.report,
      issues: [
        { rule: 'LAY-003', id, message: '文字と図形の重なり x' },
        { rule: 'RT-001', id, message: '矢印先端の重なり y' },
      ],
    },
  }
  const { get } = run(d)
  for (const rule of ['LAY-003', 'G04', 'RT-001']) {
    assert.equal(get(rule).status, 'FAIL')
    assert.match(get(rule).affected_ids.join(), new RegExp(id))
  }
})

test('QA-001..004 self-check rejects duplicate IDs, N/A without reason, PASS without evidence, stale hash', () => {
  const ok = { rule_id: 'A', status: 'PASS', measured: 1, expected: 1, affected_ids: [], reason: 'r', artifact_hash: 'h', validator_version: 'v' }
  assert.ok(Object.values(selfCheck([ok], 'h')).every(Boolean))
  assert.equal(selfCheck([ok, ok], 'h')['QA-001'], false)
  assert.equal(selfCheck([{ ...ok, status: 'NOT_APPLICABLE', reason: '' }], 'h')['QA-002'], false)
  assert.equal(selfCheck([{ ...ok, measured: null }], 'h')['QA-002'], false)
  assert.equal(selfCheck([{ ...ok, status: 'SKIPPED' }], 'h')['QA-002'], false)
  assert.equal(selfCheck([{ ...ok, validator_version: undefined }], 'h')['QA-003'], false)
  assert.equal(selfCheck([ok], 'other')['QA-004'], false)
})
