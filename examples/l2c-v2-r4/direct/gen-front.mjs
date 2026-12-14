// Sheet 1/2 (front side), floorplan v2 (round 7): requesters -> dispatch -> banks (one row per bank) -> response arbiter -> response FIFOs.
// Floorplan decision: the four banks are a column; the dispatch pins req[k] / busy[k] and the response arbiter pins rsp[k], e[k], g[k] sit at the
// y of bank k, so every one of the 4 x 5 bank nets is one straight horizontal wire and nothing crosses. Notation: notation.mjs (shared by all sheets).
import { Scene, save, loadIR, C } from './lib.mjs'
import { wireOpts, groupFrame, title, legend, markNotation } from './notation.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'L2C2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(1340, 930)
const key = e => (e.instance_id || 'TOP') + '.' + e.port_id
const BT = k => 112 + 104 * k, BH = 90, DT = 98, DB = 578
const DX = 410, DW = 110, BX = DX + DW + 70, BW = 176, RX = BX + BW + 90, RW = 120, FX = RX + RW + 42, FW = 140, PX = FX + FW + 112
const topPort = (id, x, y, dir, side, ctl) => { S.port('TOP.' + id, x, y, side, dir, false, { ctl }); S.text(side === 'L' ? x - 6 : x + 8, y + 4, id, { size: 13, anchor: side === 'L' ? 'end' : 'start', fill: '#222', weight: 'bold' }) }
for (let j = 0; j < 4; j++) {
  S.inst('b' + j, 'module', 'box', BX, BT(j), BW, BH, ['Bank ' + j, '32 KiB, 2-way'], { fill: C.bank, ty: BT(j) + 36 })
  S.port(`b${j}.req`, BX, BT(j) + 24, 'L', 'in', 'req'); S.port(`b${j}.full`, BX, BT(j) + 64, 'L', 'out', 'full', { ctl: true })
  S.port(`b${j}.rsp`, BX + BW, BT(j) + 18, 'R', 'out', 'rsp'); S.port(`b${j}.rspe`, BX + BW, BT(j) + 44, 'R', 'out', 'rspe', { ctl: true }); S.port(`b${j}.rsp_gnt`, BX + BW, BT(j) + 70, 'R', 'in', 'rsp_gnt', { ctl: true })
}
S.inst('issue', 'switch', 'arb', DX, DT, DW, DB - DT, ['Dispatch', '2 to 4, RR'], { ty: 316 })
for (const r of [0, 1]) {
  const o = r * 250, y = 132 + o
  topPort('req' + r, 74, y, 'in', 'L'); topPort('req' + r + '_v', 74, y + 22, 'in', 'L', true); topPort('req' + r + '_rdy', 74, y + 68, 'out', 'L', true)
  S.inst('rq' + r, 'fifo', 'fifo', 140, y - 40, 120, 90, ['Req FIFO ' + r, '4 x 200'], { ty: y - 23, lh: 16, size: 14, cells: [46, 96, 58] })
  S.port(`rq${r}.in`, 140, y, 'L', 'in', 'in'); S.port(`rq${r}.push`, 140, y + 22, 'L', 'in', 'push', { ctl: true })
  S.port(`rq${r}.out`, 260, y, 'R', 'out', 'out')
  S.port(`rq${r}.full`, 164, y + 50, 'B', 'out', 'full', { ctl: true }); S.port(`rq${r}.pop`, 202, y + 50, 'B', 'in', 'pop', { ctl: true }); S.port(`rq${r}.empty`, 238, y + 50, 'B', 'out', 'empty', { ctl: true })
  S.inst('rdy' + r, 'compute', 'inv', 112, y + 55, 40, 26, [], { flip: true })
  S.port(`rdy${r}.a`, 152, y + 68, 'R', 'in', false, { ctl: true }); S.port(`rdy${r}.y`, 112, y + 68, 'L', 'out', false, { ctl: true })
  S.text(138, y + 96, 'NOT full', { size: 12, fill: '#444' })
  S.inst('bs' + r, 'compute', 'box', 304, y + 62, 84, 40, ['Bank select', 'PA[7:6]'], { size: 12, lh: 15 })
  S.port(`bs${r}.req`, 304, y + 82, 'L', 'in', false); S.port(`bs${r}.sel`, 388, y + 82, 'R', 'out', false, { ctl: true })
  S.port(`issue.in${r}`, DX, y, 'L', 'in', 'in' + r); S.port(`issue.sel${r}`, DX, y + 82, 'L', 'in', 'sel' + r, { ctl: true })
  S.port(`issue.e${r}`, DX, y + 120, 'L', 'in', 'e' + r, { ctl: true }); S.port(`issue.pop${r}`, DX, y + 158, 'L', 'out', 'pop' + r, { ctl: true })
}
for (let j = 0; j < 4; j++) { S.port(`issue.req${j}`, DX + DW, BT(j) + 24, 'R', 'out', 'req' + j); S.port(`issue.busy${j}`, DX + DW, BT(j) + 64, 'R', 'in', 'busy' + j, { ctl: true }) }
S.inst('reply', 'switch', 'arb', RX, DT, RW, DB - DT, ['Response', '4 to 2, RR'], { ty: 316 })
for (let j = 0; j < 4; j++) { S.port(`reply.rsp${j}`, RX, BT(j) + 18, 'L', 'in', 'rsp' + j); S.port(`reply.e${j}`, RX, BT(j) + 44, 'L', 'in', 'e' + j, { ctl: true }); S.port(`reply.g${j}`, RX, BT(j) + 70, 'L', 'out', 'g' + j, { ctl: true }) }
for (let r = 0; r < 2; r++) {
  const o = r * 250, y = 132 + o
  S.port(`reply.out${r}`, RX + RW, y, 'R', 'out', 'out' + r); S.port(`reply.push${r}`, RX + RW, y + 22, 'R', 'out', 'push' + r, { ctl: true }); S.port(`reply.f${r}`, RX + RW, y + 44, 'R', 'in', 'f' + r, { ctl: true })
  S.inst('rs' + r, 'fifo', 'fifo', FX, y - 34, FW, 100, ['Rsp FIFO ' + r, '4 x 144'], { ty: y + 3, lh: 16, size: 14, cells: [50, 100, 60] })
  S.port(`rs${r}.in`, FX, y, 'L', 'in', 'in'); S.port(`rs${r}.push`, FX, y + 22, 'L', 'in', 'push', { ctl: true }); S.port(`rs${r}.full`, FX, y + 44, 'L', 'out', 'full', { ctl: true })
  S.port(`rs${r}.pop`, FX + FW - 26, y - 34, 'T', 'in', 'pop', { ctl: true })
  S.port(`rs${r}.out`, FX + FW, y, 'R', 'out', 'out'); S.port(`rs${r}.empty`, FX + FW, y + 44, 'R', 'out', 'empty', { ctl: true })
  S.inst('rsv' + r, 'compute', 'inv', FX + FW + 22, y + 31, 40, 26, [])
  S.port(`rsv${r}.a`, FX + FW + 22, y + 44, 'L', 'in', false, { ctl: true }); S.port(`rsv${r}.y`, FX + FW + 62, y + 44, 'R', 'out', false, { ctl: true })
  S.text(FX + FW + 42, y + 74, 'NOT empty', { size: 12, fill: '#444' })
  topPort('rsp' + r, PX, y, 'out', 'R'); topPort('rsp' + r + '_v', PX, y + 44, 'out', 'R', true); topPort('rsp' + r + '_rdy', PX, y - 46, 'in', 'R', true)
}
const RRY = 620
const rr = (id, x) => { S.inst(id, 'register', 'register', x, RRY, 110, 52, ['RR pointer'], { size: 13, ty: RRY + 30 }) }
rr('rp_issue', DX); rr('rp_reply', RX)
;[['issue', DX, 'rp_issue'], ['reply', RX, 'rp_reply']].forEach(([a, x, b]) => [['nptr', 18, 'out', 'd', 'in'], ['fire', 55, 'out', 'en', 'in'], ['ptr', 94, 'in', 'q', 'out']].forEach(([p, ox, d1, q, d2]) => { S.port(`${a}.${p}`, x + ox, DB, 'B', d1, p, { ctl: true }); S.port(`${b}.${q}`, x + ox, RRY, 'T', d2, q, { ctl: true }) }))
const done = new Set()
const W = (id, sinks, o = {}) => { done.add(id); const n = net[id]; S.wire(id, n.payload_width_bits, key(n.source), sinks.map(s => (typeof s === 'string' ? { to: s } : s)), wireOpts(id, n.payload_width_bits, o)) }
const gx1 = DX + DW + 36, gx2 = RX - 40, fx = RX + RW + 23
for (const r of [0, 1]) {
  const o = r * 250, y = 132 + o
  W('t_req' + r, [{ to: `rq${r}.in` }], { labelAt: [91, y - 5] })
  W('t_reqv' + r, [{ to: `rq${r}.push` }], { labelAt: [91, y + 17] })
  W('t_full' + r, [{ to: `rdy${r}.a`, via: [[164, y + 68]] }], { labelAt: [168, y + 64, 'start'] })
  W('t_rdy' + r, [{ to: `TOP.req${r}_rdy` }], { labelAt: [93, y + 63, 'middle'] })
  W('t_q' + r, [{ to: `issue.in${r}` }, { to: `bs${r}.req`, via: [[280, y], [280, y + 82]] }], { labelAt: [276, y - 5] })
  W('t_qe' + r, [{ to: `issue.e${r}`, via: [[238, y + 120]] }], { labelAt: [330, y + 115] })
  W('t_sel' + r, [{ to: `issue.sel${r}` }], { labelAt: [399, y + 77] })
  W('t_pop' + r, [{ to: `rq${r}.pop`, via: [[202, y + 158]] }], { labelAt: [330, y + 153] })
  W('t_o' + r, [{ to: `rs${r}.in` }], { labelAt: [fx, y - 5] })
  W('t_push' + r, [{ to: `rs${r}.push` }], { labelAt: [fx, y + 17] })
  W('t_rsf' + r, [{ to: `reply.f${r}` }], { labelAt: [fx, y + 39] })
  W('t_rsp' + r, [{ to: `TOP.rsp${r}` }], { labelAt: [FX + FW + 60, y - 5] })
  W('t_rse' + r, [{ to: `rsv${r}.a` }], { labelAt: [FX + FW + 11, y + 39] })
  W('t_rspv' + r, [{ to: `TOP.rsp${r}_v` }], { labelAt: [PX - 14, y + 39] })
  W('t_rrdy' + r, [{ to: `rs${r}.pop`, mode: 'HV' }], { labelAt: [PX - 40, y - 51] })
}
for (let j = 0; j < 4; j++) {
  W(`t_b${j}req`, [{ to: `b${j}.req` }], { labelAt: [gx1 + 4, BT(j) + 19] })
  W(`t_b${j}full`, [{ to: `issue.busy${j}` }], { labelAt: [gx1 + 4, BT(j) + 59] })
  W(`t_b${j}rsp`, [{ to: `reply.rsp${j}` }], { labelAt: [gx2 + 4, BT(j) + 13] })
  W(`t_b${j}rse`, [{ to: `reply.e${j}` }], { labelAt: [gx2 + 4, BT(j) + 39] })
  W(`t_b${j}rsg`, [{ to: `b${j}.rsp_gnt` }], { labelAt: [gx2 + 4, BT(j) + 65] })
}
for (const [a, b] of [['t_isn', 'rp_issue.d'], ['t_ise', 'rp_issue.en'], ['t_isp', 'issue.ptr'], ['t_rpn', 'rp_reply.d'], ['t_rpe', 'rp_reply.en'], ['t_rpp', 'reply.ptr']]) W(a, [{ to: b }])
// ---- frames, title, legend, notes ----
groupFrame(S, 'Admission', 108, 62, 480, 650, ['rq0', 'rq1', 'rdy0', 'rdy1', 'bs0', 'bs1', 'issue', 'rp_issue'])
groupFrame(S, 'Response egress', RX - 20, 62, PX - 8 - RX + 20, 650, ['reply', 'rs0', 'rs1', 'rsv0', 'rsv1', 'rp_reply'], true)
title(S, 'Sheet 2/5: L2C2 front side: requesters, dispatch, 4 banks, responses', 'Other sheets: 1 overview.svg, 3 mem.svg (memory side), 4 bank.svg and 5 admission.svg (bank internals).')
const LH = legend(S, 20, 730, 628, { roles: ['payload', 'valid', 'empty', 'back'], ifaces: ['rq', 'rsp', 'fe'], symbols: ['inv', 'fifo', 'rr'] })
const note = (y, t, b) => S.text(690, y, t, { size: 13, anchor: 'start', fill: '#333', weight: b ? 'bold' : 'normal' })
note(746, 'Reading guide', true)
note(768, 'Each bank is one row: dispatch req[k] / busy[k] and arbiter rsp[k], e[k], g[k]', 0)
note(786, 'sit at the height of bank k, so every bank wire is straight. Widths in bits.', 0)
note(808, 'busy[k] = bank k full, 1 = no space (dashed, back). empty (dotted) 1 = no data.', 0)
note(830, 'RR pointers: nptr = next pointer, fire = grant taken, ptr = current pointer;', 0)
note(848, 'the register loads nptr only when fire is high. A requester queue pops in order,', 0)
note(866, 'so a busy head blocks younger requests (head-of-line, accepted).', 0)
note(888, 'Not modelled: memory READY, errors, coherence.', 0)
const rule = (x, y, head, lines) => { S.text(x, y, head, { size: 12, anchor: 'start', fill: '#111', weight: 'bold' }); lines.forEach((t, i) => S.text(x, y + 16 + i * 15, t, { size: 12, anchor: 'start', fill: '#333' })) }
rule(1004, 505, 'Response arbiter rule (text, no net)', ['Requester r = requester ID field of rsp', '(bit numbers: spec gap), one of 2.', 'g[k] = 1 only if that Rsp FIFO is not', 'full (f[r] = 0); a loser keeps its entry', 'in the bank Response Q. RR among banks.'])
rule(598, 540, 'Dispatch pop rule (text, no net)', ['pop[r] = 1 only if queue r is not empty', '(e[r] = 0) and its bank k = sel[r] is', 'not full (busy[k] = 0). Both requesters', 'compete per bank, round robin; a loser', 'stays queued (head-of-line blocking).'])
S.H = 730 + LH + 12
S.W = PX + 78
markNotation(S)
save(S, dir, 'front')
console.log('drawn nets', done.size, 'of', ir.nets.length, 'height', S.H)
