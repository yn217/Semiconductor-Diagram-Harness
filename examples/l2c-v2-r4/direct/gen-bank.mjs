// Direct drawing of Bank2 (internal view): pipeline row in the middle, admission/hazard control above,
// miss / write-back / refill below. Boxes and ports are hand-placed (multiples of 6 px);
// wire paths come from the small grid router in lib.mjs (orthogonal, avoids boxes, no collinear overlap).
import { fileURLToPath } from 'node:url'
import { Scene, Router, save, loadIR, C } from './lib.mjs'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'Bank2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const inst = Object.fromEntries(ir.instances.map(i => [i.id, i]))
const S = new Scene(1800, 1230)
const key = e => (e.instance_id || 'top') + '.' + e.port_id
const B = {}
const box = (id, symbol, x, y, w, h, lines, o = {}) => { B[id] = S.inst(id, inst[id].type, symbol, x, y, w, h, lines, o) }
const pdir = (id, p) => inst[id].ports.find(q => q.id === p).direction
const pctl = (id, p) => inst[id].ports.find(q => q.id === p).kind === 'control'
const g6 = v => Math.round(v / 6) * 6
function side(id, sd, ids, from, to) {
  const b = B[id]; const n = ids.length
  ids.forEach((p, i) => {
    const t = g6(n === 1 ? (from + to) / 2 : from + (to - from) * i / (n - 1))
    const [x, y] = sd === 'L' ? [b.x, t] : sd === 'R' ? [b.x + b.w, t] : sd === 'T' ? [t, b.y] : [t, b.y + b.h]
    S.port(`${id}.${p}`, x, y, sd, pdir(id, p), (sd === 'T' || sd === 'B') ? false : p, { ctl: pctl(id, p), size: 11 })
    if (sd === 'T') S.vlab(x + 4, y + 8 + p.length * 6.4, p, 11)
    if (sd === 'B') S.vlab(x + 4, y - 6, p, 11)
  })
}
const tport = (p, x, y, sd, dir, ctl, lab) => {
  S.port('TOP.' + p, x, y, { L: 'R', R: 'L', T: 'B', B: 'T' }[sd], dir, false, { ctl })
  const [tx, ty, an] = sd === 'L' ? [x - 8, y - 8, 'start'] : sd === 'R' ? [x + 8, y + 4, 'start'] : sd === 'T' ? [x, y - 10, 'middle'] : [x, y + 20, 'middle']
  S.text(sd === 'L' ? 8 : tx, ty, lab ?? p, { size: 13, weight: 'bold', anchor: an })
}

// ---------- boxes (text: name, function, key parameter) ----------
box('s0', 'register', 96, 432, 120, 120, ['Request FF', 'S0'], { ty: 516 })
box('array', 'box', 324, 390, 204, 192, ['Arrays', 'tag, data, V/D', 'LRU, pending, S1'], { fill: C.bank, ty: 486 })
box('probe', 'box', 642, 390, 210, 192, ['Lookup', 'tag compare', 'way select, S2-S3'], { fill: C.bank, ty: 486 })
box('reply', 'arb', 960, 390, 162, 150, ['Reply arb', 'hit first'], { ty: 450 })
box('rsq', 'fifo', 1212, 420, 168, 126, ['Response Q', '8 x 144'], { ty: 486 })
box('adm', 'box', 702, 90, 198, 108, ['Admission', 'stall at S0 only', '12 status inputs:', 'admission.svg'], { ty: 128 })
box('ifs', 'ram', 342, 90, 186, 78, ['In-flight sets', '4 x 9'], { ty: 126 })
box('sscmp', 'cmp', 342, 228, 156, 48, ['Same-set'], { size: 13 })
box('rbcmp', 'cmp', 1014, 228, 138, 84, ['Refill block'], { size: 13 })
box('rcmp', 'cmp', 1170, 228, 138, 84, ['Refill vs S0'], { size: 13 })
box('rage', 'box', 1212, 90, 150, 96, ['Refill age', '4-bit counter'], { ty: 126 })
box('update', 'arb', 330, 654, 240, 96, ['Array write arb', 'store hit first'], { ty: 716 })
box('install', 'box', 642, 846, 228, 174, ['Refill', 'fill queue, replay', 'S4'], { fill: C.bank, ty: 926 })
box('miss', 'box', 960, 654, 198, 168, ['MSHR file', '8 entries'], { fill: C.bank, ty: 740 })
box('wbuf', 'box', 1260, 654, 192, 150, ['WB buffer', '4 entries'], { fill: C.bank, ty: 740 })

// ---------- ports ----------
S.port('s0.input', 96, 468, 'L', 'in', 'input', { size: 11 }); S.port('s0.query', 216, 468, 'R', 'out', 'query', { size: 11 })
S.port('s0.hold', 144, 432, 'T', 'in', false, { ctl: true }); S.vlab(148, 452, 'hold', 11)
side('adm', 'L', ['go', 'stall'], 114, 150)
side('ifs', 'L', ['q0', 'ins', 'fin'], 108, 150); side('ifs', 'R', ['ents'], 126, 126)
S.port('sscmp.q0', 342, 252, 'L', 'in', 'q0', { size: 11 }); side('sscmp', 'R', ['ents'], 252, 252)
side('rbcmp', 'T', ['ents'], 1080, 1080); side('rbcmp', 'B', ['rw', 'rblk'], 1050, 1110)
side('rcmp', 'B', ['q0', 'rw', 'f0'], 1194, 1284)
side('rage', 'B', ['wreq', 'rreq', 'beat'], 1236, 1326)
side('array', 'L', ['query'], 468, 468); side('array', 'R', ['ways', 'pset', 'lruw', 'lruv'], 420, 540)
side('array', 'B', ['write', 'wv'], 372, 432)
side('probe', 'L', ['record', 'sec', 'rsv', 'lruupd', 'tchv'], 414, 522); side('probe', 'R', ['hit', 'hv'], 420, 450)
side('probe', 'T', ['fin'], 738, 738); side('probe', 'B', ['store', 'sv', 'miss', 'mv', 'maddr', 'victim', 'vvalid'], 666, 810)
side('reply', 'L', ['hit', 'hv', 'rfull'], 420, 480); side('reply', 'B', ['refilled', 'rreq', 'beat', 'rg'], 990, 1074); side('reply', 'R', ['return', 'rvld'], 450, 480)
side('rsq', 'L', ['in', 'push'], 456, 486); side('rsq', 'T', ['pop'], 1278, 1278); side('rsq', 'R', ['out', 'empty'], 456, 492); side('rsq', 'B', ['full'], 1278, 1278)
side('update', 'T', ['commit', 'cv'], 372, 432); side('update', 'R', ['store', 'sv', 'refill', 'wreq', 'f0', 'wg'], 672, 732)
side('miss', 'T', ['alloc', 'mv', 'chk', 'sec'], 1008, 1134); side('miss', 'L', ['rslot', 'done', 'pending', 'rcnt'], 708, 792)
side('miss', 'R', ['wbw', 'wfr'], 708, 750); side('miss', 'B', ['gnt', 'read', 'rqe'], 1002, 1098)
side('wbuf', 'T', ['victim', 'push', 'chk'], 1296, 1380); side('wbuf', 'L', ['hit', 'fidx'], 690, 750)
side('wbuf', 'B', ['gnt', 'ack', 'wb', 'ov'], 1296, 1428)
side('install', 'T', ['wreq', 'rreq', 'beat', 'f0', 'write', 'rsp'], 678, 852); side('install', 'R', ['slot', 'pending', 'rcnt', 'done'], 882, 960)
side('install', 'L', ['wg', 'rg', 'blk'], 888, 960); side('install', 'B', ['line', 'fillv', 'fqfull'], 690, 810)
// top-level ports
tport('req', 36, 468, 'L', 'in', false); tport('full', 36, 342, 'L', 'out', true)
const px = (k) => S.ports[k].x
tport('rsp', 1440, 456, 'R', 'out', false); tport('rspe', 1440, 492, 'R', 'out', true); tport('rsp_gnt', 1440, 402, 'R', 'in', true)
const MB = 1110
tport('mrq', px('miss.read'), MB, 'B', 'out', false); tport('mrqe', px('miss.rqe'), MB, 'B', 'out', true); tport('rd_gnt', px('miss.gnt'), MB, 'B', 'in', true)
tport('mwb', px('wbuf.wb'), MB, 'B', 'out', false); tport('mwbv', px('wbuf.ov'), MB, 'B', 'out', true); tport('wb_gnt', px('wbuf.gnt'), MB, 'B', 'in', true); tport('ack', px('wbuf.ack'), MB, 'B', 'in', false)
tport('fill', px('install.line'), MB, 'B', 'in', false); tport('fillv', px('install.fillv'), MB, 'B', 'in', true); tport('fqfull', px('install.fqfull'), MB, 'B', 'out', true)

// ---------- wires ----------
const colOf = id => {
  const n = id.replace(/^bk_/, '')
  if (/^(req|query|ways|store|sv|record)$/.test(n)) return '#1f5fa8'
  if (/^(hit|hv|ret|rvld|rsp|rspe|rsgnt|rsqf|refrsp)$/.test(n)) return '#2a8a4a'
  if (/^(miss|mv|read|rqe|rdgnt|sec|maddr|wbhit|fidx)$/.test(n)) return '#8e44ad'
  if (/^(victim|vvalid|wb|ov|wbgnt|ack)$/.test(n)) return '#c0392b'
  if (/^(fill|fillv|slot|pending|rcnt|done|refwr|commit|cv|wg|rfire|rbeat|wreq|rreq|rg|fqfull)$/.test(n)) return '#0e8a8a'
  if (/^(lruupd|rsv|tchv)$/.test(n)) return '#8a6d3b'
  return '#666666'
}
// status nets of Admission are drawn on admission.svg (sheet 2 of the bank view)
const OMIT = ['bk_pq', 'bk_lqf', 'bk_rcf', 'bk_rstv', 'bk_mfree', 'bk_mfull', 'bk_wcf', 'bk_wfree', 'bk_wfull', 'bk_infl', 'bk_sset']
const OMIT_SINK = 'bk_rsqf:adm.rfull'
S.under.push(`<g class="omitted" data-items="${OMIT.join(',')},${OMIT_SINK}" data-reason="drawn on admission.svg (Admission status inputs, sheet 2 of the bank view)"/>`)
const R = new Router(S, 6); R.bnd = { x0: 30, y0: 84, x1: 1450, y1: 1110 }
// route order: short nets first
const nets = ir.nets.filter(n => !OMIT.includes(n.id)).map(n => n.id === 'bk_rsqf' ? { ...n, sinks: n.sinks.filter(k => key(k) !== 'adm.rfull') } : n)
const order = nets.map(n => {
  const s = S.ports[key(n.source)]; const d = Math.max(...n.sinks.map(k => { const t = S.ports[key(k)]; return Math.abs(t.x - s.x) + Math.abs(t.y - s.y) }))
  return { n, d: /^bk_(wfull|wfree|wcf)$/.test(n.id) ? 0 : d }
}).sort((a, b) => a.d - b.d)
for (const n of nets) { R.reserve(n.id, key(n.source)); for (const k of n.sinks) R.reserve(n.id, key(k)) }
let failed = 0
for (const { n } of order) {
  const src = key(n.source)
  try {
    const rr = R.routeNet(n.id, src, n.sinks.map(key))
    S.wire(n.id, n.payload_width_bits, src, rr.map(r => ({ to: r.sink, via: r.via })), { col: colOf(n.id) })
  } catch (e) { failed++; console.log('ROUTE FAIL', e.message) }
}
// groups
S.group('Hazard control', 320, 66, 1060, 270, ['ifs', 'sscmp', 'adm', 'rbcmp', 'rcmp', 'rage'])
S.group('Lookup pipeline', 80, 366, 1290, 250, ['s0', 'array', 'probe', 'reply', 'rsq'])
S.group('Miss path and write-back', 940, 630, 530, 220, ['miss', 'wbuf'], true)
S.group('Refill', 300, 630, 600, 420, ['update', 'install'])
S.text(900, 36, 'Bank2 internal view (one of 4 identical banks)', { size: 22, weight: 'bold' })
S.text(60, 1160, 'Colors = path: blue lookup, green response, purple miss (MSHR), red write-back, teal refill, brown LRU/pending update, grey admission and hazard control.', { size: 13, anchor: 'start', fill: '#333' })
S.text(60, 1182, 'Stalls are decided only in Admission at S0; nothing after S0 stalls. Store hit wins the array write port, hit wins the reply port; the refill waits and is bounded by Refill age.', { size: 13, anchor: 'start', fill: '#333' })
S.text(60, 1204, 'Not modelled: ECC, byte lanes, coherence, memory-side READY. Child modules (Arrays, Lookup, MSHR, WbBuf, Refill) are shown as boxes; their internals are separate views.', { size: 13, anchor: 'start', fill: '#333' })
save(S, dir, 'bank')
console.log('nets', ir.nets.length, 'failed', failed)
