#!/usr/bin/env node
// Layout metrics for directly drawn SVG sheets (same SVG conventions as check-direct-svg.mjs). Numbers only; no verdict.
// Usage: node scripts/measure-direct-svg.mjs <sheet.svg[,sheet2.svg]> [--json]
// Per sheet: page area, content area, box count, box empty-area ratio (mean and worst; inside text/pin labels count as filled),
// total wire length, bends, crossings (different nets, perpendicular), share of straight wires (one segment),
// minimum lane gap (parallel segments of different nets overlapping >6 px), wire density near pins (foreign segments within 30 px
// of a pin: mean and max), pins without any wire end or stub ("unconnected").
// Text size is estimated (0.60 em per char, 1.0 for full-width), like the checker.
// Page budget: --page=WxH (mm, default 277x190): effectivePt = smallest font-size x fit scale (sheet fitted whole onto the page),
// fittedPageFill = share of the page the fitted sheet covers, contentFill = content bounding box / sheet area.
import { readFileSync } from 'node:fs'

const attrs = s => { const a = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return a }
const wide = ch => /[　-鿿＀-￯]/.test(ch)
function tbox(a, content) {
  const fs = +(a['font-size'] || 16), x = +a.x, y = +a.y
  let w = 0; for (const ch of content.trim()) w += (wide(ch) ? 1 : 0.6) * fs
  const an = a['text-anchor'] || 'start'
  const x0 = an === 'middle' ? x - w / 2 : an === 'end' ? x - w : x
  return { x0, x1: x0 + w, y0: y - 0.8 * fs, y1: y + 0.25 * fs }
}

export function parseSheet(svg) {
  const S = { W: 0, H: 0, nets: [], insts: [], ports: {}, texts: [], stubs: new Set(), groups: [] }
  const root = svg.match(/<svg[^>]*>/); if (root) { const a = attrs(root[0]); S.W = +a.width; S.H = +a.height }
  let curNet = null, curInst = null, lastText = null, depth = 0, stub = null
  const re = /<(\/?)([A-Za-z]+)([^>]*?)(\/?)>|([^<]+)/g; let mm
  while ((mm = re.exec(svg))) {
    if (mm[5] !== undefined) { if (lastText) lastText.content += mm[5]; continue }
    const [, close, tag, rest, self] = mm; const a = attrs(rest)
    if (tag === 'text') { if (close) lastText = null; else { lastText = { a, content: '', inst: curInst && curInst.id, net: curNet && curNet.id }; S.texts.push(lastText); if (self) lastText = null } continue }
    if (close) { if (tag === 'g') { if (curNet && curNet.depth-- === 0) curNet = null; else if (curInst && curInst.depth-- === 0) curInst = null; else if (stub && stub.depth-- === 0) stub = null } continue }
    if (tag === 'g') {
      if (/\bomitted\b/.test(a.class || '')) { for (const it of (a['data-items'] || '').split(',')) if (it.trim().startsWith('pin:')) S.stubs.add(it.trim().slice(4)); continue }
      if (/\bstub\b/.test(a.class || '')) { S.stubs.add(a['data-port']); if (!self) stub = { depth: 0 }; continue }
      if (a['data-net'] !== undefined) { curNet = { id: a['data-net'], a, wires: [], depth: 0 }; S.nets.push(curNet) }
      else if (a['data-inst'] !== undefined) { curInst = { id: a['data-inst'], a, depth: 0 }; S.insts.push(curInst) }
      else if (curNet) curNet.depth++; else if (curInst) curInst.depth++; else if (stub) stub.depth++
      continue
    }
    if (tag === 'circle' && a['data-port']) S.ports[a['data-port']] = { x: +a.cx, y: +a.cy }
    else if (tag === 'polyline' && curNet && /wire/.test(a.class || '')) curNet.wires.push(a.points.trim().split(/\s+/).map(p => p.split(',').map(Number)))
    else if (tag === 'rect' && /\bgroup\b/.test(a.class || '')) S.groups.push({ x: +a.x, y: +a.y, w: +a.width, h: +a.height })
  }
  return S
}

export function measure(S, page = [277, 190]) {
  const boxes = S.insts.map(i => { const [x, y, w, h] = i.a['data-bbox'].split(',').map(Number); return { id: i.id, x, y, w, h } })
  const segs = [], wires = []
  for (const n of S.nets) for (const w of n.wires) {
    wires.push({ net: n.id, pts: w })
    for (let i = 0; i + 1 < w.length; i++) segs.push({ net: n.id, a: w[i], b: w[i + 1] })
  }
  const hor = s => Math.abs(s.a[1] - s.b[1]) <= 0.5
  const len = s => Math.abs(s.a[0] - s.b[0]) + Math.abs(s.a[1] - s.b[1])
  const totalLen = segs.reduce((t, s) => t + len(s), 0)
  const bends = wires.reduce((t, w) => t + Math.max(0, w.pts.length - 2), 0)
  const straight = wires.filter(w => w.pts.length === 2).length
  let crossings = 0
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const s = segs[i], t = segs[j]; if (s.net === t.net) continue
    if (hor(s) === hor(t)) continue
    const [h, v] = hor(s) ? [s, t] : [t, s]
    const x = v.a[0], y = h.a[1]
    if (x > Math.min(h.a[0], h.b[0]) + 1 && x < Math.max(h.a[0], h.b[0]) - 1 && y > Math.min(v.a[1], v.b[1]) + 1 && y < Math.max(v.a[1], v.b[1]) - 1) crossings++
  }
  let minLane = Infinity
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const s = segs[i], t = segs[j]; if (s.net === t.net || hor(s) !== hor(t)) continue
    const k = hor(s) ? 0 : 1, c = hor(s) ? 1 : 0
    const ov = Math.min(Math.max(s.a[k], s.b[k]), Math.max(t.a[k], t.b[k])) - Math.max(Math.min(s.a[k], s.b[k]), Math.min(t.a[k], t.b[k]))
    if (ov > 6) { const d = Math.abs(s.a[c] - t.a[c]); if (d > 0.5) minLane = Math.min(minLane, d) }
  }
  // box emptiness: area of text boxes inside the box (union via 1px raster of the box) / box area
  const ratios = []
  for (const b of boxes) {
    const tb = S.texts.filter(t => t.inst === b.id).map(t => tbox(t.a, t.content))
    // pin labels are texts outside the inst group: count those whose box lies inside this box
    for (const t of S.texts) if (t.inst == null && !t.net && t.content.trim()) { const q = tbox(t.a, t.content); if (q.x0 >= b.x && q.x1 <= b.x + b.w && q.y0 >= b.y && q.y1 <= b.y + b.h) tb.push(q) }
    const filled = new Set()
    for (const q of tb) for (let x = Math.max(b.x, Math.floor(q.x0)); x < Math.min(b.x + b.w, Math.ceil(q.x1)); x += 2) for (let y = Math.max(b.y, Math.floor(q.y0)); y < Math.min(b.y + b.h, Math.ceil(q.y1)); y += 2) filled.add(x + ',' + y)
    ratios.push({ id: b.id, r: 1 - Math.min(1, filled.size * 4 / (b.w * b.h)) })
  }
  const mean = ratios.reduce((t, r) => t + r.r, 0) / (ratios.length || 1)
  const worst = ratios.slice().sort((a, b) => b.r - a.r)[0]
  // pin density: foreign segments (net differs from the net ending at the pin) within 30 px
  const endOf = {}
  for (const n of S.nets) for (const w of n.wires) for (const p of [w[0], w[w.length - 1]]) for (const [id, q] of Object.entries(S.ports)) if (Math.hypot(p[0] - q.x, p[1] - q.y) <= 1.5) (endOf[id] ||= new Set()).add(n.id)
  const dens = []
  for (const [id, q] of Object.entries(S.ports)) {
    if (id.startsWith('top.')) continue
    const own = endOf[id] || new Set(); const near = new Set()
    for (const s of segs) {
      if (own.has(s.net)) continue
      const dx = Math.max(Math.min(s.a[0], s.b[0]) - q.x, 0, q.x - Math.max(s.a[0], s.b[0])), dy = Math.max(Math.min(s.a[1], s.b[1]) - q.y, 0, q.y - Math.max(s.a[1], s.b[1]))
      if (Math.hypot(dx, dy) <= 30) near.add(s.net)
    }
    dens.push(near.size)
  }
  const unconnected = Object.keys(S.ports).filter(id => !id.startsWith('top.') && !endOf[id] && !S.stubs.has(id))
  const xs = [], ys = []
  for (const b of boxes) { xs.push(b.x, b.x + b.w); ys.push(b.y, b.y + b.h) }
  for (const s of segs) { xs.push(s.a[0], s.b[0]); ys.push(s.a[1], s.b[1]) }
  const cw = Math.max(...xs) - Math.min(...xs), ch = Math.max(...ys) - Math.min(...ys)
  const fs0 = S.texts.filter(t => t.content.trim()).map(t => +(t.a['font-size'] || 16)), minFs = fs0.length ? Math.min(...fs0) : 0
  const sc = S.W && S.H ? Math.min(page[0] / S.W, page[1] / S.H) : 0
  return {
    effectivePt: +(minFs * sc * 72 / 25.4).toFixed(2), fittedPageFill: +((S.W * sc) * (S.H * sc) / (page[0] * page[1])).toFixed(3), contentFill: +(cw * ch / (S.W * S.H || 1)).toFixed(3),
    pageArea: S.W * S.H, contentArea: Math.round(cw * ch), boxes: boxes.length, emptyMean: +mean.toFixed(3), emptyWorst: worst ? `${worst.id} ${worst.r.toFixed(2)}` : '-',
    wireLength: Math.round(totalLen), wires: wires.length, bends, crossings, straightShare: +(straight / (wires.length || 1)).toFixed(3),
    minLaneGap: minLane === Infinity ? null : +minLane.toFixed(1), densityMean: +(dens.reduce((t, v) => t + v, 0) / (dens.length || 1)).toFixed(2), densityMax: Math.max(0, ...dens),
    unconnectedPins: unconnected.length, unconnectedList: unconnected.slice(0, 40)
  }
}

if (process.argv[1] && process.argv[1].endsWith('measure-direct-svg.mjs')) {
  const args = process.argv.slice(2), json = args.includes('--json')
  const pg = (args.find(a => a.startsWith('--page=')) || '--page=277x190').slice(7).split('x').map(Number)
  const files = args.filter(a => !a.startsWith('--')).flatMap(a => a.split(',')).filter(Boolean)
  if (!files.length) { console.error('usage: measure-direct-svg.mjs <svg[,svg]> [--json]'); process.exit(2) }
  const out = {}
  for (const f of files) out[f.split(/[\\/]/).pop()] = measure(parseSheet(readFileSync(f, 'utf8')), pg)
  if (json) console.log(JSON.stringify(out, null, 1))
  else for (const [k, m] of Object.entries(out)) { console.log('== ' + k); for (const [a, b] of Object.entries(m)) console.log(`  ${a}: ${Array.isArray(b) ? b.join(' ') : b}`) }
}
