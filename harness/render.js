import { netFamilies } from './families.js'
import { Resvg } from '@resvg/resvg-js'
import { gateSymbol } from './gates.js'
import { bounds, font, width, segments, strip, bus, funnel, FUNNEL_INSET, routeLabel, trunkLabel, textDx, boxDetail, detailNotes } from './layout.js'
import { check, validate } from './model.js'
import { arrowPolicy } from './view.js'
import { operationNetColor, operationPathColor, operationSharedPathColor } from './operation-presentation.js'

export const ink = '#20344a',
  accent = '#c54b09'
const palette = {
  memory: '#e6ddfa',
  fifo: '#e6ddfa',
  compute: '#ffdfb6',
  register: '#c9edda',
  switch: '#ffe4b8',
  interface: '#f9dce6',
  control: '#d9ebff',
  module: '#eff3f7',
  boundary: '#e1f2f3',
  port: '#e1f2f3',
}
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
function box({ x, y, w, h }, fill, attrs = '') {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${attrs}/>`
}
function text(x, y, s, size = 12, anchor = 'middle', color = ink) {
  return `<text x="${x}" y="${y + size * 0.34}" text-anchor="${anchor}" fill="${color}" font-size="${size}">${esc(s)}</text>`
}
function wrapCaption(value, maxWidth, size) {
  const rows = []
  let row = ''
  for (const word of String(value).split(/\s+/).filter(Boolean)) {
    if (width(word, size) > maxWidth) {
      if (row) rows.push(row)
      row = ''
      let part = ''
      for (const char of word) {
        if (part && width(part + char, size) > maxWidth) {
          rows.push(part)
          part = char
        } else part += char
      }
      row = part
      continue
    }
    const next = row ? row + ' ' + word : word
    if (row && width(next, size) > maxWidth) {
      rows.push(row)
      row = word
    } else row = next
  }
  if (row || !rows.length) rows.push(row)
  return rows
}
// RT-005: a white band under each wire, drawn in route order, so a wire that
// crosses an earlier one visibly interrupts it (no join). Ends are trimmed
// so box borders and pins stay intact; junction dots are drawn on top.
function halo(points, w) {
  if (points.length < 2) return ''
  const trim = (a, b, d) => {
    const len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
    if (len <= 2 * d) return a
    return [a[0] + Math.sign(b[0] - a[0]) * d, a[1] + Math.sign(b[1] - a[1]) * d]
  }
  const p = points.map((q) => [...q])
  p[0] = trim(p[0], p[1], 6)
  p[p.length - 1] = trim(p.at(-1), p.at(-2), 12)
  return `<polyline data-halo="1" class="halo" points="${p.join(' ')}" fill="none" stroke="white" stroke-width="${w + 4}"/>`
}
function core(points, w, end) {
  if (end) {
    const [x, y] = points.at(-1), [u, v] = points.at(-2)
    points = [...points.slice(0, -1), [x - Math.sign(x - u) * 8, y - Math.sign(y - v) * 8]]
  }
  return `<polyline data-inner="1" points="${points.join(' ')}" fill="none" stroke="white" stroke-width="${w - 3}"/>`
}
function line(points, w, color = ink, end = true, hollow = false) {
  const [x, y] = points.at(-1),
    [u, v] = points.at(-2)
  const d = (Math.atan2(y - v, x - u) * 180) / Math.PI
  if (end) {
    check(Math.abs(x - u) + Math.abs(y - v) >= 10, 'short arrow segment')
    points = [
      ...points.slice(0, -1),
      [x - Math.sign(x - u) * 8, y - Math.sign(y - v) * 8],
    ]
  }
  return (
    `<polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="${w}"/>` +
    // IFB-006: a bundle is a hollow double line, distinct from any bus.
    (hollow
      ? `<polyline data-inner="1" points="${points.join(' ')}" fill="none" stroke="white" stroke-width="${w - 3}"/>`
      : '') +
    (end
      ? `<path transform="translate(${x} ${y}) rotate(${d})" d="M0 0L-9 -5V5Z" fill="${color}"/>`
      : '')
  )
}
// SYM-007: trapezoid for a 1:N / N:1 switch. The wide side carries the N
// ports; the opposite side is narrowed, except at a corner next to the
// single port's side, so every pin stays on the outline.
function funnelPath(n, r, ports) {
  const f = funnel(n)
  if (!f || !ports) return null
  const { x, y, w, h } = r
  const sideOf = ([px, py]) =>
    px === x ? 'left' : px === x + w ? 'right' : py === y ? 'top' : py === y + h ? 'bottom' : null
  const sides = n.ports.filter((p) => p.id !== f.single).map((p) => ports[n.id + '.' + p.id]).filter(Boolean).map(sideOf)
  const wide = sides[0]
  if (!wide || sides.some((s) => s !== wide)) return null
  const single = ports[n.id + '.' + f.single] ? sideOf(ports[n.id + '.' + f.single]) : null
  const narrow = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[wide]
  const k = Math.min(FUNNEL_INSET, (['top', 'bottom'].includes(narrow) ? w : h) / 4)
  const inset = (a) => (single === a ? 0 : k)
  let p
  if (narrow === 'top') p = [[x + inset('left'), y], [x + w - inset('right'), y], [x + w, y + h], [x, y + h]]
  else if (narrow === 'bottom') p = [[x, y], [x + w, y], [x + w - inset('right'), y + h], [x + inset('left'), y + h]]
  else if (narrow === 'left') p = [[x, y + inset('top')], [x + w, y], [x + w, y + h], [x, y + h - inset('bottom')]]
  else p = [[x, y], [x + w, y + inset('top')], [x + w, y + h - inset('bottom')], [x, y + h]]
  return `M${p.map((q) => q.join(' ')).join('L')}Z`
}
function symbol(n, r, ports) {
  if (n.gate) return gateSymbol(n, r, ink, text, esc)
  const { x, y, w, h } = r,
    c = x + w / 2,
    m = y + h / 2
  const fp = funnelPath(n, r, ports)
  if (fp)
    return (
      `<g id="node-${n.id}" data-symbol="${funnel(n).kind}"><path d="${fp}" fill="${palette.switch}" stroke="${ink}"/>${text(c, m - (n.detail ? 7 : 0), n.label)}` +
      (n.detail ? text(c, m + 7, boxDetail(n), 11, 'middle', '#36485c') : '') +
      '</g>'
    )
  // VIEW-006: an external port is a pentagon pointing along the data flow,
  // not a resource box.
  if (n.type === 'port') {
    // Points along the flow: an input port toward the circuit, an output port
    // away from it (both rightward in a left-to-right drawing).
    const d = `M${x} ${y}H${x + w - 8}L${x + w} ${m}L${x + w - 8} ${y + h}H${x}Z`
    return `<g id="node-${n.id}"><path d="${d}" fill="${palette.boundary}" stroke="${ink}"/>${text(c - 4, m, n.label)}</g>`
  }
  let s = box(r, palette[n.type], `stroke="${ink}"`)
  if (n.type === 'module')
    s += box(
      { x: x + 2, y: y + 2, w: w - 4, h: h - 4 },
      'none',
      'stroke="#527290" stroke-width=".75"',
    )
  if (n.type === 'boundary') s += box({ x, y, w, h: 2 }, '#187a80')
  if (n.type === 'fifo' || n.type === 'memory')
    s += box(
      { x: x + 2.5, y: y + 2.5, w: w - 5, h: h - 5 },
      'none',
      `stroke="${ink}" stroke-width=".65"`,
    )
  if (n.type === 'register')
    s += line(
      [
        [x, y + h - 9],
        [x + 4, y + h - 5],
        [x, y + h - 1],
      ],
      1,
      ink,
      false,
    )
  const t = c + textDx(n)
  return (
    `<g id="node-${n.id}"${n.module_ref ? ' data-module="' + n.module_ref + '"' : ''}>${s}${text(t, m - (n.detail ? 7 : 0), n.label)}` +
    (n.detail ? text(t, m + 7, boxDetail(n), 11, 'middle', '#36485c') : '') +
    '</g>'
  )
}
export function render(top, l) {
  const frame = bounds(
    [
      ...Object.values(l.node_rects),
      ...Object.values(l.group_rects),
      ...Object.values(l.array_rects ?? {}),
      ...l.routes.flatMap((r) => [
        r.label,
        ...segments(r.points).map((p) => strip(p, 6)),
      ]),
    ],
    14,
  )
  const title = top.name
  let legend =
      'Bus labels in bits    /    Dashed: function    /    Crossing: no join' +
      (l.routes.some((r) => r.junction && !top.nets.find((n) => n.id === r.net_id)?.indexed) ? '    /    Dot: junction' : '') +
      (top.nets.some((n) => n.kind === 'bundle' && !n.indexed)
        ? '    /    Double line: interface bundle (net count, not a bus width)'
        : '') +
      (top.nets.some((n) => n.indexed)
        ? '    /    Slash N × Wb: N separate channels, [n] at open diamond: channel n'
        : '') +
      (top.instances.some((n) => n.gate)
        ? '    /    Clock and control wires omitted'
        : '')
  // #11: a resource with no drawn wire is explained by its hidden control
  // connections (from the IR), so it never reads as unconnected.
  const vis = (n) => ['data', 'address', 'bundle'].includes(n.kind)
  const lab = (id) => {
    const n = top.instances.find((x) => x.id === id)
    if (!n && id.startsWith('boundary_')) return 'port ' + id.slice(9)
    return n?.type === 'boundary' ? 'port ' + n.label : n?.label ?? id
  }
  const ctrl = []
  for (const n of top.instances) {
    if (n.type === 'boundary' || n.gate) continue
    const ends = (x) => [x.source.instance_id, ...x.sinks.map((k) => k.instance_id)]
    if (top.nets.some((x) => vis(x) && ends(x).includes(n.id))) continue
    const hidden = top.nets.filter((x) => !vis(x) && ends(x).includes(n.id))
    if (!hidden.length) continue
    const to = [...new Set(hidden.filter((x) => x.source.instance_id === n.id).flatMap((x) => x.sinks.map((k) => k.instance_id ? lab(k.instance_id) : 'port ' + k.port_id)))]
    const from = [...new Set(hidden.filter((x) => x.source.instance_id !== n.id).map((x) => x.source.instance_id ? lab(x.source.instance_id) : 'port ' + x.source.port_id))]
    const list = (a) => (a.length > 4 ? a.slice(0, 4).join(', ') + ', …' : a.join(', '))
    const both = from.filter((x) => to.includes(x))
    const only = (a) => a.filter((x) => !both.includes(x))
    ctrl.push('Control only (wires hidden): ' + n.label + (both.length ? ' ↔ ' + list(both) : '') + (only(from).length ? ' ← ' + list(only(from)) : '') + (only(to).length ? ' → ' + list(only(to)) : ''))
  }
  legend += ctrl.map((t) => '    /    ' + t).join('')
  const fam = netFamilies(top)
  // Colour legend rows wrap at the drawing width (never widen the frame).
  const famRows = [[]]
  {
    let used = 0
    for (const e of fam.legend) {
      const w = 30 + width(e.text, 11) + 24
      if (used && used + w > frame.w - 24) {
        famRows.push([])
        used = 0
      }
      famRows.at(-1).push(e)
      used += w
    }
  }
  const famLines = fam.legend.length ? famRows.length : 0
  // The text legend wraps at the drawing width too (items stay whole).
  const legendLines = ['']
  for (const item of legend.split('    /    ')) {
    const cur = legendLines.at(-1)
    const next = cur ? cur + '    /    ' + item : item
    if (cur && width(next, 11) > frame.w - 24) legendLines.push(item)
    else legendLines[legendLines.length - 1] = next
  }
  // Notes (label/detail split): the full detail text of boxes that show a short
  // form. Wrapped at the drawing width, never widening the frame.
  const noteLines = []
  for (const note of detailNotes(top.instances)) {
    let cur = note.label + ': '
    let first = true
    for (const word of note.detail.split(' ')) {
      const next = cur + (cur.endsWith(' ') ? '' : ' ') + word
      if (!cur.endsWith(': ') && width((first ? '' : '    ') + next, 11) > frame.w - 24) {
        noteLines.push((first ? '' : '    ') + cur)
        first = false
        cur = word
      } else cur = next
    }
    noteLines.push((first ? '' : '    ') + cur)
  }
  frame.w = Math.max(frame.w, width(title, 16) + 28, ...legendLines.map((t) => width(t, 11) + 28))
  frame.y -= 34
  frame.h += 60 + famLines * 20 + (legendLines.length - 1) * 16 + (noteLines.length ? 22 + noteLines.length * 14 : 0)
  const { x, y, w, h } = frame
  let s =
    '<g id="base">' + box(frame, 'white', `stroke="${ink}" stroke-width="1.5"`)
  s += text(x + 12, y + 16, title, 16, 'start')
  legendLines.forEach((t, i) => (s += text(x + 12, y + h - 14 - (legendLines.length - 1 - i) * 16, t, 11, 'start', '#495f77')))
  noteLines.forEach((t, i) => (s += text(x + 12, y + h - 38 - (legendLines.length - 1) * 16 - famLines * 20 - (noteLines.length - 1 - i) * 14, t, 11, 'start', '#495f77')))
  // Colour legend for net families (families.js), one row above.
  famRows.forEach((row, r) => {
    let lx = x + 12
    const ly = y + h - 34 - (legendLines.length - 1) * 16 - (famLines - 1 - r) * 20
    for (const e of row) {
      s += `<g class="family-legend"><polyline points="${lx},${ly} ${lx + 22},${ly}" fill="none" stroke="${e.color}" stroke-width="3" data-legend="1"/>` + text(lx + 28, ly, e.text, 11, 'start', '#495f77') + '</g>'
      lx += 30 + width(e.text, 11) + 24
    }
  })
  for (const g of top.groups) {
    const r = l.group_rects[g.id]
    s += box(r, '#f6f9fc', 'stroke="#66829c" stroke-dasharray="3 3"')
    s += text(
      l.heading_rects[g.id].x + 1,
      r.y + 9,
      g.label,
      11,
      'start',
      '#395777',
    )
  }
  for (const r of Object.values(l.array_rects ?? {})) {
    s += `<g class="array-frame">` + box(r, '#f3f8f1', 'stroke="#5f8a57" stroke-dasharray="5 3"')
    s += text(r.heading.x, r.heading.y + 7, r.label, 11, 'start', '#3f6b38') + '</g>'
  }
  for (const n of top.instances) s += symbol(n, l.node_rects[n.id], l.port_positions)
  const arrows = arrowPolicy(top) !== 'none'
  const cores = []
  for (const r of l.routes) {
    const b = r.label,
      n = top.nets.find((n) => n.id === r.net_id)
    // IFB-007: a reverse indexed bundle (members drive the hub) is drawn from
    // the hub: its root route is reversed so the head points into the hub,
    // and its taps carry no head.
    const rev = n.indexed && n.flow === 'reverse'
    const pts = rev && !r.junction ? [...r.points].reverse() : r.points
    const head = arrows && !(rev && r.junction)
    const color = fam.colors.get(r.net_id) ?? ink
    s +=
      `<g id="net-${r.net_id}${r.sink ? '.' + r.sink.instance_id + '.' + r.sink.port_id : ''}" class="trace-${r.net_id}"><title>${r.net_id}</title>` +
      halo(pts, r.stroke) +
      line(pts, r.stroke, color, head, n.kind === 'bundle' && !n.indexed)
    // Indexed bundles: the white cores of trunk and taps are drawn after all
    // their outlines, so a tap opens into the trunk (no electrical dot).
    // IFB-007 marks (outside the net group, so they are not wires): a slash
    // across the trunk, and an open diamond where a tap leaves it (not a dot).
    if (n.indexed && !r.junction) {
      const segs = segments(r.points)
      const [[a, b], [c, d]] = segs[Math.min(1, segs.length - 1)]
      const t = r.bundle_label
      // Put the slash next to the N × Wb label when the label is on the trunk.
      let mx = (a + c) / 2, my = (b + d) / 2
      if (t && b === d && t.x < Math.max(a, c) && t.x + t.w > Math.min(a, c)) mx = Math.min(Math.max(t.x - 6, Math.min(a, c) + 6), Math.max(a, c) - 6)
      if (t && a === c && t.y < Math.max(b, d) && t.y + t.h > Math.min(b, d)) my = Math.min(Math.max(t.y - 6, Math.min(b, d) + 6), Math.max(b, d) - 6)
      cores.push(`<path data-bundle-mark="${r.net_id}" d="M${mx - 4} ${my + 6}L${mx + 4} ${my - 6}" stroke="${color}" stroke-width="1.5" fill="none"/>`)
    }
    if (n.indexed && r.junction) {
      const [x, y] = r.junction
      cores.push(`<path data-tap="${r.net_id}" d="M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z" fill="white" stroke="${color}" stroke-width="1.2"/>`)
    }
    if (r.junction && !n.indexed)
      s += `<circle data-junction="${r.net_id}" cx="${r.junction[0]}" cy="${r.junction[1]}" r="${r.stroke / 2 + 2.5}" fill="${color}"/>`
    s += text(b.x + b.w / 2, b.y + b.h / 2, routeLabel(n, r), 11)
    if (r.bundle_label) s += text(r.bundle_label.x + r.bundle_label.w / 2, r.bundle_label.y + r.bundle_label.h / 2, trunkLabel(n), 11)
    s += '</g>'
  }
  if (cores.length) s += '<g class="bundle-mark">' + cores.join('') + '</g>'
  return { base: s + '</g>', frame }
}
export function svg({ base, frame }, layer = '', extra = 0, topExtra = 0) {
  const { x, y, w, h } = frame
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 10} ${y - 10 - topExtra} ${w + 20} ${h + 20 + extra + topExtra}" font-family="${font}, Meiryo, Noto Sans CJK JP, sans-serif">` +
    box({ x: x - 10, y: y - 10 - topExtra, w: w + 20, h: h + 20 + extra + topExtra }, 'white') +
    base +
    layer +
    '</svg>'
  )
}
export function png(source) {
  return new Resvg(source, {
    fitTo: { mode: 'zoom', value: 2 },
    font: { defaultFontFamily: font },
  })
    .render()
    .asPng()
}
// OVL-002 / OP-002 / OP-009 (2026-12 revision).
export const OVERLAY = { base: 0.3, baseText: 0.78, arrow: 0.82, wire: 0.45, text: 1 }
function compactStateValues(values, limit = 4) {
  const entries = Object.entries(values ?? {})
  const priority = ['occupancy', 'fifo_occupancy', 'fifo_level', 'credit', 'grant', 'owner', 'lock', 'beat_index', 'beats_remaining', 'waiting', 'full', 'ready']
  const ordered = [...priority.flatMap((key) => entries.filter(([name]) => name === key)), ...entries.filter(([key]) => !priority.includes(key))]
  const shown = ordered.slice(0, limit).map(([key, value]) => `${key}=${value}`)
  if (entries.length > limit) shown.push(`+${entries.length - limit}`)
  return shown.join(', ')
}
function hiddenBoundaryOverlayPoint(ref, step, layout, module) {
  const endpointRef = (endpoint) => {
    const instance = endpoint.instance_id
    return instance == null ? `@.${endpoint.port_id}`
      : instance.startsWith('boundary_') ? `@.${instance.slice('boundary_'.length)}`
        : `${instance}.${endpoint.port_id}`
  }
  for (const netId of step.control_net_refs ?? []) {
    const net = module.nets.find((item) => item.id === netId)
    if (!net) continue
    const routes = (layout.control_routes ?? []).filter((route) => route.net_id === netId)
    if (endpointRef(net.source) === ref && routes[0]?.points?.length) return routes[0].points[0]
    const route = routes.find((candidate) => endpointRef(candidate.sink) === ref)
    if (route?.points?.length) return route.points.at(-1)
  }
  return null
}
export function overlay(view, l, op, digest, top, pathColors = null) {
  validate('overlay', op)
  check(op.base_layout_hash === digest, 'stale layout hash')
  const used = new Set(),
    steps = new Set()
  const allRoutes = [...l.routes, ...(l.control_routes ?? [])]
  const controlRoutes = new Set(l.control_routes ?? [])
  const drawnRoutes = new Set()
  const instanceSteps = new Map()
  const instanceStatuses = new Map()
  const portSteps = new Map()
  const instanceLabels = new Map((top.instances ?? []).map((instance) => [instance.id, instance.label ?? instance.id]))
  for (const [i, step] of op.steps.entries()) {
    const sequence = step.sequence ?? i + 1
    const refs = [...new Set([...(step.instance_refs ?? []), ...(step.resource_states ?? []).map((r) => r.instance_ref)])]
    // One sequence marker at the event's leading resource is enough: full
    // highlighted Nets and arrowheads show the rest of the connected path.
    for (const ref of refs.slice(0, 1)) {
      const steps = instanceSteps.get(ref) ?? []
      steps.push(sequence)
      instanceSteps.set(ref, steps)
    }
    for (const ref of step.port_refs ?? []) {
      const [instance, port] = ref.startsWith('@.')
        ? [`boundary_${ref.slice(2)}`, ref.slice(2)]
        : [ref.slice(0, ref.lastIndexOf('.')), ref.slice(ref.lastIndexOf('.') + 1)]
      check(instance && port, 'invalid Operation IR port reference ' + ref)
      const point = l.port_positions?.[`${instance}.${port}`] ?? hiddenBoundaryOverlayPoint(ref, step, l, top)
      check(point, 'unknown or hidden Operation IR port ' + ref)
      const entry = portSteps.get(ref) ?? { point, sequences: [] }
      entry.sequences.push(sequence)
      portSteps.set(ref, entry)
    }
    for (const state of step.resource_states ?? []) {
      if (!state.status) continue
      const states = instanceStatuses.get(state.instance_ref) ?? []
      states.push({ sequence, status: state.status, detail: state.status_detail })
      instanceStatuses.set(state.instance_ref, states)
    }
  }
  const { x, y, w, h } = view.frame
  const statusNames = {
    stall: 'STALL', backpressure: 'BACKPRESSURE', 'credit-wait': 'CREDIT WAIT', 'credit-return': 'CREDIT RETURN',
    resumed: 'RESUMED', selected: 'SELECTED', full: 'FULL', ready: 'READY',
  }
  // The SVG renderer's font metrics are narrower than the fallback fonts used
  // in PNG previews. Keep a generous side margin so long status text cannot
  // bleed past the panel/viewBox edge.
  const captionWidthLimit = Math.max(20, Math.min(w - 80, 520))
  const captionGroups = []
  for (const [i, step] of op.steps.entries()) {
    const sequence = step.sequence ?? i + 1
    const when = step.time === undefined ? '' : `  @ ${step.time}`
    const order = op.steps.length > 1 ? `STEP ${sequence} OF ${op.steps.length}` : `STEP ${sequence}`
    const segments = [`${order} · EVENT ${step.id}${when} · ${step.text || step.id}`]
    const eventState = Object.entries(step.states ?? {}).map(([k, v]) => `${k}=${v}`).join(' · ')
    if (eventState) segments.push(`State: ${eventState}`)
    segments.push(...(step.resource_states ?? []).flatMap((r) => {
      const resource = instanceLabels.get(r.instance_ref) ?? r.instance_ref
      const status = r.status ? statusNames[r.status] : null
      const values = compactStateValues(r.values)
      return [`${resource}: ${[status, values].filter(Boolean).join(' · ')}`]
    }))
    const lines = segments.flatMap((segment) => wrapCaption(segment, captionWidthLimit, 10))
    for (const group of step.path_groups ?? []) lines.push(...wrapCaption(`PATH ${group.id} · ${group.label}${group.transaction_id ? ` · TX ${group.transaction_id}` : ''}`, captionWidthLimit, 10))
    captionGroups.push({ id: step.id, lines })
  }
  const allCaptionLines = captionGroups.flatMap((group) => group.lines.map((line) => ({ id: group.id, line })))
  const visibleCaptionLines = allCaptionLines.slice(0, 10)
  if (allCaptionLines.length > visibleCaptionLines.length) visibleCaptionLines[visibleCaptionLines.length - 1] = { id: visibleCaptionLines.at(-1)?.id, line: 'Additional event details are retained in Operation IR.' }
  const captionLineCount = 2 + visibleCaptionLines.length
  const headerHeight = 24 + captionLineCount * 12
  let layer = '<g id="operation">'
  if (captionGroups.length) {
    layer += box({ x: x + 10, y: y - headerHeight + 6, w: w - 20, h: headerHeight - 12 }, '#fff1de', 'class="op-state-panel" stroke="#c54b09" stroke-width="1.2" rx="6"')
    layer += `<text class="op-caption-title" x="${x + 16}" y="${y - headerHeight + 21}" text-anchor="start" fill="${accent}" font-size="12" font-weight="700">${esc(op.operation + ' / Operation Overlay')}</text>`
    layer += `<text x="${x + 16}" y="${y - headerHeight + 34}" text-anchor="start" fill="#566b7f" font-size="9">Solid=active / dashed=waiting or held / purple=control / dots: red=stall or backpressure, brown=credit wait, purple=full, amber=credit return, green=ready/resumed/selected</text>`
    visibleCaptionLines.forEach(({ id, line }, index) => {
      layer += `<g class="op-caption" data-event="${esc(id)}"><text x="${x + 16}" y="${y - headerHeight + 21 + (index + 2) * 12}" text-anchor="start" fill="${accent}" font-size="10" font-weight="${line.startsWith('STEP ') ? 700 : 400}">${esc(line)}</text></g>`
    })
  }
  for (const [i, step] of op.steps.entries()) {
    const sequence = step.sequence ?? i + 1
    check(
      !steps.has(step.id) && step.predecessors.every((p) => steps.has(p)),
      'step order ' + step.id,
    )
    steps.add(step.id)
    for (const ref of step.net_refs) {
      const [net, sink] = ref.split('@')
      const signalState = (step.net_states ?? []).find((state) => state.net_ref === net)
      const paths = allRoutes.filter(
        (r) =>
          r.net_id === net &&
          (!sink ||
            (r.sink && r.sink.instance_id + '.' + r.sink.port_id === sink)),
      )
      check(
        paths.length,
        'unknown or hidden net ' + ref,
      )
      used.add(net)
      for (const route of paths) {
        const control = controlRoutes.has(route)
        const pathGroups = op.steps.flatMap((event) => event.path_groups ?? []).filter((group) => [...(group.net_refs ?? []), ...(group.control_net_refs ?? [])].includes(net))
        const pathGroupIds = [...new Set(pathGroups.map((group) => group.id))]
        const pathGroup = pathGroupIds.length === 1 ? pathGroups[0] : null
        const routeColor = control ? '#8a4a9f'
          : pathGroupIds.length > 1 ? operationSharedPathColor(pathGroupIds, pathColors)
            : pathGroup ? (pathColors?.[pathGroup.id] ?? operationPathColor(pathGroup.id)) : operationNetColor(net)
        const routeLine = (points, stroke, end = false) => {
          const halo = line(points, stroke + 4, 'white', end)
          const stateAttrs = signalState ? ` data-net-state="${esc(signalState.status)}"${signalState.status !== 'active' ? ' stroke-dasharray="7 5"' : ''}` : ''
          let rendered = line(points, stroke, routeColor, end).replace('<polyline points=', `<polyline class="op-active" data-net="${esc(net)}"${pathGroup ? ` data-path-group="${esc(pathGroup.id)}"` : ''}${pathGroupIds.length ? ` data-path-groups="${esc(pathGroupIds.join(','))}"` : ''}${stateAttrs} points=`)
          if (control) rendered = rendered.replace('<polyline class="op-active"', '<polyline class="op-active" data-control="1" stroke-dasharray="7 5"')
          return halo + rendered
        }
        const routeKey = route.net_id + '@' + (route.sink ? route.sink.instance_id + '.' + route.sink.port_id : '')
        if (drawnRoutes.has(routeKey)) continue
        drawnRoutes.add(routeKey)
        // A short branch of a net whose other route already carries the
        // step badge is highlighted without a second badge.
        const [lastA, lastB] = route.points.slice(-2)
        const lastLength = Math.abs(lastB[0] - lastA[0]) + Math.abs(lastB[1] - lastA[1])
        const routeWidth = control ? 2.5 : Math.min(3.5, Math.max(2.5, route.stroke + 1.25))
        layer += `<g class="op-arrow op-full-route" data-net="${net}" data-off="0" opacity="${OVERLAY.arrow}">${routeLine(route.points, routeWidth, lastLength >= 10)}</g>`
      }
    }
  }
  for (const [instanceId, stepNumbers] of instanceSteps) {
    const r = l.node_rects[instanceId]
    check(r, 'unknown overlay instance ' + instanceId)
    const label = stepNumbers.join(',')
    const badgeWidth = Math.max(16, width(label, 9) + 8)
    const cx = r.x + r.w + badgeWidth / 2 + 2
    const cy = r.y - 7
    layer += `<g class="op-state" data-instance="${instanceId}" data-steps="${stepNumbers.join(',')}" data-placement="outside-upper-right"><rect x="${cx - badgeWidth / 2}" y="${cy - 8}" width="${badgeWidth}" height="16" rx="8" fill="${accent}"/>` + text(cx, cy, label, 9, 'middle', 'white') + '</g>'
  }
  for (const [instanceId, states] of instanceStatuses) {
    const r = l.node_rects[instanceId]
    check(r, 'unknown Operation IR resource-state instance ' + instanceId)
    const state = states.at(-1)
    const fill = state.status === 'stall' || state.status === 'backpressure' ? '#b53b36'
      : state.status === 'credit-wait' ? '#8a5e24'
        : state.status === 'credit-return' ? '#c17a1a' : state.status === 'full' ? '#6e4b94' : '#26735f'
    const label = [statusNames[state.status], state.detail].filter(Boolean).join(' ')
    layer += `<g class="op-resource-status" data-instance="${esc(instanceId)}" data-status="${esc(state.status)}" data-step="${state.sequence}" data-placement="outside-upper-left"><title>${esc(label)}</title><circle cx="${r.x + 7}" cy="${r.y - 7}" r="4.5" fill="${fill}" stroke="white" stroke-width="1.25"/></g>`
  }
  for (const [portId, { point, sequences }] of portSteps) {
    const [px, py] = point
    const instanceId = portId.startsWith('@.') ? `boundary_${portId.slice(2)}` : portId.slice(0, portId.lastIndexOf('.'))
    const rect = l.node_rects[instanceId]
    let mx = px, my = py
    if (rect) {
      const sides = [
        { distance: Math.abs(px - rect.x), x: rect.x - 9, y: py, edgeX: rect.x, edgeY: py },
        { distance: Math.abs(px - (rect.x + rect.w)), x: rect.x + rect.w + 9, y: py, edgeX: rect.x + rect.w, edgeY: py },
        { distance: Math.abs(py - rect.y), x: px, y: rect.y - 9, edgeX: px, edgeY: rect.y },
        { distance: Math.abs(py - (rect.y + rect.h)), x: px, y: rect.y + rect.h + 9, edgeX: px, edgeY: rect.y + rect.h },
      ].sort((a, b) => a.distance - b.distance)
      if (sides[0].distance <= 12) {
        mx = sides[0].x; my = sides[0].y
        layer += `<line class="op-port-leader" data-port="${esc(portId)}" x1="${sides[0].edgeX}" y1="${sides[0].edgeY}" x2="${mx}" y2="${my}" stroke="#c54b09" stroke-width="1.4"/>`
      }
    }
    layer += `<g class="op-port-marker" data-port="${esc(portId)}" data-steps="${sequences.join(',')}"><title>${esc(portId)} · step ${sequences.join(',')}</title><circle cx="${mx}" cy="${my}" r="4" fill="white" fill-opacity="0.88" stroke="#c54b09" stroke-width="1.8"/><circle cx="${mx}" cy="${my}" r="1.2" fill="#c54b09"/></g>`
  }
  // Keep the exact base markup and style only the standalone operation SVG.
  const traces = [...used]
    .map((id) => {
      const selectors = [`.trace-${id}`]
      return selectors
        .map(
          (s) =>
            `${s} polyline:not(.halo){stroke:${accent}}${s} path,${s} circle{fill:${accent}}`,
        )
        .join('')
    })
    .join('')
  const style =
    `<style>#base rect,#base polyline,#base path,#base circle{opacity:${OVERLAY.base}}#base text{opacity:${OVERLAY.baseText}}` +
    traces +
    '</style>'
  return svg({ ...view, base: style + view.base }, layer + '</g>', 0, headerHeight)
}
