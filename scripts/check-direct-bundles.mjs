#!/usr/bin/env node
// Generic bundle and sheet-coverage checker for directly drawn SVG (method B). Independent of check-direct-svg.mjs.
// Usage: node scripts/check-direct-bundles.mjs <circuit.json> <ModuleId> <sheet.svg> [<sheet.svg> ...]
//
// A bundle is a drawn group of indexed per-instance nets (a ribbon x[k], k = lo..hi). The drawing declares it:
//   <g class="bundle" data-bundle="wb" data-index-from="0" data-index-to="3"
//      data-end-a="b{k}" data-end-b="mwr" data-members="mwb,mwbv,wb_gnt">      (end-a/end-b: instance id; {k} = index)
//     <g data-member="mwb" data-index="0" data-net-id="t_b0mwb" data-from="b0.mwb" data-to="mwr.i0"
//        data-width="560" data-dir="a2b|b2a"/>                                 (one per member name and index, self-closed)
//     <text class="bundle-width" data-member="mwb">mwb[k]: 4 x 560 bits ...</text>   (count x width label per member name)
//   </g>
//   The members must also be drawn as ordinary wires:  <g data-net="t_b0mwb" data-from=.. data-to=.. data-width=..><polyline class="wire" .../></g>
//   and <circle class="port" data-port="inst.port" cx cy/> gives the drawn pin positions.
// Checks (bundle): member nets exist; each member name complete for the index range (no missing / duplicate / extra index);
//   net source and sinks equal the IR and the declared from/to; end-a / end-b instances right for the index; direction a2b/b2a
//   matches the IR; terminal index of the block pin equals the bank index; width equals the IR; width label "N x W" equals
//   index count x IR width; the member is drawn with the same endpoints; wire starts at the from pin and ends at the to pin;
//   members of opposite direction differ visibly (stroke colour or dash).
// Checks (coverage): every drawn net matches the IR (source, width, sinks a subset of the IR sinks); every IR net and every sink of it
//   is drawn on at least one of the given sheets (a net may be split over sheets by sink).
// Not checked: orthogonality, crossings, overlaps, semantic meaning (use check-direct-svg.mjs and image review).
import { readFileSync } from 'node:fs'

const attrs = s => { const a = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return a }
const epKey = e => (e.instance_id || 'top') + '.' + e.port_id
const num = x => Number(x)
const SLIM = 48

export function parseSheet(svg) {
  const bundles = [], nets = [], ports = {}, ifb = [], bbox = {}, bboxes = {}
  let curB = null, curN = null, curI = null
  const re = /<(\/?)(g|text|polyline|circle)\b([^>]*?)(\/?)>([^<]*)/g
  let m
  while ((m = re.exec(svg))) {
    const [, close, tag, rest, self, txt] = m
    const a = attrs(rest)
    if (tag === 'g' && close) { if (curN) curN = null; else if (curB) curB = null; else if (curI) curI = null; continue }
    if (tag === 'g') {
      if (a['data-inst'] !== undefined && a['data-bbox']) { bbox[a['data-inst']] = a['data-bbox'].split(',').map(Number); (bboxes[a['data-inst']] ||= []).push(bbox[a['data-inst']]) }
      if (a['data-ifbundle'] !== undefined && !self) { curI = { a, members: [], lines: [] }; ifb.push(curI) }
      else if (a['data-if-member'] !== undefined && curI) curI.members.push(a)
      else if (a['data-bundle'] !== undefined && !self) { curB = { a, members: [], widths: [] }; bundles.push(curB) }
      else if (a['data-member'] !== undefined && curB) curB.members.push(a)
      else if (a['data-net'] !== undefined) { curN = { a, wires: [] }; nets.push(curN); if (self) curN = null }
      continue
    }
    if (tag === 'text' && !close && curB && /bundle-width/.test(a.class || '')) curB.widths.push({ member: a['data-member'], text: txt })
    if (tag === 'polyline' && curI) curI.lines.push({ rev: /ifline-rev/.test(a.class || ''), pts: (a.points || '').trim().split(/\s+/).map(p => p.split(',').map(Number)), dash: a['stroke-dasharray'] || '', stroke: a.stroke })
    if (tag === 'polyline' && curN) curN.wires.push({ pts: (a.points || '').trim().split(/\s+/).map(p => p.split(',').map(Number)), stroke: a.stroke, dash: a['stroke-dasharray'] || '' })
    if (tag === 'circle' && /\bport\b/.test(a.class || '') && a['data-port']) (ports[a['data-port']] ||= []).push([num(a.cx), num(a.cy)])
  }
  return { bundles, nets, ports, ifb, bbox, bboxes }
}

export function checkSheets(irModule, svgs) {
  const errors = [], info = []
  const err = s => errors.push(s)
  const IR = {}; for (const n of irModule.nets) IR[n.id] = n
  const covered = new Set(), sinksDrawn = {}
  // control nets declared omitted (<g class="omitted" data-items="net,net:inst.port">) count as covered, exactly as in check-direct-svg (non-control nets never)
  const omitted = new Set(svgs.flatMap(sv => [...sv.matchAll(/<g class="omitted"[^>]*data-items="([^"]*)"[^>]*data-reason="([^"]*)"|<g class="omitted"[^>]*data-reason="([^"]*)"[^>]*data-items="([^"]*)"/g)].filter(m => (m[2] ?? m[3] ?? '').trim()).flatMap(m => (m[1] ?? m[4]).split(',').map(x => x.trim()).filter(Boolean))))
  const isOmitted = (n, sink) => n.kind === 'control' && (omitted.has(n.id) || (sink && omitted.has(n.id + ':' + sink)))
  svgs.forEach((svg, si) => {
    const sh = parseSheet(svg), tag = `sheet${si + 1}`
    const drawn = {}
    for (const n of sh.nets) {
      const id = n.a['data-net']; drawn[id] = n; covered.add(id)
      const r = IR[id]
      if (!r) { err(`${tag}: drawn net ${id} is not in the IR`); continue }
      if (n.a['data-from'] !== epKey(r.source)) err(`${tag}: net ${id} drawn from ${n.a['data-from']}, IR source ${epKey(r.source)}`)
      const irSinks = r.sinks.map(epKey), to = (n.a['data-to'] || '').split(',').filter(Boolean)
      for (const t of to) { if (!irSinks.includes(t)) err(`${tag}: net ${id} drawn to ${t}, which is not an IR sink (${irSinks.join(',')})`); else (sinksDrawn[id] ||= new Set()).add(t) }
      if (num(n.a['data-width']) !== r.payload_width_bits) err(`${tag}: net ${id} drawn width ${n.a['data-width']}, IR ${r.payload_width_bits}`)
    }
    for (const I of sh.ifb) checkIf(I, sh, tag, IR, err, info)
    checkShapes(svg, tag, err)
    for (const e of checkText(svg, tag)) err(e)
    const boxes = boxesOf(svg); for (const X of parseXbus(svg)) checkXbus(X, sh, boxes, tag, IR, err, info, covered, sinksDrawn)
    for (const B of sh.bundles) {
      const name = B.a['data-bundle'], lo = num(B.a['data-index-from']), hi = num(B.a['data-index-to'])
      const names = (B.a['data-members'] || '').split(',').filter(Boolean)
      const A = B.a['data-end-a'] || '', Bb = B.a['data-end-b'] || ''
      const at = `${tag} bundle ${name}`
      if (!names.length || !(hi >= lo)) { err(`${at}: members or index range not declared`); continue }
      const used = new Set()
      for (const mn of names) {
        const ms = B.members.filter(x => x['data-member'] === mn)
        let w0 = null, termPre = null, portA = null
        for (let k = lo; k <= hi; k++) {
          const hit = ms.filter(x => num(x['data-index']) === k)
          if (hit.length === 0) { err(`${at}: member ${mn}[${k}] missing`); continue }
          if (hit.length > 1) err(`${at}: member ${mn}[${k}] declared ${hit.length} times`)
          const x = hit[0], id = x['data-net-id'], ma = `${at} ${mn}[${k}]`
          if (used.has(id)) err(`${ma}: net ${id} used twice in the bundle`); used.add(id)
          const r = IR[id]
          if (!r) { err(`${ma}: net ${id} does not exist in the IR`); continue }
          const endA = A.replace(/\{k\}/g, k), endB = Bb.replace(/\{k\}/g, k)
          if (x['data-from'] !== epKey(r.source)) err(`${ma}: declared from ${x['data-from']}, IR source ${epKey(r.source)}`)
          if ((x['data-to'] || '').split(',').sort().join() !== r.sinks.map(epKey).sort().join()) err(`${ma}: declared to ${x['data-to']}, IR sinks ${r.sinks.map(epKey).join(',')}`)
          const dir = x['data-dir']
          const [srcI, snkIs] = [r.source.instance_id, r.sinks.map(s => s.instance_id)]
          const okA2B = srcI === endA && snkIs.every(i => i === endB), okB2A = srcI === endB && snkIs.every(i => i === endA)
          if (dir !== 'a2b' && dir !== 'b2a') err(`${ma}: data-dir must be a2b or b2a`)
          else if (dir === 'a2b' && !okA2B) err(`${ma}: declared a2b (${endA} -> ${endB}) but IR net ${id} runs ${srcI} -> ${snkIs.join(',')}${okB2A ? ' (opposite direction)' : ' (wrong instance/index)'}`)
          else if (dir === 'b2a' && !okB2A) err(`${ma}: declared b2a (${endB} -> ${endA}) but IR net ${id} runs ${srcI} -> ${snkIs.join(',')}${okA2B ? ' (opposite direction)' : ' (wrong instance/index)'}`)
          const bankEp = dir === 'a2b' ? r.source : r.sinks[0], blkEp = dir === 'a2b' ? r.sinks[0] : r.source
          if (bankEp) { portA ??= bankEp.port_id; if (bankEp.port_id !== portA) err(`${ma}: bank-side port ${bankEp.port_id} differs from index ${lo}'s ${portA}`) }
          const tm = /^(\D+)(\d+)$/.exec(blkEp ? blkEp.port_id : '')
          if (tm) { termPre ??= tm[1]; if (num(tm[2]) !== k || tm[1] !== termPre) err(`${ma}: block terminal ${blkEp.port_id} does not match index ${k}`) }
          else if (blkEp) err(`${ma}: block terminal ${blkEp.port_id} has no index`)
          if (num(x['data-width']) !== r.payload_width_bits) err(`${ma}: declared width ${x['data-width']}, IR ${r.payload_width_bits}`)
          if (w0 === null) w0 = r.payload_width_bits; else if (w0 !== r.payload_width_bits) err(`${at} ${mn}: members have different IR widths (${w0}, ${r.payload_width_bits}); cannot be labelled N x W`)
          const d = drawn[id]
          if (!d) { err(`${ma}: net ${id} is not drawn as a wire on this sheet`); continue }
          if (d.a['data-from'] !== x['data-from'] || d.a['data-to'] !== x['data-to']) err(`${ma}: drawn wire ${id} goes ${d.a['data-from']} -> ${d.a['data-to']}, declared ${x['data-from']} -> ${x['data-to']}`)
          const w = d.wires[0]
          if (!w) err(`${ma}: wire ${id} has no polyline`)
          else {
            const P = sh.ports, near = (p, q) => p && q && Math.abs(p[0] - q[0]) < 0.6 && Math.abs(p[1] - q[1]) < 0.6
            const f = P[x['data-from']], t = P[x['data-to']]
            if (!f || !t) err(`${ma}: pin position of ${!f ? x['data-from'] : x['data-to']} not drawn`)
            else {
              if (!f.some(p => near(p, w.pts[0]))) err(`${ma}: wire ${id} does not start at the drawn pin ${x['data-from']}`)
              if (!t.some(p => near(p, w.pts[w.pts.length - 1]))) err(`${ma}: wire ${id} does not end at the drawn pin ${x['data-to']}`)
            }
          }
        }
        for (const x of ms) if (num(x['data-index']) < lo || num(x['data-index']) > hi) err(`${at}: member ${mn} has index ${x['data-index']} outside ${lo}..${hi}`)
        const lab = B.widths.filter(l => l.member === mn)
        const cnt = hi - lo + 1
        if (!lab.length) err(`${at}: no width label for member ${mn}`)
        else {
          const lm = /(\d+)\s*x\s*(\d+)/.exec(lab[0].text)
          if (!lm) err(`${at}: width label of ${mn} has no "N x W" ("${lab[0].text.trim()}")`)
          else if (w0 !== null && (num(lm[1]) !== cnt || num(lm[2]) !== w0)) err(`${at}: width label of ${mn} says ${lm[1]} x ${lm[2]}, IR gives ${cnt} x ${w0}`)
        }
      }
      for (const x of B.members) if (!names.includes(x['data-member'])) err(`${at}: member ${x['data-member']} not listed in data-members`)
      // opposite directions must look different
      const style = new Map()
      for (const x of B.members) { const d = drawn[x['data-net-id']]; if (!d || !d.wires[0]) continue; const s = d.wires[0].stroke + '|' + d.wires[0].dash; (style.get(x['data-dir']) || style.set(x['data-dir'], new Set()).get(x['data-dir'])).add(s) }
      if (style.has('a2b') && style.has('b2a')) for (const s of style.get('a2b')) if (style.get('b2a').has(s)) err(`${at}: a2b and b2a wires share the same style (${s}); opposite directions are not distinguishable`)
      info.push(`${at}: ${names.length} members x ${hi - lo + 1} indices`)
    }
  })
  for (const e of checkNotation(svgs)) err(e)
  for (const e of checkPolarity(svgs, irModule)) err(e)
  const missing = irModule.nets.filter(n => !covered.has(n.id) && !isOmitted(n)).map(n => n.id)
  for (const n of irModule.nets) if (covered.has(n.id)) { const lost = n.sinks.map(epKey).filter(k => !sinksDrawn[n.id]?.has(k) && !isOmitted(n, k)); if (lost.length) err(`coverage: net ${n.id} sink(s) ${lost.join(',')} drawn on none of the sheets`) }
  if (missing.length) err(`coverage: ${missing.length} IR nets drawn on none of the ${svgs.length} sheet(s): ${missing.slice(0, 12).join(' ')}${missing.length > 12 ? ' ...' : ''}`)
  info.push(`coverage: ${irModule.nets.length - missing.length}/${irModule.nets.length} IR nets drawn`)
  return { errors, info }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('check-direct-bundles.mjs')) {
  const [irPath, modId, ...svgPaths] = process.argv.slice(2)
  if (!irPath || !modId || !svgPaths.length) { console.error('usage: check-direct-bundles.mjs <circuit.json> <ModuleId> <sheet.svg>...'); process.exit(2) }
  const mod = JSON.parse(readFileSync(irPath, 'utf8')).modules.find(m => m.id === modId)
  if (!mod) { console.error('module not found: ' + modId); process.exit(2) }
  const r = checkSheets(mod, svgPaths.map(p => readFileSync(p, 'utf8')))
  r.info.forEach(l => console.log(l))
  console.log('NOT_CHECKED: orthogonality, crossings, overlaps, semantics (use check-direct-svg.mjs and image review)')
  console.log('ERRORS: ' + r.errors.length); r.errors.forEach(e => console.log('  ' + e))
  process.exit(r.errors.length ? 1 : 0)
}

// Interface bundle (overview level): one ribbon per bank and interface, members declared, individual wires not drawn.
function checkIf(I, sh, tag, IR, err, info) {
  const id = I.a['data-ifbundle'], at = tag + ' ifbundle ' + id, A = I.a['data-end-a-inst'], B = I.a['data-end-b-inst']
  const sum = { a2b: 0, b2a: 0 }, ids = new Set()
  for (const x of I.members) {
    const nid = x['data-net-id'], r = IR[nid], ma = at + ' ' + x['data-if-member']
    if (!r) { err(ma + ': net ' + nid + ' does not exist in the IR'); continue }
    ids.add(nid)
    if (x['data-from'] !== epKey(r.source)) err(ma + ': declared from ' + x['data-from'] + ', IR source ' + epKey(r.source))
    if ((x['data-to'] || '') !== r.sinks.map(epKey).sort().join(',')) err(ma + ': declared to ' + x['data-to'] + ', IR sinks ' + r.sinks.map(epKey).join(','))
    const dir = x['data-dir'], si = r.source.instance_id, ki = r.sinks.map(s => s.instance_id)
    const okA = si === A && ki.every(i => i === B), okB = si === B && ki.every(i => i === A)
    if (dir === 'a2b' ? !okA : dir === 'b2a' ? !okB : true) err(ma + ': declared ' + dir + ' (' + A + ' / ' + B + ') but IR net ' + nid + ' runs ' + si + ' -> ' + ki.join(',') + (okA || okB ? ' (opposite direction)' : ' (wrong instance)'))
    if (Number(x['data-width']) !== r.payload_width_bits) err(ma + ': declared width ' + x['data-width'] + ', IR ' + r.payload_width_bits)
    if (sum[dir] !== undefined) sum[dir] += r.payload_width_bits
  }
  // completeness: every IR net directly between the two instances is a member
  for (const n of Object.values(IR)) {
    const si = n.source.instance_id, ki = n.sinks.map(s => s.instance_id)
    if (((si === A && ki.includes(B)) || (si === B && ki.includes(A))) && !ids.has(n.id)) err(at + ': IR net ' + n.id + ' connects ' + A + ' and ' + B + ' but is not a member')
  }
  for (const d of ['a2b', 'b2a']) if (Number(I.a['data-bits-' + d]) !== sum[d]) err(at + ': declared bits ' + d + ' ' + I.a['data-bits-' + d] + ', members sum to ' + sum[d])
  // geometry: pins on the instance edges, ribbon lines start and end at the pins, opposite directions look different
  const onEdge = (inst, p) => (sh.bboxes[inst] || []).some(b => { const [x, y, w, h] = b, t = 1.5; const inX = p[0] >= x - t && p[0] <= x + w + t, inY = p[1] >= y - t && p[1] <= y + h + t; return inX && inY && (Math.abs(p[0] - x) < t || Math.abs(p[0] - x - w) < t || Math.abs(p[1] - y) < t || Math.abs(p[1] - y - h) < t) })
  const pa = (I.a['data-pin-a'] || '').split(',').map(Number), pb = (I.a['data-pin-b'] || '').split(',').map(Number)
  if (!onEdge(A, pa)) err(at + ': pin-a ' + pa + ' is not on the edge of instance ' + A)
  if (!onEdge(B, pb)) err(at + ': pin-b ' + pb + ' is not on the edge of instance ' + B)
  if (!I.lines.length) err(at + ': no ribbon line drawn')
  const near = (p, q) => Math.abs(p[0] - q[0]) <= 4.5 && Math.abs(p[1] - q[1]) <= 4.5
  for (const l of I.lines) if (!(near(l.pts[0], pa) && near(l.pts[l.pts.length - 1], pb))) err(at + ': a ribbon line does not run from pin-a to pin-b')
  const need = ['a2b', 'b2a'].filter(d => sum[d] > 0)
  for (const d of need) if (!I.lines.some(l => l.rev === (d === 'b2a'))) err(at + ': no ' + d + ' line drawn although members flow ' + d)
  if (need.length === 2) { const a = I.lines.find(l => !l.rev), b = I.lines.find(l => l.rev); if (a && b && a.dash === b.dash && a.stroke === b.stroke) err(at + ': opposite-direction lines are not distinguishable') }
  info.push(at + ': ' + I.members.length + ' members, ' + sum.a2b + ' bits a2b / ' + sum.b2a + ' bits b2a')
}

// ---------------------------------------------------------------------------------------------
// Bus with taps ("xbus"): generic, one drawing construct for indexed shared buses (x[k], k = lo..hi) and plain links.
//   <g class="xbus" data-xbus="rd" data-end-a="b{k}" data-end-b="mrd" data-index-from="0" data-index-to="3">   (no index range = plain link)
//     <g class="xline" data-role="payload|companion" data-dir="a2b|b2a" data-members="mrq,mrqe">
//       <g data-xmember="mrq" data-index="0" data-net-id data-from data-to data-width data-dir/>   (one per member name and index, self-closed)
//       <polyline class="trunk" points=".." stroke-width=".."/>  drawn in flow direction (source side first)
//       <polygon class="arrowhead" data-for="trunk" data-tip="x,y" data-size="n"/>
//       <g class="tap" data-end="a|b" data-index="k" data-pins="b0.mrq,b0.mrqe" data-pin="x,y">
//          <polyline class="stub" points=".."/> (flow direction) <polygon class="arrowhead" data-tip data-size/> <text class="tap-label">[k]</text></g>
//       <text class="xlabel" data-member="mrq">mrq[k] 48 bit</text>
//   Checks: members complete per index, IR source/sinks/width/direction, tap pins = IR endpoints of that index, pins drawn on instance edges,
//   stub ends on the trunk, every stroke has an arrowhead at its flow end, flow direction consistent with dir, payload line holds the widest
//   member and is the strongest stroke (stroke width and arrow size), companions visibly weaker, width labels.
function parseXbus(svg) {
  const out = []
  const re = /<(\/?)(g|polyline|polygon|text)\b([^>]*?)(\/?)>([^<]*)/g
  let m, bus = null, line = null, tap = null
  const stack = []
  while ((m = re.exec(svg))) {
    const [, close, tagn, rest, self, txt] = m, a = attrs(rest)
    if (tagn === 'g' && close) { const t = stack.pop(); if (t === 'tap') tap = null; else if (t === 'line') line = null; else if (t === 'bus') bus = null; continue }
    if (tagn === 'g') {
      const cls = a.class || ''
      if (self) { if (a['data-xmember'] !== undefined && line) line.members.push(a); continue }
      if (cls === 'xbus') { bus = { a, lines: [] }; out.push(bus); stack.push('bus') }
      else if (cls === 'xline' && bus) { line = { a, members: [], trunk: null, arrows: [], taps: [], labels: [] }; bus.lines.push(line); stack.push('line') }
      else if (cls === 'tap' && line) { tap = { a, stub: null, arrows: [], labels: [] }; line.taps.push(tap); stack.push('tap') }
      else stack.push('x')
      continue
    }
    if (close) continue
    const pts = () => (a.points || '').trim().split(/\s+/).map(p => p.split(',').map(Number))
    if (tagn === 'polyline' && line) { const o = { pts: pts(), sw: num(a['stroke-width']), dash: a['stroke-dasharray'] || '', stroke: a.stroke }; if (tap) tap.stub = o; else if (/trunk/.test(a.class || '')) line.trunk = o }
    if (tagn === 'polygon' && line && /arrowhead/.test(a.class || '')) { const o = { tip: (a['data-tip'] || '').split(',').map(Number), size: num(a['data-size']) }; if (tap) tap.arrows.push(o); else line.arrows.push(o) }
    if (tagn === 'text' && line) { if (tap && /tap-label/.test(a.class || '')) tap.labels.push(txt); else if (/xlabel/.test(a.class || '')) line.labels.push({ member: a['data-member'], text: txt }) }
  }
  return out
}
function boxesOf(svg) {
  const b = {}
  for (const m of svg.matchAll(/<g data-inst="([^"]+)"[^>]*data-bbox="([^"]+)"/g)) (b[m[1]] ||= []).push(m[2].split(',').map(Number))
  return b
}
function checkXbus(X, sh, boxes, tag, IR, err, info, covered, sinksDrawn) {
  const at = `${tag} xbus ${X.a['data-xbus']}`
  const indexed = X.a['data-index-from'] !== undefined
  const lo = indexed ? num(X.a['data-index-from']) : 0, hi = indexed ? num(X.a['data-index-to']) : 0
  const idxs = []; for (let k = lo; k <= hi; k++) idxs.push(indexed ? String(k) : '-')
  const endOf = (tpl, i) => tpl.replace(/\{k\}/g, i)
  const near = (p, q, t = 0.8) => p && q && Math.abs(p[0] - q[0]) <= t && Math.abs(p[1] - q[1]) <= t
  const onEdge = (inst, p) => (boxes[inst] || []).some(([x, y, w, h]) => { const t = 1.5; return p[0] >= x - t && p[0] <= x + w + t && p[1] >= y - t && p[1] <= y + h + t && (Math.abs(p[0] - x) < t || Math.abs(p[0] - x - w) < t || Math.abs(p[1] - y) < t || Math.abs(p[1] - y - h) < t) })
  const onPoly = (pts, p) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]]; if (p[0] >= Math.min(a[0], b[0]) - 0.8 && p[0] <= Math.max(a[0], b[0]) + 0.8 && p[1] >= Math.min(a[1], b[1]) - 0.8 && p[1] <= Math.max(a[1], b[1]) + 0.8) return true } return false }
  if (!X.lines.length) { err(`${at}: no xline`); return }
  const roles = X.lines.map(l => l.a['data-role'])
  if (roles.filter(r => r === 'payload').length !== 1) err(`${at}: needs exactly one payload line (has ${roles.filter(r => r === 'payload').length})`)
  let widest = { w: -1, role: null }
  for (const L of X.lines) {
    const role = L.a['data-role'], dir = L.a['data-dir'], names = (L.a['data-members'] || '').split(',').filter(Boolean), la = `${at} ${role}(${names.join('+')})`
    if (dir !== 'a2b' && dir !== 'b2a') { err(`${la}: data-dir must be a2b or b2a`); continue }
    if (role !== 'payload' && role !== 'companion') err(`${la}: data-role must be payload or companion`)
    for (const mn of names) {
      const ms = L.members.filter(x => x['data-xmember'] === mn)
      for (const i of idxs) {
        const hit = ms.filter(x => x['data-index'] === i)
        if (hit.length !== 1) { err(`${la}: member ${mn}[${i}] ${hit.length ? 'declared ' + hit.length + ' times' : 'missing'}`); continue }
        const x = hit[0], id = x['data-net-id'], r = IR[id], ma = `${la} ${mn}[${i}]`
        if (!r) { err(`${ma}: net ${id} does not exist in the IR`); continue }
        covered.add(id)
        const eA = endOf(X.a['data-end-a'], i), eB = endOf(X.a['data-end-b'], i), si = r.source.instance_id || 'top', ki = r.sinks.map(s => s.instance_id || 'top')
        const to = (x['data-to'] || '').split(',').filter(Boolean), irS = r.sinks.map(epKey)
        if (x['data-from'] !== epKey(r.source)) err(`${ma}: declared from ${x['data-from']}, IR source ${epKey(r.source)}`)
        for (const t of to) { if (!irS.includes(t)) err(`${ma}: declared to ${t}, not an IR sink (${irS.join(',')})`); else (sinksDrawn[id] ||= new Set()).add(t) }
        if (!to.length) err(`${ma}: no sink declared`)
        const tI = to.map(t => t.split('.')[0])
        const okA = si === eA && tI.every(t => t === eB), okB = si === eB && tI.every(t => t === eA)
        if (x['data-dir'] !== dir) err(`${ma}: member dir ${x['data-dir']} differs from its line dir ${dir}`)
        if (dir === 'a2b' ? !okA : !okB) err(`${ma}: declared ${dir} (${eA} / ${eB}) but IR net ${id} runs ${si} -> ${ki.join(',')}${okA || okB ? ' (opposite direction)' : ' (wrong instance/index)'}`)
        if (num(x['data-width']) !== r.payload_width_bits) err(`${ma}: declared width ${x['data-width']}, IR ${r.payload_width_bits}`)
        if (r.payload_width_bits > widest.w) widest = { w: r.payload_width_bits, role }
      }
      for (const x of ms) if (!idxs.includes(x['data-index'])) err(`${la}: member ${mn} has index ${x['data-index']} outside ${idxs[0]}..${idxs[idxs.length - 1]}`)
      const lab = L.labels.filter(l => l.member === mn)
      const IRw = IR[ms[0]?.['data-net-id']]?.payload_width_bits
      if (!lab.length) err(`${la}: no width label for member ${mn}`)
      else if (IRw !== undefined && !new RegExp('(^|\\D)' + IRw + '(\\D|$)').test(lab[0].text)) err(`${la}: width label of ${mn} ("${lab[0].text.trim()}") lacks IR width ${IRw}`)
      else if (indexed) { const lm = /(\d+)\s*x\s*(\d+)/.exec(lab[0].text); if (!lm) err(`${la}: width label of ${mn} ("${lab[0].text.trim()}") must read "N x W" (N independent nets of W bits)`); else if (num(lm[1]) !== idxs.length || num(lm[2]) !== IRw) err(`${la}: width label of ${mn} says ${lm[1]} x ${lm[2]}, IR gives ${idxs.length} x ${IRw}`) }
    }
    for (const x of L.members) if (!names.includes(x['data-xmember'])) err(`${la}: member ${x['data-xmember']} not listed in data-members`)
    if (!L.trunk || L.trunk.pts.length < 2) { err(`${la}: no trunk polyline`); continue }
    const T = L.trunk.pts, tLast = T[T.length - 1], tFirst = T[0]
    if (!L.arrows.some(a => near(a.tip, tLast))) err(`${la}: trunk has no arrowhead at its flow end (last point ${tLast})`)
    if (!indexed) {   // plain link: trunk end points are the pins (source end first)
      for (const e of ['a', 'b']) {
        const pins = (L.a['data-pins-' + e] || '').split(',').filter(Boolean), la2 = la + ' end ' + e
        const srcSide = (dir === 'a2b') === (e === 'a'), pt = srcSide ? tFirst : tLast
        const exp = names.map(mn => { const x = L.members.find(m => m['data-xmember'] === mn); const r = x && IR[x['data-net-id']]; if (!r) return null; return srcSide ? epKey(r.source) : r.sinks.map(epKey).filter(k => (x['data-to'] || '').split(',').includes(k))[0] })
        if (exp.some(v => v === null)) continue
        if (pins.slice().sort().join() !== exp.slice().sort().join()) err(`${la2}: pins ${pins.join(',')} but IR endpoints are ${exp.join(',')}`)
        for (const k of pins) { const dp = sh.ports[k]; if (!dp || !dp.some(q => near(q, pt))) err(`${la2}: drawn pin ${k} is not at the trunk end ${pt}`); if (!onEdge(k.split('.')[0], pt)) err(`${la2}: pin ${k} not on an edge of instance ${k.split('.')[0]}`) }
      }
      L.__sw = L.trunk.sw; L.__as = Math.max(0, ...L.arrows.map(a => a.size || 0)); L.__dash = L.trunk.dash
      continue
    }
    const joins = { a: [], b: [] }
    for (const i of idxs) for (const e of ['a', 'b']) {
      const ts = L.taps.filter(t => t.a['data-end'] === e && t.a['data-index'] === i), ta = `${la} tap ${e}[${i}]`
      if (ts.length !== 1) { err(`${ta}: ${ts.length ? 'declared ' + ts.length + ' times' : 'missing'}`); continue }
      const t = ts[0], pins = (t.a['data-pins'] || '').split(',').filter(Boolean)
      const exp = names.map(mn => { const x = L.members.find(m => m['data-xmember'] === mn && m['data-index'] === i); const r = x && IR[x['data-net-id']]; if (!r) return null; const srcSide = (dir === 'a2b') === (e === 'a'); return srcSide ? epKey(r.source) : r.sinks.map(epKey).filter(k => (x['data-to'] || '').split(',').includes(k))[0] })
      if (exp.some(v => v === null)) continue
      if (pins.slice().sort().join() !== exp.slice().sort().join()) err(`${ta}: tap pins ${pins.join(',')} but IR endpoints of index ${i} are ${exp.join(',')} (wrong tap index)`)
      if (indexed && !t.labels.some(l => l.includes('[' + i + ']'))) err(`${ta}: tap label does not show index [${i}]`)
      const S = t.stub?.pts
      if (!S || S.length < 2) { err(`${ta}: no stub polyline`); continue }
      const pinFirst = (dir === 'a2b') === (e === 'a')
      const pinEnd = pinFirst ? S[0] : S[S.length - 1], busEnd = pinFirst ? S[S.length - 1] : S[0]
      const pp = (t.a['data-pin'] || '').split(',').map(Number)
      if (!near(pp, pinEnd)) err(`${ta}: stub does not start/end at its declared pin ${t.a['data-pin']} in flow direction`)
      for (const k of pins) { const dp = sh.ports[k]; if (!dp || !dp.some(q => near(q, pinEnd))) err(`${ta}: drawn pin ${k} not at the stub end`); const inst = k.split('.')[0]; if (!onEdge(inst, pinEnd)) err(`${ta}: pin ${k} not on an edge of instance ${inst}`) }
      if (!onPoly(T, busEnd)) err(`${ta}: stub does not end on the trunk`)
      if (!t.arrows.some(a => near(a.tip, S[S.length - 1]))) err(`${ta}: stub has no arrowhead at its flow end`)
      joins[e].push(busEnd)
    }
    const cen = ps => ps.length ? [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length] : null
    const ca = cen(joins.a), cb = cen(joins.b), d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])
    if (ca && cb) { const srcC = dir === 'a2b' ? ca : cb, snkC = dir === 'a2b' ? cb : ca; if (!(d(tFirst, srcC) < d(tFirst, snkC) && d(tLast, snkC) < d(tLast, srcC))) err(`${la}: trunk flow (first->last) does not run from the source taps to the sink taps (reversed direction?)`) }
    L.__sw = L.trunk.sw; L.__as = Math.max(0, ...L.arrows.map(a => a.size || 0)); L.__dash = L.trunk.dash
  }
  const P = X.lines.find(l => l.a['data-role'] === 'payload')
  if (P) {
    if (widest.role && widest.role !== 'payload') err(`${at}: the widest member (${widest.w} bit) is on a ${widest.role} line; payload must carry the widest member`)
    for (const L of X.lines) if (L !== P && L.__sw !== undefined && P.__sw !== undefined) {
      if (!(P.__sw > L.__sw)) err(`${at}: payload stroke (${P.__sw}) must be thicker than companion stroke (${L.__sw})`)
      if (!(P.__as > L.__as)) err(`${at}: payload arrowhead (${P.__as}) must be larger than companion arrowhead (${L.__as})`)
      if (L.__dash === P.__dash && L.__sw === P.__sw) err(`${at}: payload and companion look the same`)
    }
  }
  info.push(`${at}: ${X.lines.length} line(s), ${idxs.length} index(es)`)
}

// Symbol shapes (docs/38 section 7): arbiters are plain rectangles; mux/demux may be cut/slanted only when slim (short side <= SLIM px);
// every other symbol with a non-rectangular outline (path or polygon as the outline) is rejected when it is wide. Inverters and small
// compute symbols (short side <= SLIM) are allowed.
function checkShapes(svg, tag, err) {
  for (const m of svg.matchAll(/<g data-inst="([^"]+)" data-symbol="([^"]+)" data-bbox="([^"]+)">(.*?)<\/g>/g)) {
    const [, id, sym, bb, inner] = m, [, , w, h] = bb.split(',').map(Number)
    if (!/<(path|polygon)\b/.test(inner)) continue
    if (sym === 'arbiter') err(`${tag}: instance ${id} is an arbiter drawn with a cut or slanted outline; arbiters must be plain rectangles`)
    else if ((sym === 'mux' || sym === 'demux') && Math.min(w, h) > SLIM) err(`${tag}: instance ${id} (${sym}) has a cut or slanted outline but is not slim (${w} x ${h}); use a slim fixed-width symbol or a labelled rectangle`)
  }
}

// ---------------------------------------------------------------------------------------------
// Shared notation (direct/notation.mjs). A sheet opts in with data-notation="v1" on the root svg; other sheets are skipped (not checked).
// Wires carry data-nrole (payload|valid|back) and data-niface; overview members carry data-nrole and take the style of their xline trunk.
//   N1 sheets of one set agree on the style (colour, dashed or not, role) of every net drawn on more than one sheet.
//   N2 payload is never dashed; role "back" is dashed (long dashes), role "empty" is dotted (short dashes, first length <= 3), every other role is solid.
//   N5 polarity (checkPolarity, needs the circuit): a net whose source pin says empty (1 = no data) must be drawn with role "empty", never "valid"; and no net is drawn "empty" that is not one.
//   N3 the legend matches the drawing: each role drawn has a legend item with the same dashed state, no legend role/interface is undrawn,
//      and the legend colour of an interface equals the colour of its nets.
//   N4 group frames (class group-frame) have no outline stroke and no dash (they must not look like signals).
function dotted(d) { const a = parseFloat(String(d || '').trim().split(/[\s,]+/)[0]); return a > 0 && a <= 3 }
// N5: polarity. emptyNets = ids of the IR nets whose source pin means "1 = nothing to send"; see emptyNetIds().
export function emptyNetIds(irModule) {
  const EMPTY_PORT = /^(empty|rspe|mrqe|rqe|nse)$/   // source pin ids that are empty flags in this circuit set (circuit text: "nse = no sendable entry", "empty polarity: te = 1 means nothing queued")
  return new Set(irModule.nets.filter(n => EMPTY_PORT.test(n.source.port_id)).map(n => n.id))
}
// N6: a net whose source pin says blocked / full / stall / busy / hold (1 = stop) must not be role "valid" (valid means 1 = data present)
function stopPort(p) { return /^(rblk|blk|stall|busy\d?|hold|\w*full)$/.test(p) }
export function checkPolarity(svgs, irModule) {
  const errors = [], empty = emptyNetIds(irModule)
  svgs.forEach((svg, si) => {
    if (!/<svg[^>]*data-notation="v1"/.test(svg)) return
    const tag = `sheet${si + 1}`
    const roles = {}
    for (const m of svg.matchAll(/<g data-net="([^"]+)"[^>]*data-nrole="(\w+)"/g)) roles[m[1]] = m[2]
    for (const m of svg.matchAll(/data-net-id="([^"]+)"[^>]*data-nrole="(\w+)"|data-nrole="(\w+)"[^>]*data-net-id="([^"]+)"/g)) roles[m[1] || m[4]] = m[2] || m[3]
    for (const [id, role] of Object.entries(roles)) {
      if (empty.has(id) && role !== 'empty') errors.push(`${tag}: net ${id} comes from an empty pin (1 = no data) but is drawn as "${role}"`)
      const net = irModule.nets.find(n => n.id === id)
      if (net && role === 'valid' && stopPort(net.source.port_id)) errors.push(`${tag}: net ${id} comes from a stop pin (${net.source.port_id}: 1 = blocked/full/stall) but is drawn as "valid"`)
      if (!empty.has(id) && role === 'empty' && irModule.nets.some(n => n.id === id)) errors.push(`${tag}: net ${id} is drawn as "empty" but its source pin is not an empty flag`)
    }
  })
  return errors
}
export function checkNotation(svgs) {
  const errors = [], seen = {}
  svgs.forEach((svg, si) => {
    if (!/<svg[^>]*data-notation="v1"/.test(svg)) return
    const tag = `sheet${si + 1}`, recs = []
    const sh = parseSheet(svg)
    for (const n of sh.nets) if (n.a['data-nrole'] && n.wires[0]) recs.push({ id: n.a['data-net'], role: n.a['data-nrole'], iface: n.a['data-niface'], col: n.wires[0].stroke, dash: !!n.wires[0].dash, dstr: n.wires[0].dash })
    for (const X of parseXbus(svg)) for (const L of X.lines) for (const m of L.members) if (m['data-nrole'] && L.trunk) recs.push({ id: m['data-net-id'], role: m['data-nrole'], iface: null, col: L.trunk.stroke, dash: !!L.trunk.dash, dstr: L.trunk.dash, carried: L.a['data-role'] === 'payload' && m['data-nrole'] !== 'payload' })   // carried: a flag that rides in the bundle line of its payload (overview) takes the line style; its role is still checked (N5)
    for (const r of recs) {
      if (r.role === 'payload' && r.dash) errors.push(`${tag}: net ${r.id} is payload but drawn dashed (payload is never dashed)`)
      if (r.role === 'back' && !r.dash) errors.push(`${tag}: net ${r.id} is a back handshake but not dashed`)
      if (r.role === 'empty' && !r.carried && !(r.dash && dotted(r.dstr))) errors.push(`${tag}: net ${r.id} is an empty flag but not drawn dotted`)
      if (r.role === 'back' && r.dash && dotted(r.dstr)) errors.push(`${tag}: net ${r.id} is a back handshake but drawn dotted (dotted means empty)`)
      if (r.role !== 'back' && r.role !== 'empty' && r.role !== 'payload' && r.dash) errors.push(`${tag}: net ${r.id} (${r.role}) drawn dashed; only back handshakes are dashed and empty flags dotted`)
      const o = seen[r.id]
      if (o && (o.col !== r.col || (o.dash !== r.dash && !o.carried && !r.carried) || o.role !== r.role)) errors.push(`notation: net ${r.id} is drawn differently on ${o.tag} (${o.role}, ${o.col}, ${o.dash ? 'dashed' : 'solid'}) and ${tag} (${r.role}, ${r.col}, ${r.dash ? 'dashed' : 'solid'})`)
      else if (!o) seen[r.id] = { ...r, tag }
    }
    // legend
    const lroles = {}, lif = {}
    for (const m of svg.matchAll(/<g data-legend-role="(\w+)"><line ([^>]*)\/>/g)) lroles[m[1]] = /stroke-dasharray/.test(m[2])
    for (const m of svg.matchAll(/<g data-legend-iface="(\w+)" data-col="([^"]+)"><line ([^>]*)\/>/g)) lif[m[1]] = m[2]
    const drawnRoles = new Set(recs.map(r => r.role)), drawnIf = {}
    for (const r of recs) if (r.iface) drawnIf[r.iface] ??= r.col
    for (const role of drawnRoles) {
      if (!(role in lroles)) errors.push(`${tag}: role "${role}" is drawn but has no legend entry`)
      else if (lroles[role] !== (role === 'back' || role === 'empty')) errors.push(`${tag}: legend shows role "${role}" ${lroles[role] ? 'dashed' : 'solid'} but the drawing uses ${role === 'back' || role === 'empty' ? 'dashed' : 'solid'}`)
    }
    for (const role of Object.keys(lroles)) if (role !== 'bundle' && !drawnRoles.has(role)) errors.push(`${tag}: legend lists role "${role}" which is not drawn on this sheet`)
    const drawnCols = new Set(recs.map(r => r.col))
    for (const [i, c] of Object.entries(lif)) if (!drawnCols.has(c)) errors.push(`${tag}: legend lists interface ${i} (${c}) which is not drawn on this sheet`)
    for (const [i, c] of Object.entries(lif)) { if (drawnIf[i] !== undefined && drawnIf[i] !== c) errors.push(`${tag}: legend colour of interface ${i} is ${c}, drawn ${drawnIf[i]}`) }
    for (const i of Object.keys(drawnIf)) if (!(i in lif)) errors.push(`${tag}: interface ${i} is drawn but has no legend entry`)
    for (const m of svg.matchAll(/<rect class="group-frame"([^>]*)>/g)) { if (/stroke-dasharray/.test(m[1]) || !/stroke="none"/.test(m[1])) errors.push(`${tag}: a group frame has an outline or dash (frames are tinted areas without outline so they cannot be read as signals)`) }
  })
  return errors
}

// ---------------------------------------------------------------------------------------------
// Text collisions (generic). Text extents are estimated from the font size (DejaVu-like advance widths; rotated text is rotated).
//   T1 text must not touch a box outline (instance bbox) or a panel edge (group-frame, legend-frame, row-frame): it is inside or clearly outside.
//   T2 text must not overlap another text.
//   T3 text must not touch a FIFO cell glyph.
export function textWidth(s, size, bold) {
  const NARROW = new Set("iljtfrI.,:;'|!()[]/ 1".split('')), WIDE = new Set('mwMW@'.split(''))
  let w = 0
  for (const ch of s) {
    const cp = ch.codePointAt(0)
    w += cp > 0x2e80 ? 1.0 : NARROW.has(ch) ? (ch === ' ' ? 0.32 : 0.34) : WIDE.has(ch) ? 0.9 : /[A-Z]/.test(ch) ? 0.68 : /[0-9]/.test(ch) ? 0.64 : 0.58
  }
  return w * size * (bold ? 1.08 : 1)
}
export function parseTexts(svg) {
  const out = []
  for (const m of svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)) {
    const a = attrs(m[1]), size = num(a['font-size'] || 12), str = m[2].replace(/&lt;/g, '<').replace(/&amp;/g, '&')
    const x = num(a.x), y = num(a.y), anchor = a['text-anchor'] || 'start', w = textWidth(str, size, a['font-weight'] === 'bold')
    const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x
    let pts = [[x0, y - 0.72 * size], [x0 + w, y - 0.72 * size], [x0 + w, y + 0.2 * size], [x0, y + 0.2 * size]]
    const r = /rotate\(([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\)/.exec(a.transform || '')
    if (r) { const t = num(r[1]) * Math.PI / 180, cx = num(r[2]), cy = num(r[3]); pts = pts.map(([px, py]) => [cx + (px - cx) * Math.cos(t) - (py - cy) * Math.sin(t), cy + (px - cx) * Math.sin(t) + (py - cy) * Math.cos(t)]) }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
    out.push({ str, size, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) })
  }
  return out
}
export function checkText(svg, tag) {
  if (!/<svg[^>]*data-notation="v1"/.test(svg)) return []   // opt-in, like checkNotation (bank.svg / admission.svg are not on the notation yet)
  const errs = [], T = parseTexts(svg)
  const hit = (a, b, m = 0) => a.x0 < b.x1 - m && a.x1 > b.x0 + m && a.y0 < b.y1 - m && a.y1 > b.y0 + m
  const lab = t => `"${t.str}" at (${Math.round(t.x0)},${Math.round(t.y0)})`
  const edges = [], cells = []
  for (const m of svg.matchAll(/<g data-inst="([^"]+)" data-symbol="([^"]+)" data-bbox="([^"]+)">(.*?)<\/g>/g)) {
    const [x, y, w, h] = m[3].split(',').map(Number)
    edges.push({ name: 'box ' + m[1], x, y, w, h, t: 2.4 })
    if (m[2] === 'fifo') for (const r of [...m[4].matchAll(/<rect ([^>]*)>/g)].slice(1)) { const a = attrs(r[1]); cells.push({ name: m[1], x0: num(a.x), y0: num(a.y), x1: num(a.x) + num(a.width), y1: num(a.y) + num(a.height) }) }
  }
  for (const m of svg.matchAll(/<rect class="(group-frame|legend-frame|row-frame)"([^>]*)>/g)) { const a = attrs(m[2]); edges.push({ name: m[1] + ' ' + Math.round(num(a.x)) + ',' + Math.round(num(a.y)), x: num(a.x), y: num(a.y), w: num(a.width), h: num(a.height), t: 1.2 }) }
  for (const t of T) {
    for (const e of edges) {
      const outer = { x0: e.x - e.t, y0: e.y - e.t, x1: e.x + e.w + e.t, y1: e.y + e.h + e.t }
      if (!hit(t, outer)) continue
      const inside = t.x0 >= e.x + e.t && t.x1 <= e.x + e.w - e.t && t.y0 >= e.y + e.t && t.y1 <= e.y + e.h - e.t
      if (!inside) errs.push(`${tag}: text ${lab(t)} touches the outline of ${e.name}`)
    }
    for (const c of cells) if (hit(t, { x0: c.x0 - 0.5, y0: c.y0 - 0.5, x1: c.x1 + 0.5, y1: c.y1 + 0.5 })) errs.push(`${tag}: text ${lab(t)} touches a FIFO cell of ${c.name}`)
  }
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) if (hit(T[i], T[j], 0.5)) errs.push(`${tag}: text ${lab(T[i])} overlaps text ${lab(T[j])}`)
  return errs
}
