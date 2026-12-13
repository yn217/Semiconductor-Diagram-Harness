// One-page overview of L2C2 (round 5 concept "stacked bank array with shared interface buses and indexed taps").
// Concept: the four identical banks are drawn once as four rows. Every bank row has one cell per interface (rq, rsp, rd, wb, fl, ak).
// One shared bus per interface runs along the rows (payload bar left of the cells, handshake companion bar right of them), taps with
// index [k] connect each row to the bus, and the bus ends in a rail with indexed drops [k] on the terminals of the shared block.
// Because the bus bars are the columns and the banks the rows there is no crossing between independent nets.
// All stages (requester ports, FIFOs, ready inverters, external memory ports) are drawn as checked links.
// Members (net id, endpoints, width, direction) are declared in the SVG (class xbus) and checked by scripts/check-direct-bundles.mjs.
import { Scene, save, loadIR } from './lib.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'L2C2')
const IRN = {}; for (const n of ir.nets) IRN[n.id] = n
const W = 1960, H = 962
const S = new Scene(W, H)
const COL = { rq: '#1f5fa8', rsp: '#2a8a4a', rd: '#8e44ad', wb: '#c0392b', fl: '#0e8a8a', ak: '#d17b00', fe: '#4a5260' }
const DK = { rq: '#123f78', rsp: '#17592e', rd: '#5b2a73', wb: '#8a2218', fl: '#09605f', ak: '#7d4a00', fe: '#2b2f36' }
const PXC = c => 470 + 250 * c, ROW0 = 362, RP = 96, CH = 56, ym = k => ROW0 + RP * k + CH / 2
const BB = 300, RT = 328, MT = 752, RB = 724
const out = []
const f = n => Number(n.toFixed(1))
const pt = p => p.slice(0, 2).map(f).join(',')
const sty = (role, wide) => role === 'payload' ? { sw: wide ? 3.4 : 1.8, as: wide ? 11 : 8, dash: '' } : { sw: 1.5, as: 7, dash: '7 4' }
function arrow(tip, prev, size, col) {
  const dx = Math.sign(tip[0] - prev[0]), dy = Math.sign(tip[1] - prev[1]), L = size, Wd = size * 0.42
  const b1 = [tip[0] - dx * L - dy * Wd, tip[1] - dy * L + dx * Wd], b2 = [tip[0] - dx * L + dy * Wd, tip[1] - dy * L - dx * Wd]
  return `<polygon class="arrowhead" data-tip="${pt(tip)}" data-size="${size}" points="${pt(tip)} ${pt(b1)} ${pt(b2)}" fill="${col}"/>`
}
const polyl = (cls, pts, st, col) => `<polyline class="${cls}" points="${pts.map(pt).join(' ')}" fill="none" stroke="${col}" stroke-width="${st.sw}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''} stroke-linejoin="round"/>`
const txt = (cls, x, y, s, col, anchor = 'start', extra = '') => `<text ${cls ? `class="${cls}" ` : ''}${extra} x="${f(x)}" y="${f(y)}" font-size="12" fill="${col}" text-anchor="${anchor}">${S.esc(s)}</text>`
const port = (key, p, side, d) => S.port(key, p[0], p[1], side, d, false)
// member rows: [name, netId, from, to, width]
const memb = (name, id, from, to, dr, idx = '-') => `<g data-xmember="${name}" data-index="${idx}" data-net-id="${id}" data-from="${from}" data-to="${to}" data-width="${IRN[id].payload_width_bits}" data-dir="${dr}"/>`
const wd = id => IRN[id].payload_width_bits

// ------------------------------------------------------------------ instances
const inst = (id, type, sym, x, y, w, h, lines, o = {}) => S.inst(id, type, sym, x, y, w, h, lines, { size: 14, ...o })
// requester front chains (k = 0, 1) and response chains
const CY = [112, 222]
for (let r = 0; r < 2; r++) {
  const y0 = CY[r]
  inst('pad_rq' + r, 'top', 'box', 14, y0, 110, 70, ['req' + r + ' port', `req${r}, req${r}_v`, `req${r}_rdy`], { did: 'top', size: 14, fill: '#fff' })
  inst('rq' + r, 'fifo', 'fifo', 190, y0, 160, 70, ['Req FIFO ' + r, '4 x 200 bit'], { fill: '#eef3fa' })
  inst('rdy' + r, 'compute', 'box', 130, y0 + 80, 50, 24, ['NOT'], { size: 12, fill: '#fff' })
  inst('rs' + r, 'fifo', 'fifo', 1000, y0, 160, 70, ['Rsp FIFO ' + r, '4 x 144 bit'], { fill: '#eef3fa' })
  inst('rsv' + r, 'compute', 'box', 1190, y0 + 80, 50, 24, ['NOT'], { size: 12, fill: '#fff' })
  inst('pad_rs' + r, 'top', 'box', 1300, y0, 110, 70, ['rsp' + r + ' port', `rsp${r}, rsp${r}_v`, `rsp${r}_rdy`], { did: 'top', size: 14, fill: '#fff' })
}
inst('issue', 'switch', 'demux', PXC(0) - 14, 110, 220, BB - 110, ['Bank dispatch', '2 to 4, round robin', 'bank = PA[7:6]'], { size: 15, fill: '#f6f8fb' })
inst('reply', 'switch', 'mux', PXC(1) - 14, 110, 220, BB - 110, ['Response arbiter', '4 to 2, round robin', 'RR pointer'], { size: 15, fill: '#f6f8fb' })
// bottom blocks as trapezoids (wide edge = bank side terminals)
const trap = (id, c, h, t1, t2, t3) => {
  const x = PXC(c) - 14, w = 220, y = MT, ins = 36
  S.boxes[id] = { x, y, w, h }
  S.body.push(`<g data-inst="${id}" data-symbol="${id === 'mrd' || id === 'mwr' ? 'arbiter' : 'demux'}" data-bbox="${x},${y},${w},${h}"><path d="M${x} ${y} L${x + w} ${y} L${x + w - ins} ${y + h} L${x + ins} ${y + h} Z" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8" stroke-linejoin="round"/></g>`)
  S.text(x + w / 2, y + 44, t1, { size: 15, weight: 'bold', fill: '#111' }); S.text(x + w / 2, y + 62, t2, { size: 13, fill: '#333' }); if (t3) S.text(x + w / 2, y + 78, t3, { size: 12, fill: '#333' })
}
const MH = 86
trap('mrd', 2, MH, 'Mem read arbiter', '4 to 1, round robin'); trap('mwr', 3, MH, 'Mem write arbiter', '4 to 1, round robin')
trap('fdemux', 4, MH, 'Fill demux', '1 to 4, by bank bits'); trap('akdemux', 5, MH, 'Ack demux', '1 to 4, by bank bits')
const MB = MT + MH   // bottom edge of memory blocks
const PADY = MB + 50
// bank rows
for (let k = 0; k < 4; k++) {
  S.under.push(`<rect x="335" y="${ym(k) - 36}" width="1585" height="72" rx="8" fill="#f1f5fa" stroke="#d3dbe6" stroke-width="1"/>`)
  S.text(345, ym(k) - 2, 'Bank ' + k, { size: 16, weight: 'bold', anchor: 'start', fill: '#111' }); S.text(345, ym(k) + 15, `PA[7:6] = ${k}`, { size: 12, anchor: 'start', fill: '#333' })
}
for (let r = 0; r < 2; r++) { const y0 = CY[r], xi = PXC(0) - 14, xr = PXC(1) - 14 + 220
  S.text(xi + 6, y0 + 30, `in${r}, e${r}`, { size: 12, anchor: 'start', fill: '#222' }); S.text(xi + 6, y0 + 60, `pop${r}`, { size: 12, anchor: 'start', fill: '#222' })
  S.text(xr - 6, y0 + 30, `out${r}, push${r}`, { size: 12, anchor: 'end', fill: '#222' }); S.text(xr - 6, y0 + 60, `f${r}`, { size: 12, anchor: 'end', fill: '#222' }) }
// ------------------------------------------------------------------ indexed interface buses
// [bank port, net suffix, block port prefix, label]
const IFS = [
  { id: 'rq', c: 0, blk: 'issue', top: true, payDir: 'b2a', cell: ['Request', 'req, full'], pay: [['req', 'req', 'req']], comp: [['full', 'full', 'busy']], bl: ['req[0..3]', 'busy[0..3]'] },
  { id: 'rsp', c: 1, blk: 'reply', top: true, payDir: 'a2b', cell: ['Response', 'rsp, rspe, gnt'], pay: [['rsp', 'rsp', 'rsp'], ['rspe', 'rse', 'e']], comp: [['rsp_gnt', 'rsg', 'g']], bl: ['rsp,e[0..3]', 'g[0..3]'] },
  { id: 'rd', c: 2, blk: 'mrd', top: false, payDir: 'a2b', cell: ['Read cmd', 'mrq, mrqe, gnt'], pay: [['mrq', 'mrq', 'i'], ['mrqe', 'mre', 'e']], comp: [['rd_gnt', 'rdg', 'g']], bl: ['i,e[0..3]', 'g[0..3]'] },
  { id: 'wb', c: 3, blk: 'mwr', top: false, payDir: 'a2b', cell: ['Write-back', 'mwb, mwbv, gnt'], pay: [['mwb', 'mwb', 'i'], ['mwbv', 'mwv', 'v']], comp: [['wb_gnt', 'wbg', 'g']], bl: ['i,v[0..3]', 'g[0..3]'] },
  { id: 'fl', c: 4, blk: 'fdemux', top: false, payDir: 'b2a', cell: ['Fill', 'fill, fillv, fqfull'], pay: [['fill', 'fill', 'o'], ['fillv', 'fv', 'fv']], comp: [['fqfull', 'fqf', 'f']], bl: ['o,fv[0..3]', 'f[0..3]'] },
  { id: 'ak', c: 5, blk: 'akdemux', top: false, payDir: 'b2a', cell: ['Ack', 'ack'], pay: [['ack', 'ack', 'o']], comp: [], bl: ['o[0..3]', ''] },
]
for (const I of IFS) {
  const px = PXC(I.c), col = COL[I.id], dk = DK[I.id]
  for (let k = 0; k < 4; k++) {
    const x = px + 34, y = ym(k) - CH / 2
    inst(`b${k}c${I.c}`, 'module', 'box', x, y, 124, CH, I.cell, { did: 'b' + k, fill: '#eaf1fb', size: 14 })
  }
  const roles = [['payload', I.pay, I.payDir, I.pay.some(m => wd(`t_b0${m[1]}`) > 16)]]
  if (I.comp.length) roles.push(['companion', I.comp, I.payDir === 'a2b' ? 'b2a' : 'a2b', false])
  let g = `<g class="xbus" data-xbus="${I.id}" data-end-a="b{k}" data-end-b="${I.blk}" data-index-from="0" data-index-to="3">`
  for (const [role, ms, dr, wide] of roles) {
    const st = sty(role, wide), pay = role === 'payload'
    const bx = pay ? px : px + 192                    // bar x
    const dropX = k => pay ? px + 26 * k : px + 114 + 26 * k
    const cellPinX = pay ? px + 34 : px + 158
    const yb = I.top ? RT : RB, by = I.top ? BB : MT   // rail y, block edge y
    const lastTap = I.top ? ym(3) : ym(0)
    // trunk in flow direction
    const railEnd = pay ? (dr === 'a2b' ? px + 78 : px + 78) : px + 114
    let trunk
    const rail = pay ? [[px + 78, yb], [px, yb]] : [[px + 114, yb], [px + 192, yb]]     // from block-drop side towards bar (b2a) order
    const farTap = I.top ? ym(3) : ym(0)
    if (I.top) {
      // bar runs from rail down to the last row (row 3)
      if (dr === 'b2a') trunk = pay ? [[px + 78, yb], [px, yb], [px, ym(3)]] : [[px + 114, yb], [px + 192, yb], [px + 192, ym(3)]]
      else trunk = pay ? [[px, ym(3)], [px, yb], [px + 78, yb]] : [[px + 192, ym(3)], [px + 192, yb], [px + 114, yb]]
    } else {
      if (dr === 'b2a') trunk = pay ? [[px + 78, yb], [px, yb], [px, ym(0)]] : [[px + 114, yb], [px + 192, yb], [px + 192, ym(0)]]
      else trunk = pay ? [[px, ym(0)], [px, yb], [px + 78, yb]] : [[px + 192, ym(0)], [px + 192, yb], [px + 114, yb]]
    }
    let lg = `<g class="xline" data-role="${role}" data-dir="${dr}" data-members="${ms.map(m => m[0]).join(',')}">`
    for (const m of ms) for (let k = 0; k < 4; k++) {
      const id = `t_b${k}${m[1]}`, bankP = `b${k}.${m[0]}`, blkP = `${I.blk}.${m[2]}${k}`
      lg += memb(m[0], id, dr === 'a2b' ? bankP : blkP, dr === 'a2b' ? blkP : bankP, dr, k)
    }
    lg += polyl('trunk', trunk, st, col) + arrow(trunk[trunk.length - 1], trunk[trunk.length - 2], st.as, col)
    // taps at the banks (end a) and at the block (end b)
    for (let k = 0; k < 4; k++) {
      const yy = ym(k), pinA = [cellPinX, yy], joinA = [bx, yy]
      const stubA = dr === 'a2b' ? [pinA, joinA] : [joinA, pinA]
      lg += `<g class="tap" data-end="a" data-index="${k}" data-pins="${ms.map(m => `b${k}.${m[0]}`).join(',')}" data-pin="${pt(pinA)}">${polyl('stub', stubA, st, col)}${arrow(stubA[1], stubA[0], st.as, col)}${txt('tap-label', pay ? px + 4 : px + 162, yy - 5, `[${k}]`, dk)}</g>`
      ms.forEach(m => port(`b${k}.${m[0]}`, pinA, pay ? 'L' : 'R', dr === 'a2b' ? 'out' : 'in'))
      const pinB = [dropX(k), by], joinB = [dropX(k), yb]
      const stubB = dr === 'a2b' ? [joinB, pinB] : [pinB, joinB]
      lg += `<g class="tap" data-end="b" data-index="${k}" data-pins="${ms.map(m => `${I.blk}.${m[2]}${k}`).join(',')}" data-pin="${pt(pinB)}">${polyl('stub', stubB, st, col)}${arrow(stubB[1], stubB[0], st.as, col)}${txt('tap-label', dropX(k) + 3, I.top ? (BB + RT) / 2 + 4 : (RB + MT) / 2 + 4, `[${k}]`, dk)}</g>`
      ms.forEach(m => port(`${I.blk}.${m[2]}${k}`, pinB, I.top ? 'B' : 'T', dr === 'a2b' ? 'in' : 'out'))
    }
    // width labels: payload left of its bar (gap between rows 1 and 2), companion right of its bar (gap between rows 0 and 1)
    ms.forEach((m, i) => { const l = `${m[0].replace(/^(rsp|rd|wb)_gnt$/, 'gnt')} ${wd('t_b0' + m[1])}`; lg += pay ? txt('xlabel', px - 4, ym(1) + 38 + 13 * i, l, dk, 'end', `data-member="${m[0]}"`) : txt('xlabel', px + 196, ym(0) + 38 + 13 * i, l, dk, 'start', `data-member="${m[0]}"`) })
    lg += '</g>'
    g += lg
  }
  g += '</g>'
  out.push(g)
  // terminal name legend inside the block
  const bx0 = PXC(I.c)
  if (I.top) { S.text(bx0 + 40, BB - 8, I.bl[0], { size: 12, anchor: 'start', fill: '#222' }); if (I.bl[1]) S.text(bx0 + 148, BB - 8, I.bl[1], { size: 12, fill: '#222' }) }
  else { S.text(bx0 + 39, MT + 15, I.bl[0], { size: 12, fill: '#222' }); if (I.bl[1]) S.text(bx0 + 152, MT + 15, I.bl[1], { size: 12, fill: '#222' }) }
}
// ------------------------------------------------------------------ plain links (front chains and external ports)
// link: ends a,b (instance ids), dir a2b|b2a of the payload, payload members, companion members, geometry
function link({ name, A, B, role = 'payload', dr, col, members, trunk, pinsA, pinsB, ptA, ptB, labels, wide }) {
  const st = sty(role, wide ?? members.some(m => wd(m[1]) > 16))
  let g = `<g class="xbus" data-xbus="${name}" data-end-a="${A}" data-end-b="${B}"><g class="xline" data-role="${role}" data-dir="${dr}" data-members="${members.map(m => m[0]).join(',')}">`
  for (const m of members) g += memb(m[0], m[1], m[2], m[3], dr)
  g += polyl('trunk', trunk, st, col) + arrow(trunk[trunk.length - 1], trunk[trunk.length - 2], st.as, col)
  g += `<g data-pins-a="${pinsA.join(',')}"/>`.replace('<g data-pins-a', '<g data-ignore')
  for (const l of labels) g += txt('xlabel', l[1], l[2], l[3], DK.fe, l[4] || 'middle', `data-member="${l[0]}"`)
  g += '</g></g>'
  // pins-a/pins-b live on the xline element: rewrite
  g = g.replace('<g class="xline"', `<g class="xline" data-pins-a="${pinsA.join(',')}" data-pins-b="${pinsB.join(',')}"`)
  out.push(g)
  const sideA = ptA[2] || 'R', sideB = ptB[2] || 'L'
  pinsA.forEach(k => port(k, ptA, sideA, 'out')); pinsB.forEach(k => port(k, ptB, sideB, 'in'))
}
// For a2b: first point = pin of end a. For b2a: first point = pin of end b. Wrapper keeps that order.
function L2(o) { const [pa, pb] = [o.ptA, o.ptB]; return link({ ...o, trunk: o.trunk || (o.dr === 'a2b' ? [pa, pb] : [pb, pa]) }) }
const FC = COL.fe
for (let r = 0; r < 2; r++) {
  const y0 = CY[r], yp = y0 + 26, yc = y0 + 56, R = String(r)
  // port -> FIFO
  L2({ name: 'in' + r, A: 'top', B: 'rq' + r, dr: 'a2b', col: FC, members: [[`req`, `t_req${r}`, `top.req${r}`, `rq${r}.in`], [`req_v`, `t_reqv${r}`, `top.req${r}_v`, `rq${r}.push`]], pinsA: [`top.req${r}`, `top.req${r}_v`], pinsB: [`rq${r}.in`, `rq${r}.push`], ptA: [124, yp], ptB: [190, yp, 'L'], labels: [['req', 157, yp - 8, 'req 200'], ['req_v', 157, yp + 15, 'req_v 1']] })
  // FIFO full -> NOT -> req_rdy
  L2({ name: 'full' + r, A: 'rq' + r, B: 'rdy' + r, dr: 'a2b', col: FC, members: [['full', `t_full${r}`, `rq${r}.full`, `rdy${r}.a`]], pinsA: [`rq${r}.full`], pinsB: [`rdy${r}.a`], ptA: [270, y0 + 70, 'B'], ptB: [180, y0 + 92, 'R'], trunk: [[270, y0 + 70], [270, y0 + 92], [180, y0 + 92]], labels: [['full', 232, y0 + 87, 'full 1', 'start']].map(l => [l[0], 276, y0 + 87, l[3], 'start']) })
  L2({ name: 'rdy' + r, A: 'rdy' + r, B: 'top', dr: 'a2b', col: FC, members: [['y', `t_rdy${r}`, `rdy${r}.y`, `top.req${r}_rdy`]], pinsA: [`rdy${r}.y`], pinsB: [`top.req${r}_rdy`], ptA: [130, y0 + 92, 'L'], ptB: [69, y0 + 70, 'B'], trunk: [[130, y0 + 92], [69, y0 + 92], [69, y0 + 70]], labels: [['y', 75, y0 + 88, 'rdy 1', 'start']] })
  // FIFO -> dispatch (payload) and pop (companion)
  const xi = PXC(0) - 14
  out.push(`<g class="xbus" data-xbus="q${r}" data-end-a="rq${r}" data-end-b="issue">`)
  out.pop()
  const q = { name: 'q' + r, A: 'rq' + r, B: 'issue' }
  out.push(`<g class="xbus" data-xbus="q${r}" data-end-a="rq${r}" data-end-b="issue">` + 'PLACEHOLDER' + '</g>')
  out.pop()
  qLink(r, y0, xi)
  // reply -> rs FIFO (payload push) and full (companion)
  rLink(r, y0)
  // rs FIFO -> port
  L2({ name: 'rsp' + r, A: 'rs' + r, B: 'top', dr: 'a2b', col: FC, members: [['rsp', `t_rsp${r}`, `rs${r}.out`, `top.rsp${r}`]], pinsA: [`rs${r}.out`], pinsB: [`top.rsp${r}`], ptA: [1160, yp, 'R'], ptB: [1300, yp, 'L'], labels: [['rsp', 1230, yp - 8, 'rsp 144']] })
  L2({ name: 'rrdy' + r, A: 'rs' + r, B: 'top', role: 'payload', dr: 'b2a', col: FC, wide: false, members: [['rsp_rdy', `t_rrdy${r}`, `top.rsp${r}_rdy`, `rs${r}.pop`]], pinsA: [`rs${r}.pop`], pinsB: [`top.rsp${r}_rdy`], ptA: [1160, yc, 'R'], ptB: [1300, yc, 'L'], labels: [['rsp_rdy', 1230, yc + 16, 'rsp_rdy 1']] })
  L2({ name: 'empty' + r, A: 'rs' + r, B: 'rsv' + r, dr: 'a2b', col: FC, members: [['empty', `t_rse${r}`, `rs${r}.empty`, `rsv${r}.a`]], pinsA: [`rs${r}.empty`], pinsB: [`rsv${r}.a`], ptA: [1080, y0 + 70, 'B'], ptB: [1190, y0 + 92, 'L'], trunk: [[1080, y0 + 70], [1080, y0 + 92], [1190, y0 + 92]], labels: [['empty', 1086, y0 + 87, 'empty 1', 'start']].map(l => [l[0], 1112, y0 + 88 + 17, l[3], 'start']) })
  L2({ name: 'rspv' + r, A: 'rsv' + r, B: 'top', dr: 'a2b', col: FC, members: [['y', `t_rspv${r}`, `rsv${r}.y`, `top.rsp${r}_v`]], pinsA: [`rsv${r}.y`], pinsB: [`top.rsp${r}_v`], ptA: [1240, y0 + 92, 'R'], ptB: [1355, y0 + 70, 'B'], trunk: [[1240, y0 + 92], [1355, y0 + 92], [1355, y0 + 70]], labels: [['y', 1262, y0 + 88 + 17, 'rsp_v 1', 'start']] })
}
function qLink(r, y0, xi) {
  const yp = y0 + 26, yc = y0 + 56
  const pay = { name: 'q' + r + 'p', A: 'rq' + r, B: 'issue', dr: 'a2b', col: FC, members: [['q', `t_q${r}`, `rq${r}.out`, `issue.in${r}`], ['qe', `t_qe${r}`, `rq${r}.empty`, `issue.e${r}`]], pinsA: [`rq${r}.out`, `rq${r}.empty`], pinsB: [`issue.in${r}`, `issue.e${r}`], ptA: [350, yp, 'R'], ptB: [xi, yp, 'L'], labels: [['q', 403, yp - 8, 'q 200'], ['qe', 403, yp + 15, 'qe 1']] }
  out.push(...pairBus('q' + r, 'rq' + r, 'issue', [pay, { name: 'pop', A: 'rq' + r, B: 'issue', role: 'companion', dr: 'b2a', col: FC, members: [['pop', `t_pop${r}`, `issue.pop${r}`, `rq${r}.pop`]], pinsA: [`rq${r}.pop`], pinsB: [`issue.pop${r}`], ptA: [350, yc, 'R'], ptB: [xi, yc, 'L'], labels: [['pop', 403, yc + 16, 'pop 1']] }]))
}
function rLink(r, y0) {
  const yp = y0 + 26, yc = y0 + 56, xr = PXC(1) - 14 + 220
  const pay = { name: 'o' + r, A: 'reply', B: 'rs' + r, dr: 'a2b', col: FC, members: [['o', `t_o${r}`, `reply.out${r}`, `rs${r}.in`], ['push', `t_push${r}`, `reply.push${r}`, `rs${r}.push`]], pinsA: [`reply.out${r}`, `reply.push${r}`], pinsB: [`rs${r}.in`, `rs${r}.push`], ptA: [xr, yp, 'R'], ptB: [1000, yp, 'L'], labels: [['o', 958, yp - 8, 'out 144'], ['push', 958, yp + 15, 'push 1']] }
  out.push(...pairBus('o' + r, 'reply', 'rs' + r, [pay, { name: 'rsf', A: 'reply', B: 'rs' + r, role: 'companion', dr: 'b2a', col: FC, members: [['full', `t_rsf${r}`, `rs${r}.full`, `reply.f${r}`]], pinsA: [`reply.f${r}`], pinsB: [`rs${r}.full`], ptA: [xr, yc, 'R'], ptB: [1000, yc, 'L'], labels: [['full', 958, yc + 16, 'full 1']] }]))
}
// two lines between the same two instances -> one xbus with payload and companion lines
function pairBus(name, A, B, lines) {
  let g = `<g class="xbus" data-xbus="${name}" data-end-a="${A}" data-end-b="${B}">`
  const ports = []
  for (const o of lines) {
    const role = o.role || 'payload', st = sty(role, o.members.some(m => wd(m[1]) > 16))
    const trunk = o.dr === 'a2b' ? [o.ptA, o.ptB] : [o.ptB, o.ptA]
    g += `<g class="xline" data-pins-a="${o.pinsA.join(',')}" data-pins-b="${o.pinsB.join(',')}" data-role="${role}" data-dir="${o.dr}" data-members="${o.members.map(m => m[0]).join(',')}">`
    for (const m of o.members) g += memb(m[0], m[1], m[2], m[3], o.dr)
    g += polyl('trunk', trunk.map(p => [p[0], p[1]]), st, o.col) + arrow(trunk[trunk.length - 1], trunk[trunk.length - 2], st.as, o.col)
    for (const l of o.labels) g += txt('xlabel', l[1], l[2], l[3], DK.fe, l[4] || 'middle', `data-member="${l[0]}"`)
    g += '</g>'
    ports.push(() => { o.pinsA.forEach(k => port(k, o.ptA, o.ptA[2] || 'R', 'out')); o.pinsB.forEach(k => port(k, o.ptB, o.ptB[2] || 'L', 'in')) })
  }
  ports.forEach(p => p())
  return [g + '</g>']
}
// external memory ports
{
  const ext = (c, blk, padId, padLines, padX, padW, padH, lines, dr, members, pinX, lab) => { /* placeholder to keep structure readable */ }
  const MP = (c, blk, pad, x, w, h, ptsPay, ptsComp) => {
    inst(pad, 'top', 'box', x, PADY, w, h, ...pad === 'pad_rd' ? [['mem_rd ports', 'mem_rd, mem_rd_v']] : [[]], {})
  }
  void MP; void ext
}
const memPad = (id, x, w, lines) => inst(id, 'top', 'box', x, PADY, w, 62, lines, { did: 'top', size: 14, fill: '#fff' })
{
  const px2 = PXC(2), px3 = PXC(3), px4 = PXC(4), px5 = PXC(5)
  memPad('pad_mrd', px2 + 21, 150, ['mem_rd ports', 'mem_rd, mem_rd_v'])
  memPad('pad_mwr', px3 + 21, 150, ['mem_wr ports', 'mem_wr, mem_wr_v'])
  memPad('pad_fill', px4 + 10, 190, ['mem_fill ports', 'mem_fill, mem_fill_v', 'mem_fill_rdy'])
  memPad('pad_ack', px5 + 31, 130, ['mem_ack port', 'mem_ack'])
  const T = (x, y1, y2) => [[x, y1], [x, y2]]
  const ex = (name, A, dr, members, trunk, pa, pb, ptA, ptB, labels, o = {}) => out.push(...pairBus(name, A, 'top', [{ name, A, B: 'top', dr, col: o.col, members, pinsA: pa, pinsB: pb, ptA, ptB, labels, role: o.role || 'payload' }]))
  const mk = (name, A, dr, members, pa, pb, ptA, ptB, labels, col) => ex(name, A, dr, members, null, pa, pb, ptA, ptB, labels, { col })
  mk('mrd_o', 'mrd', 'a2b', [['o', 't_memrd', 'mrd.o', 'top.mem_rd'], ['ov', 't_memrdv', 'mrd.ov', 'top.mem_rd_v']], ['mrd.o', 'mrd.ov'], ['top.mem_rd', 'top.mem_rd_v'], [px2 + 96, MB, 'B'], [px2 + 96, PADY, 'T'], [['o', px2 + 102, MB + 20, 'mem_rd 48', 'start'], ['ov', px2 + 102, MB + 35, 'mem_rd_v 1', 'start']], COL.rd)
  mk('mwr_o', 'mwr', 'a2b', [['o', 't_memwr', 'mwr.o', 'top.mem_wr'], ['ov', 't_memwrv', 'mwr.ov', 'top.mem_wr_v']], ['mwr.o', 'mwr.ov'], ['top.mem_wr', 'top.mem_wr_v'], [px3 + 96, MB, 'B'], [px3 + 96, PADY, 'T'], [['o', px3 + 102, MB + 20, 'mem_wr 560', 'start'], ['ov', px3 + 102, MB + 35, 'mem_wr_v 1', 'start']], COL.wb)
  mk('mack_in', 'akdemux', 'b2a', [['in', 't_memack', 'top.mem_ack', 'akdemux.in']], ['akdemux.in'], ['top.mem_ack'], [px5 + 96, MB, 'B'], [px5 + 96, PADY, 'T'], [['in', px5 + 102, MB + 28, 'mem_ack 8', 'start']], COL.ak)
}
// fill: payload (in) + companion (rdy out) in one bus
{
  const px4 = PXC(4)
  const pay = { name: 'fillp', A: 'fdemux', B: 'top', dr: 'b2a', col: COL.fl, members: [['in', 't_memfill', 'top.mem_fill', 'fdemux.in'], ['v', 't_memfillv', 'top.mem_fill_v', 'fdemux.v']], pinsA: ['fdemux.in', 'fdemux.v'], pinsB: ['top.mem_fill', 'top.mem_fill_v'], ptA: [px4 + 60, MB, 'B'], ptB: [px4 + 60, PADY, 'T'], labels: [['in', px4 + 54, MB + 20, 'mem_fill 520', 'end'], ['v', px4 + 54, MB + 35, 'mem_fill_v 1', 'end']] }
  const comp = { name: 'fillc', A: 'fdemux', B: 'top', role: 'companion', dr: 'a2b', col: COL.fl, members: [['rdy', 't_memfillrdy', 'fdemux.rdy', 'top.mem_fill_rdy']], pinsA: ['fdemux.rdy'], pinsB: ['top.mem_fill_rdy'], ptA: [px4 + 132, MB, 'B'], ptB: [px4 + 132, PADY, 'T'], labels: [['rdy', px4 + 138, MB + 28, 'mem_fill_rdy 1', 'start']] }
  out.push(...pairBus('fill_if', 'fdemux', 'top', [pay, comp]))
}
// per-label font override for pairBus text anchor: labels accept [member,x,y,text,anchor]
// ------------------------------------------------------------------ title, parameters, legend
S.text(960, 34, 'L2C2 overview: 2 requesters, 4 identical banks, shared dispatch / response / memory blocks', { size: 22, weight: 'bold' })
S.text(960, 58, 'Banks are rows, interfaces are columns: one shared bus per interface, one indexed tap [k] per bank (details: front.svg, mem.svg, bank.svg)', { size: 13, fill: '#333' })
const PXL = 1470
S.under.push(`<rect x="${PXL}" y="84" width="440" height="196" rx="8" fill="#fff" stroke="#9aa5b5" stroke-width="1.4" stroke-dasharray="7 5"/>`)
S.text(PXL + 14, 106, 'Key parameters', { size: 15, weight: 'bold', anchor: 'start', fill: '#111' })
;['4 banks, selected by PA[7:6]; each 32 KiB, 2-way', '2 requesters; Req FIFO 4 x 200 bit, Rsp FIFO 4 x 144 bit', 'Bank dispatch 2 to 4, response arbiter 4 to 2,', '   mem read arbiter 4 to 1, mem write arbiter 4 to 1:', '   all round robin, one RR pointer register each', 'Widths: req 200, rsp 144, mrq 48, mwb 560,', '   fill 520, ack 8; handshakes are 1 bit', 'Not modelled: memory READY, errors, coherence'].forEach((t, i) => S.text(PXL + 14, 130 + 20 * i, t, { size: 13, anchor: 'start', fill: '#222' }))

// legend (below the banks, left)
const LX = 20, LY = 748
S.under.push(`<rect x="${LX}" y="${LY - 24}" width="620" height="190" rx="8" fill="#fff" stroke="#9aa5b5" stroke-width="1.4" stroke-dasharray="7 5"/>`)
S.text(LX + 14, LY - 2, 'How to read', { size: 15, weight: 'bold', anchor: 'start', fill: '#111' })
const lg = (y, st, col, t) => { S.body.push(`<line x1="${LX + 14}" y1="${y}" x2="${LX + 84}" y2="${y}" stroke="${col}" stroke-width="${st.sw}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>`); S.body.push(arrow([LX + 84, y], [LX + 70, y], st.as, col)); S.text(LX + 98, y + 4, t, { size: 13, anchor: 'start', fill: '#222' }) }
lg(LY + 22, sty('payload', true), '#333', 'thick solid, big arrowhead: payload (widest member and its valid)')
lg(LY + 46, sty('companion', false), '#333', 'thin dashed, small arrowhead: handshake companion (opposite flow)')
;['Each arrowhead shows the flow of that stroke. Colour = interface, bars are per interface:', 'payload bar left of the cells, companion bar right of them.', '[k] on a tap = bank index; on a block drop = terminal index of the shared block.', 'Taps of one bar are separate nets (t_b<k><name>); the bar does not merge them.', 'The cell of Bank k holds the pins of that interface; all four rows are the same bank.'].forEach((t, i) => S.text(LX + 14, LY + 76 + 20 * i, t, { size: 13, anchor: 'start', fill: '#222' }))
S.wires.push(...out)
save(S, dir, 'overview')
console.log('overview written')
