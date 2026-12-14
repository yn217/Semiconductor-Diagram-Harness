// drawing-spec -> SVG. This renderer NEVER places, routes, moves or repairs: every coordinate comes from the spec
// (pins from block rect + side + offset). A wrong geometry is drawn as given and reported by the checkers.
// What it does derive from circuit.json (never retyped by the model): net endpoints, widths, kinds, directions,
// pin directions, bundle/xbus member endpoints and directions.
import { symbolSvg, symbolIssues, COLORS, FONT, esc } from './symbols.js'
import { expandRep } from './spec.js'
import { expandPinlists, buildRibbon, makeRouter, elbow, shareTrunk, SIDE_V } from './ops.js'

export const PAGE_BUDGET = [1346, 925]
const f = (n) => Number(Number(n).toFixed(1))
const pt = (p) => p.slice(0, 2).map(f).join(',')
export const epKey = (e) => (e.instance_id || 'top') + '.' + e.port_id
const dedupe = (pts) => pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1])

const isWide = (ch) => /[\u3000-\u9fff\uff00-\uffef]/.test(ch)
export function estBox(x, y, s, fs, anchor = 'start', weight = 'normal') {
  let w = 0; for (const ch of String(s)) w += (isWide(ch) ? 1 : 0.6) * fs
  if (weight === 'bold') w *= 1.08
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x
  return { x0, x1: x0 + w, y0: y - 0.8 * fs, y1: y + 0.25 * fs }
}
export function irIndex(mod) {
  const nets = Object.fromEntries(mod.nets.map((n) => [n.id, n]))
  const insts = Object.fromEntries(mod.instances.map((i) => [i.id, i]))
  const port = (key) => {
    const i = key.indexOf('.'), inst = key.slice(0, i), p = key.slice(i + 1)
    const list = inst === 'top' ? mod.ports : insts[inst]?.ports
    return list?.find((q) => q.id === p) ?? null
  }
  return { nets, insts, port, mod }
}
const cap = (a, n = 40) => (a.length > n ? a.slice(0, n).concat(['... ' + (a.length - n) + ' more']) : a)

export function renderSheet(sheet, spec, IR, ctxIn = {}) {
  const issues = []
  const issue = (kind, ids, msg, extra = {}) => issues.push({ kind, ids, msg, sheet: sheet.id, ...extra })
  const [W, H] = sheet.size ?? [1600, 1000]
  const styles = spec.styles ?? {}
  const under = [], body = [], wiresSvg = [], markers = new Set(), tboxes = [], warnings = [], blockTitles = new Set()
  const blocks = {}, pins = {}, wires = {}
  const text = (x, y, s, o = {}) => {
    const { size = 13, anchor = 'middle', weight = 'normal', fill = COLORS.text, rot = 0, cls = '' } = o
    if (!rot) tboxes.push({ ...estBox(x, y, s, Math.max(12, size), anchor, weight), name: s, cls })
    const tr = rot ? ` transform="rotate(${rot} ${f(x)} ${f(y)})"` : ''
    return `<text x="${f(x)}" y="${f(y)}" font-size="${Math.max(12, size)}" text-anchor="${anchor}" font-weight="${weight}" fill="${fill}"${tr}${cls ? ` class="${cls}"` : ''}>${esc(s)}</text>`
  }
  const arrowHead = (tip, prev, size, col, cls, data = '') => {
    const k = cls === 'arrow' ? 0.45 : 0.42
    // scripts/check-direct-svg.mjs: arrowhead length and width >= 2.5 mm on the 277 x 190 mm target page (sheet fitted uniformly)
    const need = 2.5 / Math.min(277 / W, 190 / H) * 1.03, L = Math.max(size, need / (2 * k)), Wd = L * k
    const dx = Math.sign(tip[0] - prev[0]), dy = Math.sign(tip[1] - prev[1])
    const b1 = [tip[0] - dx * L - dy * Wd, tip[1] - dy * L + dx * Wd], b2 = [tip[0] - dx * L + dy * Wd, tip[1] - dy * L - dx * Wd]
    return `<polygon class="${cls}" ${data || `data-tip="${pt(tip)}"`} points="${pt(tip)} ${pt(b1)} ${pt(b2)}" fill="${col}"/>`
  }

  // ---- title, sheet reference
  if (sheet.title) body.push(text(...(sheet.title_at ?? [W / 2, 38]).slice(0, 2), sheet.title, { size: 22, weight: 'bold', anchor: sheet.title_at?.[2] ?? 'middle' }))
  if (sheet.sheetref) body.push(text(...(sheet.sheetref_at ?? [W / 2, H - 14]).slice(0, 2), sheet.sheetref, { size: 13, fill: '#444', cls: 'sheetref', anchor: sheet.sheetref_at?.[2] ?? 'middle' }))

  // ---- groups (frames). class="group" so label-straddle checks see them.
  for (const g of expandRep(sheet.groups)) {
    const [x, y, w, h] = g.rect, col = g.color ?? '#6b7686'
    const lp = g.label_at ?? (g.label_pos === 'bl' ? [x + 10, y + h - 8, 'start'] : g.label_pos === 'br' ? [x + w - 10, y + h - 8, 'end'] : [x + 10, y + 20, 'start'])
    under.push(`<g data-group="${esc(g.id)}" data-members="${esc((g.members ?? []).join(','))}"><rect class="group" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="10" fill="none" stroke="${COLORS.grp}" stroke-width="1.4" stroke-dasharray="7 5"/>${g.label ? text(lp[0], lp[1], g.label, { size: g.size ?? 15, weight: 'bold', fill: col, anchor: lp[2] ?? 'start' }) : ''}</g>`)
  }

  // ---- blocks
  for (const b of expandRep(sheet.blocks)) {
    const inst = b.inst ?? b.id
    if (blocks[b.id]) issue('id', [b.id], `block id ${b.id} defined twice`, { fix: 'blocks' })
    if (inst !== 'top' && !IR.insts[inst]) issue('id', [b.id], `block ${b.id}: instance "${inst}" does not exist in the circuit`, { accepted: cap(Object.keys(IR.insts)), fix: 'blocks' })
    const symbol = b.symbol ?? 'module'
    blocks[b.id] = { ...b, inst, symbol, rect: b.rect }
    issues.push(...symbolIssues({ id: b.id, symbol, rect: b.rect }).map((i) => ({ ...i, sheet: sheet.id })))
    const [x, y, w, h] = b.rect
    body.push(symbolSvg({ symbol, x, y, w, h, fill: b.fill ?? (symbol === 'module' ? COLORS.bank : COLORS.fill), dataInst: inst }))
    const lines = b.text ?? [], lh = 17
    for (const l of lines) blockTitles.add(l)
    if (lines.length) {
      const at = b.text_at ?? [x + w / 2, y + h / 2, 'middle']
      const top = at[1] - ((lines.length - 1) * lh) / 2 + 5
      lines.forEach((s, i) => body.push(text(at[0], top + i * lh, s, { size: i === 0 ? (b.size ?? 15) : 13, weight: i === 0 ? 'bold' : 'normal', fill: i === 0 ? '#111' : '#444', anchor: at[2] ?? 'middle' })))
    }
  }

  // ---- pins: position = block rect + side + offset (or absolute "at"). Port circles are invisible.
  const pinPos = (p) => {
    if (p.at) { const sd = p.side ?? 'L'; return { x: p.at[0], y: p.at[1], side: sd, boundary: true, nw: SIDE_V[sd].map((v) => -v + 0) } }
    const b = blocks[p.block ?? p.id.slice(0, p.id.indexOf('.'))]
    if (!b) return null
    const [x, y, w, h] = b.rect, o = p.offset ?? 0
    const at = { L: [x, y + o], R: [x + w, y + o], T: [x + o, y], B: [x + o, y + h] }[p.side]
    return at ? { x: at[0], y: at[1], side: p.side, nw: SIDE_V[p.side] } : null
  }
  const explicit = expandRep(sheet.pins), known = new Map(), reports = []
  for (const p of explicit) { const q = pinPos(p); if (q) known.set(p.id, q) }
  const listed = new Set(explicit.map((p) => p.id))
  const generated = expandPinlists(expandRep(sheet.pinlists), { blocks, IR, posOf: (k) => known.get(k), issue, listed, onPin: (it) => { const q = pinPos(it); if (q) known.set(it.id, q) } })
  const usedLists = new Set(expandRep(sheet.pinlists).flatMap((l) => l.blocks ?? [l.block]).filter(Boolean))
  for (const b of usedLists) {
    const inst = blocks[b]?.inst; if (!inst || !IR.insts[inst]) continue
    const miss = IR.insts[inst].ports.map((q) => inst + '.' + q.id).filter((k) => !known.has(k) && IR.mod.nets.some((n) => [n.source, ...n.sinks].some((e) => epKey(e) === k)))
    if (miss.length) reports.push({ kind: 'unlisted_ports', block: b, ports: miss })
  }
  for (const p of [...explicit, ...generated]) {
    const key = p.id
    const info = IR.port(key)
    if (!info) issue('id', [key], `pin ${key}: no such port in the circuit`, { accepted: cap(acceptedPorts(IR, key)), fix: 'pins' })
    if (!p.at && !blocks[p.block ?? key.slice(0, key.indexOf('.'))]) { issue('id', [key], `pin ${key}: no block "${p.block ?? key.slice(0, key.indexOf('.'))}" on this sheet (blocks: ${cap(Object.keys(blocks), 20).join(', ')}); give "block" or an absolute "at"`, { fix: 'pins' }); continue }
    if (!['L', 'R', 'T', 'B'].includes(p.side ?? (p.at ? 'L' : undefined))) { issue('id', [key], `pin ${key}: side must be L, R, T or B`, { fix: 'pins' }); continue }
    const pos = pinPos(p)
    if (!pos) continue
    if (pins[key]) issue('id', [key], `pin ${key} defined twice on sheet ${sheet.id}`, { fix: 'pins' })
    pins[key] = pos
    const dir = info?.direction ?? 'in'
    body.push(`<circle class="port" data-port="${esc(key)}" data-dir="${dir}" cx="${f(pos.x)}" cy="${f(pos.y)}" r="3" fill="none" stroke="none"/>`)
    if (p.label === false) continue
    const lab = p.label ?? key.slice(key.indexOf('.') + 1), size = p.size ?? 12, inside = p.inside !== false
    if (p.label_at) { body.push(text(p.label_at[0], p.label_at[1], lab, { size, anchor: p.label_at[2] ?? 'start', fill: '#333', cls: 'plab' })); continue }
    if (p.at && !p.outside) { body.push(text(pos.x + 12, pos.y + 4, lab, { size: 13, weight: 'bold', anchor: 'start', cls: 'plab' })); continue }
    if (p.at) { // boundary name: outside the line end (opposite to where the wire lies)
      const o = -1, nw = pos.nw, sz = p.size ?? 13
      const tx = nw[0] ? pos.x + o * nw[0] * 8 : pos.x, ty = nw[1] ? pos.y + o * nw[1] * (nw[1] > 0 ? 8 : 14) + (nw[1] > 0 ? 0 : 0) : pos.y + 4
      body.push(text(tx, ty, lab, { size: sz, weight: 'bold', anchor: nw[0] > 0 ? 'end' : nw[0] < 0 ? 'start' : 'middle', cls: 'plab' })); continue
    }
    const s = pos.side
    if (s === 'L') body.push(text(pos.x + (inside ? 7 : -7), pos.y + 4, lab, { size, anchor: inside ? 'start' : 'end', fill: '#333', cls: 'plab' }))
    else if (s === 'R') body.push(text(pos.x + (inside ? -7 : 7), pos.y + 4, lab, { size, anchor: inside ? 'end' : 'start', fill: '#333', cls: 'plab' }))
    else if (s === 'T') body.push(text(pos.x, pos.y + (inside ? 17 : -9), lab, { size, fill: '#333', cls: 'plab' }))
    else body.push(text(pos.x, pos.y + (inside ? -9 : 18), lab, { size, fill: '#333', cls: 'plab' }))
  }

  // ---- wire specs: from bundles (auto straight wires) then explicit wires (override, inherit bundle style)
  const wireSpecs = new Map()
  const bundleXml = []
  for (const B of expandRep(sheet.bundles)) renderBundle(B)
  const ribbonLabels = []
  for (const R0 of expandRep(sheet.ribbons)) {
    const list = R0.pairs ? R0.pairs.map((p) => ({ ...R0, ...p, pairs: undefined, id: R0.id + '.' + p.a + '-' + p.b })) : [R0]
    for (const R of list) {
      const rb = buildRibbon(R, { IR, pins, blocks, issue, partial: (id) => reports.push({ kind: 'ribbon_partial', ribbon: id, note: 'not declared as data-ifbundle: the checker needs every net between the two blocks as a member' }) })
      if (!rb) continue
      const col = R.color ?? COLORS.data
      for (const m of rb.members) wireSpecs.set(m.net.id, { net: m.net.id, dash: m.dir === 'b2a', ...(R.color ? { color: R.color } : {}), _pts: m.dir === 'b2a' ? m.pts.slice().reverse() : m.pts })
      if (rb.complete) {
        const ln = (cls, w, dash, op) => `<polyline class="${cls}" points="${rb.C.map(pt).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-opacity="${op}" stroke-linejoin="round"/>`
        const hasF = rb.bits.a2b > 0, hasR = rb.bits.b2a > 0
        under.push(`<g class="ifbundle" data-ifbundle="${esc(R.id)}" data-end-a-inst="${esc(rb.A)}" data-end-b-inst="${esc(rb.B)}" data-bits-a2b="${rb.bits.a2b}" data-bits-b2a="${rb.bits.b2a}" data-pin-a="${pt(rb.S)}" data-pin-b="${pt(rb.E)}">` + rb.members.map((m) => `<g data-if-member="${esc(m.net.id)}" data-net-id="${esc(m.net.id)}" data-from="${esc(epKey(m.net.source))}" data-to="${esc(m.net.sinks.map(epKey).sort().join(','))}" data-width="${m.net.payload_width_bits}" data-dir="${m.dir}"/>`).join('') + (hasF ? ln('ifline', rb.span, '', 0.1) : '') + (hasR ? ln(hasF ? 'ifline ifline-rev' : 'ifline ifline-rev', hasF ? 1.2 : rb.span, hasF ? '9 5' : '', hasF ? 0.5 : 0.1) : '') + '</g>')
      }
      if (R.label !== false) ribbonLabels.push({ R, rb, text: typeof R.label === 'string' ? R.label : `${R.a}-${R.b}: ${rb.members.length} nets, ${rb.bits.a2b} bit ${'\u2192'}, ${rb.bits.b2a} bit ${'\u2190'}`, col })
    }
  }
  for (const w of expandRep(sheet.wires)) {
    const prev = wireSpecs.get(w.net)
    wireSpecs.set(w.net, { ...(prev ?? {}), ...w })
  }
  const router = makeRouter({ boxes: Object.values(blocks).map((b) => ({ id: b.id, inst: b.inst, x: b.rect[0], y: b.rect[1], w: b.rect[2], h: b.rect[3] })), pinPositions: () => Object.entries(pins).map(([k, p]) => ({ x: p.x, y: p.y, nets: pinNets[k] ?? [] })) })
  const pinNets = {}
  for (const n of IR.mod.nets) for (const e of [n.source, ...n.sinks]) (pinNets[epKey(e)] ??= []).push(n.id)
  const pendingLabels = [], autoWires = [], autoTrack = new Map(), autoStats = {}
  for (const [net, w] of wireSpecs) {
    const r = IR.nets[net], sp = r && pins[epKey(r.source)]
    const mis = !w._pts && w.route !== 'straight' && sheet.route !== 'straight' && !w.via && !w.routes && sp && (w.sinks ?? r.sinks.map(epKey)).some((k) => pins[k] && Math.abs(pins[k].x - sp.x) > 0.5 && Math.abs(pins[k].y - sp.y) > 0.5)
    if (mis) autoWires.push([net, w]); else drawWire(net, w)
  }
  for (const [net, w] of autoWires) drawWire(net, w, true)

  function renderBundle(B) {
    const [lo, hi] = B.index ?? [0, 0], names = []
    const memberDecl = [], headers = [], bandPins = {}
    const col = B.color ?? (B.style && styles[B.style]?.color) ?? COLORS.data
    const A = B.end_a ?? '', Bb = B.end_b ?? ''
    const members = expandRep(B.members)
    const used = []
    for (const m of members) if (!names.includes(m.name)) names.push(m.name)
    let hy = B.header_at?.[1] ?? 0
    for (const mn of names) {
      const ms = members.filter((m) => m.name === mn)
      let w0 = null, dirAny = null
      for (let k = lo; k <= hi; k++) {
        const tpl = ms[0].net, id = tpl.replace(/\{k([+-]\d+)?\}/g, (_, d) => String(k + (d ? Number(d) : 0)))
        const r = IR.nets[id]
        if (!r) { issue('id', [id], `bundle ${B.id}: net "${id}" does not exist in the circuit`, { accepted: cap(Object.keys(IR.nets).filter((n) => n.slice(0, 2) === id.slice(0, 2))), fix: 'bundles' }); continue }
        const eA = A.replace(/\{k\}/g, k), si = r.source.instance_id || 'top'
        const dir = si === eA ? 'a2b' : 'b2a'
        dirAny ??= dir; w0 ??= r.payload_width_bits
        memberDecl.push(`<g data-member="${esc(mn)}" data-index="${k}" data-net-id="${esc(id)}" data-from="${esc(epKey(r.source))}" data-to="${esc(r.sinks.map(epKey).join(','))}" data-width="${r.payload_width_bits}" data-dir="${dir}"/>`)
        const off = B.label_off ?? [14, 28, -5]
        const aEp = [r.source, ...r.sinks].find((e) => (e.instance_id || 'top') === eA), srcPin = aEp && pins[epKey(aEp)]
        const lab = srcPin ? [srcPin.x + (dir === 'a2b' ? off[0] : off[1]), srcPin.y + off[2], 'start'] : null
        // auto wire: straight, style from the bundle; b2a dashed so opposite directions differ visibly
        wireSpecs.set(id, { net: id, color: ms[0].color ?? col, dash: dir === 'b2a', ...(lab && ms[0].label_at !== false ? { label_at: lab } : {}), ...(ms[0].via ? { via: ms[0].via } : {}) })
        const eB = Bb.replace(/\{k\}/g, k)
        for (const e of [epKey(r.source), ...r.sinks.map(epKey)]) { const p = pins[e]; if (p) (bandPins[k] ??= []).push(p) }
        used.push(k)
      }
      if (w0 !== null) {
        const cnt = hi - lo + 1, unit = w0 > 1 ? ' bits' : ' bit'
        const desc = ms[0].desc ?? (dirAny === 'a2b' ? `${A.replace(/\{k\}/g, '[k]')} to ${Bb}` : `${Bb} to ${A.replace(/\{k\}/g, '[k]')}`)
        if (B.header_at) { headers.push(`<text class="bundle-width" data-member="${esc(mn)}" x="${f(B.header_at[0])}" y="${f(hy)}" font-size="13" fill="#222" text-anchor="start">${esc(`${mn}[k]: ${cnt} x ${w0}${unit}, ${desc}`)}</text>`); hy += 18 }
        else headers.push(`<text class="bundle-width" data-member="${esc(mn)}" x="-1000" y="-1000" font-size="12" fill="#fff">${esc(`${mn}[k]: ${cnt} x ${w0}${unit}`)}</text>`)
      }
    }
    let bands = ''
    if (B.band) for (const [k, ps] of Object.entries(bandPins)) {
      const y0 = Math.min(...ps.map((p) => p.y)) - (B.band.pad ?? 20), y1 = Math.max(...ps.map((p) => p.y)) + (B.band.pad ?? 20)
      const x0 = Math.min(...ps.map((p) => p.x)), x1 = Math.max(...ps.map((p) => p.x))
      bands += `<rect class="band" data-index="${k}" x="${f(x0)}" y="${f(y0)}" width="${f(x1 - x0)}" height="${f(y1 - y0)}" fill="${col}" fill-opacity="0.07"/>${text(x0 + 8, y0 - 4, `${B.id}[${k}]`, { size: 12, fill: col, anchor: 'start' })}`
    }
    under.push(`<g class="bundle" data-bundle="${esc(B.id)}" data-index-from="${lo}" data-index-to="${hi}" data-end-a="${esc(A)}" data-end-b="${esc(Bb)}" data-members="${esc(names.join(','))}">${headers.join('')}${bands}${memberDecl.join('')}</g>`)
  }

  function drawWire(net, w, auto = false) {
    const r = IR.nets[net]
    if (!r) { issue('id', [net], `wire: net "${net}" does not exist in the circuit`, { accepted: cap(Object.keys(IR.nets)), fix: 'wire' }); return }
    const src = epKey(r.source), s = pins[src]
    const sinkAll = r.sinks.map(epKey), sinkKeys = w.sinks ? w.sinks : sinkAll
    for (const k of sinkKeys) if (!sinkAll.includes(k)) { issue('id', [net, k], `wire ${net}: "${k}" is not a sink of this net (sinks: ${sinkAll.join(', ')})`, { accepted: sinkAll, fix: 'wire' }); }
    const sinks = sinkKeys.filter((k) => sinkAll.includes(k))
    if (!s) { issue('pin', [net, src], `wire ${net}: source pin ${src} is not defined on sheet ${sheet.id}; add it to pins (block + side + offset)`, { fix: 'pins' }); return }
    const st = w.style ? styles[w.style] ?? {} : {}
    const ctl = r.kind === 'control', width = r.payload_width_bits
    const col = w.color ?? st.color ?? (ctl ? COLORS.ctl : COLORS.data)
    const dash = w.dash ?? st.dash
    const sw = st.width ?? (ctl ? 1.3 : width > 64 ? 2.8 : 2.2)
    const mid = 'm' + col.slice(1) + (ctl ? 'c' : 'd'); markers.add(mid + '|' + col + '|' + (ctl ? 7 : 9))
    let g = `<g data-net="${esc(net)}"${auto ? ' data-route="auto"' : ''} data-from="${esc(src)}" data-to="${esc(sinks.join(','))}" data-width="${width}"${w.path || w.color || st.color ? ` data-path="${esc(w.path ?? 'colour-' + col)}"` : ''}${w.sinks && w.sinks.length < sinkAll.length ? ' data-partial="1"' : ''} data-kind="${ctl ? 'control' : 'data'}">`
    const paths = [], okSinks = []
    for (const k of sinks) {
      const t = pins[k]
      if (!t) { issue('pin', [net, k], `wire ${net}: sink pin ${k} is not defined on sheet ${sheet.id}; add it to pins, or draw this sink on another sheet (wire "sinks" subset)`, { fix: 'pins' }); continue }
      let pts
      if (auto) {
        const own = [r.source, ...r.sinks].map((e) => e.instance_id).filter(Boolean)
        const e = elbow([s.x, s.y], s.nw, [t.x, t.y], t.nw, { router, net, own, fixed: autoTrack.get(net) })
        if (e.fail) { issue('wire', [net, k], `wire ${net} -> ${k}: no clean simple path (${e.fail}); give via waypoints or move the pins`, { fix: 'wire' }); pts = [[s.x, s.y], [t.x, t.y]] }
        else { pts = e.pts; if (e.v != null && !autoTrack.has(net)) autoTrack.set(net, e.v); autoStats[e.kind] = (autoStats[e.kind] ?? 0) + 1 }
      } else if (w._pts && sinks.length === 1) pts = w._pts
      else pts = dedupe([[s.x, s.y], ...(w.via ?? []), ...((w.routes ?? {})[k] ?? []), [t.x, t.y]])
      router.add(net, pts)
      paths.push(pts); wires[net + '>' + k] = pts
      okSinks.push(k)
    }
    if (auto && paths.length > 1) { shareTrunk(paths); for (const [i, k] of sinks.entries()) if (wires[net + '>' + k] && paths[i]) wires[net + '>' + k] = paths[i] }
    paths.forEach((pts, ii) => { const k = okSinks[ii]
      g += `<polyline class="wire" data-to="${esc(k)}" points="${pts.map(pt).join(' ')}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${typeof dash === 'string' ? dash : '9 5'}"` : ''}/>`
      if (pts.length >= 2) g += arrowHead(pts.at(-1), pts.at(-2), ctl ? 8 : 10, col, 'arrow')
    })
    for (let i = 1; i < paths.length; i++) for (let j = 0; j < i; j++) { // branch junctions of one net
      const a = paths[i], b = paths[j]; let n = 0
      while (n < a.length && n < b.length && a[n][0] === b[n][0] && a[n][1] === b[n][1]) n++
      if (n >= 1) { const q = a[n - 1]; if (!(q[0] === s.x && q[1] === s.y)) { const key = q.join(','); if (!g.includes(`cx="${f(q[0])}" cy="${f(q[1])}"`)) g += `<circle class="junction" data-net="${esc(net)}" cx="${f(q[0])}" cy="${f(q[1])}" r="3.4" fill="${col}"/>`; void key } }
    }
    if (paths[0] && paths[0].length >= 2) {
      const lp = w.label_at ?? null, ph = '@@WL' + pendingLabels.length + '@@'
      if (!lp) pendingLabels.push({ net, ph, paths: paths.slice(), width, col, ctl, own: new Set([net]) })
      g += lp ? `<text class="wlabel" x="${f(lp[0])}" y="${f(lp[1])}" font-size="12" fill="${col}" text-anchor="${lp[2] || 'middle'}" paint-order="stroke" stroke="#fff" stroke-width="3">${width}</text>` : ph
    }
    wiresSvg.push(g + '</g>')
  }

  // ---- xbus: trunk with indexed taps (flow direction, arrowheads, payload stronger than companion)
  for (const X of expandRep(sheet.xbuses)) {
    const indexed = !!X.index, [lo, hi] = X.index ?? [0, 0]
    let g = `<g class="xbus" data-xbus="${esc(X.id)}" data-end-a="${esc(X.end_a)}" data-end-b="${esc(X.end_b)}"${indexed ? ` data-index-from="${lo}" data-index-to="${hi}"` : ''}>`
    for (const L of X.lines ?? []) {
      const role = L.role ?? 'payload', pay = role === 'payload'
      const col = L.color ?? X.color ?? COLORS.data
      const stl = pay ? { sw: L.wide === false ? 1.8 : 3.4, as: L.wide === false ? 8 : 11, dash: '' } : { sw: 1.5, as: 7, dash: '7 4' }
      const members = expandRep(L.members), names = [...new Set(members.map((m) => m.name))]
      const idx = indexed ? Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i)) : ['-']
      let dir = L.dir
      const decl = [], pinsByEnd = { a: [], b: [] }
      const endOf = (tpl, i) => tpl.replace(/\{k\}/g, i)
      for (const mn of names) {
        const ms = members.filter((m) => m.name === mn)
        for (const i of idx) {
          const id = ms[0].net.replace(/\{k([+-]\d+)?\}/g, (_, d) => String((indexed ? Number(i) : 0) + (d ? Number(d) : 0)))
          const r = IR.nets[id]
          if (!r) { issue('id', [id], `xbus ${X.id}: net "${id}" does not exist in the circuit`, { accepted: cap(Object.keys(IR.nets).filter((n) => n.slice(0, 2) === id.slice(0, 2))), fix: 'xbus' }); continue }
          const si = r.source.instance_id || 'top', eA = endOf(X.end_a, i)
          const d = si === eA ? 'a2b' : 'b2a'
          dir ??= d
          decl.push(`<g data-xmember="${esc(mn)}" data-index="${i}" data-net-id="${esc(id)}" data-from="${esc(epKey(r.source))}" data-to="${esc(r.sinks.map(epKey).join(','))}" data-width="${r.payload_width_bits}" data-dir="${dir}"/>`)
        }
      }
      // pins of a tap (IR endpoints of that index) are derived from the first index's members
      const tapPins = (i, end) => names.map((mn) => {
        const ms = members.filter((m) => m.name === mn)[0]
        const id = ms.net.replace(/\{k([+-]\d+)?\}/g, (_, d) => String((indexed ? Number(i) : 0) + (d ? Number(d) : 0)))
        const r = IR.nets[id]; if (!r) return null
        const srcSide = (dir === 'a2b') === (end === 'a')
        return srcSide ? epKey(r.source) : epKey(r.sinks[0])
      }).filter(Boolean)
      let lg = `<g class="xline" data-role="${role}" data-dir="${dir}" data-members="${esc(names.join(','))}"`
      if (!indexed) lg += ` data-pins-a="${esc(tapPins('-', 'a').join(','))}" data-pins-b="${esc(tapPins('-', 'b').join(','))}"`
      lg += '>' + decl.join('')
      const T = L.trunk ?? []
      if (T.length >= 2) lg += `<polyline class="trunk" points="${T.map(pt).join(' ')}" fill="none" stroke="${col}" stroke-width="${stl.sw}"${stl.dash ? ` stroke-dasharray="${stl.dash}"` : ''} stroke-linejoin="round"/>` + arrowHead(T.at(-1), T.at(-2), stl.as, col, 'arrowhead', `data-tip="${pt(T.at(-1))}" data-size="${stl.as}"`)
      else issue('geometry', [X.id], `xbus ${X.id} ${role}: trunk needs at least 2 points (flow order, source side first)`, { fix: 'xbus' })
      for (const tp of indexed ? expandRep(L.taps) : []) {
        const i = String(tp.index), end = tp.end, tpins = tapPins(i, end)
        const pp = pins[tpins[0]]
        if (!pp) { issue('pin', [X.id, tpins[0] ?? '?'], `xbus ${X.id} tap ${end}[${i}]: pin ${tpins[0]} is not defined on sheet ${sheet.id}`, { fix: 'pins' }); continue }
        const pinFirst = (dir === 'a2b') === (end === 'a')
        const mid = [...(tp.via ?? [])]
        const stub = pinFirst ? dedupe([[pp.x, pp.y], ...mid, tp.join]) : dedupe([tp.join, ...mid.reverse(), [pp.x, pp.y]])
        lg += `<g class="tap" data-end="${end}" data-index="${i}" data-pins="${esc(tpins.join(','))}" data-pin="${pt([pp.x, pp.y])}"><polyline class="stub" points="${stub.map(pt).join(' ')}" fill="none" stroke="${col}" stroke-width="${stl.sw}"${stl.dash ? ` stroke-dasharray="${stl.dash}"` : ''} stroke-linejoin="round"/>${stub.length >= 2 ? arrowHead(stub.at(-1), stub.at(-2), stl.as, col, 'arrowhead', `data-tip="${pt(stub.at(-1))}" data-size="${stl.as}"`) : ''}<text class="tap-label" x="${f((tp.label_at ?? [tp.join[0] + 4, tp.join[1] - 5])[0])}" y="${f((tp.label_at ?? [tp.join[0] + 4, tp.join[1] - 5])[1])}" font-size="12" fill="${col}" text-anchor="${(tp.label_at ?? [])[2] ?? 'start'}">[${i}]</text></g>`
      }
      names.forEach((mn, i) => {
        const ms = members.filter((m) => m.name === mn)[0], id0 = ms.net.replace(/\{k([+-]\d+)?\}/g, (_, d) => String((indexed ? lo : 0) + (d ? Number(d) : 0)))
        const w = IR.nets[id0]?.payload_width_bits
        const la = L.label_at ?? (T[0] ? [T[0][0], T[0][1] - 8, 'start'] : [0, 0, 'start'])
        lg += `<text class="xlabel" data-member="${esc(mn)}" x="${f(la[0])}" y="${f(la[1] + 13 * i)}" font-size="12" fill="${col}" text-anchor="${la[2] ?? 'start'}">${esc((ms.label ?? mn) + ' ' + w + (ms.unit ?? ''))}</text>`
      })
      g += lg + '</g>'
    }
    wiresSvg.push(g + '</g>')
  }

  // ---- stubs: sheet references at a pin (not a wire; the net itself is drawn on another sheet)
  for (const s of expandRep(sheet.stubs)) {
    const p = pins[s.pin]; if (!p) { issue('pin', [s.pin], `stub: pin ${s.pin} is not defined on sheet ${sheet.id}`, { fix: 'pins' }); continue }
    const d = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }[p.side], len = s.len ?? 30, e = [p.x + d[0] * len, p.y + d[1] * len]
    body.push(`<polyline class="sheet-stub" points="${pt([p.x, p.y])} ${pt(e)}" fill="none" stroke="#888" stroke-width="1.5" stroke-dasharray="3 3"/>`)
    if (s.text) body.push(text(s.text_at?.[0] ?? e[0] + d[0] * 4, s.text_at?.[1] ?? e[1] + 4 + d[1] * 10, s.text, { size: 12, fill: '#555', anchor: s.text_at?.[2] ?? (d[0] > 0 ? 'start' : d[0] < 0 ? 'end' : 'middle') }))
  }
  // ---- labels, notes, legend, omitted
  for (const l of expandRep(sheet.labels)) body.push(text(l.at[0], l.at[1], l.text, { size: l.size ?? 13, anchor: l.at[2] ?? 'middle', weight: l.bold ? 'bold' : 'normal', fill: l.color ?? COLORS.text, rot: l.rot ?? 0 }))
  for (const n of expandRep(sheet.notes)) (n.lines ?? []).forEach((s, i) => body.push(text(n.at[0], n.at[1] + (n.lh ?? 20) * i, s, { size: n.size ?? 13, anchor: 'start', fill: '#333', weight: i === 0 && n.title ? 'bold' : 'normal' })))
  if (sheet.legend) {
    const [lx, ly] = sheet.legend.at
    const items = sheet.legend.items ?? [{ color: COLORS.data, text: 'data bus (thick: wider than 64 bit)', sw: 2.4 }, { color: COLORS.ctl, text: 'control, 1 to 8 bit', sw: 1.3 }, { color: COLORS.data, text: 'dashed: flows from the shared block to the bank side', sw: 2.2, dash: true }]
    if (sheet.legend.title ?? true) body.push(text(lx, ly, sheet.legend.title ?? 'Legend', { size: 13, weight: 'bold', anchor: 'start' }))
    items.forEach((it, i) => { const y = ly + 20 + i * 20; body.push(`<polyline points="${lx},${y - 4} ${lx + 36},${y - 4}" stroke="${it.color}" stroke-width="${it.sw ?? 2}" fill="none"${it.dash ? ' stroke-dasharray="9 5"' : ''}/>` + text(lx + 46, y, it.text, { size: 13, anchor: 'start', fill: '#333' })) })
  }
  for (const o of expandRep(sheet.omitted)) body.push(`<g class="omitted" data-items="${esc((o.items ?? []).join(','))}" data-reason="${esc(o.reason ?? '')}"/>`)

  // ---- width labels: sit ON their own wire (white halo), at a spot clear of every other wire, text and frame
  const frames = Object.values(blocks).map((b) => ({ x0: b.rect[0], y0: b.rect[1], x1: b.rect[0] + b.rect[2], y1: b.rect[1] + b.rect[3] }))
  const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
  const shr = (b, d) => ({ x0: b.x0 + d, x1: b.x1 - d, y0: b.y0 + d, y1: b.y1 - d })
  const segDist = (bx, sg) => { const q = { x0: Math.min(sg.a[0], sg.b[0]) - 0.5, x1: Math.max(sg.a[0], sg.b[0]) + 0.5, y0: Math.min(sg.a[1], sg.b[1]) - 0.5, y1: Math.max(sg.a[1], sg.b[1]) + 0.5 }; return Math.hypot(Math.max(q.x0 - bx.x1, 0, bx.x0 - q.x1), Math.max(q.y0 - bx.y1, 0, bx.y0 - q.y1)) }
  const clearAt = (bx) => !frames.some((fr) => hit(bx, fr)) && !tboxes.some((t) => hit(shr(bx, 1), shr(t, 1))) && !router.segs.some((sg) => segDist(bx, sg) < 2.5)
  for (const L of ribbonLabels) {
    const { rb, text: tx, R } = L, cands = []
    if (R.label_at) cands.push(R.label_at)
    for (let i = 0; i + 1 < rb.C.length; i++) {
      const a = rb.C[i], b = rb.C[i + 1], h = Math.abs(a[1] - b[1]) < 0.5, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, o = rb.span / 2 + 10
      if (h) for (const sg of [-1, 1]) { const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]); cands.push([lo + 16, my + sg * o + (sg > 0 ? 8 : 0), 'start'], [hi - 16, my + sg * o + (sg > 0 ? 8 : 0), 'end']) }
      for (const sg of [-1, 1]) cands.push(h ? [mx, my + sg * o + (sg > 0 ? 8 : 0), 'middle'] : [mx + sg * (o + 2), my + 4, sg > 0 ? 'start' : 'end'])
    }
    let pick = cands.find((c) => clearAt(estBox(c[0], c[1], tx, 13, c[2] ?? 'start', 'bold')))
    if (!pick) { pick = cands[0]; reports.push({ kind: 'label_unplaced', ribbon: R.id }) }
    body.push(text(pick[0], pick[1], tx, { size: 13, weight: 'bold', fill: L.col, anchor: pick[2] ?? 'start' }))
  }
  let wsvg = wiresSvg.join('')
  for (const L of pendingLabels) {
    const cands = []
    for (const pts of L.paths.slice(0, 1)) for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), h = Math.abs(a[1] - b[1]) < 0.5
      for (const t of [0.5, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85]) if (len >= 30) cands.push({ len: len * (h ? 1 : 0.5), x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, rank: t })
    }
    cands.sort((p, q) => q.len - p.len || Math.abs(p.rank - 0.5) - Math.abs(q.rank - 0.5))
    let pick = null
    for (const c of cands) {
      const bx = estBox(c.x, c.y + 3.3, String(L.width), 12, 'middle')
      if (frames.some((fr) => hit(bx, fr))) continue
      if (tboxes.some((t) => hit(shr(bx, 1), shr(t, 1)))) continue
      if (router.segs.some((sg) => sg.net !== L.net && segDist(bx, sg) < 6.5)) continue
      pick = [c.x, c.y + 3.3]; break
    }
    if (!pick) { const lp = labelPoint(L.paths[0]); pick = [lp[0], lp[1]]; reports.push({ kind: 'label_unplaced', net: L.net }) }
    const bx = estBox(pick[0], pick[1], String(L.width), 12, 'middle'); tboxes.push({ ...bx, name: String(L.width), cls: 'wlabel' })
    wsvg = wsvg.replace(L.ph, `<text class="wlabel" x="${f(pick[0])}" y="${f(pick[1])}" font-size="12" fill="${L.col}" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="3">${L.width}</text>`)
  }
  // ---- page: content clipped by the sheet, text below the readable size, page budget (A4 landscape, text >= 7 pt)
  const clipped = tboxes.filter((t) => t.x0 < 0 || t.y0 < 0 || t.x1 > W || t.y1 > H)
  for (const t of clipped.slice(0, 6)) warnings.push({ kind: 'page', msg: `text "${String(t.name).slice(0, 24)}" is clipped by the sheet (${Math.round(t.x0)}..${Math.round(t.x1)}, ${Math.round(t.y0)}..${Math.round(t.y1)} of ${W}x${H}); move it or its pin inward`, level: 'pins' })
  const clipSeg = router.segs.filter((sg) => [sg.a, sg.b].some((p) => p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H))
  if (clipSeg.length) warnings.push({ kind: 'page', msg: `${clipSeg.length} wire segment(s) leave the sheet (e.g. ${clipSeg[0].net})`, level: 'wire' })
  for (const b of Object.values(blocks)) if (b.rect[0] < 0 || b.rect[1] < 0 || b.rect[0] + b.rect[2] > W || b.rect[1] + b.rect[3] > H) warnings.push({ kind: 'page', msg: `block ${b.id} leaves the sheet`, level: 'blocks' })
  if (W > PAGE_BUDGET[0] || H > PAGE_BUDGET[1]) warnings.push({ kind: 'page', msg: `sheet ${W}x${H} exceeds the page budget ${PAGE_BUDGET[0]}x${PAGE_BUDGET[1]} (A4 landscape, all text >= 7 pt at 12 unit text); shrink the drawing or split sheets`, level: 'blocks' })
  for (const t of tboxes) if (t.cls === 'plab') { const ti = tboxes.find((u) => u.cls === '' && u.bold !== false && hit(shr(t, 1), shr(u, 1)) && u.name !== t.name && blockTitles.has(u.name)); if (ti) reports.push({ kind: 'title_over_pin_names', title: ti.name, pin: t.name }) }
  if (Object.keys(autoStats).length) reports.push({ kind: 'auto_paths', ...autoStats })
  return { under: under.join(''), body: body.join(''), wires: wsvg, warnings, markers, W, H, issues, reports, geom: { blocks, pins, wires } }
}

function acceptedPorts(IR, key) {
  const inst = key.slice(0, key.indexOf('.'))
  const list = inst === 'top' ? IR.mod.ports : IR.insts[inst]?.ports
  return list ? list.map((p) => inst + '.' + p.id) : Object.keys(IR.insts).map((i) => i)
}
function labelPoint(pts) {
  const a = pts[0], b = pts[1]
  if (a[0] === b[0]) { const sy = Math.sign(b[1] - a[1]); return [a[0] + 4, a[1] + sy * Math.min(14, Math.abs(b[1] - a[1]) - 2) + 4, 'start'] }
  const sx = Math.sign(b[0] - a[0]); return [a[0] + sx * Math.min(14, Math.abs(b[0] - a[0]) - 2), a[1] - 5, 'middle']
}

export function defsFor(markers) {
  return '<defs>' + [...markers].map((m) => { const [id, col, z] = m.split('|'); const n = +z; return `<marker id="${id}" markerWidth="${n}" markerHeight="${n}" refX="${n - 1}" refY="${n / 2}" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L${n} ${n / 2} L0 ${n} Z" fill="${col}"/></marker>` }).join('') + '</defs>'
}
export function sheetSvg(r) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r.W} ${r.H}" width="${r.W}" height="${r.H}" font-family="${FONT}"><rect width="${r.W}" height="${r.H}" fill="#fff"/>${r.under}${r.body}${r.wires}</svg>`
}
export function innerSvg(r) { return `<rect width="${r.W}" height="${r.H}" fill="#fff"/>${r.under}${r.body}${r.wires}` }
