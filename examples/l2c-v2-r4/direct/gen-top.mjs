// Direct drawing of L2C2 top level (concept 2: banks in a row, front shared blocks above,
// memory-side shared blocks below). Coordinates are chosen here by hand; nets are taken from the IR
// only to look up ids/widths/endpoints (so every drawn wire carries the IR net id).
import { Scene, Router, save, loadIR, C } from './lib.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'L2C2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(2560, 1480)
const key = e => (e.instance_id || 'TOP') + '.' + e.port_id

// ---- banks ----
const BX = j => 600 + 324 * j, BY = 564, BW = 240, BH = 150
const topP = [['req', 24, 'in'], ['full', 72, 'out'], ['rsp', 120, 'out'], ['rspe', 168, 'out'], ['rsp_gnt', 216, 'in']]
const botP = ['mrq', 'mrqe', 'rd_gnt', 'mwb', 'mwbv', 'wb_gnt', 'fill', 'fillv', 'fqfull', 'ack']
const botDir = { mrq: 'out', mrqe: 'out', rd_gnt: 'in', mwb: 'out', mwbv: 'out', wb_gnt: 'in', fill: 'in', fillv: 'in', fqfull: 'out', ack: 'in' }
const bx = (j, o) => BX(j) + o
for (let j = 0; j < 4; j++) {
  S.inst('b' + j, 'module', 'box', BX(j), BY, BW, BH, ['Bank ' + j, '32 KiB, 2-way', 'MSHR 8, WB 4'], { fill: C.bank, ty: BY + 52 })
  for (const [p, o, d] of topP) { S.port(`b${j}.${p}`, bx(j, o), BY, 'T', d, p, { ctl: p !== 'req' && p !== 'rsp' }) }
  botP.forEach((p, i) => { const x = bx(j, 12 + 24 * i); S.port(`b${j}.${p}`, x, BY + BH, 'B', botDir[p], false, { ctl: !['mrq', 'mwb', 'fill'].includes(p) }); S.vlab(x + 4, BY + BH - 8, p) })
}

// ---- front-left: requesters ----
const topPort = (id, x, y, dir, lx, anchor, ctl) => { S.port('TOP.' + id, x, y, anchor === 'start' ? 'L' : 'R', dir, false, { ctl }); S.text(lx, y - 8, id, { size: 13, anchor, fill: '#222', weight: 'bold' }) }
for (const r of [0, 1]) {
  const o = r * 230
  topPort('req' + r, 40, 110 + o, 'in', 8, 'start')
  topPort('req' + r + '_v', 40, 132 + o, 'in', 8, 'start', true)
  topPort('req' + r + '_rdy', 40, r ? 290 : 190, 'out', 8, 'start', true)
  S.inst('rq' + r, 'fifo', 'fifo', 100, 90 + o, 150, 62, ['Req FIFO ' + r, '4 x 200'], { ty: 110 + o })
  S.port(`rq${r}.in`, 100, 110 + o, 'L', 'in', 'in')
  S.port(`rq${r}.push`, 100, 132 + o, 'L', 'in', 'push', { ctl: true })
  S.port(`rq${r}.pop`, 140, r ? 152 + o : 90, r ? 'B' : 'T', 'in', false, { ctl: true })
  S.port(`rq${r}.out`, 250, 110 + o, 'R', 'out', 'out')
  S.port(`rq${r}.empty`, 250, 134 + o, 'R', 'out', 'empty', { ctl: true })
  S.port(`rq${r}.full`, 140, r ? 90 + o : 152, r ? 'T' : 'B', 'out', false, { ctl: true })
  const ry = r ? 275 : 175
  S.inst('rdy' + r, 'compute', 'inv', 80, ry, 60, 30, [], { flip: true })
  S.text(110, ry + (r ? -8 : 48), 'Ready = NOT full', { size: 12, fill: '#444' })
  S.port(`rdy${r}.a`, 140, ry + 15, 'R', 'in', false, { ctl: true })
  S.port(`rdy${r}.y`, 80, ry + 15, 'L', 'out', false, { ctl: true })
  S.inst('bs' + r, 'compute', 'box', 310, 150 + o, 100, 40, ['Bank select', 'PA[7:6]'], { size: 13, lh: 15 })
  S.port(`bs${r}.req`, 310, 170 + o, 'L', 'in', false)
  S.port(`bs${r}.sel`, 410, 170 + o, 'R', 'out', false, { ctl: true })
}
// issue
S.inst('issue', 'switch', 'arb', 470, 90, 150, 360, ['Bank dispatch', '2 x 4, RR', 'per bank'], { ty: 270 })
const iss = (p, y, dir, ctl = true) => S.port('issue.' + p, 470, y, 'L', dir, p, { ctl })
iss('in0', 110, 'in', false); iss('e0', 134, 'in'); iss('sel0', 170, 'in')
iss('in1', 340, 'in', false); iss('e1', 364, 'in'); iss('sel1', 400, 'in')
S.port('issue.pop0', 500, 90, 'T', 'out', false, { ctl: true })
S.port('issue.pop1', 490, 450, 'B', 'out', false, { ctl: true })
;[0, 1, 2, 3].forEach(j => { S.port('issue.busy' + j, 525 + 22 * j, 450, 'B', 'in', false, { ctl: true }); S.vlab(525 + 22 * j + 4, 442, 'busy' + j, 11) })
const ISSY = { 3: 120, 2: 200, 1: 280, 0: 360 }
;[0, 1, 2, 3].forEach(j => { S.port('issue.req' + j, 620, ISSY[j], 'R', 'out', 'req' + j, { }) })

// ---- front-right: response ----
S.inst('reply', 'switch', 'arb', 1900, 90, 160, 320, ['Response', 'arbiter', '4 x 2, RR'], { ty: 250 })
for (let j = 0; j < 4; j++) {
  ;[['rsp', 'in', false], ['e', 'in', true], ['g', 'out', true]].forEach(([p, d, c], i) => S.port(`reply.${p === 'rsp' ? 'rsp' + j : p + j}`, 1900, 115 + 24 * (3 * j + i), 'L', d, (p === 'rsp' ? 'rsp' : p) + j, { ctl: c, size: 11 }))
}
for (let r = 0; r < 2; r++) {
  const o = r * 160, y0 = 115 + o
  S.port(`reply.out${r}`, 2060, y0, 'R', 'out', 'out' + r, { size: 11 })
  S.port(`reply.push${r}`, 2060, y0 + 24, 'R', 'out', 'push' + r, { ctl: true, size: 11 })
  S.port(`reply.f${r}`, 2060, y0 + 48, 'R', 'in', 'f' + r, { ctl: true, size: 11 })
  S.inst('rs' + r, 'fifo', 'fifo', 2110, 90 + o, 150, 90, ['Rsp FIFO ' + r, '4 x 144'], { ty: 110 + o })
  S.port(`rs${r}.in`, 2110, y0, 'L', 'in', 'in', { size: 11 })
  S.port(`rs${r}.push`, 2110, y0 + 24, 'L', 'in', 'push', { ctl: true, size: 11 })
  S.port(`rs${r}.full`, 2110, y0 + 48, 'L', 'out', 'full', { ctl: true, size: 11 })
  S.port(`rs${r}.pop`, 2185, 90 + o, 'T', 'in', false, { ctl: true })
  S.port(`rs${r}.out`, 2260, y0, 'R', 'out', 'out', { size: 11 })
  S.port(`rs${r}.empty`, 2260, y0 + 36, 'R', 'out', 'empty', { ctl: true, size: 11 })
  S.inst('rsv' + r, 'compute', 'inv', 2290, 160 + o + 0, 50, 26, [])
  S.text(2315, 205 + o, 'Valid = NOT empty', { size: 11, fill: '#444' })
  S.port(`rsv${r}.a`, 2290, 173 + o, 'L', 'in', false, { ctl: true })
  S.port(`rsv${r}.y`, 2340, 173 + o, 'R', 'out', false, { ctl: true })
  topPort('rsp' + r, 2420, y0, 'out', 2430, 'start')
  topPort('rsp' + r + '_v', 2420, 173 + o, 'out', 2430, 'start', true)
  topPort('rsp' + r + '_rdy', 2420, r ? 225 : 60, 'in', 2430, 'start', true)
}

// ---- memory side ----
const MY = 990, MH = 90
// arbiters: plain rectangles; demuxes: slim vertical symbols (width fixed, height follows pin count)
const arbs = [['mrd', 564, ['Mem read arb', '4 to 1, RR'], ['i', 'e', 'g']], ['mwr', 936, ['Mem write arb', '4 to 1, RR'], ['i', 'v', 'g']]]
const dirOf = { i: 'in', e: 'in', v: 'in', g: 'out', o: 'out', fv: 'out', f: 'in' }
for (const [id, x, lines, ps] of arbs) {
  S.inst(id, 'switch', 'arb', x, MY, 312, MH, lines, { ty: MY + 66 })
  for (let j = 0; j < 4; j++) ps.forEach((p, i) => {
    const px = x + 18 + 24 * (3 * j + i)
    S.port(`${id}.${p}${j}`, px, MY, 'T', dirOf[p], false, { ctl: p !== 'i' })
    S.vlab(px + 4, MY + 48, p + j, 12)
  })
}
S.inst('fdemux', 'switch', 'demux', 1704, 732, 36, 288, ['Fill', 'demux'].map(t => ''), {})
S.text(1722, 1040, 'Fill demux', { size: 14, weight: 'bold' }); S.text(1722, 1056, 'by bank bits', { size: 12 })
for (let j = 0; j < 4; j++) ['o', 'fv', 'f'].forEach((p, i) => { const py = 750 + 24 * (3 * j + i); S.port(`fdemux.${p}${j}`, 1704, py, 'L', dirOf[p], false, { ctl: p !== 'o' }); S.text(1712, py + 4, p + j, { size: 12, anchor: 'start' }) })
S.inst('akdemux', 'switch', 'demux', 1704, 1068, 36, 120, [], {})
S.text(1722, 1208, 'Ack demux', { size: 14, weight: 'bold' })
for (let j = 0; j < 4; j++) { const py = 1086 + 24 * j; S.port(`akdemux.o${j}`, 1704, py, 'L', 'out', false, { ctl: false }); S.text(1712, py + 4, 'o' + j, { size: 12, anchor: 'start' }) }
const memBot = (id, p, x, dir, ctl) => { S.port(`${id}.${p}`, x, MY + MH, 'B', dir, false, { ctl }); S.text(x, MY + MH - 6, p, { size: 12, fill: '#333' }) }
memBot('mrd', 'o', 702, 'out'); memBot('mrd', 'ov', 780, 'out', true)
memBot('mwr', 'o', 1074, 'out'); memBot('mwr', 'ov', 1152, 'out', true)
const sideR = (id, p, y, dir, ctl) => { S.port(`${id}.${p}`, 1740, y, 'R', dir, false, { ctl }); S.text(1734, y + 4, p, { size: 12, anchor: 'end' }) }
sideR('fdemux', 'in', 762, 'in'); sideR('fdemux', 'v', 810, 'in', true); sideR('fdemux', 'rdy', 858, 'out', true)
sideR('akdemux', 'in', 1110, 'in')
const TY = 1230
const mp = (id, x, dir, ctl) => { S.port('TOP.' + id, x, TY, 'B', dir, false, { ctl }); S.text(x, TY + 22, id, { size: 13, weight: 'bold' }) }
mp('mem_rd', 702, 'out'); mp('mem_rd_v', 780, 'out', true); mp('mem_wr', 1074, 'out'); mp('mem_wr_v', 1152, 'out', true)
const tr = (id, y, dir, ctl) => { S.port('TOP.' + id, 1830, y, 'R', dir, false, { ctl }); S.text(1840, y + 4, id, { size: 13, weight: 'bold', anchor: 'start' }) }
tr('mem_fill', 762, 'in'); tr('mem_fill_v', 810, 'in', true); tr('mem_fill_rdy', 858, 'out', true); tr('mem_ack', 1110, 'in')

// ---- RR pointer registers (next to their arbiters, short straight wires) ----
const rp = (id, x, y, w, h) => S.inst(id, 'register', 'register', x, y, w, h, [id === 'rp_issue' ? 'RR' : 'RR pointer'], { size: 13, ty: y + h / 2 - 4 })
rp('rp_issue', 640, 132, 66, 52)
S.port('issue.nptr', 620, 142, 'R', 'out', false, { ctl: true }); S.port('issue.fire', 620, 160, 'R', 'out', false, { ctl: true }); S.port('issue.ptr', 620, 178, 'R', 'in', false, { ctl: true })
S.port('rp_issue.d', 640, 142, 'L', 'in', false, { ctl: true }); S.port('rp_issue.en', 640, 160, 'L', 'in', false, { ctl: true }); S.port('rp_issue.q', 640, 178, 'L', 'out', false, { ctl: true })
rp('rp_reply', 1900, 470, 150, 50)
;[['nptr', 1920, 'out', 'd', 'in'], ['fire', 1960, 'out', 'en', 'in'], ['ptr', 2000, 'in', 'q', 'out']].forEach(([a, x, d1, b, d2]) => { S.port('reply.' + a, x, 410, 'B', d1, false, { ctl: true }); S.port('rp_reply.' + b, x, 470, 'T', d2, false, { ctl: true }) })
rp('rp_mrd', 800, 1110, 90, 50); rp('rp_mwr', 1172, 1110, 90, 50)
for (const [arb, r, x0] of [['mrd', 'rp_mrd', 810], ['mwr', 'rp_mwr', 1182]]) [['nptr', 0, 'out', 'd', 'in'], ['fire', 1, 'out', 'en', 'in'], ['ptr', 2, 'in', 'q', 'out']].forEach(([a, i, d1, b, d2]) => { const x = x0 + 24 * i; S.port(`${arb}.${a}`, x, MY + MH, 'B', d1, false, { ctl: true }); S.port(`${r}.${b}`, x, 1110, 'T', d2, false, { ctl: true }) })

// ---- wires ----
const done = new Set()
const colOf = id => {
  if (/^t_b\dreq$/.test(id)) return '#1f5fa8'
  if (/^t_b\d(rsp|rse|rsg)$/.test(id)) return '#2a8a4a'
  if (/^t_b\dfull$/.test(id)) return '#666666'
  if (/^t_b\d(mrq|mre|rdg)$/.test(id) || /^t_memrd/.test(id)) return '#8e44ad'
  if (/^t_b\d(mwb|mwv|wbg)$/.test(id) || /^t_memwr/.test(id)) return '#c0392b'
  if (/^t_b\d(fill|fv|fqf)$/.test(id) || /^t_memfill/.test(id)) return '#0e8a8a'
  if (/^t_b\dack$/.test(id) || /^t_memack/.test(id)) return '#d17b00'
  return null
}
const W = (id, sinks, o = {}) => { o = { col: colOf(id) || undefined, ...o }; done.add(id); const n = net[id]; if (!n) throw new Error('net ' + id); S.wire(id, n.payload_width_bits, key(n.source), sinks.map(s => (typeof s === 'string' ? { to: s } : s)), o) }
const sinkKeys = id => net[id].sinks.map(key)
for (const r of [0, 1]) {
  const o = r * 230
  W('t_req' + r, [{ to: `rq${r}.in` }])
  W('t_reqv' + r, [{ to: `rq${r}.push` }])
  W('t_full' + r, [{ to: `rdy${r}.a` }])
  W('t_rdy' + r, [{ to: `TOP.req${r}_rdy` }])
  W('t_q' + r, [{ to: `issue.in${r}` }, { to: `bs${r}.req`, mode: 'H', lane: 280 }])
  W('t_qe' + r, [{ to: `issue.e${r}` }])
  W('t_sel' + r, [{ to: `issue.sel${r}` }])
  W('t_rrdy' + r, [{ to: `rs${r}.pop`, mode: 'HV' }])
  W('t_o' + r, [{ to: `rs${r}.in` }])
  W('t_push' + r, [{ to: `rs${r}.push` }])
  W('t_rsf' + r, [{ to: `reply.f${r}` }])
  W('t_rsp' + r, [{ to: `TOP.rsp${r}` }])
  W('t_rse' + r, [{ to: `rsv${r}.a`, mode: 'H', lane: 2275 }])
  W('t_rspv' + r, [{ to: `TOP.rsp${r}_v` }])
}
W('t_pop0', [{ to: 'rq0.pop', mode: 'V', lane: 60 }])
W('t_pop1', [{ to: 'rq1.pop', mode: 'V', lane: 470 }])
// bank front nets
for (let j = 0; j < 4; j++) {
  W(`t_b${j}req`, [{ to: `b${j}.req`, mode: 'HV' }])
  W(`t_b${j}full`, [{ to: `issue.busy${j}`, mode: 'V', lane: 480 + 14 * j }])
  W(`t_b${j}rsp`, [{ to: `reply.rsp${j}`, mode: 'VH' }])
  W(`t_b${j}rse`, [{ to: `reply.e${j}`, mode: 'VH' }])
  W(`t_b${j}rsg`, [{ to: `b${j}.rsp_gnt`, mode: 'HV' }])
}
// memory-side nets: routed by the grid router (obstacle aware)
const R = new Router(S, 6)
const memNets = []
for (let j = 0; j < 4; j++) for (const k of ['mrq', 'mre', 'rdg', 'mwb', 'mwv', 'wbg', 'fill', 'fv', 'fqf', 'ack']) memNets.push(`t_b${j}${k}`)
const mlen = id => { const n = net[id]; const a = S.ports[key(n.source).replace(/^TOP/, 'top')] || S.ports[key(n.source)]; const b = S.ports[key(n.sinks[0])]; return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) }
for (const id of memNets) { const n = net[id]; R.reserve(id, key(n.source)); R.reserve(id, key(n.sinks[0])) }
for (const id of memNets.sort((a, b) => mlen(a) - mlen(b))) {
  const n = net[id]; const rr = R.routeNet(id, key(n.source), [key(n.sinks[0])].map(k => k.replace(/^TOP/, 'top')))
  W(id, [{ to: key(n.sinks[0]), via: rr[0].via }])
}
for (const [a, b] of [['t_isn', 'rp_issue.d'], ['t_ise', 'rp_issue.en'], ['t_isp', 'issue.ptr'], ['t_rpn', 'rp_reply.d'], ['t_rpe', 'rp_reply.en'], ['t_rpp', 'reply.ptr'], ['t_mrn', 'rp_mrd.d'], ['t_mre', 'rp_mrd.en'], ['t_mrp', 'mrd.ptr'], ['t_mwn', 'rp_mwr.d'], ['t_mwe', 'rp_mwr.en'], ['t_mwp', 'mwr.ptr']]) W(a, [{ to: b }])
W('t_memrd', [{ to: 'TOP.mem_rd' }]); W('t_memrdv', [{ to: 'TOP.mem_rd_v' }])
W('t_memwr', [{ to: 'TOP.mem_wr' }]); W('t_memwrv', [{ to: 'TOP.mem_wr_v' }])
W('t_memfill', [{ to: 'fdemux.in' }]); W('t_memfillv', [{ to: 'fdemux.v' }]); W('t_memfillrdy', [{ to: 'TOP.mem_fill_rdy' }])
W('t_memack', [{ to: 'akdemux.in' }])
// issue.pop etc. ports named in IR
// ---- groups, bundles, notes ----
S.group('Admission', 60, 70, 600, 430, ['rq0', 'rq1', 'rdy0', 'rdy1', 'bs0', 'bs1', 'issue'])
S.group('Response egress', 1880, 70, 480, 360, ['reply', 'rs0', 'rs1', 'rsv0', 'rsv1'])
S.group('Memory side', 540, 960, 1220, 150, ['mrd', 'mwr'])
for (let j = 0; j < 4; j++) {
  S.bundle(`front${j}`, [`t_b${j}req`, `t_b${j}full`, `t_b${j}rsp`, `t_b${j}rse`, `t_b${j}rsg`], BX(j) + 8, BY - 22, 224, 22, '')
  S.bundle(`mem${j}`, ['mrq', 'mre', 'rdg', 'mwb', 'mwv', 'wbg', 'fill', 'fv', 'fqf', 'ack'].map(k => `t_b${j}${k}`), BX(j) + 4, BY + BH, 232, 24, '')
}
S.text(1200, 36, 'L2C2 top level: 4 identical banks (PA[7:6]) shared by 2 requesters', { size: 22, weight: 'bold' })
S.text(60, 1300, 'Reading guide', { size: 15, weight: 'bold', anchor: 'start' })
const note = (y, t) => S.text(60, y, t, { size: 13, anchor: 'start', fill: '#333' })
note(1322, 'Colors = channel: blue request, green response, purple memory read command, red write-back, teal fill, orange ack, grey bank-busy. Thick = data bus (bits annotated); thin = 1-bit control.')
note(1342, 'Shaded band at each bank edge = that bank\'s interface bundle: top {req, full, rsp, rspe, rsp_gnt}, bottom {mrq, mrqe, rd_gnt, mwb, mwbv, wb_gnt, fill, fillv, fqfull, ack}.')
note(1362, 'Bank k always uses its own request/response/memory nets; the four banks are the same module (Bank2). Bank internals: see bank.svg. Round-robin pointers (RR) are small registers beside each arbiter; they load only when a grant is taken.')
note(1382, 'Head-of-line blocking: a requester queue pops in order, so a head request to a busy bank blocks younger requests (accepted, assumption). rsp_rdy must be drained independent of req_rdy. Not modelled: memory READY, errors, coherence.')
save(S, dir, 'top')
console.log('drawn nets', done.size, 'of', ir.nets.length)
