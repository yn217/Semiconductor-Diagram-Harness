// Bank2 internal view, cold restart (round 5). Direct SVG: boxes, pins and groups are hand-placed per floorplan
// (PLAN=A|B, default A); wires are given as explicit waypoints where a pin pair is not collinear, else straight.
// No placement engine. The small grid router of lib.mjs is used only as a fallback for wires without waypoints.
import { fileURLToPath } from 'node:url'
import { Scene, Router, save, loadIR, C } from './lib.mjs'
import { PLANS } from './bank-plans.mjs'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'Bank2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const inst = Object.fromEntries(ir.instances.map(i => [i.id, i]))
const plan = PLANS[process.env.PLAN || 'A']
const S = new Scene(plan.W, plan.H)
const key = e => (e.instance_id || 'top') + '.' + e.port_id
const pdir = (id, p) => inst[id].ports.find(q => q.id === p).direction
const pctl = (id, p) => inst[id].ports.find(q => q.id === p).kind === 'control'
// plan.boxes: id -> [symbol, x, y, w, h, lines, opts]; plan.pins: 'id.port' -> [side, x, y]; plan.top: 'port' -> [side,x,y,label]
for (const [id, [sym, x, y, w, h, lines, o]] of Object.entries(plan.boxes)) S.inst(id, inst[id].type, sym, x, y, w, h, lines, o || {})
for (const [k, [sd, x, y]] of Object.entries(plan.pins)) {
  const [id, p] = k.split('.')
  S.port(k, x, y, sd, pdir(id, p), (sd === 'T' || sd === 'B') ? false : p, { ctl: pctl(id, p), size: 12 })
  if (sd === 'T') S.vlab(x + 4, y + 8 + p.length * 6.6, p, 12)
  if (sd === 'B') S.vlab(x + 4, y - 6, p, 12)
}
for (const [p, [sd, x, y, lab, ctl, dir]] of Object.entries(plan.top)) {
  S.port('TOP.' + p, x, y, { L: 'R', R: 'L', T: 'B', B: 'T' }[sd], dir, false, { ctl })
  const [tx, ty, an] = sd === 'L' ? [x - 8, y - 8, 'end'] : sd === 'R' ? [x + 8, y + 4, 'start'] : sd === 'T' ? [x, y - 8, 'middle'] : [x, y + 18, 'middle']
  S.text(tx, ty, lab ?? p, { size: 13, weight: 'bold', anchor: an })
}
const nk = k => k.startsWith('TOP.') ? 'top.' + k.slice(4) : k
const colOf = id => {
  const n = id.replace(/^bk_/, '')
  if (/^(req|query|ways|store|sv|record)$/.test(n)) return '#1f5fa8'
  if (/^(hit|hv|ret|rvld|rsp|rspe|rsgnt|rsqf|refrsp)$/.test(n)) return '#2a8a4a'
  if (/^(miss|mv|read|rqe|rdgnt|sec|maddr|wbhit|fidx)$/.test(n)) return '#8e44ad'
  if (/^(victim|vvalid|wb|ov|wbgnt|ack)$/.test(n)) return '#c0392b'
  if (/^(fill|fillv|slot|pending|rcnt|done|refwr|commit|cv|wg|rfire|rbeat|wreq|rreq|rg|fqfull|blk)$/.test(n)) return '#0e8a8a'
  if (/^(lruupd|rsv|tchv)$/.test(n)) return '#8a6d3b'
  return '#666666'
}
const OMIT = ['bk_pq', 'bk_lqf', 'bk_rcf', 'bk_rstv', 'bk_mfree', 'bk_mfull', 'bk_wcf', 'bk_wfree', 'bk_wfull', 'bk_infl', 'bk_sset']
S.under.push(`<g class="omitted" data-items="${OMIT.join(',')},bk_rsqf:adm.rfull" data-reason="drawn on admission.svg (Admission status inputs, sheet 2 of the bank view)"/>`)
const R = new Router(S, 2); R.bnd = { x0: 4, y0: 40, x1: plan.W - 4, y1: plan.H - 4 }
const nets = ir.nets.filter(n => !OMIT.includes(n.id)).map(n => n.id === 'bk_rsqf' ? { ...n, sinks: n.sinks.filter(k => key(k) !== 'adm.rfull') } : n)
let failed = 0
const pending = []
for (const n of nets) {
  const src = key(n.source), w = plan.wires[n.id] || {}
  const sinks = n.sinks.map(k => ({ to: key(k), via: w[key(k)] ?? (w['*'] ?? undefined) }))
  const manual = sinks.every(s => s.via !== undefined || (S.ports[nk(src)].x === S.ports[nk(s.to)].x || S.ports[nk(src)].y === S.ports[nk(s.to)].y))
  if (manual) S.wire(n.id, n.payload_width_bits, src, sinks.map(s => ({ to: s.to, via: s.via })), { col: colOf(n.id), labelAt: w.label })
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
    S.wire(n.id, n.payload_width_bits, src, rr.map(r => ({ to: r.sink, via: r.via })), { col: colOf(n.id) })
    console.log('router:', n.id)
  } catch (e) { failed++; console.log('ROUTE FAIL', e.message) }
}
for (const g of plan.groups || []) S.group(...g)
for (const t of plan.texts || []) S.text(t[0], t[1], t[2], t[3] || {})
save(S, dir, plan.out || 'bank')
console.log('nets', ir.nets.length, 'failed', failed)
