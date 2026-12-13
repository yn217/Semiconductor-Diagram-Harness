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

export function parseSheet(svg) {
  const bundles = [], nets = [], ports = {}, ifb = [], bbox = {}
  let curB = null, curN = null, curI = null
  const re = /<(\/?)(g|text|polyline|circle)\b([^>]*?)(\/?)>([^<]*)/g
  let m
  while ((m = re.exec(svg))) {
    const [, close, tag, rest, self, txt] = m
    const a = attrs(rest)
    if (tag === 'g' && close) { if (curN) curN = null; else if (curB) curB = null; else if (curI) curI = null; continue }
    if (tag === 'g') {
      if (a['data-inst'] !== undefined && a['data-bbox']) bbox[a['data-inst']] = a['data-bbox'].split(',').map(Number)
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
  return { bundles, nets, ports, ifb, bbox }
}

export function checkSheets(irModule, svgs) {
  const errors = [], info = []
  const err = s => errors.push(s)
  const IR = {}; for (const n of irModule.nets) IR[n.id] = n
  const covered = new Set(), sinksDrawn = {}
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
  const missing = irModule.nets.filter(n => !covered.has(n.id)).map(n => n.id)
  for (const n of irModule.nets) if (covered.has(n.id)) { const lost = n.sinks.map(epKey).filter(k => !sinksDrawn[n.id]?.has(k)); if (lost.length) err(`coverage: net ${n.id} sink(s) ${lost.join(',')} drawn on none of the sheets`) }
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
  const onEdge = (inst, p) => { const b = sh.bbox[inst]; if (!b) return false; const [x, y, w, h] = b, t = 1.5; const inX = p[0] >= x - t && p[0] <= x + w + t, inY = p[1] >= y - t && p[1] <= y + h + t; return inX && inY && (Math.abs(p[0] - x) < t || Math.abs(p[0] - x - w) < t || Math.abs(p[1] - y) < t || Math.abs(p[1] - y - h) < t) }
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
