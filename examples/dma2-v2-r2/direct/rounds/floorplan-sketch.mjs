// Rough floorplan sketch for Chan (evidence for the floorplan comparison, not a final drawing).
// Blocks are placed by a plan table; pin sides/order are derived from the partner positions; every net is routed by a tiny
// scorer (L / Z shapes, penalising boxes and earlier wires). Use: node floorplan-sketch.mjs  -> sketch-<plan>.svg/.png + stats.
// Only to compare structurally different floorplans on equal terms (same router, same block sizes, same pin pitch).
import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { canvas } from '../lib.mjs'
import { parseSheet, measure } from '../../../../scripts/measure-direct-svg.mjs'
const ir = JSON.parse(readFileSync(new URL('../../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Chan')
const SKIP = new Set(['cidn', 'tkv', 'bvn', 'fb', 'rb', 'busy'])
const TXT = { fetch: ['descriptor chain', 'prefetch to dq'], dq: ['4 x 304 b'], fork: ['cmd, meta'], issue: ['burst split', '8 slots', 'stops at', 'descriptor end'], ret: ['scoreboard', 'slot release', 'status write-back'], rob: ['reorder buffer', '(see rob sheet)'], wr: ['AW + W generator', 'data buffer'], hor: ['any ticket Q full'], arpri: ['desc wins'], ardec: ['grant to', 'source'], awpri: ['status wins'], awdec: ['grant to', 'source'], wdec: ['accept to', 'source'], armux: [], rsplit: [], awmux: [], wmux: [] }
const MUXES = new Set(['armux', 'rsplit', 'awmux', 'wmux'])
const ep = e => (e.instance_id || 'top') + '.' + e.port_id
const nets = mod.nets.filter(n => !SKIP.has(n.id)).map(n => ({ id: n.id, w: n.payload_width_bits, kind: n.kind, src: ep(n.source), snk: n.sinks.map(ep).filter(s => !/^(bz|cid)\./.test(s)) })).filter(n => !/^(bz|cid)\./.test(n.src))
export function sketch(name, plan, FW, FH) {
  const P = 20, pitch = 20
  const B = {}
  for (const [id, [x, y]] of Object.entries(plan)) B[id] = { id, x, y, w: 0, h: 0, pins: {} }
  const cen = id => id === 'top' ? [FW / 2, FH / 2] : [B[id].x + B[id].w / 2, B[id].y + B[id].h / 2]
  // rough sizes first (text only), refined after pins
  for (const b of Object.values(B)) { const t = TXT[b.id] || []; b.w = MUXES.has(b.id) ? 30 : Math.max(b.id.length * 9.5, ...t.map(s => s.length * 7.2)) + 90; b.h = MUXES.has(b.id) ? 60 : 30 + t.length * 15 }
  const pinsOf = {}
  for (const n of nets) for (const e of [n.src, ...n.snk]) { const [i, p] = [e.slice(0, e.indexOf('.')), e.slice(e.indexOf('.') + 1)]; if (i !== 'top') (pinsOf[i] ||= {})[p] = n }
  const partner = (n, e) => { const o = [n.src, ...n.snk].filter(x => x !== e).map(x => x.split('.')[0]); const pts = o.map(cen); return [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length] }
  for (let iter = 0; iter < 2; iter++) {
    for (const b of Object.values(B)) {
      b.pins = { L: [], R: [], T: [], B: [] }
      for (const [p, n] of Object.entries(pinsOf[b.id] || {})) {
        const [px, py] = partner(n, b.id + '.' + p), c = cen(b.id), dx = (px - c[0]) / (b.w / 2 + 40), dy = (py - c[1]) / (b.h / 2 + 40)
        const side = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'B' : 'T')
        b.pins[side].push({ p, n, key: side === 'L' || side === 'R' ? py : px })
      }
      for (const s of 'LRTB') b.pins[s].sort((a, c) => a.key - c.key)
      const lh = Math.max(b.pins.L.length, b.pins.R.length) * pitch + 16, tw = Math.max(b.pins.T.length, b.pins.B.length) * 56 + 10
      const lw = Math.max(0, ...b.pins.L.map(q => q.p.length)) * 7.2 + 8, rw = Math.max(0, ...b.pins.R.map(q => q.p.length)) * 7.2 + 8
      const t = TXT[b.id] || []
      b.h = MUXES.has(b.id) ? Math.max(60, lh) : Math.max(lh, 34 + t.length * 15 + (b.pins.T.length ? 18 : 0) + (b.pins.B.length ? 18 : 0))
      b.w = MUXES.has(b.id) ? 30 : Math.max(tw, Math.max(b.id.length * 9.5, ...t.map(s => s.length * 7.2)) + lw + rw + 16)
    }
  }
  const c = canvas(FW, FH); c.useIR(mod); c.autoLabels = true
  c.raw(`<rect x="2" y="2" width="${FW - 4}" height="${FH - 4}" fill="#fff" stroke="#333"/>`)
  c.text(10, 20, `sketch ${name}`, { bold: 1, size: 14 })
  const PORT = {}
  for (const b of Object.values(B)) {
    c.inst(b.id, 'module', b.x, b.y, b.w, b.h, MUXES.has(b.id) ? c.muxPoly(b.x, b.y, b.w, b.h, 'R') : c.rectBody(b.x, b.y, b.w, b.h, ['arpri', 'ardec', 'awpri', 'awdec', 'wdec', 'hor'].includes(b.id) ? '#fdf3d8' : '#fff'), b.id, '', [b.x + b.w / 2, MUXES.has(b.id) ? b.y - 6 : b.y + b.h / 2 + 4])
    for (const s of 'LRTB') {
      const L = b.pins[s]
      L.forEach((q, i) => {
        const along = s === 'L' || s === 'R' ? (b.h - (L.length - 1) * pitch) / 2 + i * pitch : (b.w - (L.length - 1) * 56) / 2 + i * 56
        const x = s === 'L' ? b.x : s === 'R' ? b.x + b.w : b.x + along, y = s === 'T' ? b.y : s === 'B' ? b.y + b.h : b.y + along
        const dir = (q.n.src === b.id + '.' + q.p) ? 'out' : 'in'
        c.pin(b.id, q.p, x, y, dir, q.p, s === 'L' ? [5, 4, 'start'] : s === 'R' ? [-5, 4, 'end'] : s === 'T' ? [0, 14, 'middle'] : [0, -5, 'middle'])
        PORT[b.id + '.' + q.p] = { x, y, s, id: b.id }
      })
    }
  }
  // module pins: nearest frame edge to the partner centroid
  for (const n of nets) for (const e of [n.src, ...n.snk]) if (e.startsWith('top.')) {
    const [px, py] = partner(n, e), x = Math.min(FW - 12, Math.max(12, px)), y = Math.min(FH - 12, Math.max(34, py))
    const d = [[x - 12, 'L'], [FW - 12 - x, 'R'], [y - 34, 'T'], [FH - 12 - y, 'B']].sort((a, b) => a[0] - b[0])[0][1]
    const q = { x: d === 'L' ? 12 : d === 'R' ? FW - 12 : x, y: d === 'T' ? 34 : d === 'B' ? FH - 12 : y, s: d === 'L' ? 'R' : d === 'R' ? 'L' : d === 'T' ? 'B' : 'T', id: 'top' }
    c.pin('top', e.slice(4), q.x, q.y, e === n.src ? 'in' : 'out'); PORT[e] = q
  }
  const boxes = Object.values(B)
  const done = []
  const OUT = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }
  const hitBox = (a, b, skip) => { let h = 0; for (const q of boxes) { if (skip.includes(q.id)) continue; const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); if (x0 < q.x + q.w && x1 > q.x && y0 < q.y + q.h && y1 > q.y) h++ } return h }
  const cross = (a, b) => { let k = 0; for (const s of done) { const hs = Math.abs(a[1] - b[1]) < 0.5, ht = Math.abs(s.a[1] - s.b[1]) < 0.5; if (hs === ht) continue; const [h, v] = hs ? [[a, b], [s.a, s.b]] : [[s.a, s.b], [a, b]]; const x = v[0][0], y = h[0][1]; if (x > Math.min(h[0][0], h[1][0]) + 1 && x < Math.max(h[0][0], h[1][0]) - 1 && y > Math.min(v[0][1], v[1][1]) + 1 && y < Math.max(v[0][1], v[1][1]) - 1) k++ } return k }
  let lane = 0
  const route = (p, q, net) => {
    const o1 = OUT[p.s], o2 = OUT[q.s], e1 = [p.x + o1[0] * 16, p.y + o1[1] * 16], e2 = [q.x + o2[0] * 16, q.y + o2[1] * 16]
    const cands = []
    const mid = (a, b) => (a + b) / 2 + ((lane++ % 5) - 2) * 6
    cands.push([e1, [e2[0], e1[1]], e2]); cands.push([e1, [e1[0], e2[1]], e2])
    cands.push([e1, [mid(e1[0], e2[0]), e1[1]], [mid(e1[0], e2[0]), e2[1]], e2]); cands.push([e1, [e1[0], mid(e1[1], e2[1])], [e2[0], mid(e1[1], e2[1])], e2])
    let best = null
    for (const mc of cands) {
      const pts = [[p.x, p.y], ...mc, [q.x, q.y]]; let sc = 0
      for (let i = 0; i + 1 < pts.length; i++) { sc += hitBox(pts[i], pts[i + 1], [p.id, q.id]) * 400 + cross(pts[i], pts[i + 1]) * 25 + (Math.abs(pts[i][0] - pts[i + 1][0]) + Math.abs(pts[i][1] - pts[i + 1][1])) * 0.2 }
      // entering through the box itself (stub direction folded back) is penalised by hitBox of p/q excluded -> add bend cost
      sc += (pts.length - 2) * 6
      if (!best || sc < best.sc) best = { sc, pts }
    }
    for (let i = 0; i + 1 < best.pts.length; i++) done.push({ a: best.pts[i], b: best.pts[i + 1] })
    return best.pts.slice(1, -1)
  }
  for (const n of nets.slice().sort((a, b) => b.w - a.w)) {
    const irn = mod.nets.find(x => x.id === n.id), vias = irn.sinks.map(e => { const t = ep(e); return (PORT[n.src] && PORT[t]) ? route(PORT[n.src], PORT[t], n.id) : 'skip' })
    try { c.W(n.id, vias) } catch (e) { console.log("W fail", n.id, e.message) }
  }
  const svg = c.done()
  writeFileSync(new URL(`./sketch-${name}.svg`, import.meta.url), svg)
  writeFileSync(new URL(`./sketch-${name}.png`, import.meta.url), new Resvg(svg, { fitTo: { mode: 'original' }, font: { loadSystemFonts: true } }).render().asPng())
  const m = measure(parseSheet(svg))
  let through = 0
  for (const s of done) through += hitBox(s.a, s.b, [])
  console.log(name.padEnd(8), `frame ${FW}x${FH}`, 'bends', m.bends, 'crossings', m.crossings, 'wireLen', m.wireLength, 'straight', m.straightShare, 'wire-through-box segs(excl own)', through, 'boxes area', Math.round(boxes.reduce((t, b) => t + b.w * b.h, 0)))
  return B
}
if (process.argv[1] && process.argv[1].endsWith('floorplan-sketch.mjs')) {
  // plan tables: id -> [x, y] (top-left). Sizes derive from text and pins.
  const rows = { // P1 rows (like the current plan, compacted)
    armux: [150, 70], arpri: [60, 200], ardec: [60, 330], rsplit: [60, 560], fetch: [250, 70], dq: [480, 70], fork: [680, 70],
    issue: [250, 270], ret: [560, 270], hor: [250, 480], rob: [250, 580], wr: [560, 560],
    awpri: [900, 200], awdec: [900, 350], awmux: [1090, 330], wdec: [1090, 560], wmux: [900, 600]
  }
  const ring = { // P2 ring: row1 issue ret A, row2 rob W wr ; read selectors at left
    armux: [150, 70], arpri: [60, 200], ardec: [60, 330], rsplit: [60, 560], fetch: [250, 70], dq: [480, 70], fork: [680, 70],
    issue: [250, 270], hor: [250, 460], rob: [250, 580], ret: [560, 270],
    awpri: [880, 160], awdec: [880, 300], awmux: [1080, 230], wmux: [640, 560], wdec: [640, 640], wr: [960, 520]
  }
  const pocket = { // P3 pocket: ret over wr in a column, aw cluster in the pocket right of them, W cluster at the far right
    armux: [150, 70], arpri: [60, 200], ardec: [60, 330], rsplit: [60, 560], fetch: [250, 70], dq: [480, 70], fork: [680, 70],
    issue: [250, 270], hor: [250, 480], rob: [250, 580], ret: [560, 250], wr: [560, 540],
    awpri: [860, 360], awdec: [860, 460], awmux: [1030, 410], wmux: [1130, 330], wdec: [1130, 560]
  }
  const W = 1330, H = 740
  sketch('rows', rows, W, H); sketch('ring', ring, W, H); sketch('pocket', pocket, W, H)
}
