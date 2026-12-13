// Sheet 2/2: memory side. Banks (memory pins only) in a column at the left, shared memory-side blocks
// in a column at the right, in the same vertical order as each bank's pin groups (read, write-back, fill, ack).
import { Scene, Router, save, loadIR, C } from './lib.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'L2C2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(2000, 1560)
const key = e => (e.instance_id || 'top') + '.' + e.port_id
const memP = [['mrq', 'out'], ['mrqe', 'out'], ['rd_gnt', 'in'], ['mwb', 'out'], ['mwbv', 'out'], ['wb_gnt', 'in'], ['fill', 'in'], ['fillv', 'in'], ['fqfull', 'out'], ['ack', 'in']]
const ctlP = new Set(['mrqe', 'rd_gnt', 'mwbv', 'wb_gnt', 'fillv', 'fqfull'])
const BY = j => 84 + 300 * j
for (let j = 0; j < 4; j++) {
  S.inst('b' + j, 'module', 'box', 60, BY(j), 204, 252, ['Bank ' + j, '32 KiB, 2-way'], { fill: C.bank, ty: BY(j) + 126, size: 16 })
  memP.forEach(([p, d], i) => { S.port(`b${j}.${p}`, 264, BY(j) + 18 + 24 * i, 'R', d, p, { ctl: ctlP.has(p), size: 12 }) })
}
const dirOf = { i: 'in', e: 'in', v: 'in', g: 'out', o: 'out', fv: 'out', f: 'in' }
const BX = 1200
function block(id, symbol, y, h, lines, w, ps, tx) {
  S.inst(id, 'switch', symbol, BX, y, w, h, [], {})
  for (let j = 0; j < 4; j++) ps.forEach((p, i) => { const py = y + 18 + 18 * (ps.length * j + i) + 18 * j; S.port(`${id}.${p}${j}`, BX, py, 'L', dirOf[p], false, { ctl: !['i', 'o'].includes(p) }); S.text(BX + 6, py + 4, p + j, { size: 12, anchor: 'start', fill: '#333' }) })
  lines.forEach((t, i) => S.text(tx, y + h / 2 + i * 18 - 4, t, { size: i ? 12 : 15, weight: i ? 'normal' : 'bold', anchor: 'middle' }))
}
block('mrd', 'arb', 84, 288, ['Mem read arb', '4 to 1, RR'], 160, ['i', 'e', 'g'], BX + 100)
block('mwr', 'arb', 444, 288, ['Mem write arb', '4 to 1, RR'], 160, ['i', 'v', 'g'], BX + 100)
block('fdemux', 'demux', 804, 288, [], 36, ['o', 'fv', 'f'])
S.text(BX + 18, 1112, 'Fill demux', { size: 15, weight: 'bold' }); S.text(BX + 18, 1130, 'by bank bits', { size: 12 })
block('akdemux', 'demux', 1164, 144, [], 36, ['o'])
S.text(BX + 18, 1326, 'Ack demux', { size: 15, weight: 'bold' }); S.text(BX + 18, 1344, 'by bank bits', { size: 12 })
// right side pins and top-level ports
const R_ = (id, p, x, y, dir, ctl, lab, lx) => { S.port(`${id}.${p}`, x, y, 'R', dir, false, { ctl }); if (lab) { const slim = ['fdemux', 'akdemux'].includes(id); S.text(slim ? x + 8 : x - 6, slim ? y - 6 : y + 4, p, { size: 12, anchor: slim ? 'start' : 'end', fill: '#333' }) } }
const tp = (p, y, dir, ctl) => { S.port('TOP.' + p, (BX + 660), y, 'L', dir, false, { ctl }); S.text((BX + 672), y + 4, p, { size: 13, weight: 'bold', anchor: 'start' }) }
R_('mrd', 'o', (BX + 160), 114, 'out', false, true); R_('mrd', 'ov', (BX + 160), 144, 'out', true, true)
R_('mwr', 'o', (BX + 160), 474, 'out', false, true); R_('mwr', 'ov', (BX + 160), 504, 'out', true, true)
tp('mem_rd', 114, 'out'); tp('mem_rd_v', 144, 'out', true); tp('mem_wr', 474, 'out'); tp('mem_wr_v', 504, 'out', true)
R_('fdemux', 'in', (BX + 36), 846, 'in', false, true); R_('fdemux', 'v', (BX + 36), 906, 'in', true, true); R_('fdemux', 'rdy', (BX + 36), 966, 'out', true, true)
tp('mem_fill', 846, 'in'); tp('mem_fill_v', 906, 'in', true); tp('mem_fill_rdy', 966, 'out', true)
R_('akdemux', 'in', (BX + 36), 1236, 'in', false, true); tp('mem_ack', 1236, 'in')
// RR pointer registers
const rp = (id, y) => { S.inst(id, 'register', 'register', (BX + 280), y, 110, 60, ['RR pointer'], { size: 13, ty: y + 34 }) }
for (const [arb, r, y0] of [['mrd', 'rp_mrd', 240], ['mwr', 'rp_mwr', 600]]) {
  rp(r, y0 - 6)
  ;[['nptr', 0, 'out', 'd', 'in'], ['fire', 1, 'out', 'en', 'in'], ['ptr', 2, 'in', 'q', 'out']].forEach(([a, i, d1, b, d2]) => { const y = y0 + 12 * i; S.port(`${arb}.${a}`, (BX + 160), y, 'R', d1, false, { ctl: true }); S.port(`${r}.${b}`, (BX + 280), y, 'L', d2, false, { ctl: true }) })
}
// wires
const colOf = id => {
  if (/^t_b\d(mrq|mre|rdg)$/.test(id) || /^t_(memrd|mr[np]|mre$)/.test(id)) return '#8e44ad'
  if (/^t_b\d(mwb|mwv|wbg)$/.test(id) || /^t_(memwr|mw[np]|mwe$)/.test(id)) return '#c0392b'
  if (/^t_b\d(fill|fv|fqf)$/.test(id) || /^t_memfill/.test(id)) return '#0e8a8a'
  if (/^t_b\dack$/.test(id) || /^t_memack/.test(id)) return '#d17b00'
  return null
}
const done = new Set()
const W = (id, sinks, o = {}) => { o = { col: colOf(id) || undefined, ...o }; done.add(id); const n = net[id]; S.wire(id, n.payload_width_bits, key(n.source), sinks.map(s => (typeof s === 'string' ? { to: s } : s)), o) }
const Rt = new Router(S, 6); Rt.minX = 270
const memNets = []
for (let j = 0; j < 4; j++) for (const k of ['mrq', 'mre', 'rdg', 'mwb', 'mwv', 'wbg', 'fill', 'fv', 'fqf', 'ack']) memNets.push(`t_b${j}${k}`)
for (const id of memNets) { const n = net[id]; Rt.reserve(id, key(n.source)); Rt.reserve(id, key(n.sinks[0])) }
const len = id => { const n = net[id]; const a = S.ports[key(n.source)], b = S.ports[key(n.sinks[0])]; return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) }
for (const id of memNets.sort((a, b) => len(a) - len(b))) {
  const n = net[id]; const rr = Rt.routeNet(id, key(n.source), [key(n.sinks[0])])
  W(id, [{ to: key(n.sinks[0]), via: rr[0].via }])
}
for (const [a, b] of [['t_mrn', 'rp_mrd.d'], ['t_mre', 'rp_mrd.en'], ['t_mrp', 'mrd.ptr'], ['t_mwn', 'rp_mwr.d'], ['t_mwe', 'rp_mwr.en'], ['t_mwp', 'mwr.ptr']]) W(a, [{ to: b }])
W('t_memrd', [{ to: 'top.mem_rd' }]); W('t_memrdv', [{ to: 'top.mem_rd_v' }]); W('t_memwr', [{ to: 'top.mem_wr' }]); W('t_memwrv', [{ to: 'top.mem_wr_v' }])
W('t_memfill', [{ to: 'fdemux.in' }]); W('t_memfillv', [{ to: 'fdemux.v' }]); W('t_memfillrdy', [{ to: 'top.mem_fill_rdy' }]); W('t_memack', [{ to: 'akdemux.in' }])
S.text(1000, 36, 'L2C2 sheet 2/2: memory side (per-bank memory pins and shared memory blocks)', { size: 22, weight: 'bold' })
const note = (y, t) => S.text(60, y, t, { size: 13, anchor: 'start', fill: '#333' })
note(1440, 'Sheet 2 of 2. Sheet 1 (front.svg) holds requesters, dispatch, response path and the front pins of the banks; the same four banks appear here with their memory pins only.')
note(1460, 'Pin order on each bank matches the order of the shared blocks: read command (purple), write-back (red), fill (teal), ack (orange). Block terminals are grouped by bank: i0 e0 g0 | i1 e1 g1 ...')
note(1480, 'Thick = data bus (bits annotated); thin = 1-bit control. g = grant back to the bank, e/v = request valid, fv = fill valid, f = fill queue full. RR pointers load only when a grant is taken.')
save(S, dir, 'mem')
console.log('drawn', done.size)
