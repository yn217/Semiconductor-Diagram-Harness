// View Planning and Interface Bundles (docs/32). Positive cases on the L2
// (H1) fixture; negative cases corrupt one aspect of the View IR each.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect, hash, json, visible } from '../harness/model.js'
import { automatic, makeView } from '../harness/hierarchy.js'
import { layout, boxSize } from '../harness/layout.js'
import { render } from '../harness/render.js'
import { planView, viewCheck, bundleDrawingCheck, portDrivenShapes, parseView } from '../harness/view.js'

const circuit = JSON.parse(readFileSync('examples/h1/circuit.json'))
const source = () => inspect(circuit, automatic(circuit.revision))
const clone = (x) => JSON.parse(JSON.stringify(x))
const rules = (r) => [...new Set(r.violations.map((v) => v.rule))].sort()

test('VIEW-001 VIEW-002 IFB-001 IFB-002 IFB-003 IFB-004 IFB-005: L2 interface view is a legal aggregate of the Circuit IR', () => {
  const before = hash(json(circuit))
  const top = source()
  const v = planView(circuit, top, parseView('interface'))
  assert.equal(hash(json(circuit)), before, 'Circuit IR unchanged')
  assert.equal(v.view_ir.mode, 'interface')
  // issue -> bank_i and bank_i -> arb, 7 member nets each, no resource added.
  assert.equal(v.view_ir.bundles.length, 8)
  assert.ok(v.view_ir.bundles.every((b) => b.members.length === 7))
  assert.deepEqual(v.instances.map((n) => n.id).sort(), top.instances.map((n) => n.id).sort())
  assert.equal(v.instances.find((n) => n.id === 'issue').ports.length, 4)
  for (const b of v.view_ir.bundles) {
    assert.equal(b.protocol, 'TBD')
    assert.equal(b.bandwidth, 'TBD')
    assert.equal(b.function, 'Unknown')
  }
  assert.deepEqual(viewCheck(top, v), { legal: true, violations: [] })
})

test('IFB-001 functional view: classes come from the bank hierarchy, not from port names', () => {
  const top = source()
  const v = planView(circuit, top, parseView('functional'))
  const b0 = v.view_ir.bundles.filter((b) => b.destination === 'bank0')
  const byClass = Object.fromEntries(b0.map((b) => [b.function_source, b.members.map((m) => m.net_id).sort()]))
  assert.deepEqual(byClass, {
    'hierarchy:bank/lookup': ['issue_bank0_data', 'issue_bank0_miss', 'issue_bank0_tag'],
    'hierarchy:bank/service': ['issue_bank0_refill', 'issue_bank0_writeback'],
    'hierarchy:bank/context': ['issue_bank0_address', 'issue_bank0_ticket'],
  })
  assert.equal(v.view_ir.bundles.length, 24)
  assert.deepEqual(viewCheck(top, v).violations, [])
})

test('VIEW-002 partial interface expansion keeps the selected bundle as individual nets', () => {
  const top = source()
  const v = planView(circuit, top, parseView('interface:expand=ifb_issue_bank0'))
  assert.ok(v.view_ir.bundles.find((b) => b.id === 'ifb_issue_bank0').expanded)
  assert.ok(!v.nets.some((n) => n.id === 'ifb_issue_bank0'))
  assert.ok(v.nets.some((n) => n.id === 'issue_bank0_tag'))
  assert.deepEqual(viewCheck(top, v).violations, [])
  assert.throws(() => planView(circuit, top, parseView('interface:expand=nope')), /unknown bundle/)
  assert.throws(() => parseView('bogus'), /unknown view mode/)
})

function corrupt(f) {
  const top = source()
  const v = clone(planView(circuit, top, parseView('interface')))
  f(v, top)
  return viewCheck(top, v)
}

test('IFB-002 rejects a member missing from the drawing', () => {
  const r = corrupt((v) => {
    const n = v.nets.find((n) => n.id === 'ifb_issue_bank0')
    n.members = n.members.filter((id) => id !== 'issue_bank0_tag')
    v.view_ir.bundles.find((b) => b.id === 'ifb_issue_bank0').members.shift()
  })
  assert.ok(rules(r).includes('IFB-002'))
  assert.ok(r.violations.some((x) => x.id === 'issue_bank0_tag' && /欠落/.test(x.message)))
  assert.ok(rules(r).includes('IFB-005'))
})

test('IFB-002 rejects a net registered twice', () => {
  const r = corrupt((v) => {
    v.nets.find((n) => n.id === 'ifb_issue_bank1').members.push('issue_bank0_tag')
    v.view_ir.bundles.find((b) => b.id === 'ifb_issue_bank1').members.push({ net_id: 'issue_bank0_tag', name: 'tag', width_bits: 40, direction: 'forward' })
  })
  assert.ok(r.violations.some((x) => x.rule === 'IFB-002' && /複数回/.test(x.message)))
  // The member goes to bank0, not bank1: also a mis-merge.
  assert.ok(r.violations.some((x) => x.rule === 'IFB-003' && /誤結合/.test(x.message)))
})

test('IFB-003 rejects a member whose endpoints differ from the bundle', () => {
  const r = corrupt((v) => {
    const b = v.view_ir.bundles.find((b) => b.id === 'ifb_issue_bank0')
    b.members[0].net_id = 'bank0_outtag'
  })
  assert.ok(r.violations.some((x) => x.rule === 'IFB-003'))
})

test('IFB-004 rejects a reverse-direction member unless declared bidirectional', () => {
  const r = corrupt((v) => {
    // bank0 -> arb nets put into a bundle declared arb -> bank0.
    const b = v.view_ir.bundles.find((b) => b.id === 'ifb_bank0_arb')
    ;[b.source, b.destination] = [b.destination, b.source]
  })
  assert.ok(r.violations.some((x) => x.rule === 'IFB-004' && /逆方向/.test(x.message)))
})

test('IFB-005 rejects an expansion that does not reproduce the Circuit IR', () => {
  const r = corrupt((v) => {
    const n = v.nets.find((n) => n.id === 'ifb_issue_bank0')
    n.members = n.members.filter((id) => id !== 'issue_bank0_data')
    v.view_ir.bundles.find((b) => b.id === 'ifb_issue_bank0').members.splice(1, 1)
    v.view_ir.port_map['issue.bank0_data'] = 'issue.nowhere'
  })
  assert.ok(r.violations.some((x) => x.rule === 'IFB-005' && /欠ける/.test(x.message)))
  assert.ok(r.violations.some((x) => x.rule === 'IFB-005' && /View Port/.test(x.message)))
})

test('IFB-001 rejects a bundle without its attributes', () => {
  const r = corrupt((v) => {
    delete v.view_ir.bundles[0].protocol
  })
  assert.deepEqual(rules(r), ['IFB-001'])
})

test('IFB-006 VIEW-004: drawn bundles are hollow and labelled by net count; issue and arbiter are no longer stretched', () => {
  const top = source()
  const v = planView(circuit, top, parseView('interface'))
  const { l, view } = makeView(v, automatic(circuit.revision))
  assert.deepEqual(bundleDrawingCheck(v, l, view.base), [])
  assert.deepEqual(portDrivenShapes(v, l, (n) => boxSize(n, null)), [])
  // Negative: the same view drawn with bundles as ordinary buses.
  const plain = clone(v)
  for (const n of plain.nets) if (n.kind === 'bundle') n.kind = 'data'
  const bad = bundleDrawingCheck(v, l, render(plain, l).base)
  assert.ok(bad.some((x) => /二重線/.test(x.message)))
  assert.ok(bad.some((x) => /Net 数/.test(x.message)))
  const wide = clone(l)
  wide.routes.find((r) => r.net_id === 'ifb_issue_bank0').stroke = 9
  assert.ok(bundleDrawingCheck(v, wide, view.base).some((x) => /線幅/.test(x.message)))
})

test('VIEW-004 flags the detail L2 drawing, where port count alone stretches issue, arbiter and the banks', () => {
  const top = source()
  const plan = JSON.parse(readFileSync('examples/h1/placement.json'))
  const l = layout(inspect(circuit, plan), plan)
  const s = portDrivenShapes(top, l, (n) => boxSize(n, null))
  // Issue and Arbiter (28 ports) and each bank (14 ports) are port-driven.
  assert.deepEqual(s.map((x) => x.id).sort(), ['arb', 'bank0', 'bank1', 'bank2', 'bank3', 'issue'])
  assert.ok(s.filter((x) => ['arb', 'issue'].includes(x.id)).every((x) => x.ratio > 10))
  assert.equal(top.nets.filter(visible).length, 56)
})

const gates = JSON.parse(readFileSync('examples/gates/circuit.json'))
test('VIEW-006 IFB-005: declared external port groups become port symbols, mapped back to the Circuit IR', () => {
  const top = inspect(gates, automatic(gates.revision))
  const v = planView(gates, top, parseView())
  assert.ok(!v.instances.some((n) => n.id === 'Launch' || n.id === 'Result'))
  const ports = v.instances.filter((n) => n.type === 'port')
  assert.equal(ports.length, 9)
  assert.equal(v.view_ir.instance_map.Launch__q0.instance, 'Launch')
  assert.equal(v.view_ir.port_map['Launch.q0'], 'Launch__q0.q0')
  // The hidden mode select stays in the IR form and is not drawn.
  assert.ok(v.view_ir.omitted_hidden_nets.length >= 1)
  assert.deepEqual(viewCheck(top, v).violations, [])
  // Negative: a port symbol mapped to the wrong group breaks the round trip.
  const bad = clone(v)
  bad.view_ir.instance_map.Launch__q0.instance = 'Result'
  assert.ok(viewCheck(top, bad).violations.some((x) => x.rule === 'IFB-005'))
})

test('VIEW-006 is never inferred: undeclared interface instances stay resources', () => {
  for (const ex of ['cache', 'noc', 'memory']) {
    const c = JSON.parse(readFileSync('examples/' + ex + '/circuit.json'))
    const top = inspect(c, automatic(c.revision))
    assert.equal(planView(c, top, parseView()), top, ex)
  }
})

test('Bank Array 2D (D): detected from shared definition and connectivity; routes legally under the interface view', async () => {
  const { bankArray, bankArrayPlan } = await import('../harness/auto.js')
  const { drawingGate } = await import('../harness/hardgate.js')
  const top = planView(circuit, inspect(circuit, automatic(circuit.revision)), parseView('interface'))
  const grid = bankArray(top)
  // 2 x 2, row-major in declaration order; issue left, arbiter right.
  assert.deepEqual(['bank0', 'bank1', 'bank2', 'bank3'].map((id) => grid.get(id)[1]), [0, 0, 1, 1])
  assert.ok(grid.get('issue')[0] < grid.get('bank0')[0] && grid.get('arb')[0] > grid.get('bank1')[0])
  const { l } = makeView(top, bankArrayPlan(top, automatic(circuit.revision)))
  assert.deepEqual(drawingGate(top, l).violations, [])
  const sizes = new Set(['bank0', 'bank1', 'bank2', 'bank3'].map((id) => l.node_rects[id].w + 'x' + l.node_rects[id].h))
  assert.equal(sizes.size, 1) // identical members keep one shape
  // Negative: a member with a different receiver set is not a bank array.
  const bad = clone(top)
  const n = bad.nets.find((x) => x.source.instance_id === 'bank3')
  n.sinks = [{ instance_id: 'issue', port_id: n.sinks[0].port_id }]
  assert.equal(bankArray(bad), undefined)
  // Not a bank array: Vector MAC has no repeated module instances.
  const d = JSON.parse(readFileSync('examples/detail/circuit.json'))
  assert.equal(bankArray(inspect(d, automatic(d.revision))), undefined)
})

test('IFB-007: indexed bundles keep every channel; trunk N × Wb once, [n] per tap; swapped or merged channels fail', async () => {
  const { svg } = await import('../harness/render.js')
  const { hardGate } = await import('../harness/hardgate.js')
  const { evaluate } = await import('../harness/quality.js')
  const c = JSON.parse(readFileSync('examples/l2c/circuit.json'))
  const plan = automatic(c.revision)
  const top = inspect(c, plan)
  const v = planView(c, top, parseView('indexed'))
  const b = v.view_ir.bundles
  // Four independent channel groups of four nets: nothing merged or lost.
  assert.deepEqual(b.map((x) => x.id + ':' + x.flow + ':' + x.channels + 'x' + x.channel_width_bits).sort(), [
    'ixb_fill_Bank_out:forward:4x520', 'ixb_issue_Bank_out:forward:4x200', 'ixb_mem_Bank_in:reverse:4x560', 'ixb_reply_Bank_in:reverse:4x144',
  ])
  assert.equal(new Set(b.flatMap((x) => x.members.map((m) => m.net_id))).size, 16)
  assert.deepEqual(viewCheck(top, v).violations, [])
  const { l, view } = makeView(v, plan)
  assert.deepEqual(bundleDrawingCheck(v, l, view.base), [])
  const src = svg(view)
  assert.equal(hardGate(v, l, src).legal, true)
  // Taps carry no electrical dot; every [n] and each N × Wb appear.
  assert.equal((view.base.match(/data-junction="ixb_/g) ?? []).length, 0)
  for (const x of b) assert.ok(view.base.includes('>' + x.channels + ' × ' + x.channel_width_bits + 'b<'))
  // Display metrics against the individual-net drawing of the same circuit.
  const ind = makeView(top, plan)
  const q = evaluate(v, l).metrics, q0 = evaluate(top, ind.l).metrics
  assert.ok(q.crossings <= q0.crossings / 2, q.crossings + ' vs ' + q0.crossings)
  // Negative: a channel recorded against the wrong member.
  const bad = structuredClone(v)
  const m = bad.view_ir.bundles[0].members
  ;[m[0].member, m[1].member] = [m[1].member, m[0].member]
  assert.ok(viewCheck(top, bad).violations.some((x) => x.rule === 'IFB-007' && /誤結合/.test(x.message)))
  // Negative: a tap drawn without its channel number.
  const tap = l.routes.find((r) => r.net_id === b[0].id && r.junction)
  const i = v.nets.find((n) => n.id === b[0].id).sinks.findIndex((s) => s.instance_id === tap.sink.instance_id)
  const gid = '<g id="net-' + b[0].id + '.' + tap.sink.instance_id + '.' + tap.sink.port_id + '"'
  const at = view.base.indexOf(gid), end = view.base.indexOf('</g>', at)
  assert.ok(at >= 0 && view.base.slice(at, end).includes('>[' + i + ']<'))
  const stripped = view.base.slice(0, at) + view.base.slice(at, end).replace('>[' + i + ']<', '><') + view.base.slice(end)
  assert.ok(bundleDrawingCheck(v, l, stripped).some((x) => x.rule === 'IFB-007' && /Channel 番号/.test(x.message)))
})
