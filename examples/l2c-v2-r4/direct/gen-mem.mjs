// Sheet 2/2: memory side, drawn as FOUR CHANNEL PANELS (read command, write-back, fill return, ack).
// Representation: the four identical banks are repeated as small tabs in every panel, directly facing the
// shared block's terminals of the same index k, so each per-bank net is one short straight wire and
// nothing crosses. Per bank and channel the wires form an indexed ribbon rd[k] / wb[k] / fl[k] / ak[k];
// the ribbon's members are declared in the SVG (data-bundle, data-member) and verified by
// scripts/check-direct-bundles.mjs against circuit.json.
import { Scene, save, loadIR } from './lib.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'L2C2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(1900, 1360)
const key = e => (e.instance_id || 'top') + '.' + e.port_id
const COL = { rd: '#8e44ad', wb: '#c0392b', fl: '#0e8a8a', ak: '#d17b00' }
const PITCH = 112, TABW = 120, WIRE = 330, BLKW = 170
// member: [bank port, net suffix, block terminal prefix, direction: 'a2b' bank->block | 'b2a' block->bank, ctl]
const CH = [
  { id: 'rd', ox: 40, oy: 70, name: 'Read command channel', blk: 'mrd', blkTitle: ['Mem read arb', '4 to 1, RR'], sym: 'arb', m: [['mrq', 'mrq', 'i', 'a2b', false], ['mrqe', 'mre', 'e', 'a2b', true], ['rd_gnt', 'rdg', 'g', 'b2a', true]] },
  { id: 'wb', ox: 40, oy: 640, name: 'Write-back channel', blk: 'mwr', blkTitle: ['Mem write arb', '4 to 1, RR'], sym: 'arb', m: [['mwb', 'mwb', 'i', 'a2b', false], ['mwbv', 'mwv', 'v', 'a2b', true], ['wb_gnt', 'wbg', 'g', 'b2a', true]] },
  { id: 'fl', ox: 990, oy: 70, name: 'Fill return channel', blk: 'fdemux', blkTitle: ['Fill demux', 'by bank bits'], sym: 'demux', m: [['fill', 'fill', 'o', 'b2a', false], ['fillv', 'fv', 'fv', 'b2a', true], ['fqfull', 'fqf', 'f', 'a2b', true]] },
  { id: 'ak', ox: 990, oy: 700, name: 'Ack channel', blk: 'akdemux', blkTitle: ['Ack demux', 'by bank bits'], sym: 'demux', m: [['ack', 'ack', 'o', 'b2a', false]] },
]
const done = new Set()
const decl = []
const mid = (a, b) => [(a.x + b.x) / 2, 0]
const tp = (p, x, y, dir, ctl) => { S.port('TOP.' + p, x, y, 'L', dir, false, { ctl }); S.text(x + 12, y + 4, p, { size: 13, weight: 'bold', anchor: 'start' }) }
for (const c of CH) {
  const col = COL[c.id], nm = c.m.length, rows = 24, hdr = 98
  const gy = k => c.oy + hdr + PITCH * k
  const tabR = c.ox + TABW, blkL = tabR + WIRE, blkR = blkL + BLKW
  const rowY = (k, i) => c.id === 'ak' ? gy(k) + 20 : gy(k) + 26 + rows * i
  const bh = c.id === 'ak' ? 44 : 88
  const pitch = c.id === 'ak' ? PITCH / 2 : PITCH
  const GY = k => c.id === 'ak' ? c.oy + hdr + 64 * k : gy(k)
  const RY = (k, i) => c.id === 'ak' ? GY(k) + 28 : GY(k) + 26 + rows * i
  const lastY = RY(3, nm - 1)
  S.under.push(`<g data-panel="${c.id}"><rect x="${c.ox - 14}" y="${c.oy - 18}" width="900" height="${GY(3) + bh + 24 - c.oy + 18 + (c.sym === 'demux' ? 40 : 0)}" rx="10" fill="none" stroke="#9aa5b5" stroke-width="1.4" stroke-dasharray="7 5"/><text x="${c.ox}" y="${c.oy + 8}" font-size="17" font-weight="bold" fill="${col}" text-anchor="start">${c.name}  ${c.id}[k], k = 0..3</text></g>`)
  const attrs = `class="bundle" data-bundle="${c.id}" data-index-from="0" data-index-to="3" data-end-a="b{k}" data-end-b="${c.blk}" data-members="${c.m.map(m => m[0]).join(',')}"`
  let d = `<g ${attrs}>`
  // header: member list with width x count
  c.m.forEach((m, i) => {
    const n0 = net[`t_b0${m[1]}`], w = n0.payload_width_bits
    const dirTxt = m[3] === 'a2b' ? 'bank k to ' + c.blkTitle[0] : c.blkTitle[0] + ' to bank k'
    d += `<text class="bundle-width" data-member="${m[0]}" x="${c.ox}" y="${c.oy + 34 + 18 * i}" font-size="13" fill="#222" text-anchor="start">${m[0]}[k]: 4 x ${w}${w > 1 ? ' bits' : ' bit'}, ${dirTxt}</text>`
  })
  // bank tabs, bands, wires
  for (let k = 0; k < 4; k++) {
    S.inst(`${c.id}_tab${k}`, 'module', 'box', c.ox, GY(k), TABW, bh, [], { fill: '#eaf1fb', did: 'b' + k })
    S.text(c.ox + 8, GY(k) + bh / 2 + 5, 'Bank ' + k, { size: 15, weight: 'bold', anchor: 'start', fill: '#111' })
    d += `<rect class="band" data-index="${k}" x="${tabR}" y="${GY(k) + 6}" width="${WIRE}" height="${bh - 12}" fill="${col}" fill-opacity="0.07"/>`
    d += `<text x="${tabR + 8}" y="${GY(k) + 4}" font-size="12" fill="${col}" text-anchor="start">${c.id}[${k}]</text><text x="${blkL - 8}" y="${GY(k) + 4}" font-size="12" fill="${col}" text-anchor="end">${c.id}[${k}]</text>`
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
      S.wire(id, n.payload_width_bits, from, [{ to }], { col, labelAt: lab, dash: dr === 'b2a' })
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
  if (!slim) { S.text(blkL + 100, by0 + bh2 / 2 - 4, c.blkTitle[0], { size: 15, weight: 'bold', anchor: 'middle' }); S.text(blkL + 100, by0 + bh2 / 2 + 14, c.blkTitle[1], { size: 12, anchor: 'middle', fill: '#444' }) }
  else S.text(blkL + 18, by0 + bh2 + 18, c.blkTitle[0], { size: 15, weight: 'bold' }), S.text(blkL + 18, by0 + bh2 + 36, c.blkTitle[1], { size: 12 })
  const Wm = (id, from, to, y, extra = {}) => { done.add(id); const n = net[id]; S.wire(id, n.payload_width_bits, from, [{ to }], { col, ...extra }) }
  const R_ = (p, y, dir, ctl) => { S.port(`${c.blk}.${p}`, blkL + bw, y, 'R', dir, false, { ctl }); S.text(blkL + bw + (slim ? 8 : -6), y + (slim ? -6 : 4), p, { size: 12, anchor: slim ? 'start' : 'end', fill: '#333' }) }
  const TX = c.ox + 880 - 130
  const out = (p, y, dir, ctl, topName, id) => { R_(p, y, dir, ctl); tp(topName, TX, y, dir === 'out' ? 'out' : 'in', ctl); }
  if (c.id === 'rd' || c.id === 'wb') {
    const [o, ov, idO, idOv, tn, tnv, pre] = c.id === 'rd' ? ['o', 'ov', 't_memrd', 't_memrdv', 'mem_rd', 'mem_rd_v', 'mr'] : ['o', 'ov', 't_memwr', 't_memwrv', 'mem_wr', 'mem_wr_v', 'mw']
    const yo = RY(0, 0), yov = RY(0, 1)
    R_(o, yo, 'out', false); R_(ov, yov, 'out', true); tp(tn, TX, yo, 'out'); tp(tnv, TX, yov, 'out', true)
    Wm(idO, `${c.blk}.${o}`, 'top.' + tn, yo, { labelAt: [(blkR + TX) / 2, yo - 5, 'middle'] }); Wm(idOv, `${c.blk}.${ov}`, 'top.' + tnv, yov, { labelAt: [(blkR + TX) / 2, yov - 5, 'middle'] })
    // RR pointer register
    const rx = blkR + 70, ry = RY(2, 0) - 22
    S.inst('rp_' + c.blk, 'register', 'register', rx, ry, 110, 72, ['RR pointer'], { size: 13, ty: ry + 44 })
    ;[['nptr', 0, 'out', 'd', 'in', pre + 'n'], ['fire', 1, 'out', 'en', 'in', pre + 'e'], ['ptr', 2, 'in', 'q', 'out', pre + 'p']].forEach(([a, i, d1, b, d2, nid]) => {
      const y = RY(2, 0) + 18 * i - 8
      S.port(`${c.blk}.${a}`, blkR, y, 'R', d1, false, { ctl: true }); S.port(`rp_${c.blk}.${b}`, rx, y, 'L', d2, false, { ctl: true })
      S.text(blkR - 6, y + 4, a, { size: 12, anchor: 'end', fill: '#333' }); S.text(rx + 6, y + 4, b, { size: 12, anchor: 'start', fill: '#333' })
      const nn = net['t_' + nid]
      const [f, t] = d1 === 'out' ? [`${c.blk}.${a}`, `rp_${c.blk}.${b}`] : [`rp_${c.blk}.${b}`, `${c.blk}.${a}`]
      done.add('t_' + nid); S.wire('t_' + nid, nn.payload_width_bits, f, [{ to: t }], { col, labelAt: [(blkR + rx) / 2, y - 5, 'middle'] })
    })
  } else if (c.id === 'fl') {
    const x2 = blkL + bw
    const y1 = RY(0, 0), y2 = RY(1, 0), y3 = RY(2, 0)
    ;[['in', y1, 'in', false, 'mem_fill', 't_memfill', 'top2blk'], ['v', y2, 'in', true, 'mem_fill_v', 't_memfillv', 'top2blk'], ['rdy', y3, 'out', true, 'mem_fill_rdy', 't_memfillrdy', 'blk2top']].forEach(([p, y, dir, ctl, tn, id, dd]) => {
      R_(p, y, dir, ctl); tp(tn, TX, y, dir === 'in' ? 'in' : 'out', ctl)
      const [f, t] = dd === 'top2blk' ? ['top.' + tn, `fdemux.${p}`] : [`fdemux.${p}`, 'top.' + tn]
      Wm(id, f, t, y, { labelAt: [(x2 + TX) / 2 + 20, y - 5, 'middle'] })
    })
  } else {
    const y = RY(0, 0) + 0
    R_('in', y, 'in', false); tp('mem_ack', TX, y, 'in')
    Wm('t_memack', 'top.mem_ack', 'akdemux.in', y, { labelAt: [(blkL + 36 + TX) / 2 + 20, y - 5, 'middle'] })
  }
}
S.text(950, 38, 'L2C2 sheet 2/2: memory side, per channel (Bank k appears once in each channel panel)', { size: 22, weight: 'bold' })
const note = (y, t, b) => S.text(1000, y, t, { size: 13, anchor: 'start', fill: '#333', weight: b ? 'bold' : 'normal' })
note(1114, 'How to read this sheet', true)
note(1138, 'The four banks are identical (Bank2, bank.svg). Each channel panel shows the shared block with its four per-bank terminals;', 0)
note(1156, 'bank k faces terminal k, so every per-bank net is one straight wire: k = 0..3 from top to bottom in every panel.', 0)
note(1180, 'Ribbon rd[k], wb[k], fl[k], ak[k] = the member nets of bank k in that channel; members are listed at the top of each panel as', 0)
note(1198, 'name[k]: 4 x width. The same Bank k is the same instance in all four panels; its front pins are on sheet 1 (front.svg).', 0)
note(1222, 'Solid wire = flows from bank to the shared block. Dashed wire = flows from the shared block to the bank (grant, fill, ack).', 0)
note(1240, 'Thick = data bus, thin = 1-bit control. Terminals: i data in, e/v request valid, g grant out, o data out, fv fill valid, f fill queue full.', 0)
note(1264, 'RR pointers load only when a grant is taken. Not modelled: memory READY, errors, coherence (understanding.md).', 0)
save(S, dir, 'mem')
console.log('drawn', done.size)
