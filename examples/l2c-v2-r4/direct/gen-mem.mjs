// Sheet 2/2: memory side, drawn as FOUR CHANNEL PANELS (read command, write-back, fill return, ack).
// Representation: the four identical banks are repeated as small tabs in every panel, directly facing the
// shared block's terminals of the same index k, so each per-bank net is one short straight wire and
// nothing crosses. Per bank and channel the wires form an indexed ribbon rd[k] / wb[k] / fl[k] / ak[k];
// the ribbon's members are declared in the SVG (data-bundle, data-member) and verified by
// scripts/check-direct-bundles.mjs against circuit.json.
import { Scene, save, loadIR } from './lib.mjs'
import { wireOpts, title, legend, markNotation } from './notation.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'L2C2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(1330, 924)
const key = e => (e.instance_id || 'top') + '.' + e.port_id
const COL = { rd: '#8e44ad', wb: '#c0392b', fl: '#0e8a8a', ak: '#d17b00' }
const PITCH = 72, TABW = 110, WIRE = 150, BLKW = 126
// member: [bank port, net suffix, block terminal prefix, direction: 'a2b' bank->block | 'b2a' block->bank, ctl]
const CH = [
  { id: 'rd', ox: 24, oy: 84, name: 'Read command channel', blk: 'mrd', blkTitle: ['Mem read arb', '4 to 1, RR'], sym: 'arb', m: [['mrq', 'mrq', 'i', 'a2b', false], ['mrqe', 'mre', 'e', 'a2b', true], ['rd_gnt', 'rdg', 'g', 'b2a', true]] },
  { id: 'wb', ox: 24, oy: 486, name: 'Write-back channel', blk: 'mwr', blkTitle: ['Mem write arb', '4 to 1, RR'], sym: 'arb', m: [['mwb', 'mwb', 'i', 'a2b', false], ['mwbv', 'mwv', 'v', 'a2b', true], ['wb_gnt', 'wbg', 'g', 'b2a', true]] },
  { id: 'fl', ox: 664, oy: 84, name: 'Fill return channel', blk: 'fdemux', blkTitle: ['Fill demux', 'by bank bits of ID'], sym: 'demux', m: [['fill', 'fill', 'o', 'b2a', false], ['fillv', 'fv', 'fv', 'b2a', true], ['fqfull', 'fqf', 'f', 'a2b', true]] },
  { id: 'ak', ox: 664, oy: 486, name: 'Ack channel', blk: 'akdemux', blkTitle: ['Ack demux', 'by bank bits of ID'], sym: 'demux', m: [['ack', 'ack', 'o', 'b2a', false]] },
]
const done = new Set()
const decl = []
const mid = (a, b) => [(a.x + b.x) / 2, 0]
const tp = (p, x, y, dir, ctl) => { S.port('TOP.' + p, x, y, 'L', dir, false, { ctl }); S.text(x + 12, y + 4, p, { size: 13, weight: 'bold', anchor: 'start' }) }
for (const c of CH) {
  const col = COL[c.id], nm = c.m.length, rows = 20, hdr = c.id === 'ak' ? 50 : 74
  const gy = k => c.oy + hdr + PITCH * k
  const tabR = c.ox + TABW, blkL = tabR + WIRE, blkR = blkL + BLKW
  const rowY = (k, i) => c.id === 'ak' ? gy(k) + 20 : gy(k) + 26 + rows * i
  const bh = c.id === 'ak' ? 36 : 64
  const pitch = c.id === 'ak' ? PITCH / 2 : PITCH
  const GY = k => c.id === 'ak' ? c.oy + hdr + 46 * k : gy(k)
  const RY = (k, i) => c.id === 'ak' ? GY(k) + 20 : GY(k) + 12 + rows * i
  const lastY = RY(3, nm - 1)
  S.under.push(`<g data-panel="${c.id}"><rect class="group-frame" x="${c.ox - 14}" y="${c.oy - 18}" width="620" height="${GY(3) + bh + 24 - c.oy + 18}" rx="10" fill="#eef1f6" stroke="none"/><text x="${c.ox}" y="${c.oy + 6}" font-size="16" font-weight="bold" fill="${col}" text-anchor="start">${c.name}  ${c.id}[k], k = 0..3</text></g>`)
  const attrs = `class="bundle" data-bundle="${c.id}" data-index-from="0" data-index-to="3" data-end-a="b{k}" data-end-b="${c.blk}" data-members="${c.m.map(m => m[0]).join(',')}"`
  let d = `<g ${attrs}>`
  // header: member list with width x count
  c.m.forEach((m, i) => {
    const n0 = net[`t_b0${m[1]}`], w = n0.payload_width_bits
    const dirTxt = m[3] === 'a2b' ? 'bank k to ' + c.blkTitle[0] : c.blkTitle[0] + ' to bank k'
    d += `<text class="bundle-width" data-member="${m[0]}" x="${c.ox}" y="${c.oy + 28 + 16 * i}" font-size="13" fill="#222" text-anchor="start">${m[0]}[k]: 4 x ${w}${w > 1 ? ' bits' : ' bit'}, ${dirTxt}</text>`
  })
  // bank tabs, bands, wires
  for (let k = 0; k < 4; k++) {
    S.inst(`${c.id}_tab${k}`, 'module', 'box', c.ox, GY(k), TABW, bh, [], { fill: '#eaf1fb', did: 'b' + k })
    S.text(c.ox + 8, GY(k) + bh / 2 + 5, 'Bank ' + k, { size: 15, weight: 'bold', anchor: 'start', fill: '#111' })
    d += `<rect class="band" data-index="${k}" x="${tabR}" y="${GY(k) + 6}" width="${WIRE}" height="${bh - 12}" fill="${col}" fill-opacity="0.07"/>`
    d += `<text x="${tabR + WIRE / 2 + 12}" y="${RY(k, 0) - 5}" font-size="12" fill="${col}" text-anchor="middle">${c.id}[${k}]</text>`
    c.m.forEach((m, i) => {
      const [bp, suf, bt, dr, ctl] = m
      const y = RY(k, i), id = `t_b${k}${suf}`, n = net[id]
      S.port(`b${k}.${bp}`, tabR, y, 'R', dr === 'a2b' ? 'out' : 'in', bp, { ctl, size: 12 })
      const bk = `${c.blk}.${bt}${k}`
      S.port(bk, blkL, y, 'L', dr === 'a2b' ? 'in' : 'out', false, { ctl })
      S.text(blkL - 8, y - 4, bt + k, { size: 12, anchor: 'end', fill: '#333' })
      const [from, to] = dr === 'a2b' ? [`b${k}.${bp}`, bk] : [bk, `b${k}.${bp}`]
      const lab = dr === 'a2b' ? [tabR + 14, y - 5, 'start'] : [tabR + 28, y - 5, 'start']
      done.add(id)
      S.wire(id, n.payload_width_bits, from, [{ to }], wireOpts(id, n.payload_width_bits, { labelAt: lab }))
      if (key(n.source) !== from || key(n.sinks[0]) !== to) throw new Error('IR mismatch ' + id)
      d += `<g data-member="${bp}" data-index="${k}" data-net-id="${id}" data-from="${from}" data-to="${to}" data-width="${n.payload_width_bits}" data-dir="${dr}"/>`
    })
  }
  d += '</g>'
  S.under.push(d)
  // block
  const by0 = RY(0, 0) - 18, bh2 = lastY + 22 - by0
  const slim = c.sym === 'demux', bw = slim ? 36 : BLKW
  S.inst(c.blk, 'switch', c.sym, blkL, by0, bw, bh2, [], {})
  if (!slim) { S.text(blkL + BLKW / 2, by0 + 96, c.blkTitle[0], { size: 15, weight: 'bold', anchor: 'middle' }); S.text(blkL + BLKW / 2, by0 + 114, c.blkTitle[1], { size: 12, anchor: 'middle', fill: '#444' }) }
  else S.text(blkL + bw + 12, by0 + bh2 - (c.id === 'ak' ? 4 : 30), c.blkTitle[0], { size: 15, weight: 'bold', anchor: 'start' }), c.id === 'ak' ? 0 : S.text(blkL + bw + 12, by0 + bh2 - 12, c.blkTitle[1], { size: 12, anchor: 'start', fill: '#444' })
  const Wm = (id, from, to, y, extra = {}) => { done.add(id); const n = net[id]; S.wire(id, n.payload_width_bits, from, [{ to }], wireOpts(id, n.payload_width_bits, extra)) }
  const R_ = (p, y, dir, ctl) => { S.port(`${c.blk}.${p}`, blkL + bw, y, 'R', dir, false, { ctl }); S.text(blkL + bw + (slim ? 8 : -6), y + (slim ? -6 : 4), p, { size: 12, anchor: slim ? 'start' : 'end', fill: '#333' }) }
  const TX = c.id === 'fl' ? c.ox + 466 : c.id === 'ak' ? c.ox + 470 : blkR + 112
  const out = (p, y, dir, ctl, topName, id) => { R_(p, y, dir, ctl); tp(topName, TX, y, dir === 'out' ? 'out' : 'in', ctl); }
  if (c.id === 'rd' || c.id === 'wb') {
    const [o, ov, idO, idOv, tn, tnv, pre] = c.id === 'rd' ? ['o', 'ov', 't_memrd', 't_memrdv', 'mem_rd', 'mem_rd_v', 'mr'] : ['o', 'ov', 't_memwr', 't_memwrv', 'mem_wr', 'mem_wr_v', 'mw']
    const yo = RY(0, 0), yov = RY(0, 1)
    R_(o, yo, 'out', false); R_(ov, yov, 'out', true); tp(tn, TX, yo, 'out'); tp(tnv, TX, yov, 'out', true)
    Wm(idO, `${c.blk}.${o}`, 'top.' + tn, yo, { labelAt: [(blkR + TX) / 2, yo - 5, 'middle'] }); Wm(idOv, `${c.blk}.${ov}`, 'top.' + tnv, yov, { labelAt: [(blkR + TX) / 2, yov - 5, 'middle'] })
    // RR pointer register
    const rx = blkR + 50, ry = RY(2, 0) - 18
    S.inst('rp_' + c.blk, 'register', 'register', rx, ry, 100, 76, ['RR pointer'], { size: 13, ty: ry + 63 })
    ;[['nptr', 0, 'out', 'd', 'in', pre + 'n'], ['fire', 1, 'out', 'en', 'in', pre + 'e'], ['ptr', 2, 'in', 'q', 'out', pre + 'p']].forEach(([a, i, d1, b, d2, nid]) => {
      const y = RY(2, 0) + 16 * i - 4
      S.port(`${c.blk}.${a}`, blkR, y, 'R', d1, false, { ctl: true }); S.port(`rp_${c.blk}.${b}`, rx, y, 'L', d2, false, { ctl: true })
      S.text(blkR - 6, y + 4, a, { size: 12, anchor: 'end', fill: '#333' }); S.text(rx + 6, y + 4, b, { size: 12, anchor: 'start', fill: '#333' })
      const nn = net['t_' + nid]
      const [f, t] = d1 === 'out' ? [`${c.blk}.${a}`, `rp_${c.blk}.${b}`] : [`rp_${c.blk}.${b}`, `${c.blk}.${a}`]
      done.add('t_' + nid); S.wire('t_' + nid, nn.payload_width_bits, f, [{ to: t }], wireOpts('t_' + nid, nn.payload_width_bits, { labelAt: [(blkR + rx) / 2, y - 5, 'middle'] }))
    })
  } else if (c.id === 'fl') {
    const x2 = blkL + bw
    const y1 = RY(0, 0), y2 = RY(1, 0), y3 = RY(2, 0)
    ;[['in', y1, 'in', false, 'mem_fill', 't_memfill', 'top2blk'], ['v', y2, 'in', true, 'mem_fill_v', 't_memfillv', 'top2blk'], ['rdy', y3, 'out', true, 'mem_fill_rdy', 't_memfillrdy', 'blk2top']].forEach(([p, y, dir, ctl, tn, id, dd]) => {
      R_(p, y, dir, ctl); tp(tn, TX, y, dir === 'in' ? 'in' : 'out', ctl)
      const [f, t] = dd === 'top2blk' ? ['top.' + tn, `fdemux.${p}`] : [`fdemux.${p}`, 'top.' + tn]
      Wm(id, f, t, y, { labelAt: [(x2 + TX) / 2 + 20, y - 5, 'middle'] })
    })
    // annotations (text only, no nets): circuit.json fdemux detail; assumptions.json: fill = {ID 8 = {bank, MSHR slot}, line 512}
    const AN = { size: 12, anchor: 'start', fill: '#0b5f5f' }
    S.text(x2 + 14, y1 + 22, 'select: bank bits of the ID in mem_fill', AN)
    S.text(x2 + 14, y1 + 38, '(ID = 8 b of the 520 = {bank, MSHR slot})', AN)
    S.text(x2 + 14, y3 + 20, 'rdy = not fqfull[k], k = bank of the ID', { ...AN, weight: 'bold' })
    S.text(x2 + 14, y3 + 36, 'addressed bank only; not an AND of f0..f3', AN)
    S.text(x2 + 14, y3 + 50, 'Spec gap: only 5 of the 8 ID bits are', { ...AN, fill: '#9a3412' })
    S.text(x2 + 14, y3 + 66, 'assigned (bank 2 + slot 3); their bit', { ...AN, fill: '#9a3412' })
    S.text(x2 + 14, y3 + 82, 'numbers and the other 3 are undefined.', { ...AN, fill: '#9a3412' })
  } else {
    const y = RY(0, 0) + 0
    R_('in', y, 'in', false); tp('mem_ack', TX, y, 'in')
    Wm('t_memack', 'top.mem_ack', 'akdemux.in', y, { labelAt: [(blkL + 36 + TX) / 2 + 20, y - 5, 'middle'] })
    const AN = { size: 12, anchor: 'start', fill: '#8a5200' }
    S.text(blkL + bw + 14, y + 24, 'select: bank bits of the ID in mem_ack', AN)
    S.text(blkL + bw + 14, y + 40, '(ID = 8 b = {bank, WB entry index})', AN)
    S.text(blkL + bw + 14, y + 60, 'no rdy: the ack has no backpressure', AN)
    S.text(blkL + bw + 14, y + 80, 'Spec gap: only 4 of the 8 ID bits are', { ...AN, fill: '#9a3412' })
    S.text(blkL + bw + 14, y + 96, 'assigned (bank 2 + WB index 2); their', { ...AN, fill: '#9a3412' })
    S.text(blkL + bw + 14, y + 112, 'bit numbers and the other 4 are undefined.', { ...AN, fill: '#9a3412' })
  }
}
title(S, 'Sheet 3/5: L2C2 memory side, per channel (Bank k appears once in each channel panel)', 'Bank k faces terminal k, so each per-bank net is one straight wire. Dotted = empty flag (1 = nothing to send), thin solid = valid (1 = data present). Key and other sheets: bottom left.')
const KEY = ['Terminal key. i, o: data in, out. v: valid, 1 = data present. e: EMPTY, 1 = nothing to send.', 'ov: output valid. g: grant, 1 = granted. fv: fill valid (1 = data). f: fill queue full (1 = full).', 'in: demux input. rdy: ready, 1 = accepted. d, en, q: RR pointer next value, load enable, current.', 'Other sheets: 1 overview, 2 front, 4 bank, 5 admission.']
KEY.forEach((t, i) => S.text(20, 877 + i * 13.5, t, { size: 12, anchor: 'start', fill: '#333' }))
const LH = legend(S, 650, 742, 672, { roles: ['payload', 'valid', 'empty', 'back'], ifaces: ['rd', 'wb', 'fl', 'ak', 'fe'], symbols: ['rr', 'demux'], compact: true, title: 'Legend', names: { fe: 'internal' } })
markNotation(S)
S.H = Math.max(742 + LH + 4, 922)
save(S, dir, 'mem')
console.log('drawn', done.size)
