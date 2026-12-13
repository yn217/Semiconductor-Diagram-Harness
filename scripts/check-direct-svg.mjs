#!/usr/bin/env node
// Checks a directly drawn SVG (no harness engine) against circuit.json for one module.
// Usage: node scripts/check-direct-svg.mjs <diagram.svg> <circuit.json> <ModuleId>
//
// SVG conventions the drawing must follow (generic, not circuit specific):
//   <g data-inst="id" data-symbol="module|mux|demux|arbiter|fifo|memory|compute|control" data-bbox="x,y,w,h"> ...instance symbol...
//   <circle class="port" data-port="inst.port" data-dir="in|out" cx cy>   ($top / module ports use inst "top")
//   <g data-net="id" data-from="inst.port" data-to="inst.port[,inst.port]" data-width="N" data-kind="data|address|control">
//       <polyline class="wire" points="..."/>   one per sink: first point = source pin, last point = that sink pin, orthogonal
//       <polygon class="arrow" data-tip="x,y" points="tip,b1,b2"/>   one per sink, tip = sink pin, pointing along the last segment
//       <text class="wlabel">... N</text>        last number = width
//   </g>
//   <g class="omitted" data-items="net,net:inst.port,inst:id" data-reason="..."/>  every IR control net / control sink / instance that is NOT drawn must be declared here with a reason
//   optional <circle class="junction" cx cy>: a dot is allowed only where the wires meeting are the same net.
// Non-control IR nets must all be drawn (exact endpoints/widths). Drawn control nets are verified but not required.
import { readFileSync } from 'node:fs'

const [svgPath, irPath, modId] = process.argv.slice(2)
if (!svgPath || !irPath || !modId) { console.error('usage: check-direct-svg.mjs <svg> <circuit.json> <ModuleId>'); process.exit(2) }
const ir = JSON.parse(readFileSync(irPath, 'utf8'))
const mod = ir.modules.find(m => m.id === modId)
if (!mod) { console.error('module not found: ' + modId); process.exit(2) }
const svg = readFileSync(svgPath, 'utf8')

// ---- tiny XML scan (flat, well-formed SVG)
const attrs = s => { const a = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return a }
const nets = [], insts = [], ports = {}, texts = [], junctions = [], omits = []
let curNet = null, curInst = null
const re = /<(\/?)([A-Za-z]+)([^>]*?)(\/?)>|([^<]+)/g
let mm, lastText = null
while ((mm = re.exec(svg))) {
  if (mm[5] !== undefined) { if (lastText) lastText.content += mm[5]; continue }
  const [, close, tag, rest, self] = mm; const a = attrs(rest)
  if (tag === 'text') { if (close) { lastText = null } else { lastText = { a, content: '', net: curNet && curNet.id }; texts.push(lastText); if (self) lastText = null } continue }
  if (close) { if (tag === 'g') { if (curNet && curNet.depth-- === 0) curNet = null; else if (curInst && curInst.depth-- === 0) curInst = null } continue }
  if (tag === 'g') {
    if ((a.class || '') === 'omitted') { omits.push(a); continue }
    if (a['data-net'] !== undefined) curNet = { id: a['data-net'], a, wires: [], arrows: [], depth: 0 }, nets.push(curNet)
    else if (a['data-inst'] !== undefined) curInst = { id: a['data-inst'], a, depth: 0 }, insts.push(curInst)
    else if (curNet) curNet.depth++; else if (curInst) curInst.depth++
    continue
  }
  if (tag === 'circle' && a['data-port']) ports[a['data-port']] = { x: +a.cx, y: +a.cy, dir: a['data-dir'] }
  else if (tag === 'circle' && /junction/.test(a.class || '')) junctions.push({ x: +a.cx, y: +a.cy })
  else if (tag === 'polyline' && curNet && /wire/.test(a.class || '')) curNet.wires.push(a.points.trim().split(/\s+/).map(p => p.split(',').map(Number)))
  else if (tag === 'polygon' && curNet && /arrow/.test(a.class || '')) curNet.arrows.push({ tip: a['data-tip'].split(',').map(Number), pts: a.points.trim().split(/\s+/).map(p => p.split(',').map(Number)) })
}

const errors = [], notes = []
const err = (m) => errors.push(m)
const TOL = 1.5
const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= TOL

// ---- IR indexes
const ep = e => (e.instance_id || 'top') + '.' + e.port_id
const irNets = Object.fromEntries(mod.nets.map(n => [n.id, n]))
const irInst = Object.fromEntries(mod.instances.map(i => [i.id, i]))
const portDir = id => { // direction as seen on the drawn pin
  const [i, p] = [id.slice(0, id.indexOf('.')), id.slice(id.indexOf('.') + 1)]
  const list = i === 'top' ? mod.ports : irInst[i] && irInst[i].ports
  const f = list && list.find(q => q.id === p); return f ? f.direction : null
}
const required = mod.nets.filter(n => n.kind !== 'control').map(n => n.id)
const drawn = nets.map(n => n.id)

for (const id of required) if (!drawn.includes(id)) err(`missing net: ${id} (non-control IR net not drawn)`)
for (const id of drawn) if (!irNets[id]) err(`net drawn that does not exist in IR: ${id}`)
const dup = drawn.filter((x, i) => drawn.indexOf(x) !== i); for (const d of new Set(dup)) err(`net drawn twice: ${d}`)

// ---- per net
const segsOf = []  // {net, a, b}
for (const n of nets) {
  const r = irNets[n.id]; if (!r) continue
  const from = n.a['data-from'], to = (n.a['data-to'] || '').split(',').filter(Boolean)
  const irFrom = ep(r.source), irTo = r.sinks.map(ep)
  if (from !== irFrom) err(`${n.id}: wrong source ${from}, IR ${irFrom}`)
  const isCtl = r.kind === 'control'
  for (const t of to) if (!irTo.includes(t)) err(`${n.id}: sink ${t} is not an IR sink (${irTo.join(',')})`)
  if (!isCtl) for (const t of irTo) if (!to.includes(t)) err(`${n.id}: IR sink ${t} not drawn`)
  if (isCtl && to.length < irTo.length) notes.push(`${n.id} (control): ${to.length}/${irTo.length} sinks drawn`)
  if (+n.a['data-width'] !== r.payload_width_bits) err(`${n.id}: width ${n.a['data-width']}, IR ${r.payload_width_bits}`)
  const lab = texts.filter(t => t.net === n.id && /wlabel/.test(t.a.class || ''))
  if (!lab.length) err(`${n.id}: no width label`)
  for (const t of lab) { const m = t.content.match(/(\d+)\s*$/); if (!m || +m[1] !== r.payload_width_bits) err(`${n.id}: width label "${t.content.trim()}" != ${r.payload_width_bits}`) }
  // pins and directions
  for (const p of [from, ...to]) {
    if (!ports[p]) { err(`${n.id}: pin ${p} is not drawn (no data-port circle)`); continue }
    const d = portDir(p); if (d && ports[p].dir !== d) err(`pin ${p}: drawn dir ${ports[p].dir}, IR ${d}`)
  }
  if (ports[from]) { const srcDirOk = from.startsWith('top.') ? 'in' : 'out'; if (ports[from].dir !== srcDirOk) err(`${n.id}: source pin ${from} has dir ${ports[from].dir}, expected ${srcDirOk}`) }
  for (const t of to) if (ports[t]) { const ok = t.startsWith('top.') ? 'out' : 'in'; if (ports[t].dir !== ok) err(`${n.id}: sink pin ${t} has dir ${ports[t].dir}, expected ${ok}`) }
  // polylines
  if (n.wires.length !== to.length) err(`${n.id}: ${n.wires.length} polylines for ${to.length} sinks`)
  const covered = new Set()
  for (const w of n.wires) {
    if (ports[from] && !near(w[0], [ports[from].x, ports[from].y])) err(`${n.id}: polyline starts at ${w[0]} not at source pin ${from} (${ports[from].x},${ports[from].y})`)
    const last = w[w.length - 1]
    const hit = to.find(t => ports[t] && near(last, [ports[t].x, ports[t].y]))
    if (!hit) err(`${n.id}: polyline ends at ${last}, matching none of its sink pins`); else { if (covered.has(hit)) err(`${n.id}: two polylines end at ${hit}`); covered.add(hit) }
    for (let i = 0; i + 1 < w.length; i++) {
      const [a, b] = [w[i], w[i + 1]]
      if (Math.abs(a[0] - b[0]) > 0.5 && Math.abs(a[1] - b[1]) > 0.5) err(`${n.id}: non-orthogonal segment ${a} -> ${b}`)
      segsOf.push({ net: n.id, a, b })
    }
    // arrow
    const ar = n.arrows.filter(x => near(x.tip, last))
    if (ar.length !== 1) err(`${n.id}: expected exactly one arrowhead at sink ${last}, found ${ar.length}`)
    else {
      const pa = ar[0].pts; const cx = (pa[0][0] + pa[1][0] + pa[2][0]) / 3, cy = (pa[0][1] + pa[1][1] + pa[2][1]) / 3
      const p0 = w[w.length - 2]; const dx = last[0] - p0[0], dy = last[1] - p0[1], L = Math.hypot(dx, dy) || 1
      const vx = ar[0].tip[0] - cx, vy = ar[0].tip[1] - cy, V = Math.hypot(vx, vy) || 1
      const dot = (dx * vx + dy * vy) / (L * V)
      if (dot < 0.95) err(`${n.id}: arrowhead at ${last} does not point along the data direction (cos ${dot.toFixed(2)})`)
    }
  }
  if (n.arrows.length !== n.wires.length) err(`${n.id}: ${n.arrows.length} arrowheads for ${n.wires.length} polylines (arrow only at sinks)`)
}

// ---- boxes
const boxes = insts.map(i => { const [x, y, w, h] = i.a['data-bbox'].split(',').map(Number); return { id: i.id, x, y, w, h, sym: i.a['data-symbol'] } })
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
for (const b of boxes) {
  const it = irInst[b.id]; if (!it) { err(`instance drawn that does not exist in IR: ${b.id}`); continue }
  if (!symOk(it, b)) err(`${b.id}: symbol "${b.sym}" does not match IR type "${it.type}" (${it.label})`)
}
for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
  const a = boxes[i], b = boxes[j]
  if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) err(`boxes overlap: ${a.id} and ${b.id}`)
}
const boxIds = new Set(boxes.map(b => b.id))
for (const n of nets) { if (!irNets[n.id]) continue; for (const p of [n.a['data-from'], ...(n.a['data-to'] || '').split(',')]) { const i = p.slice(0, p.indexOf('.')); if (i !== 'top' && !boxIds.has(i)) err(`${n.id}: endpoint instance ${i} has no drawn box`) } }
// pins on their box
for (const [id, p] of Object.entries(ports)) {
  const i = id.slice(0, id.indexOf('.')); if (i === 'top') continue
  const b = boxes.find(x => x.id === i); if (!b) { err(`pin ${id}: no drawn box for ${i}`); continue }
  if (p.x < b.x - 2 || p.x > b.x + b.w + 2 || p.y < b.y - 2 || p.y > b.y + b.h + 2) err(`pin ${id} lies outside its box`)
  const onEdge = Math.min(Math.abs(p.x - b.x), Math.abs(p.x - b.x - b.w), Math.abs(p.y - b.y), Math.abs(p.y - b.y - b.h)) <= 28
  if (!onEdge) err(`pin ${id} is not near the box edge`)
  const irp = irInst[i] && irInst[i].ports.find(q => q.id === id.slice(i.length + 1)); if (!irp) err(`pin ${id} does not exist in the IR instance`)
}

// ---- geometry: crossings, overlaps, wires through boxes / over foreign pins
const ownBoxes = {}
for (const n of nets) { const r = irNets[n.id]; if (r) ownBoxes[n.id] = new Set([r.source, ...r.sinks].map(e => e.instance_id).filter(Boolean)) }
for (const s of segsOf) {
  for (const b of boxes) {
    if (ownBoxes[s.net] && ownBoxes[s.net].has(b.id)) continue
    const x0 = b.x + 1, x1 = b.x + b.w - 1, y0 = b.y + 1, y1 = b.y + b.h - 1
    const sx0 = Math.min(s.a[0], s.b[0]), sx1 = Math.max(s.a[0], s.b[0]), sy0 = Math.min(s.a[1], s.b[1]), sy1 = Math.max(s.a[1], s.b[1])
    if (sx1 > x0 && sx0 < x1 && sy1 > y0 && sy0 < y1) err(`${s.net}: wire passes through box ${b.id}`)
  }
  for (const [id, p] of Object.entries(ports)) {
    const n = nets.find(q => q.id === s.net); const mine = n && ((n.a['data-from'] === id) || (n.a['data-to'] || '').split(',').includes(id))
    if (mine) continue
    const onSeg = p.x >= Math.min(s.a[0], s.b[0]) - 1 && p.x <= Math.max(s.a[0], s.b[0]) + 1 && p.y >= Math.min(s.a[1], s.b[1]) - 1 && p.y <= Math.max(s.a[1], s.b[1]) + 1
    if (onSeg && (Math.abs(p.x - s.a[0]) < 1 || Math.abs(p.y - s.a[1]) < 1)) err(`${s.net}: wire runs over foreign pin ${id}`)
  }
}
const hor = s => Math.abs(s.a[1] - s.b[1]) <= 0.5
for (let i = 0; i < segsOf.length; i++) for (let j = i + 1; j < segsOf.length; j++) {
  const s = segsOf[i], t = segsOf[j]; if (s.net === t.net) continue
  if (hor(s) && hor(t) && Math.abs(s.a[1] - t.a[1]) < 1) {
    const ov = Math.min(Math.max(s.a[0], s.b[0]), Math.max(t.a[0], t.b[0])) - Math.max(Math.min(s.a[0], s.b[0]), Math.min(t.a[0], t.b[0]))
    if (ov > 2) err(`wires ${s.net} and ${t.net} overlap collinearly (horizontal y=${s.a[1]})`)
  } else if (!hor(s) && !hor(t) && Math.abs(s.a[0] - t.a[0]) < 1) {
    const ov = Math.min(Math.max(s.a[1], s.b[1]), Math.max(t.a[1], t.b[1])) - Math.max(Math.min(s.a[1], s.b[1]), Math.min(t.a[1], t.b[1]))
    if (ov > 2) err(`wires ${s.net} and ${t.net} overlap collinearly (vertical x=${s.a[0]})`)
  } else {
    // T-junction / touching of different nets: an endpoint of one lies on the other
    const touch = (u, v) => [u.a, u.b].some(p => (hor(v) ? Math.abs(p[1] - v.a[1]) < 1 && p[0] > Math.min(v.a[0], v.b[0]) + 1 && p[0] < Math.max(v.a[0], v.b[0]) - 1 : Math.abs(p[0] - v.a[0]) < 1 && p[1] > Math.min(v.a[1], v.b[1]) + 1 && p[1] < Math.max(v.a[1], v.b[1]) - 1))
    if (touch(s, t) || touch(t, s)) err(`wires ${s.net} and ${t.net} touch at an endpoint (looks like a junction of different nets)`)
  }
}
for (const n of nets) for (const m of nets) if (n.id < m.id) for (const w of n.wires) for (const v of m.wires) if (near(w[0], v[0]) || near(w[0], v[v.length - 1]) || near(w[w.length - 1], v[0]) || near(w[w.length - 1], v[v.length - 1])) err(`nets ${n.id} and ${m.id} share an endpoint position`)
for (const j of junctions) {
  const on = new Set(segsOf.filter(s => (hor(s) ? Math.abs(j.y - s.a[1]) < 1 && j.x >= Math.min(s.a[0], s.b[0]) - 1 && j.x <= Math.max(s.a[0], s.b[0]) + 1 : Math.abs(j.x - s.a[0]) < 1 && j.y >= Math.min(s.a[1], s.b[1]) - 1 && j.y <= Math.max(s.a[1], s.b[1]) + 1)).map(s => s.net))
  if (on.size > 1) err(`junction dot at (${j.x},${j.y}) joins different nets: ${[...on].join(',')}`)
}
for (const t of texts) { const fs = +(t.a['font-size'] || 16); if (fs < 12) err(`text "${t.content.trim().slice(0, 30)}" has font-size ${fs} < 12`) }

// ---- report
const omitted = new Set(), omitReason = {}
for (const o of omits) { const items = (o['data-items'] || '').split(',').map(x => x.trim()).filter(Boolean); if (!(o['data-reason'] || '').trim()) err('omitted declaration without reason: ' + o['data-items']); for (const i of items) { omitted.add(i); omitReason[i] = o['data-reason'] } }
for (const r of mod.nets) {
  if (r.kind !== 'control') continue
  const n = nets.find(q => q.id === r.id)
  if (!n) { if (!omitted.has(r.id)) err(`control net ${r.id} neither drawn nor declared omitted`); continue }
  const to = (n.a['data-to'] || '').split(',')
  for (const t of r.sinks.map(ep)) if (!to.includes(t) && !omitted.has(r.id + ':' + t) && !omitted.has(r.id)) err(`control net ${r.id}: sink ${t} neither drawn nor declared omitted`)
}
for (const it of mod.instances) if (!boxes.some(b => b.id === it.id) && !omitted.has('inst:' + it.id)) err(`instance ${it.id} neither drawn nor declared omitted`)
for (const o of omitted) if (!o.startsWith('inst:') && !o.includes(':')) { if (drawn.includes(o)) notes.push(`${o} is declared omitted but drawn`) }
const ctlNot = mod.nets.filter(n => n.kind === 'control' && !drawn.includes(n.id)).map(n => n.id)
console.log(`module ${modId}: ${required.length} required non-control nets, ${drawn.length} drawn (${drawn.filter(d => irNets[d] && irNets[d].kind === 'control').length} control), ${boxes.length} boxes, ${Object.keys(ports).length} pins`)
console.log(`control nets declared omitted: ${ctlNot.filter(x => omitted.has(x)).length} of ${ctlNot.length} undrawn${ctlNot.length ? ' -> ' + ctlNot.join(' ') : ''}`)
console.log('NOT_CHECKED: visual quality (label/text overlap, readability), semantic correctness of the circuit, crossing count, whether declared omissions are acceptable');
for (const n of notes) console.log('note: ' + n)
if (errors.length) { console.log(`ERRORS: ${errors.length}`); for (const e of errors) console.log('  ' + e); process.exit(1) }
console.log('ERRORS: 0')
