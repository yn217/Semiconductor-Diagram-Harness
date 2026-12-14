// Bank2 internal view, cold restart (round 5). Direct SVG: boxes, pins and groups are hand-placed per floorplan
// (PLAN=A|B, default A); wires are given as explicit waypoints where a pin pair is not collinear, else straight.
// No placement engine. The small grid router of lib.mjs is used only as a fallback for wires without waypoints.
import { fileURLToPath } from 'node:url'
import { Scene, Router, save, loadIR, C } from './lib.mjs'
import { PLANS } from './bank-plans.mjs'
import { wireOpts, groupFrame, title, legend, markNotation } from './notation.mjs'
import { offpage } from './offpage.mjs'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'Bank2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const inst = Object.fromEntries(ir.instances.map(i => [i.id, i]))
const plan = PLANS[process.env.PLAN || 'B3']
const S = new Scene(plan.W, plan.H)
const key = e => (e.instance_id || 'top') + '.' + e.port_id
const pdir = (id, p) => inst[id].ports.find(q => q.id === p).direction
const pctl = (id, p) => inst[id].ports.find(q => q.id === p).kind === 'control'
// plan.boxes: id -> [symbol, x, y, w, h, lines, opts]; plan.pins: 'id.port' -> [side, x, y]; plan.top: 'port' -> [side,x,y,label]
for (const [id, [sym, x, y, w, h, lines, o]] of Object.entries(plan.boxes)) S.inst(id, inst[id].type, sym, x, y, w, h, lines, o || {})
const grp = {}
// pin labels: one row, inside the box next to the pin, no guide lines (pitch is chosen so that labels do not touch);
// boxes with rounded ends (plan.inset) keep the label clear of the outline
for (const [k, [sd, x, y]] of Object.entries(plan.pins)) {
  const [id, p] = k.split('.')
  const ins = (plan.inset || {})[id] || 0
  const tb = sd === 'T' || sd === 'B'
  S.port(k, x, y, sd, pdir(id, p), (tb || ins) ? false : p, { ctl: pctl(id, p), size: 12 })
  if (tb) S.text(x, sd === 'T' ? y + 17 : y - 8, p, { size: 12, anchor: 'middle', fill: '#333', cls: 'plab' })
  else if (ins) S.text(sd === 'L' ? x + 7 + ins : x - 7 - ins, y + 4, p, { size: 12, anchor: sd === 'L' ? 'start' : 'end', fill: '#333', cls: 'plab' })
}
for (const [p, [sd, x, y, lab, ctl, dir]] of Object.entries(plan.top)) {
  S.port('TOP.' + p, x, y, { L: 'R', R: 'L', T: 'B', B: 'T' }[sd], dir, false, { ctl })
  const [tx, ty, an] = sd === 'L' ? [x - 8, y - 8, 'end'] : sd === 'R' ? [x + 8, y + 4, 'start'] : sd === 'T' ? [x, y - 8, 'middle'] : [x, y + 18, 'middle']
  S.text(tx, ty, lab ?? p, { size: 13, weight: 'bold', anchor: an })
}
const nk = k => k.startsWith('TOP.') ? 'top.' + k.slice(4) : k
const OMIT = ['bk_pq', 'bk_lqf', 'bk_rcf', 'bk_rstv', 'bk_mfree', 'bk_mfull', 'bk_wcf', 'bk_wfree', 'bk_wfull', 'bk_infl', 'bk_sset', ...(plan.omitNets || [])]
const OMS = plan.omitItems || []
S.under.push(`<g class="omitted" data-items="${[...OMIT, ...OMS, 'bk_rsqf:adm.rfull'].join(',')}" data-reason="drawn on admission.svg (Admission and refill-age sheet, sheet 2 of the bank view)"/>`)
const R = new Router(S, 2); R.bnd = { x0: 4, y0: 40, x1: plan.W - 4, y1: plan.H - 4 }
const omSink = new Set(OMS.filter(x => x.includes(':') && !x.startsWith('inst:')))
const nets = ir.nets.filter(n => !OMIT.includes(n.id)).map(n => ({ ...n, sinks: n.sinks.filter(k => !omSink.has(n.id + ':' + key(k)) && !(n.id === 'bk_rsqf' && key(k) === 'adm.rfull')) }))
let failed = 0
const pending = []
for (const n of nets) {
  const src = key(n.source), w = plan.wires[n.id] || {}
  const sinks = n.sinks.map(k => ({ to: key(k), via: w[key(k)] ?? (w['*'] ?? undefined) }))
  const manual = sinks.every(s => s.via !== undefined || (S.ports[nk(src)].x === S.ports[nk(s.to)].x || S.ports[nk(src)].y === S.ports[nk(s.to)].y))
  if (manual) { const p0 = S.ports[nk(src)], first = sinks[0].via && sinks[0].via.length ? sinks[0].via[0] : S.ports[nk(sinks[0].to)]; const vert = first[0] === undefined ? (first.x === p0.x) : first[0] === p0.x
    const sg = (first[1] ?? first.y) >= p0.y ? 1 : -1
    const lab = w.label ?? (vert ? [p0.x + (n.payload_width_bits >= 10 && (plan.labL || []).includes(n.id.replace(/^bk_/, '')) ? -5 : 5), p0.y + sg * 16, (n.payload_width_bits >= 10 && (plan.labL || []).includes(n.id.replace(/^bk_/, ''))) ? 'end' : 'start'] : undefined)
    S.wire(n.id, n.payload_width_bits, src, sinks.map(s => ({ to: s.to, via: s.via })), wireOpts(n.id, n.payload_width_bits, { labelAt: n.id === 'bk_blk' ? [170, 784, 'start'] : lab, ...(n.id === 'bk_blk' ? { labelText: '1=blocked' } : {}) })) }
  else if (plan.router === false) throw new Error('unplanned wire ' + n.id)
  else pending.push(n)
}
for (const n of pending) {
  const src = key(n.source)
  R.reserve(n.id, nk(src)); for (const k of n.sinks) R.reserve(n.id, nk(key(k)))
}
for (const n of pending) {
  const src = key(n.source)
  try {
    const rr = R.routeNet(n.id, nk(src), n.sinks.map(k => nk(key(k))))
    S.wire(n.id, n.payload_width_bits, src, rr.map(r => ({ to: r.sink, via: r.via })), wireOpts(n.id, n.payload_width_bits))
    console.log('router:', n.id)
  } catch (e) { failed++; console.log('ROUTE FAIL', e.message) }
}
for (const [lab, x, y, w, h, mem] of plan.frames || []) groupFrame(S, lab, x, y, w, h, mem)
for (const [x, y, d, lab, nid, port] of plan.flags || []) offpage(S, x, y, d, lab, nid, port)
title(S, 'Sheet 4/5: bank internals (module Bank2, one of 4 identical banks): data paths')
const [lx, ly, lw] = plan.legendAt
const lh = legend(S, lx, ly, lw, { roleText: { valid: 'flag: thin solid, 1 = true (valid, event or wait: see the note)' }, roles: ['payload', 'valid', 'empty', 'back'], ifaces: ['rq', 'rsp', 'rd', 'wb', 'ak', 'fl', 'fe'], compact: true })
const [nx, ny, nl] = plan.notes; nl.forEach((t, i) => S.text(nx, ny + i * 18, t, { size: 12, anchor: 'start', fill: '#333' }))
for (const t of plan.texts || []) S.text(t[0], t[1], t[2], t[3] || {})
markNotation(S)
save(S, dir, plan.out || 'bank')
console.log('nets', ir.nets.length, 'failed', failed)
