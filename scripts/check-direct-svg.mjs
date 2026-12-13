#!/usr/bin/env node
// Checks directly drawn SVG sheets (no harness engine) against circuit.json for one module.
// Usage: node scripts/check-direct-svg.mjs <sheet.svg[,sheet2.svg,...]> <circuit.json> <ModuleId> [--min-lane=N]
//   One module may be drawn on several sheets (comma separated, or repeated svg arguments before circuit.json).
//   Geometry checks run on every sheet; coverage (every net / instance drawn or declared omitted) uses the UNION of the sheets.
//   --min-lane=N : minimum spacing (px) between parallel wire segments of different nets (default 14).
//
// SVG conventions the drawing must follow (generic, not circuit specific):
//   <g data-inst="id" data-symbol="module|mux|demux|arbiter|fifo|memory|compute|control" data-bbox="x,y,w,h"> ...instance symbol and its texts...
//   <circle class="port" data-port="inst.port" data-dir="in|out" cx cy>   ($top / module ports use inst "top")
//   <g data-net="id" data-from="inst.port" data-to="inst.port[,inst.port]" data-width="N" data-kind="data|address|control">
//       <polyline class="wire" points="..."/>   one per sink: first point = source pin, last point = that sink pin, orthogonal
//       <polygon class="arrow" data-tip="x,y" points="tip,b1,b2"/>   one per sink, tip = sink pin, pointing along the last segment
//       <text class="wlabel">... N</text>        last number = width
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
let minLane = 14
const pos = []
for (const a of args) { const m = a.match(/^--min-lane=(\d+(?:\.\d+)?)$/); if (m) minLane = +m[1]; else pos.push(a) }
if (pos.length < 3) { console.error('usage: check-direct-svg.mjs <svg[,svg...]> <circuit.json> <ModuleId> [--min-lane=N]'); process.exit(2) }
const modId = pos[pos.length - 1], irPath = pos[pos.length - 2]
const svgPaths = pos.slice(0, -2).flatMap(s => s.split(',')).filter(Boolean)
const ir = JSON.parse(readFileSync(irPath, 'utf8'))
const mod = ir.modules.find(m => m.id === modId)
if (!mod) { console.error('module not found: ' + modId); process.exit(2) }

const attrs = s => { const a = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return a }
const errors = [], notes = []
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
const isWide = ch => /[　-鿿＀-￯]/.test(ch)
function textBox(t) {
  const fs = +(t.a['font-size'] || 16), x = +t.a.x, y = +t.a.y
  const s = t.content.trim().length ? t.content : ''
  let w = 0; for (const ch of s) w += (isWide(ch) ? 1.0 : 0.6) * fs
  if (+(t.a['font-weight'] || 400) >= 600) w *= 1.08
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
    if (!isCtl) for (const t of irTo) if (!to.includes(t)) E(`${n.id}: IR sink ${t} not drawn`)
    if (isCtl && to.length < irTo.length) notes.push(`${multi ? `[${name}] ` : ''}${n.id} (control): ${to.length}/${irTo.length} sinks drawn`)
    if (+n.a['data-width'] !== r.payload_width_bits) E(`${n.id}: width ${n.a['data-width']}, IR ${r.payload_width_bits}`)
    const lab = texts.filter(t => t.net === n.id && /wlabel/.test(t.a.class || ''))
    if (!lab.length) E(`${n.id}: no width label`)
    for (const t of lab) { const m = t.content.match(/(\d+)\s*$/); if (!m || +m[1] !== r.payload_width_bits) E(`${n.id}: width label "${t.content.trim()}" != ${r.payload_width_bits}`) }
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
    const b = boxes.find(x => x.id === i); if (!b) { E(`pin ${id}: no drawn box for ${i}`); continue }
    if (p.x < b.x - 2 || p.x > b.x + b.w + 2 || p.y < b.y - 2 || p.y > b.y + b.h + 2) E(`pin ${id} lies outside its box`)
    const onEdge = Math.min(Math.abs(p.x - b.x), Math.abs(p.x - b.x - b.w), Math.abs(p.y - b.y), Math.abs(p.y - b.y - b.h)) <= 28
    if (!onEdge) E(`pin ${id} is not near the box edge`)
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
  const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
  for (const inst of S.insts) {
    if (!['mux', 'demux'].includes(inst.a['data-symbol'])) continue
    const it = irInst[inst.id]
    for (const [id, p] of Object.entries(ports)) {
      if (!id.startsWith(inst.id + '.')) continue
      if (inst.poly) {
        const d = Math.min(...inst.poly.map((q, i) => distSeg([p.x, p.y], q, inst.poly[(i + 1) % inst.poly.length])))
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
if (errors.length) { console.log(`ERRORS: ${errors.length}`); for (const e of errors) console.log('  ' + e); process.exit(1) }
console.log('ERRORS: 0')
