// Sheet 2 of the Bank2 view (round 8): Admission with every input and output.
// Each status net is one straight wire from its source pin to the Admission pin of the same row. Source tabs are stacked as cells
// (28 px per pin, 6 px between tabs) so Admission is only as tall as its pins. C/H/R tags are neutral (black): colour is reserved for interfaces.
import { Scene, save, loadIR, C } from './lib.mjs'
import { fileURLToPath } from 'node:url'
import { wireOpts, groupFrame, title, legend, markNotation } from './notation.mjs'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'Bank2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const inst = Object.fromEntries(ir.instances.map(i => [i.id, i]))
const pd = (id, p) => inst[id].ports.find(q => q.id === p).direction
const PIT = 28, GAP = 8, TX = 20, TW = 140, ADX = 300, ADW = 215, RX = 190, RW = 82
const Y0 = 196
const SYM = { fifo: 'fifo', memory: 'ram' }
// tabs: [instance, title, rows[[source pin, admission pin, net, tag]]]
const TABS = [
  ['array', 'Arrays', [['lqf', 'lqf', 'bk_lqf', 'C'], ['pq', 'npend', 'bk_pq', 'H']]],
  ['miss', 'MSHR file', [['nfree', 'mfree', 'bk_mfree', 'C'], ['full', 'mfull', 'bk_mfull', 'C'], ['wfull', 'wcf', 'bk_wcf', 'H']]],
  ['wbuf', 'WB buffer', [['nfree', 'wfree', 'bk_wfree', 'C'], ['full', 'wfull', 'bk_wfull', 'C']]],
  ['rsq', 'Response Q', [['full', 'rfull', 'bk_rsqf', 'C']]],
  ['sscmp', 'Same-set', [['sset', 'sset', 'bk_sset', 'H']]],
  ['rcmp', 'Refill vs S0', [['rcf', 'rcf', 'bk_rcf', 'H']]],
]
const S = new Scene(1000, 660)
const late = []
let y = Y0, firstY = null, lastY = null
const admRows = []   // [row y, admission pin, tag]
const tab = (id, label, x, w, rs, ys, ty0) => {
  const h = id === 'rsq' ? 44 : 30 + (rs - 1) * PIT + 6, top = ty0
  S.inst('tab_' + id, inst[id].type, SYM[inst[id].type] || 'box', x, top, w, h, [], { fill: inst[id].type === 'module' ? C.bank : C.fill, did: id })
  S.text(x + (SYM[inst[id].type] === 'ram' ? 28 : 10), top + 16, label, { size: 13, weight: 'bold', anchor: 'start', fill: '#111' })
  return h
}
for (const [id, label, rs] of TABS) {
  const top = y, h = tab(id, label, TX, TW, rs.length, 0 + y, top)
  rs.forEach(([sp, ap, nid, tag], k) => {
    const yy = top + 16 + k * PIT
    S.port(id + '.' + sp, TX + TW, yy, 'R', pd(id, sp), sp, { ctl: true, size: 12 })
    S.port('adm.' + ap, ADX, yy, 'L', 'in', false, { ctl: true })
    late.push(() => S.text(ADX + 7, yy + 4, ap, { size: 12, anchor: 'start', fill: '#333' }))
    late.push(() => S.text(ADX + 62, yy + 4, tag, { size: 12, weight: 'bold', anchor: 'start', fill: '#111' }))
    firstY ??= yy; lastY = yy
    admRows.push([[id, sp, ap, nid], yy])
  })
  y += h + GAP
}
// Refill (three strobes) feeds Refill age; its output rstv is the starvation status
{
  const top = y, h = 36 + 2 * PIT + 20
  S.inst('tab_install', inst.install.type, 'box', TX, top, 100, h, [], { fill: C.bank, did: 'install' })
  S.text(TX + 10, top + 16, 'Refill', { size: 13, weight: 'bold', anchor: 'start', fill: '#111' })
  S.inst('rage_box', inst.rage.type, 'box', RX, top, RW, h, [], { fill: C.fill, did: 'rage' })
  S.text(RX + RW / 2, top + 16, 'Refill age', { size: 13, weight: 'bold', anchor: 'middle', fill: '#111' })
  const y1 = top + 36
  ;[['wreq', 'bk_wreq'], ['rreq', 'bk_rreq'], ['beat', 'bk_rbeat']].forEach(([p, nid], k) => {
    const yy = y1 + k * PIT
    S.port('install.' + p, TX + 100, yy, 'R', 'out', p, { ctl: true, size: 12 })
    S.port('rage.' + p, RX, yy, 'L', 'in', false, { ctl: true })
    late.push(() => S.text(RX + 7, yy + 4, p, { size: 12, anchor: 'start', fill: '#333' }))
    late.push(() => S.wire(nid, 1, 'install.' + p, [{ to: 'rage.' + p }], wireOpts(nid, 1, { labelAt: [TX + 100 + 14, yy - 5, 'start'] })))
  })
  const ry = y1 + PIT
  S.port('rage.rstv', RX + RW, ry, 'R', 'out', 'rstv', { ctl: true, size: 12 })
  S.port('adm.rstv', ADX, ry, 'L', 'in', false, { ctl: true })
  late.push(() => S.text(ADX + 7, ry + 4, 'rstv', { size: 12, anchor: 'start', fill: '#333' }))
  late.push(() => S.text(ADX + 62, ry + 4, 'R', { size: 12, weight: 'bold', anchor: 'start', fill: '#111' }))
  late.push(() => S.wire('bk_rstv', 1, 'rage.rstv', [{ to: 'adm.rstv' }], wireOpts('bk_rstv', 1, { labelAt: [RX + RW + 12, ry - 5, 'start'] })))
  lastY = ry; y = top + h
}
const boxTop = firstY - 26, boxBot = lastY + 26
S.inst('adm', 'control', 'box', ADX, boxTop, ADW, boxBot - boxTop, [], {})
late.forEach(f => f())
const cx = ADX + ADW / 2 + 40, my = (boxTop + boxBot) / 2
S.text(cx, my - 8, 'Admission', { size: 16, weight: 'bold', anchor: 'middle' }); S.text(cx, my + 10, 'stall at S0 only', { size: 13, anchor: 'middle', fill: '#444' })
for (const [r, yy] of admRows) { const [id, sp, ap, nid] = r; S.wire(nid, net[nid].payload_width_bits, id + '.' + sp, [{ to: 'adm.' + ap }], wireOpts(nid, net[nid].payload_width_bits, { labelAt: [TX + TW + 14, yy - 5, 'start'] })) }
// right side: In-flight sets (ins <- go, cnt -> infl), Request FF (hold <- stall), full to the requester side
const OX = ADX + ADW, RTX = 625, RTW = 150
const gy = firstY, iy = firstY + PIT, sy = lastY - 20
S.port('adm.go', OX, gy, 'R', 'out', false, { ctl: true }); S.port('adm.infl', OX, iy, 'R', 'in', false, { ctl: true }); S.port('adm.stall', OX, sy, 'R', 'out', false, { ctl: true })
S.text(OX - 7, gy + 4, 'go', { size: 12, anchor: 'end', fill: '#333' }); S.text(OX - 7, iy + 4, 'infl', { size: 12, anchor: 'end', fill: '#333' }); S.text(OX - 7, sy + 4, 'stall', { size: 12, anchor: 'end', fill: '#333' })
S.inst('tab_ifs_o', 'memory', 'ram', RTX, gy - 22, RTW, 2 * PIT + 40, [], { did: 'ifs' }); S.text(RTX + RTW - 8, gy - 22 + 2 * PIT + 40 - 10, 'In-flight sets', { size: 13, weight: 'bold', anchor: 'end', fill: '#111' })
S.port('ifs.ins', RTX, gy, 'L', 'in', 'ins', { ctl: true, size: 12 }); S.port('ifs.cnt', RTX, iy, 'L', 'out', 'cnt', { ctl: true, size: 12 })
S.inst('tab_s0_o', 'register', 'register', RTX, sy - 22, RTW, 44, [], { did: 's0' }); S.text(RTX + RTW - 8, sy - 22 + 16, 'Request FF', { size: 13, weight: 'bold', anchor: 'end', fill: '#111' })
S.port('s0.hold', RTX, sy, 'L', 'in', 'hold', { ctl: true, size: 12 })
S.port('TOP.full', RTX, sy + 52, 'L', 'out', false, { ctl: true })
S.text(RTX + 10, sy + 56, 'full', { size: 13, weight: 'bold', anchor: 'start' }); S.text(RTX + 40, sy + 56, 'to requester side', { size: 12, anchor: 'start', fill: '#444' })
S.wire('bk_go', 1, 'adm.go', [{ to: 'ifs.ins' }], wireOpts('bk_go', 1, { labelAt: [OX + 14, gy - 5, 'start'] }))
S.wire('bk_infl', 3, 'ifs.cnt', [{ to: 'adm.infl' }], wireOpts('bk_infl', 3, { labelAt: [RTX - 14, iy - 5, 'end'] }))
S.wire('bk_stall', 1, 'adm.stall', [{ to: 's0.hold' }, { to: 'TOP.full', via: [[OX + 40, sy], [OX + 40, sy + 52]] }], wireOpts('bk_stall', 1, { labelAt: [OX + 14, sy - 5, 'start'] }))
// reading key and notes
const kx = 560, ky = my - 12
groupFrame(S, 'Tags in Admission', kx - 12, ky - 22, 450, 126, ['adm'])
;[['C', 'credit: free entries must exceed requests in S1..S3'], ['H', 'hazard: same set in flight, both ways pending,'], ['', '    waiters full, or a refill write'], ['R', 'refill starvation bound (Refill age)']].forEach(([t, d], i) => {
  S.text(kx, ky + 8 + i * 20, t, { size: 13, weight: 'bold', anchor: 'start', fill: '#111' }); S.text(kx + 22, ky + 8 + i * 20, d, { size: 12, anchor: 'start', fill: '#222' })
})
const note = (yy, t) => S.text(30, yy, t, { size: 12, anchor: 'start', fill: '#333' })
const ny = Math.max(boxBot, sy + 60) + 34
note(ny, 'Admission admits a request (go) only when every credit and hazard input allows it; any refusal raises stall.')
note(ny + 18, 'stall holds Request FF and tells the requester side (full). Inputs are 1-bit flags except npend 2, infl 3, wfree 3, mfree 4.')
note(ny + 36, 'Refill age counts cycles in which a refill waits for the array write port or the reply port; rstv = 1 stops admission.')
title(S, 'Bank2 sheet 2/2: Admission, Refill age and the stall conditions')
legend(S, 330, 52, 640, { roles: ['valid', 'back'], ifaces: ['rq', 'rd', 'wb', 'rsp', 'fl', 'fe'], compact: true })
S.text(980, ny + 36 + 24, 'Sheet 2 of 2 (admission.svg). Sheet 1 (bank.svg) shows the data paths and the other ends of the nets drawn here.', { size: 12, anchor: 'end', cls: 'sheetref' })
S.H = ny + 36 + 34
markNotation(S)
save(S, dir, 'admission')
