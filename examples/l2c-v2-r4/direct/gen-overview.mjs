// One-page overview of L2C2 at INTERFACE level. Per bank k and interface (rq, rsp, rd, wb, fl, ak) one ribbon:
// solid stroke = members flowing bank -> block, dashed stroke = members flowing block -> bank.
// Members (net id, endpoints, width, direction) are declared in the SVG and checked by scripts/check-direct-bundles.mjs.
// Lane order of the memory ribbons is found by a small crossing-minimising search (planning step), not by hand.
import { Scene, save, loadIR } from './lib.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'L2C2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(1900, 1330)
const COL = { rq: '#1f5fa8', rsp: '#2a8a4a', rd: '#8e44ad', wb: '#c0392b', fl: '#0e8a8a', ak: '#d17b00' }
// interface: block instance, members [bank port, net suffix, block port prefix, dir]
const IF = {
  rq: { blk: 'issue', m: [['req', 'req', 'req', 'b2a'], ['full', 'full', 'busy', 'a2b']] },
  rsp: { blk: 'reply', m: [['rsp', 'rsp', 'rsp', 'a2b'], ['rspe', 'rse', 'e', 'a2b'], ['rsp_gnt', 'rsg', 'g', 'b2a']] },
  rd: { blk: 'mrd', m: [['mrq', 'mrq', 'i', 'a2b'], ['mrqe', 'mre', 'e', 'a2b'], ['rd_gnt', 'rdg', 'g', 'b2a']] },
  wb: { blk: 'mwr', m: [['mwb', 'mwb', 'i', 'a2b'], ['mwbv', 'mwv', 'v', 'a2b'], ['wb_gnt', 'wbg', 'g', 'b2a']] },
  fl: { blk: 'fdemux', m: [['fill', 'fill', 'o', 'b2a'], ['fillv', 'fv', 'fv', 'b2a'], ['fqfull', 'fqf', 'f', 'a2b']] },
  ak: { blk: 'akdemux', m: [['ack', 'ack', 'o', 'b2a']] },
}
const BXk = k => 300 + 340 * k, BW = 210, BY = 520, BH = 80
const box = (id, x, y, w, h, l1, l2, fill = '#f6f8fb') => { S.inst(id, 'switch', 'box', x, y, w, h, [l1, l2], { fill, size: 15 }) }
// ---- blocks
const comp = (x, y, w, h, l1, l2, l3) => { S.body.push(`<g data-composite="true"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8"/></g>`); [l1, l2, l3].forEach((t, i) => t && S.text(x + w / 2, y + h / 2 - 14 + i * 20, t, { size: i ? 13 : 15, weight: i ? 'normal' : 'bold', fill: i ? '#444' : '#111' })) }
comp(20, 130, 200, 160, 'Requester queues', '2 x Req FIFO (4 x 200)', 'Bank select PA[7:6]')
S.inst('issue', 'switch', 'box', 300, 130, 240, 160, ['Bank dispatch', '2 x 4, RR'], { size: 15, ty: 214 })
S.inst('reply', 'switch', 'box', 1580, 130, 240, 160, ['Response arbiter', '4 x 2, RR'], { size: 15, ty: 214 })
comp(1280, 130, 200, 160, 'Response FIFOs', '2 x Rsp FIFO (4 x 144)', 'valid = NOT empty')
// plain (not bundle-checked) links between front blocks and top-level ports
const arrow = (x, y, dx, dy, col) => { const L = 10, W = 4.5; S.body.push(`<polygon points="${x},${y} ${x - dx * L - dy * W},${y - dy * L + dx * W} ${x - dx * L + dy * W},${y - dy * L - dx * W}" fill="${col}"/>`) }
const line = (pts, col, w = 2, dash = '') => S.body.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`)
line([[220, 210], [300, 210]], '#555', 2.4); arrow(300, 210, 1, 0, '#555'); S.text(260, 200, 'queue if', { size: 12, fill: '#555' })
line([[1580, 210], [1480, 210]], '#555', 2.4); arrow(1480, 210, -1, 0, '#555'); S.text(1530, 200, 'rsp if', { size: 12, fill: '#555' })
S.text(20, 112, 'req0, req0_v in; req0_rdy out', { size: 13, anchor: 'start', weight: 'bold' }); S.text(20, 316, 'req1, req1_v in; req1_rdy out', { size: 13, anchor: 'start', weight: 'bold' })
S.text(1280, 112, 'rsp0, rsp0_v, rsp1, rsp1_v out; rsp0_rdy, rsp1_rdy in', { size: 13, anchor: 'start', weight: 'bold' })
// ---- banks
for (let k = 0; k < 4; k++) S.inst('b' + k, 'module', 'box', BXk(k), BY, BW, BH, ['Bank ' + k, '32 KiB, 2-way'], { fill: '#eaf1fb', size: 16 })
// ---- memory blocks (top row of terminals), same order as channels
const MB = [['rd', 'mrd', 'Mem read arb', '4 to 1, RR', 'mem_rd, mem_rd_v out'], ['wb', 'mwr', 'Mem write arb', '4 to 1, RR', 'mem_wr, mem_wr_v out'], ['fl', 'fdemux', 'Fill demux', 'by bank bits', 'mem_fill, mem_fill_v in; mem_fill_rdy out'], ['ak', 'akdemux', 'Ack demux', 'by bank bits', 'mem_ack in']]
const MY = 900, MH = 90, MW = 330, MX = j => 250 + 390 * j
MB.forEach(([c, id, t1, t2, io], j) => { S.inst(id, 'switch', 'box', MX(j), MY, MW, MH, [t1, t2], { size: 15, ty: MY + 40 }); S.text(MX(j) + MW / 2, MY + MH + 22, io, { size: 13, weight: 'bold' }); if (j < 2) S.text(MX(j) + MW / 2, MY + MH + 42, '+ RR pointer register', { size: 12, fill: '#444' }) })
// ---- ribbon geometry
const rib = []   // {c,k,pts,aPin,bPin}
// front: rq and rsp
for (let k = 0; k < 4; k++) {
  const bx = BXk(k)
  rib.push({ c: 'rq', k, a: [bx + 40, BY], b: [330 + 55 * k, 290], lane: 410 - 18 * k })
  rib.push({ c: 'rsp', k, a: [bx + 170, BY], b: [1610 + 50 * k, 290], lane: 440 + 18 * k })
}
// memory: lanes by crossing-minimising search
const memR = []
for (let k = 0; k < 4; k++) ['rd', 'wb', 'fl', 'ak'].forEach((c, j) => memR.push({ c, k, a: [BXk(k) + 25 + 52 * j, BY + BH], b: [MX(j) + 30 + 90 * k, MY] }))
const laneY = i => 640 + 14 * i
const crossings = order => { let n = 0; const segs = memR.map((r, i) => { const y = laneY(order[i]); return { v1: [r.a[0], BY + BH, y], h: [y, Math.min(r.a[0], r.b[0]), Math.max(r.a[0], r.b[0])], v2: [r.b[0], y, MY] } })
  for (let i = 0; i < segs.length; i++) for (let j = 0; j < segs.length; j++) if (i !== j) for (const v of [segs[j].v1, segs[j].v2]) { const [x, ya, yb] = v, [y, x1, x2] = segs[i].h; if (x > x1 && x < x2 && y > Math.min(ya, yb) && y < Math.max(ya, yb)) n++ } return n }
let best = memR.map((_, i) => i), bc = crossings(best); let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
for (let it = 0; it < 40000; it++) { const t = best.slice(); const a = Math.floor(rnd() * 16), b = Math.floor(rnd() * 16); [t[a], t[b]] = [t[b], t[a]]; const c = crossings(t); if (c <= bc) { best = t; bc = c } }
memR.forEach((r, i) => rib.push({ ...r, lane: laneY(best[i]) }))
console.log('memory ribbon crossings (bundle level):', bc)
// ---- draw ribbons
const decl = []
const off = (pts, o) => pts.map((p, i) => i === 0 || i === pts.length - 1 ? [p[0] + o * (i === 0 ? 0 : 0), p[1]] : p).map(p => p) // placeholder (kept simple, see below)
const offsetPath = (a, lane, b, o) => [[a[0] + o, a[1]], [a[0] + o, lane + o], [b[0] + o, lane + o], [b[0] + o, b[1]]]
for (const r of rib) {
  const spec = IF[r.c], two = spec.m.some(m => m[3] === 'a2b') && spec.m.some(m => m[3] === 'b2a')
  const col = COL[r.c]
  const members = spec.m.map(([bp, suf, bt, dr]) => { const id = `t_b${r.k}${suf}`, n = net[id]; return { bp, id, n, dr, bt } })
  const bits = d => members.filter(m => m.dr === d).reduce((s, m) => s + m.n.payload_width_bits, 0)
  const thick = d => bits(d) > 16 ? 3.4 : 1.8
  let g = `<g class="ifbundle" data-ifbundle="${r.c}[${r.k}]" data-end-a-inst="b${r.k}" data-end-b-inst="${spec.blk}" data-pin-a="${r.a.join(',')}" data-pin-b="${r.b.join(',')}" data-bits-a2b="${bits('a2b')}" data-bits-b2a="${bits('b2a')}">`
  for (const d of ['a2b', 'b2a']) {
    if (!bits(d)) continue
    const o = two ? (d === 'a2b' ? -3.5 : 3.5) : 0
    const pts = offsetPath(r.a, r.lane, r.b, o)
    // endpoints sit on the pin line, not shifted in y
    g += `<polyline class="${d === 'a2b' ? 'ifline' : 'ifline-rev'}" points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${thick(d)}"${d === 'b2a' ? ' stroke-dasharray="9 5"' : ''}/>`
    const last = pts[pts.length - 1], first = pts[0]
    const toBlock = (r.b[1] > r.lane) ? 1 : -1   // vertical direction of the last segment (bank->block)
    const toBank = (r.a[1] > r.lane) ? -1 : 1
    if (d === 'a2b') g += `<polygon points="${last[0]},${last[1]} ${last[0] - 4},${last[1] - 10 * toBlock} ${last[0] + 4},${last[1] - 10 * toBlock}" fill="${col}"/>`
    else g += `<polygon points="${first[0]},${first[1]} ${first[0] - 4},${first[1] + 10 * (r.a[1] > r.lane ? -1 : 1) * -1} ${first[0] + 4},${first[1] + 10 * (r.a[1] > r.lane ? -1 : 1) * -1}" fill="${col}"/>`
  }
  for (const m of members) g += `<g data-if-member="${m.bp}" data-net-id="${m.id}" data-from="${m.dr === 'a2b' ? 'b' + r.k + '.' + m.bp : spec.blk + '.' + m.bt + r.k}" data-to="${m.dr === 'a2b' ? spec.blk + '.' + m.bt + r.k : 'b' + r.k + '.' + m.bp}" data-width="${m.n.payload_width_bits}" data-dir="${m.dr}"/>`
  g += '</g>'
  S.under.push(g)
  // slice labels at both ends
  const up = r.a[1] === BY
  S.text(r.a[0] + 8, up ? r.a[1] - 8 : r.a[1] + 14, `${r.c}[${r.k}]`, { size: 12, anchor: 'start', fill: col })
  S.text(r.b[0] + 8, up ? r.b[1] + 16 : r.b[1] - 8, `${r.c}[${r.k}]`, { size: 12, anchor: 'start', fill: col })
}
// declared pin positions must sit on block/bank edges: nothing else to draw
S.text(950, 40, 'L2C2 overview: interface bundles of the four banks (details: front.svg, mem.svg, bank.svg)', { size: 22, weight: 'bold' })
// legend table (reserved space)
const LY = 1070
S.text(40, LY, 'Interface bundles (per bank k = 0..3). Solid stroke = flows bank to block, dashed stroke = flows block to bank. Members are individual nets (IR ids t_b<k><name>); the ribbon does not merge them.', { size: 13, anchor: 'start', weight: 'bold', fill: '#222' })
const rows = [['rq[k]', 'Bank dispatch', 'req 200 (to bank, dashed); full 1 (to dispatch, solid)'], ['rsp[k]', 'Response arbiter', 'rsp 144 + rspe 1 (to arbiter, solid); rsp_gnt 1 (to bank, dashed)'], ['rd[k]', 'Mem read arb', 'mrq 48 + mrqe 1 (solid); rd_gnt 1 (dashed)'], ['wb[k]', 'Mem write arb', 'mwb 560 + mwbv 1 (solid); wb_gnt 1 (dashed)'], ['fl[k]', 'Fill demux', 'fqfull 1 (solid); fill 520 + fillv 1 (dashed)'], ['ak[k]', 'Ack demux', 'ack 8 (dashed)']]
rows.forEach(([a, b, c], i) => { S.text(60, LY + 26 + 22 * i, a, { size: 13, anchor: 'start', weight: 'bold', fill: COL[a.split('[')[0]] }); S.text(140, LY + 26 + 22 * i, b + ':', { size: 13, anchor: 'start' }); S.text(300, LY + 26 + 22 * i, c, { size: 13, anchor: 'start', fill: '#333' }) })
S.text(1000, LY + 26, 'Shared by all banks: dispatch, response arbiter, the two memory arbiters, fill and ack demux (one each).', { size: 13, anchor: 'start', fill: '#333' })
S.text(1000, LY + 48, 'Requester ports and response FIFO ports are plain text here (not bundle-checked); see front.svg.', { size: 13, anchor: 'start', fill: '#333' })
S.text(1000, LY + 70, 'Not modelled: memory READY, errors, coherence (understanding.md).', { size: 13, anchor: 'start', fill: '#333' })
save(S, dir, 'overview')
