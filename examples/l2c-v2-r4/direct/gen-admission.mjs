// Sheet 2 of the Bank2 view: Admission with every input and output, grouped by the stall reason they serve.
// Representation: sources are small tabs (same instance repeated where it feeds two groups), each status net
// is one straight wire from its source pin to the Admission pin of the same row; rows are grouped
// (credits / set hazards / refill starvation). Refill age (counter) is drawn as a box with its three inputs.
// go and stall are drawn on the right, towards the blocks they hold (In-flight sets, Request FF, requester full).
import { Scene, save, loadIR, C } from './lib.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'Bank2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(1340, 830)
const GREY = '#666666'
const PIT = 30, X0 = 30, TW = 180, ADX = 640, ADW = 430
// one tab per source; rows: [source port, admission port, net id, reason tag]
// reason tags: C = resource credit (free entries must exceed infl), H = set hazard, R = refill starvation
const TABS = [
  ['array', 'Arrays', [['lqf', 'lqf', 'bk_lqf', 'C'], ['pq', 'npend', 'bk_pq', 'H']]],
  ['miss', 'MSHR file', [['nfree', 'mfree', 'bk_mfree', 'C'], ['full', 'mfull', 'bk_mfull', 'C'], ['wfull', 'wcf', 'bk_wcf', 'H']]],
  ['wbuf', 'WB buffer', [['nfree', 'wfree', 'bk_wfree', 'C'], ['full', 'wfull', 'bk_wfull', 'C']]],
  ['rsq', 'Response Q', [['full', 'rfull', 'bk_rsqf', 'C']]],
  ['sscmp', 'Same-set', [['sset', 'sset', 'bk_sset', 'H']]],
  ['rcmp', 'Refill vs S0', [['rcf', 'rcf', 'bk_rcf', 'H']]],
]
const inst = Object.fromEntries(ir.instances.map(i => [i.id, i]))
const pd = (id, p) => inst[id].ports.find(q => q.id === p).direction
const SYM = { fifo: 'fifo', memory: 'ram' }
let y = 120, firstY = null, lastY = null
const rows = [], late = [], late2 = []
const tab = (id, label, x, w, rs, ys) => {
  const th = Math.max(rs * PIT - 8 + 12, 44), ty = ys - 18
  S.inst('tab_' + id + '_' + x, inst[id].type, SYM[inst[id].type] || 'box', x, ty, w, th, [], { fill: inst[id].type === 'module' ? C.bank : C.fill, did: id })
  S.text(x + (SYM[inst[id].type] === 'ram' ? 28 : 10), ty + 18, label, { size: 13, weight: 'bold', anchor: 'start', fill: '#111' })
  return th
}
for (const [id, label, rs] of TABS) {
  const th = tab(id, label, X0, TW, rs.length, y)
  rs.forEach(([sp, ap, nid, tag], k) => {
    const yy = y + k * PIT
    S.port(id + '.' + sp, X0 + TW, yy, 'R', pd(id, sp), sp, { ctl: true, size: 12 })
    S.port('adm.' + ap, ADX, yy, 'L', 'in', false, { ctl: true })
    late.push(() => S.text(ADX + 8, yy + 4, ap, { size: 12, anchor: 'start', fill: '#333' }))
    late.push(() => S.text(ADX + 64, yy + 4, tag, { size: 12, weight: 'bold', anchor: 'start', fill: { C: '#1f5fa8', H: '#8e44ad', R: '#c0392b' }[tag] }))
    firstY ??= yy; lastY = yy
    rows.push([[id, label, sp, ap, nid], yy, net[nid]])
  })
  y += Math.max(rs.length * PIT, 44) + 16
}
// Refill age: its three inputs come from Refill (strobes), its output rstv is the starvation status
const RX = 330, RW = 190, ryy = y
const th = tab('install', 'Refill', X0, TW, 3, ryy)
S.inst('rage_box', inst.rage.type, 'box', RX, ryy - 18, RW, th, [], { fill: C.fill, did: 'rage' })
S.text(RX + RW - 10, ryy + 4, 'Refill age', { size: 13, weight: 'bold', anchor: 'end', fill: '#111' })
;[['wreq', 'bk_wreq', 'wreq'], ['rreq', 'bk_rreq', 'rreq'], ['beat', 'bk_rbeat', 'beat']].forEach(([ip, nid, rp], k) => {
  const yy = ryy + k * PIT
  S.port('install.' + ip, X0 + TW, yy, 'R', 'out', ip, { ctl: true, size: 12 })
  S.port('rage.' + rp, RX, yy, 'L', 'in', false, { ctl: true })
  late.push(() => S.text(RX + 8, yy + 4, rp, { size: 12, anchor: 'start', fill: '#333' }))
  rows.push([['install', 'Refill', ip, 'rage.' + rp, nid, 'rage'], yy, net[nid]])
})
// rstv: rage output on the right edge of the Refill age box, same row as the first input would collide: use row 4
const rsy = ryy + 3 * PIT
S.port('rage.rstv', RX + RW, ryy + PIT, 'R', 'out', 'rstv', { ctl: true, size: 12 })
S.port('adm.rstv', ADX, ryy + PIT, 'L', 'in', false, { ctl: true })
late.push(() => S.text(ADX + 8, ryy + PIT + 4, 'rstv', { size: 12, anchor: 'start', fill: '#333' }))
late.push(() => S.text(ADX + 64, ryy + PIT + 4, 'R', { size: 12, weight: 'bold', anchor: 'start', fill: '#c0392b' }))
lastY = ryy + 2 * PIT
y = ryy + th + 8
const boxTop = firstY - 34, boxBot = Math.max(lastY + 30, ryy + 2 * PIT + 30)
S.inst('adm', 'control', 'box', ADX, boxTop, ADW, boxBot - boxTop, [], {}); late.forEach(f => f())
const cx = ADX + ADW / 2 + 40, my = (boxTop + boxBot) / 2
S.text(cx, my - 60, 'Admission', { size: 16, weight: 'bold', anchor: 'middle' }); S.text(cx, my - 40, 'stall at S0 only', { size: 13, anchor: 'middle', fill: '#444' })
const tl = (dy, t, c) => S.text(ADX + 100, my + dy, t, { size: 12, anchor: 'start', fill: c })
tl(0, 'C  resource credit: free entries', '#1f5fa8'); tl(18, '    must exceed requests in S1..S3 (infl)', '#1f5fa8')
tl(42, 'H  set hazard: same set in flight, both', '#8e44ad'); tl(60, '    ways pending, waiters full, refill write', '#8e44ad')
tl(84, 'R  refill starvation bound', '#c0392b')
for (const [r, yy, n] of rows) {
  if (r[5] === 'rage') S.wire(r[4], n.payload_width_bits, r[0] + '.' + r[2], [{ to: r[3] }], { col: GREY, labelAt: [X0 + TW + 14, yy - 5, 'start'] })
  else S.wire(r[4], n.payload_width_bits, r[0] + '.' + r[2], [{ to: 'adm.' + r[3] }], { col: GREY, labelAt: [X0 + TW + 14, yy - 5, 'start'] })
}
S.wire('bk_rstv', 1, 'rage.rstv', [{ to: 'adm.rstv' }], { col: GREY, labelAt: [RX + RW + 14, ryy + PIT - 5, 'start'] })
// right side: In-flight sets (ins from go, cnt to infl) and Request FF (hold from stall)
const OX = ADX + ADW, TX = 1150, TWD = 160
const gy = firstY, iy = firstY + PIT, sy = boxBot - 56
S.port('adm.go', OX, gy, 'R', 'out', false, { ctl: true }); S.port('adm.infl', OX, iy, 'R', 'in', false, { ctl: true }); S.port('adm.stall', OX, sy, 'R', 'out', false, { ctl: true })
late2.push(() => { S.text(OX - 8, gy + 4, 'go', { size: 12, anchor: 'end', fill: '#333' }); S.text(OX - 8, iy + 4, 'infl', { size: 12, anchor: 'end', fill: '#333' }); S.text(OX - 8, sy + 4, 'stall', { size: 12, anchor: 'end', fill: '#333' }); S.text(OX - 56, iy + 4, 'C', { size: 12, weight: 'bold', anchor: 'end', fill: '#1f5fa8' }) })
S.inst('tab_ifs_o', 'memory', 'ram', TX, gy - 22, TWD, PIT + 44, [], { did: 'ifs' }); S.text(TX + TWD - 10, gy - 4 + 40, 'In-flight sets', { size: 13, weight: 'bold', anchor: 'end', fill: '#111' })
S.port('ifs.ins', TX, gy, 'L', 'in', 'ins', { ctl: true, size: 12 }); S.port('ifs.cnt', TX, iy, 'L', 'out', 'cnt', { ctl: true, size: 12 })
S.inst('tab_s0_o', 'register', 'register', TX, sy - 22, TWD, 44, [], { did: 's0' }); S.text(TX + TWD - 10, sy + 15, 'Request FF', { size: 13, weight: 'bold', anchor: 'end', fill: '#111' })
S.port('s0.hold', TX, sy, 'L', 'in', 'hold', { ctl: true, size: 12 })
S.port('TOP.full', TX + 30, sy + 70, 'L', 'out', false, { ctl: true })
S.text(TX + 40, sy + 74, 'full', { size: 13, weight: 'bold', anchor: 'start' }); S.text(TX + 40, sy + 92, 'to requester side', { size: 12, anchor: 'start', fill: '#444' })
S.wire('bk_go', 1, 'adm.go', [{ to: 'ifs.ins' }], { col: GREY, labelAt: [OX + 14, gy - 5, 'start'] })
S.wire('bk_infl', 3, 'ifs.cnt', [{ to: 'adm.infl' }], { col: GREY, labelAt: [TX - 14, iy - 5, 'end'] })
S.wire('bk_stall', 1, 'adm.stall', [{ to: 's0.hold' }, { to: 'TOP.full', via: [[OX + 40, sy], [OX + 40, sy + 70]] }], { col: GREY, labelAt: [OX + 14, sy - 5, 'start'] })
S.text(700, 36, 'Bank2 sheet 2/2: Admission, Refill age and the stall conditions', { size: 22, weight: 'bold' })
S.text(1320, 816, 'Sheet 2 of 2 (admission.svg). Sheet 1 (bank.svg) shows the data paths and the other ends of the nets drawn here.', { size: 12, anchor: 'end', cls: 'sheetref' })
const note = (yy, t) => S.text(30, yy, t, { size: 13, anchor: 'start', fill: '#333' })
note(y + 40, 'Each status net is one straight wire from its source; the tag C, H or R at each Admission pin gives the stall reason.')
note(y + 62, 'Admission admits a request (go) only when every credit and every set-hazard input allows it; any refusal raises stall.')
note(y + 84, 'stall holds Request FF and tells the requester side (full). All inputs are 1-bit flags except npend 2, infl 3, wfree 3, mfree 4.')
note(y + 106, 'Refill age counts cycles in which a refill waits for the array write port or the reply port; rstv = 1 stops admission.')
late2.forEach(f => f())
save(S, dir, 'admission')
