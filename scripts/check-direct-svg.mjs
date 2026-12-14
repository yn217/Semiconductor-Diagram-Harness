#!/usr/bin/env node
// Checks directly drawn SVG sheets (no harness engine) against circuit.json for one module.
// Usage: node scripts/check-direct-svg.mjs <sheet.svg[,sheet2.svg,...]> <circuit.json> <ModuleId> [--min-lane=N]
//   One module may be drawn on several sheets (comma separated, or repeated svg arguments before circuit.json).
//   Geometry checks run on every sheet; coverage (every net / instance drawn or declared omitted) uses the UNION of the sheets.
//   --min-lane=N : minimum spacing (px) between parallel wire segments of different nets (default 14).
//   --page=WxH   : target page in mm (default 277x190 = printable A4 landscape). Each sheet is fitted to it (uniform scale, whole sheet
//                  including title/notes/legend); the effective size of the smallest text is reported per sheet.
//   --min-pt=N   : minimum effective text size in pt on the target page (default 7). A sheet below it is an ERROR.
//   --accept-pt=P:reason : declared exception: a sheet whose effective size is below --min-pt but at least P pt passes with a WARNING
//                  (never silent). Below P it is an error again.
//   --min-arrow=MM : minimum arrowhead length AND width in mm on the target page (default 2.5; thin wires included). Smaller is an ERROR.
//   --accept-arrow=MM:reason : declared exception: arrowheads below --min-arrow but at least MM pass with a WARNING (never silent).
//   --accept-clipped=reason : declared exception for text outside the sheet (reported as WARNING).
//   --colour-with=a.svg,b.svg : further sheets (other modules) whose colour meaning must agree with this set (path -> colour, one to one).
//   Legend (optional but checked when present): <g class="legend"> with <g class="legend-entry" data-kind="fill|path|dash|wide|stub" data-fill|data-stroke|data-path>.
//     Every legend entry must be drawn on this sheet, every drawn fill / path colour / dash / wide / stub style must have an entry,
//     and a path entry must carry the colour the nets of that path are drawn with (net groups carry data-path).
//
// SVG conventions the drawing must follow (generic, not circuit specific):
//   <g data-inst="id" data-symbol="module|mux|demux|arbiter|fifo|memory|compute|control" data-bbox="x,y,w,h"> ...instance symbol and its texts...
//   <circle class="port" data-port="inst.port" data-dir="in|out" cx cy>   ($top / module ports use inst "top")
//   <g data-net="id" data-from="inst.port" data-to="inst.port[,inst.port]" data-width="N" data-kind="data|address|control">
//       <polyline class="wire" points="..."/>   one per sink: first point = source pin, last point = that sink pin, orthogonal
//       <polygon class="arrow" data-tip="x,y" points="tip,b1,b2"/>   one per sink, tip = sink pin, pointing along the last segment
//       <text class="wlabel">... N</text>        last number = width (1-bit nets may end "1=meaning")
//   </g>
//   <g class="omitted" data-items="net,net:inst.port,inst:id" data-reason="..."/>  every IR control net / control sink / instance that is NOT drawn on any sheet must be declared here with a reason
//   <rect class="group" x y width height/>   optional functional group frame (labels must not straddle its border)
//   <text class="sheetref">...</text>        multi-sheet only: each sheet must say what the other sheets contain
//   optional <circle class="junction" cx cy>: a dot is allowed only where the wires meeting are the same net.
//   <g class="stub" data-port="inst.port" data-net="id"><line/><text/></g>  short stub on a pin whose wire is drawn on another sheet (the net must exist and touch that pin).
//   <polygon> inside a mux/demux data-inst group = the symbol outline; every pin of that instance must lie on the outline (slanted edges included).
//   Every drawn pin of a mux/demux instance must be wired, stubbed, or declared via data-items="pin:inst.port"; IR ports of mux/demux not drawn at all must be declared the same way.
//   A wire label's nearest wire must be its own net, clearly nearer than any other net (else: ambiguous attribution).
//   Branch points of a multi-sink net (not at the source pin) need a <circle class="junction"> dot.
// Non-control IR nets must all be drawn on at least one sheet (exact endpoints/widths, complete on that sheet).
// Drawn control nets are verified; undrawn ones must be declared omitted.
//
// Text size is ESTIMATED (no font metrics): width = chars * font-size * 0.60 (full-width chars 1.0, bold x1.08), height from
// 0.80*fs above to 0.25*fs below the baseline. The estimate is deliberately on the large side; it can raise false alarms on
// tight but legible labels, and cannot see real font differences.
import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
let minLane = 14, pageW = 277, pageH = 190, minPt = 7, acceptPt = null, acceptWhy = '', colourWith = [], minArrow = 2.5, acceptArrow = null, acceptArrowWhy = '', acceptClipped = null
const pos = []
for (const a of args) {
  let m
  if ((m = a.match(/^--min-lane=(\d+(?:\.\d+)?)$/))) minLane = +m[1]
  else if ((m = a.match(/^--page=(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/))) { pageW = +m[1]; pageH = +m[2] }
  else if ((m = a.match(/^--min-pt=(\d+(?:\.\d+)?)$/))) minPt = +m[1]
  else if ((m = a.match(/^--accept-pt=(\d+(?:\.\d+)?)(?::(.*))?$/))) { acceptPt = +m[1]; acceptWhy = m[2] || '' }
  else if ((m = a.match(/^--min-arrow=(\d+(?:\.\d+)?)$/))) minArrow = +m[1]
  else if ((m = a.match(/^--accept-arrow=(\d+(?:\.\d+)?)(?::(.*))?$/))) { acceptArrow = +m[1]; acceptArrowWhy = m[2] || '' }
  else if ((m = a.match(/^--accept-clipped=(.+)$/))) acceptClipped = m[1]
  else if ((m = a.match(/^--colour-with=(.+)$/))) colourWith = m[1].split(',').filter(Boolean)
  else pos.push(a)
}
if (pos.length < 3) { console.error('usage: check-direct-svg.mjs <svg[,svg...]> <circuit.json> <ModuleId> [--min-lane=N] [--page=WxH] [--min-pt=N] [--accept-pt=P:reason] [--colour-with=a.svg,b.svg]'); process.exit(2) }
const modId = pos[pos.length - 1], irPath = pos[pos.length - 2]
const svgPaths = pos.slice(0, -2).flatMap(s => s.split(',')).filter(Boolean)
const ir = JSON.parse(readFileSync(irPath, 'utf8'))
const mod = ir.modules.find(m => m.id === modId)
if (!mod) { console.error('module not found: ' + modId); process.exit(2) }

const attrs = s => { const a = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return a }
const errors = [], notes = [], warnings = []
const multi = svgPaths.length > 1
const TOL = 1.5
const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= TOL

// ---- IR indexes
const ep = e => (e.instance_id || 'top') + '.' + e.port_id
const irNets = Object.fromEntries(mod.nets.map(n => [n.id, n]))
const irInst = Object.fromEntries(mod.instances.map(i => [i.id, i]))
const portDir = id => {
  const [i, p] = [id.slice(0, id.indexOf('.')), id.slice(id.indexOf('.') + 1)]
  const list = i === 'top' ? mod.ports : irInst[i] && irInst[i].ports
  const f = list && list.find(q => q.id === p); return f ? f.direction : null
}

// ---- tiny XML scan (flat, well-formed SVG)
function parse(svg) {
  const S = { nets: [], insts: [], ports: {}, texts: [], junctions: [], omits: [], groups: [], stubs: [] }
  let curNet = null, curInst = null, lastText = null
  const re = /<(\/?)([A-Za-z]+)([^>]*?)(\/?)>|([^<]+)/g
  let mm
  while ((mm = re.exec(svg))) {
    if (mm[5] !== undefined) { if (lastText) lastText.content += mm[5]; continue }
    const [, close, tag, rest, self] = mm; const a = attrs(rest)
    if (tag === 'text') {
      if (close) lastText = null
      else { lastText = { a, content: '', net: curNet && curNet.id, inst: curInst && curInst.id }; S.texts.push(lastText); if (self) lastText = null }
      continue
    }
    if (close) { if (tag === 'g') { if (curNet && curNet.depth-- === 0) curNet = null; else if (curInst && curInst.depth-- === 0) curInst = null } continue }
    if (tag === 'g') {
      if ((a.class || '') === 'omitted') { S.omits.push(a); continue }
      if (/\bstub\b/.test(a.class || '')) { S.stubs.push({ port: a['data-port'], net: a['data-net'] }); if (!self) { if (curInst) curInst.depth++; else if (curNet) curNet.depth++ } continue }
      if (a['data-net'] !== undefined) { curNet = { id: a['data-net'], a, wires: [], arrows: [], depth: 0 }; S.nets.push(curNet) }
      else if (a['data-inst'] !== undefined) { curInst = { id: a['data-inst'], a, depth: 0 }; S.insts.push(curInst) }
      else if (curNet) curNet.depth++; else if (curInst) curInst.depth++
      continue
    }
    if (tag === 'circle' && a['data-port']) S.ports[a['data-port']] = { x: +a.cx, y: +a.cy, dir: a['data-dir'] }
    else if (tag === 'circle' && /junction/.test(a.class || '')) S.junctions.push({ x: +a.cx, y: +a.cy })
    else if (tag === 'polyline' && curNet && /wire/.test(a.class || '')) curNet.wires.push(a.points.trim().split(/\s+/).map(p => p.split(',').map(Number)))
    else if (tag === 'polygon' && curNet && /arrow/.test(a.class || '')) curNet.arrows.push({ tip: a['data-tip'].split(',').map(Number), pts: a.points.trim().split(/\s+/).map(p => p.split(',').map(Number)) })
    else if (tag === 'polygon' && curInst && !curNet) curInst.poly = a.points.trim().split(/\s+/).map(p => p.split(',').map(Number))
    else if (tag === 'rect' && /\bgroup\b/.test(a.class || '')) S.groups.push({ id: 'group', x: +a.x, y: +a.y, w: +a.width, h: +a.height })
  }
  return S
}

// ---- text size estimate (conservative)
let measureCtx = null, measureFont = ''
try { const cv = await import('@napi-rs/canvas'); measureFont = ['Segoe UI', 'Arial', 'Liberation Sans', 'DejaVu Sans'].find(f => cv.GlobalFonts.has(f)) || ''; if (measureFont) measureCtx = cv.createCanvas(1, 1).getContext('2d') } catch { /* estimate only */ }
const isWide = ch => /[　-鿿＀-￯]/.test(ch)
function textBox(t) {
  const fs = +(t.a['font-size'] || 16), x = +t.a.x, y = +t.a.y
  const s = t.content.trim().length ? t.content : ''
  let w = 0; for (const ch of s) w += (isWide(ch) ? 1.0 : 0.6) * fs
  if (+(t.a['font-weight'] || 400) >= 600 || t.a['font-weight'] === 'bold') w *= 1.08
  // real font metrics when available (never wider than the estimate; +8 % margin so a truly touching text still fails)
  if (measureCtx && s && ![...s].some(isWide)) { measureCtx.font = `${(+(t.a['font-weight'] || 0) >= 600 || t.a['font-weight'] === 'bold') ? 'bold ' : ''}${fs}px "${measureFont}"`; w = Math.min(w, measureCtx.measureText(s).width * 1.08) }
  const anchor = t.a['text-anchor'] || 'start'
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x
  return { x0, x1: x0 + w, y0: y - 0.8 * fs, y1: y + 0.25 * fs }
}
const rectHit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
const segBox = s => ({ x0: Math.min(s.a[0], s.b[0]) - 0.5, x1: Math.max(s.a[0], s.b[0]) + 0.5, y0: Math.min(s.a[1], s.b[1]) - 0.5, y1: Math.max(s.a[1], s.b[1]) + 0.5 })

const symOk = (it, b) => {
  const s = b.sym, lab = ((it.label || '') + ' ' + (it.detail || '') + ' ' + it.id).toLowerCase()
  switch (it.type) {
    case 'fifo': return s === 'fifo'
    case 'memory': case 'ram': case 'sram': return s === 'memory'
    case 'module': return s === 'module'
    case 'compute': return s === 'compute' || s === 'module'
    case 'switch': if (/arb/.test(lab)) return s === 'arbiter'; if (/demux|split/.test(lab)) return s === 'demux'; if (/mux/.test(lab)) return s === 'mux'; return ['mux', 'demux', 'arbiter', 'crossbar'].includes(s)
    case 'control': return ['control', 'arbiter', 'compute', 'module'].includes(s)
    default: return true
  }
}

const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
const inPoly = (q, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > q[1]) !== (P[j][1] > q[1]) && q[0] < (P[j][0] - P[i][0]) * (q[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c }
// ---- per-sheet checks
function checkSheet(S, name) {
  const E = m => errors.push((multi ? `[${name}] ` : '') + m)
  const { nets, ports, texts, junctions } = S
  const drawn = nets.map(n => n.id)
  for (const id of drawn) if (!irNets[id]) E(`net drawn that does not exist in IR: ${id}`)
  for (const d of new Set(drawn.filter((x, i) => drawn.indexOf(x) !== i))) E(`net drawn twice: ${d}`)
  if (multi && !texts.some(t => /sheetref/.test(t.a.class || ''))) E('multi-sheet module: no <text class="sheetref"> saying what the other sheets contain')

  const segsOf = []
  for (const n of nets) {
    const r = irNets[n.id]; if (!r) continue
    const from = n.a['data-from'], to = (n.a['data-to'] || '').split(',').filter(Boolean)
    const irFrom = ep(r.source), irTo = r.sinks.map(ep)
    if (from !== irFrom) E(`${n.id}: wrong source ${from}, IR ${irFrom}`)
    const isCtl = r.kind === 'control'
    for (const t of to) if (!irTo.includes(t)) E(`${n.id}: sink ${t} is not an IR sink (${irTo.join(',')})`)
    // a net split over sheets by sink must be declared on every part (data-partial) and the union of the sheets must cover all sinks (checked below)
    if (!isCtl && !n.a['data-partial']) for (const t of irTo) if (!to.includes(t)) E(`${n.id}: IR sink ${t} not drawn`)
    if (isCtl && to.length < irTo.length) notes.push(`${multi ? `[${name}] ` : ''}${n.id} (control): ${to.length}/${irTo.length} sinks drawn`)
    if (+n.a['data-width'] !== r.payload_width_bits) E(`${n.id}: width ${n.a['data-width']}, IR ${r.payload_width_bits}`)
    const lab = texts.filter(t => t.net === n.id && /wlabel/.test(t.a.class || ''))
    if (!lab.length) E(`${n.id}: no width label`)
    for (const t of lab) { const m = t.content.match(/(\d+)(=\S.*)?\s*$/); if (!m || +m[1] !== r.payload_width_bits || (m[2] && r.payload_width_bits !== 1)) E(`${n.id}: width label "${t.content.trim()}" != ${r.payload_width_bits}`) }
    for (const p of [from, ...to]) {
      if (!ports[p]) { E(`${n.id}: pin ${p} is not drawn (no data-port circle)`); continue }
      const d = portDir(p); if (d && ports[p].dir !== d) E(`pin ${p}: drawn dir ${ports[p].dir}, IR ${d}`)
    }
    if (ports[from]) { const ok = from.startsWith('top.') ? 'in' : 'out'; if (ports[from].dir !== ok) E(`${n.id}: source pin ${from} has dir ${ports[from].dir}, expected ${ok}`) }
    for (const t of to) if (ports[t]) { const ok = t.startsWith('top.') ? 'out' : 'in'; if (ports[t].dir !== ok) E(`${n.id}: sink pin ${t} has dir ${ports[t].dir}, expected ${ok}`) }
    if (n.wires.length !== to.length) E(`${n.id}: ${n.wires.length} polylines for ${to.length} sinks`)
    const covered = new Set()
    for (const w of n.wires) {
      if (ports[from] && !near(w[0], [ports[from].x, ports[from].y])) E(`${n.id}: polyline starts at ${w[0]} not at source pin ${from} (${ports[from].x},${ports[from].y})`)
      const last = w[w.length - 1]
      const hit = to.find(t => ports[t] && near(last, [ports[t].x, ports[t].y]))
      if (!hit) E(`${n.id}: polyline ends at ${last}, matching none of its sink pins`); else { if (covered.has(hit)) E(`${n.id}: two polylines end at ${hit}`); covered.add(hit) }
      for (let i = 0; i + 1 < w.length; i++) {
        const [a, b] = [w[i], w[i + 1]]
        if (Math.abs(a[0] - b[0]) > 0.5 && Math.abs(a[1] - b[1]) > 0.5) E(`${n.id}: non-orthogonal segment ${a} -> ${b}`)
        segsOf.push({ net: n.id, a, b })
      }
      const ar = n.arrows.filter(x => near(x.tip, last))
      if (ar.length !== 1) E(`${n.id}: expected exactly one arrowhead at sink ${last}, found ${ar.length}`)
      else {
        const pa = ar[0].pts; const cx = (pa[0][0] + pa[1][0] + pa[2][0]) / 3, cy = (pa[0][1] + pa[1][1] + pa[2][1]) / 3
        const p0 = w[w.length - 2]; const dx = last[0] - p0[0], dy = last[1] - p0[1], L = Math.hypot(dx, dy) || 1
        const vx = ar[0].tip[0] - cx, vy = ar[0].tip[1] - cy, V = Math.hypot(vx, vy) || 1
        const dot = (dx * vx + dy * vy) / (L * V)
        if (dot < 0.95) E(`${n.id}: arrowhead at ${last} does not point along the data direction (cos ${dot.toFixed(2)})`)
      }
    }
    if (n.arrows.length !== n.wires.length) E(`${n.id}: ${n.arrows.length} arrowheads for ${n.wires.length} polylines (arrow only at sinks)`)
  }

  // boxes
  const boxes = S.insts.map(i => { const [x, y, w, h] = i.a['data-bbox'].split(',').map(Number); return { id: i.id, x, y, w, h, sym: i.a['data-symbol'] } })
  for (const b of boxes) {
    const it = irInst[b.id]; if (!it) { E(`instance drawn that does not exist in IR: ${b.id}`); continue }
    if (!symOk(it, b)) E(`${b.id}: symbol "${b.sym}" does not match IR type "${it.type}" (${it.label})`)
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j]
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) E(`boxes overlap: ${a.id} and ${b.id}`)
  }
  const boxIds = new Set(boxes.map(b => b.id))
  for (const n of nets) { if (!irNets[n.id]) continue; for (const p of [n.a['data-from'], ...(n.a['data-to'] || '').split(',')]) { const i = p.slice(0, p.indexOf('.')); if (i !== 'top' && !boxIds.has(i)) E(`${n.id}: endpoint instance ${i} has no drawn box`) } }
  for (const [id, p] of Object.entries(ports)) {
    const i = id.slice(0, id.indexOf('.')); if (i === 'top') continue
    const bs = boxes.filter(x => x.id === i); if (!bs.length) { E(`pin ${id}: no drawn box for ${i}`); continue }
    // one instance may be drawn by several boxes (repeated copies): the pin is tested against the box it lies in
    const inBox = b => !(p.x < b.x - 2 || p.x > b.x + b.w + 2 || p.y < b.y - 2 || p.y > b.y + b.h + 2)
    const b = bs.find(inBox)
    if (!b) E(`pin ${id} lies outside its box`)
    else {
      const onEdge = Math.min(Math.abs(p.x - b.x), Math.abs(p.x - b.x - b.w), Math.abs(p.y - b.y), Math.abs(p.y - b.y - b.h)) <= 28
      if (!onEdge) E(`pin ${id} is not near the box edge`)
    }
    const irp = irInst[i] && irInst[i].ports.find(q => q.id === id.slice(i.length + 1)); if (!irp) E(`pin ${id} does not exist in the IR instance`)
  }

  // geometry: wires through boxes / over foreign pins
  const ownBoxes = {}
  for (const n of nets) { const r = irNets[n.id]; if (r) ownBoxes[n.id] = new Set([r.source, ...r.sinks].map(e => e.instance_id).filter(Boolean)) }
  for (const s of segsOf) {
    for (const b of boxes) {
      if (ownBoxes[s.net] && ownBoxes[s.net].has(b.id)) continue
      const x0 = b.x + 1, x1 = b.x + b.w - 1, y0 = b.y + 1, y1 = b.y + b.h - 1
      const sx0 = Math.min(s.a[0], s.b[0]), sx1 = Math.max(s.a[0], s.b[0]), sy0 = Math.min(s.a[1], s.b[1]), sy1 = Math.max(s.a[1], s.b[1])
      if (sx1 > x0 && sx0 < x1 && sy1 > y0 && sy0 < y1) E(`${s.net}: wire passes through box ${b.id}`)
    }
    for (const b of boxes) {   // a wire may cross an outline at a pin, never run along it
      const vx = Math.abs(s.a[0] - s.b[0]) < 0.5, hy = Math.abs(s.a[1] - s.b[1]) < 0.5
      const ov = (p0, p1, q0, q1) => Math.min(Math.max(p0, p1), q1) - Math.max(Math.min(p0, p1), q0)
      if (vx && [b.x, b.x + b.w].some(ex => Math.abs(s.a[0] - ex) <= 1.5) && ov(s.a[1], s.b[1], b.y, b.y + b.h) > 6) E(`${s.net}: wire runs along the outline of box ${b.id} (vertical edge)`)
      if (hy && [b.y, b.y + b.h].some(ey => Math.abs(s.a[1] - ey) <= 1.5) && ov(s.a[0], s.b[0], b.x, b.x + b.w) > 6) E(`${s.net}: wire runs along the outline of box ${b.id} (horizontal edge)`)
    }
    // generic: a wire may end at a block / symbol outline, never run through its inside (own blocks included; mux/demux by polygon)
    for (const b of boxes) {
      const inst = S.insts.find(i => i.id === b.id), poly = inst && inst.poly
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); let hitAt = null
      for (let k = 0; k <= Math.max(1, Math.round(L / 2)) && !hitAt; k++) {
        const t = k / Math.max(1, Math.round(L / 2)), q = [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t]
        if (poly ? (inPoly(q, poly) && Math.min(...poly.map((v, i) => distSeg(q, v, poly[(i + 1) % poly.length]))) > 1.5) : (q[0] > b.x + 1.5 && q[0] < b.x + b.w - 1.5 && q[1] > b.y + 1.5 && q[1] < b.y + b.h - 1.5)) hitAt = q
      }
      if (hitAt && !(ownBoxes[s.net] && !ownBoxes[s.net].has(b.id) && !poly)) E(`${s.net}: wire runs through the inside of ${poly ? 'symbol' : 'block'} ${b.id} at (${Math.round(hitAt[0])},${Math.round(hitAt[1])}); it may only end at the outline`)
    }
    for (const g of S.groups) {   // a wire must not run on a group border
      const vx = Math.abs(s.a[0] - s.b[0]) < 0.5, hy = Math.abs(s.a[1] - s.b[1]) < 0.5
      const ov = (p0, p1, q0, q1) => Math.min(Math.max(p0, p1), q1) - Math.max(Math.min(p0, p1), q0)
      if (vx && [g.x, g.x + g.w].some(ex => Math.abs(s.a[0] - ex) <= 2.5) && ov(s.a[1], s.b[1], g.y, g.y + g.h) > 4) E(`${s.net}: wire runs on the border of ${g.id} (vertical edge x=${s.a[0]})`)
      if (hy && [g.y, g.y + g.h].some(ey => Math.abs(s.a[1] - ey) <= 2.5) && ov(s.a[0], s.b[0], g.x, g.x + g.w) > 4) E(`${s.net}: wire runs on the border of ${g.id} (horizontal edge y=${s.a[1]})`)
    }
    for (const [id, p] of Object.entries(ports)) {
      const n = nets.find(q => q.id === s.net); const mine = n && ((n.a['data-from'] === id) || (n.a['data-to'] || '').split(',').includes(id))
      if (mine) continue
      const onSeg = p.x >= Math.min(s.a[0], s.b[0]) - 1 && p.x <= Math.max(s.a[0], s.b[0]) + 1 && p.y >= Math.min(s.a[1], s.b[1]) - 1 && p.y <= Math.max(s.a[1], s.b[1]) + 1
      if (onSeg && (Math.abs(p.x - s.a[0]) < 1 || Math.abs(p.y - s.a[1]) < 1)) E(`${s.net}: wire runs over foreign pin ${id}`)
    }
  }
  const hor = s => Math.abs(s.a[1] - s.b[1]) <= 0.5
  const ovl = (s, t, k) => Math.min(Math.max(s.a[k], s.b[k]), Math.max(t.a[k], t.b[k])) - Math.max(Math.min(s.a[k], s.b[k]), Math.min(t.a[k], t.b[k]))
  const laneDone = new Set()
  for (let i = 0; i < segsOf.length; i++) for (let j = i + 1; j < segsOf.length; j++) {
    const s = segsOf[i], t = segsOf[j]; if (s.net === t.net) continue
    if (hor(s) && hor(t) && Math.abs(s.a[1] - t.a[1]) < 1) {
      if (ovl(s, t, 0) > 2) E(`wires ${s.net} and ${t.net} overlap collinearly (horizontal y=${s.a[1]})`)
    } else if (!hor(s) && !hor(t) && Math.abs(s.a[0] - t.a[0]) < 1) {
      if (ovl(s, t, 1) > 2) E(`wires ${s.net} and ${t.net} overlap collinearly (vertical x=${s.a[0]})`)
    } else if (hor(s) && hor(t)) {
      const d = Math.abs(s.a[1] - t.a[1]); const key = [s.net, t.net].sort().join('|') + 'h'
      if (d < minLane && ovl(s, t, 0) > 6 && !laneDone.has(key)) { laneDone.add(key); E(`near-parallel lanes: ${s.net} and ${t.net} are ${d.toFixed(0)} px apart (horizontal, y=${s.a[1]}/${t.a[1]}), minimum ${minLane}`) }
    } else if (!hor(s) && !hor(t)) {
      const d = Math.abs(s.a[0] - t.a[0]); const key = [s.net, t.net].sort().join('|') + 'v'
      if (d < minLane && ovl(s, t, 1) > 6 && !laneDone.has(key)) { laneDone.add(key); E(`near-parallel lanes: ${s.net} and ${t.net} are ${d.toFixed(0)} px apart (vertical, x=${s.a[0]}/${t.a[0]}), minimum ${minLane}`) }
    } else {
      const touch = (u, v) => [u.a, u.b].some(p => (hor(v) ? Math.abs(p[1] - v.a[1]) < 1 && p[0] > Math.min(v.a[0], v.b[0]) + 1 && p[0] < Math.max(v.a[0], v.b[0]) - 1 : Math.abs(p[0] - v.a[0]) < 1 && p[1] > Math.min(v.a[1], v.b[1]) + 1 && p[1] < Math.max(v.a[1], v.b[1]) - 1))
      if (touch(s, t) || touch(t, s)) E(`wires ${s.net} and ${t.net} touch at an endpoint (looks like a junction of different nets)`)
    }
  }
  for (const n of nets) for (const m of nets) if (n.id < m.id) for (const w of n.wires) for (const v of m.wires) if (near(w[0], v[0]) || near(w[0], v[v.length - 1]) || near(w[w.length - 1], v[0]) || near(w[w.length - 1], v[v.length - 1])) E(`nets ${n.id} and ${m.id} share an endpoint position`)
  for (const j of junctions) {
    const on = new Set(segsOf.filter(s => (hor(s) ? Math.abs(j.y - s.a[1]) < 1 && j.x >= Math.min(s.a[0], s.b[0]) - 1 && j.x <= Math.max(s.a[0], s.b[0]) + 1 : Math.abs(j.x - s.a[0]) < 1 && j.y >= Math.min(s.a[1], s.b[1]) - 1 && j.y <= Math.max(s.a[1], s.b[1]) + 1)).map(s => s.net))
    if (on.size > 1) E(`junction dot at (${j.x},${j.y}) joins different nets: ${[...on].join(',')}`)
  }
  for (const t of texts) { const fs = +(t.a['font-size'] || 16); if (fs < 12) E(`text "${t.content.trim().slice(0, 30)}" has font-size ${fs} < 12`) }

  // ---- labels (estimated text boxes)
  const tb = texts.filter(t => t.content.trim()).map(t => ({ t, box: textBox(t), name: t.content.trim().slice(0, 28) }))
  const frames = [...boxes.map(b => ({ id: b.id, x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, kind: 'box' })), ...S.groups.map((g, i) => ({ id: 'group#' + i, x0: g.x, y0: g.y, x1: g.x + g.w, y1: g.y + g.h, kind: 'group' }))]
  const shrink = (b, d) => ({ x0: b.x0 + d, x1: b.x1 - d, y0: b.y0 + d, y1: b.y1 - d })
  for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) {
    if (rectHit(shrink(tb[i].box, 1), shrink(tb[j].box, 1))) E(`label overlap: "${tb[i].name}" and "${tb[j].name}" (estimated text boxes)`)
  }
  for (const { t, box, name } of tb) {
    const mine = t.net || null
    for (const s of segsOf) {
      if (mine && s.net === mine) continue
      if (rectHit(shrink(box, 1), segBox(s))) { E(`label "${name}"${mine ? ` (net ${mine})` : ''} lies over wire of net ${s.net}`); break }
    }
    for (const f of frames) {
      const inside = box.x0 >= f.x0 && box.x1 <= f.x1 && box.y0 >= f.y0 && box.y1 <= f.y1
      const hit = rectHit(box, f)
      if (hit && !inside) {
        // text of the box itself may touch only if fully inside; anything else straddles the frame
        const contains = f.x0 <= box.x0 && f.x1 >= box.x1 && f.y0 <= box.y0 && f.y1 >= box.y1
        if (!contains) E(`label "${name}" straddles the border of ${f.kind} ${f.id} (estimated text box)`)
      } else if (inside && f.kind === 'box' && mine && t.inst == null) {
        const own = ownBoxes[mine]; if (!own || !own.has(f.id)) E(`wire label "${name}" (net ${mine}) lies inside foreign box ${f.id}`)
      }
    }
  }

  // ---- stubs: pin whose wire lives on another sheet
  const stubPorts = new Set()
  for (const st of S.stubs) {
    const r = irNets[st.net]
    if (!r) { E(`stub on ${st.port}: net ${st.net} does not exist in IR`); continue }
    if (![r.source, ...r.sinks].map(ep).includes(st.port)) E(`stub on ${st.port}: net ${st.net} does not touch this pin in the IR`)
    if (!ports[st.port]) E(`stub on ${st.port}: pin is not drawn`)
    stubPorts.add(st.port)
  }
  // ---- mux/demux: pins on the symbol outline; every pin wired, stubbed or declared
  const wired = new Set()
  for (const n of nets) for (const w of n.wires) for (const [id, p] of Object.entries(ports)) if (near(w[0], [p.x, p.y]) || near(w[w.length - 1], [p.x, p.y])) wired.add(id)
  const declaredPin = new Set()
  for (const o of S.omits) for (const it of (o['data-items'] || '').split(',').map(x => x.trim())) if (it.startsWith('pin:')) declaredPin.add(it.slice(4))
  const muxCopies = {}
  for (const inst of S.insts) if (['mux', 'demux'].includes(inst.a['data-symbol'])) (muxCopies[inst.id] ||= []).push(inst)
  for (const copies of Object.values(muxCopies)) {
    const inst = copies[0]
    const it = irInst[inst.id]
    for (const [id, p] of Object.entries(ports)) {
      if (!id.startsWith(inst.id + '.')) continue
      // repeated copies of one instance: the pin must lie on the outline of one of them
      const dOf = c => c.poly ? Math.min(...c.poly.map((q, i) => distSeg([p.x, p.y], q, c.poly[(i + 1) % c.poly.length]))) : Infinity
      if (copies.some(c => c.poly)) {
        const d = Math.min(...copies.map(dOf))
        if (d > 1.5) E(`pin ${id} is ${d.toFixed(1)} px off the ${inst.a['data-symbol']} outline (wire end must lie on the symbol outline)`)
      } else E(`${inst.id}: mux/demux symbol has no outline polygon`)
      if (!wired.has(id) && !stubPorts.has(id) && !declaredPin.has(id)) E(`pin ${id} of ${inst.a['data-symbol']} is neither wired nor stubbed nor declared (looks unconnected)`)
    }
  }
  // ---- junction dots at branch points of multi-sink nets
  const onPath = (p, w) => { for (let i = 0; i + 1 < w.length; i++) if (distSeg(p, w[i], w[i + 1]) <= 0.6) return true; return false }
  for (const n of nets) {
    if (n.wires.length < 2) continue
    const seen = new Set()
    for (let a = 0; a < n.wires.length; a++) for (let b = 0; b < n.wires.length; b++) {
      if (a === b) continue
      const w = n.wires[a], v = n.wires[b]
      let last = null, left = false
      for (let i = 0; i + 1 < w.length && !left; i++) {
        const L = Math.max(1, Math.round(Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1])))
        for (let k = 0; k <= L; k++) { const q = [w[i][0] + (w[i + 1][0] - w[i][0]) * k / L, w[i][1] + (w[i + 1][1] - w[i][1]) * k / L]; if (onPath(q, v)) last = q; else { left = true; break } }
      }
      if (!left || !last) continue
      if (near(last, w[0])) continue                      // fork exactly at the source pin: the pin is the branch
      const key = Math.round(last[0]) + ',' + Math.round(last[1]); if (seen.has(key)) continue; seen.add(key)
      for (const b of boxes) if (last[0] >= b.x - 1.5 && last[0] <= b.x + b.w + 1.5 && last[1] >= b.y - 1.5 && last[1] <= b.y + b.h + 1.5 && (Math.abs(last[0] - b.x) <= 1.5 || Math.abs(last[0] - b.x - b.w) <= 1.5 || Math.abs(last[1] - b.y) <= 1.5 || Math.abs(last[1] - b.y - b.h) <= 1.5) && !near(last, w[0])) E(`${n.id}: branch point (${Math.round(last[0])},${Math.round(last[1])}) lies on the outline of box ${b.id}`)
      if (!junctions.some(j => Math.hypot(j.x - last[0], j.y - last[1]) <= 3)) E(`${n.id}: branch point (${Math.round(last[0])},${Math.round(last[1])}) of a multi-sink net has no junction dot`)
    }
  }
  // ---- label attribution: nearest wire must be the label's own net, clearly nearer than any other
  const rdist = (b, s) => { const q = segBox(s); const dx = Math.max(q.x0 - b.x1, 0, b.x0 - q.x1), dy = Math.max(q.y0 - b.y1, 0, b.y0 - q.y1); return Math.hypot(dx, dy) }
  for (const t of texts) {
    if (!t.net || !/wlabel/.test(t.a.class || '') || !t.content.trim()) continue
    const bx = textBox(t); let own = Infinity, fo = Infinity, foNet = null
    for (const s of segsOf) { const d = rdist(bx, s); if (s.net === t.net) own = Math.min(own, d); else if (d < fo) { fo = d; foNet = s.net } }
    const nm = t.content.trim().slice(0, 28)
    if (foNet && fo < own - 0.01) E(`label "${nm}" (net ${t.net}): nearest wire is net ${foNet} (${fo.toFixed(0)} px) not its own (${own.toFixed(0)} px); attribution wrong`)
    else if (foNet && fo - own < Math.max(6, 0.6 * own)) E(`label "${nm}" (net ${t.net}): ambiguous attribution, net ${foNet} is about as near (${fo.toFixed(0)} px) as its own wire (${own.toFixed(0)} px)`)
  }
  return { drawn, boxes }
}

// ---- run
const sheets = svgPaths.map(p => ({ name: p.split(/[\\/]/).pop(), S: parse(readFileSync(p, 'utf8')) }))
const sheetInfo = sheets.map(s => ({ ...s, ...checkSheet(s.S, s.name) }))

// ---- page budget, legend and colour meaning (style scan of the raw SVG; generic)
function styleScan(svg) {
  const root = (svg.match(/<svg[^>]*>/) || [''])[0], ra = attrs(root)
  const R = { W: +ra.width, H: +ra.height, minFs: Infinity, minText: '', fills: new Set(), paths: {}, dashed: false, wide: false, stub: false, legend: null, ifaceDecl: new Set() }
  if (!(R.W > 0 && R.H > 0)) { const vb = (ra.viewBox || '').split(/[ ,]+/).map(Number); R.W = vb[2]; R.H = vb[3] }
  for (const m of svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) { const a = attrs(m[1]), fs = +(a['font-size'] || 16); if (m[2].trim() && fs < R.minFs) { R.minFs = fs; R.minText = m[2].trim().slice(0, 30) } }
  // notation legend (data-legend-role / data-legend-iface lines) also declares dashed and wide strokes
  for (const m of svg.matchAll(/<g data-legend-(?:role|iface)="[^"]*"[^>]*><line ([^>]*)\/>/g)) { const a = attrs(m[1]); if (a['stroke-dasharray']) R.noteDash = true; if (+a['stroke-width'] >= 3) R.noteWide = true }
  const ifaceDecl = R.ifaceDecl = new Set([...svg.matchAll(/<g data-legend-iface="([^"]+)"/g)].map(m => m[1]))
  for (const m of svg.matchAll(/<g data-net="[^"]*"([^>]*)>([\s\S]*?)<\/g>/g)) {
    const a = attrs(m[1]), pl = (m[2].match(/<polyline\b[^>]*>/) || [''])[0], pa = attrs(pl)
    // meaning of a colour: explicit path, else the interface declared in the sheet's legend, else (undeclared) the net kind
    const path = a['data-path'] || (a['data-niface'] && ifaceDecl.has(a['data-niface']) ? 'iface-' + a['data-niface'] : 'kind-' + (a['data-kind'] || '?')), stroke = (pa.stroke || '').toLowerCase()
    ;(R.paths[path] ||= new Set()).add(stroke)
    if (pa['stroke-dasharray']) R.dashed = true
    if (+pa['stroke-width'] >= 3) R.wide = true
  }
  for (const m of svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)) { const a = attrs(m[1]); if (m[2].trim() && (+a.y > R.H + 0.5 || +a.y < 0 || +a.x > R.W)) { R.outside = `"${m[2].trim().slice(0, 40)}" at (${a.x},${a.y}) outside ${R.W}x${R.H}`; break } }
  R.arrowMin = [Infinity, Infinity]
  for (const m of svg.matchAll(/<polygon class="arrow"[^>]*\bpoints="([^"]+)"/g)) { const q = m[1].trim().split(/\s+/).map(p => p.split(',').map(Number)); if (q.length < 3) continue; const mid = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2]; R.arrowMin = [Math.min(R.arrowMin[0], Math.hypot(q[0][0] - mid[0], q[0][1] - mid[1])), Math.min(R.arrowMin[1], Math.hypot(q[1][0] - q[2][0], q[1][1] - q[2][1]))] }
  if (/<g class="stub"/.test(svg)) R.stub = true
  const lgStart = svg.indexOf('<g class="legend"')
  const legendEnd = lgStart >= 0 ? svg.indexOf('<!--/legend-->', lgStart) : -1
  const lgText = lgStart >= 0 ? svg.slice(lgStart, legendEnd > 0 ? legendEnd : svg.length) : ''
  const body = lgStart >= 0 ? svg.slice(0, lgStart) + (legendEnd > 0 ? svg.slice(legendEnd) : '') : svg
  for (const m of body.matchAll(/<g data-inst="[^"]*"[^>]*>([\s\S]*?)<\/g>/g)) {
    const f = (m[1].match(/<(?:rect|polygon)\b[^>]*\bfill="(#[0-9a-fA-F]+)"/) || [])[1]; if (f) R.fills.add(f.toLowerCase())
  }
  for (const m of body.matchAll(/<rect class="group"[^>]*\bfill="(#[0-9a-fA-F]+)"/g)) R.fills.add(m[1].toLowerCase())
  if (lgStart >= 0) { R.legend = []; for (const m of lgText.matchAll(/<g class="legend-entry"([^>]*)>/g)) R.legend.push(attrs(m[1])) }
  return R
}
const fmt = n => (Math.round(n * 10) / 10).toString()
const allStyles = svgPaths.map(p => ({ name: p.split(/[\\/]/).pop(), R: styleScan(readFileSync(p, 'utf8')) }))
for (const { name, R } of allStyles) {
  const E = m => errors.push((multi ? `[${name}] ` : '') + m)
  const sc = Math.min(pageW / R.W, pageH / R.H), pt = R.minFs * sc * 72 / 25.4
  const fill = (R.W * sc) * (R.H * sc) / (pageW * pageH)
  console.log(`  page budget ${name}: ${R.W}x${R.H} units -> ${fmt(R.W * sc)}x${fmt(R.H * sc)} mm on ${pageW}x${pageH} mm (fill ${(fill * 100).toFixed(0)}%), smallest text ${R.minFs} units "${R.minText}" = ${pt.toFixed(1)} pt`)
  if (R.outside) { if (acceptClipped) warnings.push(`${name}: text outside the page (clipped): ${R.outside}; DECLARED EXCEPTION (--accept-clipped=${acceptClipped})`); else E(`text outside the page (clipped): ${R.outside}`) }
  if (pt < minPt - 1e-9) {
    if (acceptPt != null && pt >= acceptPt - 0.05) warnings.push(`${name}: effective text size ${pt.toFixed(1)} pt is below the minimum ${minPt} pt; DECLARED EXCEPTION (--accept-pt=${acceptPt}${acceptWhy ? ': ' + acceptWhy : ''})`)
    else E(`effective text size ${pt.toFixed(1)} pt on ${pageW}x${pageH} mm is below the minimum ${minPt} pt (smallest text "${R.minText}", ${R.minFs} units, sheet fitted at ${sc.toFixed(4)} mm/unit)`)
  }
  if (R.arrowMin[0] < Infinity) {
    const aL = R.arrowMin[0] * sc, aW = R.arrowMin[1] * sc, a = Math.min(aL, aW)
    console.log(`  arrowheads ${name}: smallest ${fmt(R.arrowMin[0])} x ${fmt(R.arrowMin[1])} units = ${aL.toFixed(2)} x ${aW.toFixed(2)} mm on the target page`)
    if (a < minArrow - 1e-9) {
      if (acceptArrow != null && a >= acceptArrow - 0.005) warnings.push(`${name}: arrowhead ${aL.toFixed(2)} x ${aW.toFixed(2)} mm is below the minimum ${minArrow} mm; DECLARED EXCEPTION (--accept-arrow=${acceptArrow}${acceptArrowWhy ? ': ' + acceptArrowWhy : ''})`)
      else E(`arrowhead (length x width) ${aL.toFixed(2)} x ${aW.toFixed(2)} mm on ${pageW}x${pageH} mm is below the minimum ${minArrow} mm (smallest ${fmt(R.arrowMin[0])} x ${fmt(R.arrowMin[1])} units; thin wires need the same arrowhead size)`)
    }
  }
  if (!R.legend) { notes.push(`${name}: no machine-readable legend (<g class="legend">); legend not checked`); continue }
  const ent = k => R.legend.filter(e => e['data-kind'] === k)
  for (const e of ent('fill')) if (!R.fills.has((e['data-fill'] || '').toLowerCase())) E(`legend entry for fill ${e['data-fill']} ("${e['data-label'] || ''}") is not used on this sheet`)
  const lf = new Set(ent('fill').map(e => (e['data-fill'] || '').toLowerCase()))
  for (const f of R.fills) if (!lf.has(f)) E(`box fill ${f} is drawn but has no legend entry`)
  for (const e of ent('path')) {
    const cols = R.paths[e['data-path']]
    if (!cols) E(`legend path "${e['data-path']}" has no net drawn on this sheet`)
    else if (!cols.has((e['data-stroke'] || '').toLowerCase())) E(`legend says path "${e['data-path']}" is ${e['data-stroke']} but its nets are drawn ${[...cols].join('/')}`)
  }
  const lp = new Set([...ent('path').map(e => e['data-path']), ...[...R.ifaceDecl].map(i => 'iface-' + i)]) // an interface declared in the notation legend (data-legend-iface) is a legend entry for its path
  for (const p of Object.keys(R.paths)) if (!lp.has(p)) E(`nets of path "${p}" are drawn (${[...R.paths[p]].join('/')}) but have no legend entry`)
  for (const [k, used, what] of [['dash', R.dashed, 'dashed wire'], ['wide', R.wide, 'wide (bus) wire'], ['stub', R.stub, 'stub']]) {
    const has = ent(k).length > 0, hasNote = has || (k === 'dash' && R.noteDash) || (k === 'wide' && R.noteWide)
    if (has && !used) E(`legend has an entry for ${what} but none is drawn on this sheet`)
    if (!hasNote && used) E(`${what} is drawn but has no legend entry`)
  }
}
{ // colour meaning: path -> colour one to one over this set and the --colour-with sheets
  const sets = [...allStyles.map(s => ({ name: s.name, R: s.R })), ...colourWith.map(p => ({ name: p.split(/[\\/]/).pop(), R: styleScan(readFileSync(p, 'utf8')) }))]
  const byPath = {}, byCol = {}
  for (const { name, R } of sets) for (const [p, cols] of Object.entries(R.paths)) for (const c of cols) if (c) { (byPath[p] ||= {})[c] = name; (byCol[c] ||= {})[p] = name }
  for (const [p, m] of Object.entries(byPath)) if (Object.keys(m).length > 1) errors.push(`colour meaning: path "${p}" is drawn in several colours: ${Object.entries(m).map(([c, n]) => c + ' (' + n + ')').join(', ')}`)
  for (const [c, m] of Object.entries(byCol)) if (Object.keys(m).length > 1) errors.push(`colour meaning: colour ${c} stands for several paths: ${Object.entries(m).map(([p, n]) => p + ' (' + n + ')').join(', ')}`)
}

// ---- coverage over the union of the sheets
const drawnU = new Set(sheetInfo.flatMap(s => s.drawn))
const boxesU = new Set(sheetInfo.flatMap(s => s.boxes.map(b => b.id)))
const sinksU = {}
for (const s of sheets) for (const n of s.S.nets) (sinksU[n.id] ||= new Set()), (n.a['data-to'] || '').split(',').filter(Boolean).forEach(t => sinksU[n.id].add(t))
const omitted = new Set(), omitReason = {}
for (const s of sheets) for (const o of s.S.omits) {
  const items = (o['data-items'] || '').split(',').map(x => x.trim()).filter(Boolean)
  if (!(o['data-reason'] || '').trim()) errors.push((multi ? `[${s.name}] ` : '') + 'omitted declaration without reason: ' + o['data-items'])
  for (const i of items) { omitted.add(i); omitReason[i] = o['data-reason'] }
}
const pinsU = new Set(sheets.flatMap(s => Object.keys(s.S.ports)))
const declaredU = new Set(sheets.flatMap(s => s.S.omits.flatMap(o => (o['data-items'] || '').split(',').map(x => x.trim()).filter(x => x.startsWith('pin:')).map(x => x.slice(4)))))
for (const it of mod.instances) if (['switch'].includes(it.type) && /mux|demux|split/i.test((it.label || '') + it.id)) for (const q of it.ports) {
  const id = it.id + '.' + q.id; if (!pinsU.has(id) && !declaredU.has(id) && boxesU.has(it.id)) errors.push(`mux/demux pin ${id} is not drawn on any sheet and not declared (pin:${id})`)
}
const partialU = new Set(sheets.flatMap(s => s.S.nets.filter(n => n.a['data-partial']).map(n => n.id)))
for (const id of partialU) { const r = irNets[id]; if (!r || r.kind === 'control') continue; const lost = r.sinks.map(ep).filter(t => !sinksU[id].has(t)); if (lost.length) errors.push(`${id}: split over sheets (data-partial) but sink(s) ${lost.join(',')} are drawn on none of the sheets`) }
const required = mod.nets.filter(n => n.kind !== 'control').map(n => n.id)
for (const id of required) if (!drawnU.has(id)) errors.push(`missing net: ${id} (non-control IR net not drawn on any sheet)`)
for (const r of mod.nets) {
  if (r.kind !== 'control') continue
  if (!drawnU.has(r.id)) { if (!omitted.has(r.id)) errors.push(`control net ${r.id} neither drawn nor declared omitted`); continue }
  for (const t of r.sinks.map(ep)) if (!sinksU[r.id].has(t) && !omitted.has(r.id + ':' + t) && !omitted.has(r.id)) errors.push(`control net ${r.id}: sink ${t} neither drawn nor declared omitted`)
}
for (const it of mod.instances) if (!boxesU.has(it.id) && !omitted.has('inst:' + it.id)) errors.push(`instance ${it.id} neither drawn nor declared omitted`)
for (const o of omitted) if (!o.startsWith('inst:') && !o.includes(':')) { if (drawnU.has(o)) notes.push(`${o} is declared omitted but drawn`) }
const ctlNot = mod.nets.filter(n => n.kind === 'control' && !drawnU.has(n.id)).map(n => n.id)
console.log(`module ${modId}: ${required.length} required non-control nets, ${drawnU.size} drawn on ${sheets.length} sheet(s) (${[...drawnU].filter(d => irNets[d] && irNets[d].kind === 'control').length} control), ${boxesU.size} boxes`)
if (multi) for (const s of sheetInfo) console.log(`  sheet ${s.name}: ${s.drawn.length} nets, ${s.boxes.length} boxes, ${Object.keys(s.S.ports).length} pins`)
console.log(`control nets declared omitted: ${ctlNot.filter(x => omitted.has(x)).length} of ${ctlNot.length} undrawn${ctlNot.length ? ' -> ' + ctlNot.join(' ') : ''}`)
console.log(`label/lane checks use estimated text size (0.60 em per char) and min lane spacing ${minLane} px`)
console.log('NOT_CHECKED: semantic readability (crossing count, symbol choice, grouping quality), semantic correctness of the circuit, whether declared omissions are acceptable, actual font metrics')
for (const n of notes) console.log('note: ' + n)
for (const w of warnings) console.log('WARNING: ' + w)
if (errors.length) { console.log(`ERRORS: ${errors.length}`); for (const e of errors) console.log('  ' + e); process.exit(1) }
console.log('ERRORS: 0')
