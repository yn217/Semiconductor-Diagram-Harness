import { BUNDLE_STROKE } from './view.js'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { check, key, visible, validate } from './model.js'
import { findRoute, branchRoute } from './router.js'
import { verifyRoutes } from './connectivity.js'
import { gateSize, symbolPlan } from './gates.js'
import { labelIssues, crossingPoints } from './labels.js'

const ctx = createCanvas(1, 1).getContext('2d')
export const font = ['Arial', 'Liberation Sans', 'DejaVu Sans'].find((f) =>
  GlobalFonts.has(f),
)
check(font, 'No supported font')
export function width(s, size = 12) {
  ctx.font = size + 'px "' + font + '", "Meiryo", "Noto Sans CJK JP"'
  return Math.ceil(ctx.measureText(s).width)
}
// Same baseline and alignment as render.text; Canvas is a font-dependent
// estimate of the ink bounds, not a claim about every SVG rasterizer.
export function inkRect(s, x, y, size = 12, align = 'center') {
  ctx.font = size + 'px "' + font + '", "Meiryo", "Noto Sans CJK JP"'
  ctx.textAlign = align
  const m = ctx.measureText(s)
  ctx.textAlign = 'start'
  return {
    x: x - m.actualBoundingBoxLeft,
    y: y + size * 0.34 - m.actualBoundingBoxAscent,
    w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
    h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
  }
}
// docs/01 §4 (second 2026-12-13 review): at most 2.5 px; the width tier
// helps, the bit label identifies.
export const pen = (w) =>
  w === 1
    ? 1
    : w <= 8
      ? 1.25
      : w <= 32
        ? 1.5
        : w <= 128
          ? 1.8
          : w <= 256
            ? 2.1
            : 2.5
import {
  anchor,
  overlaps,
  bounds,
  segments,
  strip,
  pinPoint,
} from './geometry.js'
export { overlaps, bounds, segments, strip }
// IFB-006: a bundle label gives the member count, never a summed width.
export const bus = (n) =>
  n.kind === 'bundle'
    ? (n.label_name ? n.label_name + ': ' : '') + n.members.length + ' nets'
    : (n.label_name ? n.label_name + ' ' : '') + String(n.physical_width_bits)
// IFB-007: the label of one route; an indexed bundle's tap names its channel.
export function routeLabel(n, route) {
  if (!n.indexed) {
    const sink = route.sink ?? n.sinks[0]
    if (n.label_sinks && n.sinks.length > 1 && !n.label_sinks.includes(sink.instance_id)) return bus({ ...n, label_name: undefined })
    return bus(n)
  }
  const sink = route.sink ?? n.sinks[0]
  return '[' + n.sinks.findIndex((s) => s.instance_id === sink.instance_id && s.port_id === sink.port_id) + ']'
}
export const trunkLabel = (n) => n.sinks.length + ' × ' + n.channel_width_bits + 'b'
function segDistance(p, [[x, y], [u, v]]) {
  const cx = Math.max(Math.min(x, u), Math.min(p[0], Math.max(x, u)))
  const cy = Math.max(Math.min(y, v), Math.min(p[1], Math.max(y, v)))
  return Math.hypot(p[0] - cx, p[1] - cy)
}
// Box size from text and pin offsets; shared with the placer so that the
// placement and the drawn geometry agree exactly.
// SYM-007: a switch with one data port on one side and 3+ on the other
// (demultiplexer 1:N, arbiter / multiplexer N:1) is drawn as a trapezoid.
// Inferred from the port structure only; other switches stay rectangles.
export const FUNNEL_INSET = 14
export function funnel(n) {
  if (n.type !== 'switch' || n.gate) return null
  // An indexed-bundle port (view.js) counts as its channels.
  const d = n.ports.filter((p) => !['control', 'clock'].includes(p.kind))
  const count = (list) => list.reduce((t, p) => t + (p.channels ?? 1), 0)
  const i = d.filter((p) => p.direction === 'in'),
    o = d.filter((p) => p.direction === 'out')
  if (count(i) === 1 && count(o) >= 3) return { kind: 'demux', single: i[0].id }
  if (count(o) === 1 && count(i) >= 3) return { kind: 'arbiter', single: o[0].id }
  return null
}
// SYM / CMP-001: a register's text sits 2 px right of the box centre, clear
// of the clock mark in the lower left corner (right padding stays >= 3 px).
export const textDx = (n) => (n.type === 'register' && !n.gate ? 2 : 0)
// docs/38 appendix (label/detail split, approved 2026-12-13): the box shows the
// name, the function and the key parameters; the rest of a long detail text goes
// to the notes of the drawing (render.js). Derived from the IR text only: the
// IR is unchanged. Text is never shrunk or cut inside a word: the first clause
// that fits DETAIL_LIMIT is kept, separators tried in order at bracket depth 0
// (; then ": " then ", " then " ("). A stage tag "[BW] " stays with the clause.
export const DETAIL_LIMIT = 36
function clause(text, seps) {
  for (const sep of seps) {
    if (text.length <= DETAIL_LIMIT) break
    let depth = 0
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (depth === 0 && text.startsWith(sep, i)) {
        text = text.slice(0, i)
        break
      }
      if (c === '(' || c === '[') depth++
      else if (c === ')' || c === ']') depth--
    }
  }
  return text.trim()
}
export function boxDetail(n) {
  const d = n.detail
  if (!d || n.gate || d.length <= DETAIL_LIMIT) return d
  const tag = /^\[[^\]]+\]\s*/.exec(d)?.[0] ?? ''
  return tag + clause(d.slice(tag.length), [';', ': ', ', ', ' ('])
}
// Instances whose full detail does not fit the box: [{ id, label, detail }].
export const detailNotes = (instances) =>
  instances.filter((n) => n.detail && boxDetail(n) !== n.detail).map((n) => ({ id: n.id, label: n.label, detail: n.detail }))
export function boxSize(n, pins) {
  if (n.gate) return gateSize(n)
  let w =
    (funnel(n) ? FUNNEL_INSET : 0) +
    Math.max(width(n.label), width(boxDetail(n) || '', 11)) +
    // CMP-001 / LAY-005: 5 px each side (upper end of 3-5 px). The register
    // clock mark (4 px) and memory inner frame (2.5 px) fit inside it.
    10 +
    (n.type === 'fifo' || n.type === 'port' ? 8 : 0)
  let h = n.detail ? 34 : 20
  for (const port of n.ports) {
    const pin = pins?.[n.id + '.' + port.id]
    if (!pin) continue
    const size = 2 * (Math.abs(pin.offset) + 8)
    if (['left', 'right'].includes(pin.side)) h = Math.max(h, size)
    else w = Math.max(w, size)
  }
  return { w, h }
}
export function layout(top, plan, spacing = 0) {
  plan = symbolPlan(top, plan)
  const nodes = Object.create(null),
    groups = Object.create(null),
    ports = Object.create(null)
  const obstacles = [],
    wires = [],
    routes = [],
    headings = []
  for (const n of top.instances) {
    const [x, y] = plan.centers[n.id]
    const { w, h } = boxSize(n, plan.pins)
    const rect = (nodes[n.id] = { x: x - w / 2, y: y - h / 2, w, h })
    for (const o of obstacles)
      check(!overlaps(o, rect), 'node overlap ' + n.id + ' ' + o.id)
    obstacles.push({ ...rect, id: n.id })
  }
  for (const g of top.groups) {
    const r = bounds(
      g.member_ids.map((id) => nodes[id]),
      7,
    )
    // Reserved room inside the frame (feedback return tracks and junctions).
    const margin = plan.group_margin?.[g.id] ?? {}
    r.y -= 15 + (margin.top ?? 0)
    r.h += 15 + (margin.top ?? 0) + (margin.bottom ?? 0)
    r.w += margin.right ?? 0
    r.w = Math.max(r.w, width(g.label, 11) + 14)
    for (const o of obstacles)
      check(
        g.member_ids.includes(o.id) || !overlaps(r, o),
        'group overlap ' + g.id + ' ' + o.id,
      )
    for (const other of Object.values(groups))
      check(!overlaps(r, other), 'group intersection ' + g.id)
    groups[g.id] = r
    // Crossing the dashed boundary is fine. Running on top of it is not.
    for (const x of [r.x, r.x + r.w])
      wires.push({
        x: x - 0.5,
        y: r.y,
        w: 1,
        h: r.h,
        vertical: true,
        border: true,
      })
    for (const y of [r.y, r.y + r.h])
      wires.push({
        x: r.x,
        y: y - 0.5,
        w: r.w,
        h: 1,
        vertical: false,
        border: true,
      })
    headings.push({
      x: r.x + 5,
      y: r.y + 2,
      w: width(g.label, 11) + 2,
      h: 14,
      id: g.id,
    })
  }
  const nets = top.nets.filter(visible)
  const pinSlots = new Map()
  for (const [name, pin] of Object.entries(plan.pins ?? {})) {
    const slot = name.split('.')[0] + '.' + pin.side
    const offsets = pinSlots.get(slot) ?? []
    check(
      offsets.every((v) => Math.abs(pin.offset - v) >= 12),
      'pin clearance ' + name,
    )
    offsets.push(pin.offset)
    pinSlots.set(slot, offsets)
  }
  function terminal(endpoint) {
    const rect = nodes[endpoint.instance_id],
      pin = plan.pins?.[key(endpoint)]
    return pin
      ? [pinPoint(rect, pin), { w: 0, h: 0 }]
      : [plan.centers[endpoint.instance_id], rect]
  }
  const locked = (n) => Object.hasOwn(plan.via, n.id)
  // A planner may name nets routed first (e.g. the wires into the far column
  // of a 2D bank array, which need the row gap before other wires take it).
  const first = new Set(plan.route_first ?? [])
  // docs/35: route_order fixes the order among the nets routed first.
  const order = (id) => Math.max(0, (plan.route_order ?? []).indexOf(id))
  // docs/35: a channel is an obstacle for every net not listed in its "for".
  const channelRects = (plan.channels ?? []).map((c, i) => ({ x: c.x, y: c.y, w: c.w, h: c.h, id: 'channel' + i, for: c.for ?? [] }))
  if (plan.auto)
    nets.sort(
      (a, b) =>
        Number(locked(b)) - Number(locked(a)) ||
        Number(first.has(b.id)) - Number(first.has(a.id)) ||
        order(a.id) - order(b.id) ||
        b.physical_width_bits - a.physical_width_bits,
    )
  for (const net of nets) {
    const { id, source: a } = net
    const obs = channelRects.length ? [...obstacles, ...channelRects.filter((c) => !c.for.includes(id))] : obstacles
    const [start, src] = terminal(a)
    const targets = [...net.sinks]
    const distance = (s) =>
      plan.centers[s.instance_id].reduce(
        (d, v, i) => d + Math.abs(v - start[i]),
        0,
      )
    if (plan.auto && !locked(net))
      targets.sort((a, b) => distance(b) - distance(a))
    // A planner may name the sink routed first (e.g. a feedback loop, so the
    // loop stays local and forward sinks branch off its first segment).
    const first = plan.primary?.[id]
    // Given branch paths: longer ones first, so a branch that extends the
    // trunk exists before the taps that leave it.
    const gl = (s) => plan.branch_via?.[id]?.[key(s)]?.length ?? 0
    if (plan.branch_via?.[id]) targets.sort((a, b) => gl(b) - gl(a))
    if (first) targets.sort((a, b) => Number(key(b) === first) - Number(key(a) === first))
    // IFB-007: an indexed bundle is a single line of its channel width; the
    // bundle is told by its mark and N × Wb label, not by a heavier line.
    const stroke = net.indexed ? pen(net.channel_width_bits) : net.kind === 'bundle' ? BUNDLE_STROKE : pen(net.physical_width_bits)
    for (const [i, b] of targets.entries()) {
      const [end, dst] = terminal(b)
      // A planner may give a branch's path: its first point lies on a wire
      // of the same net already drawn (the junction), then the bends.
      const given = i ? plan.branch_via?.[id]?.[key(b)] : null
      const branch = i
        ? given
          ? { start: given[0], via: given.slice(1) }
          : branchRoute(end, dst, obs, wires, stroke, id, !!plan.auto)
        : null
      const via = branch
        ? branch.via
        : locked(net)
          ? plan.via[id]
          : plan.auto
            ? findRoute(start, end, src, dst, obs, wires, stroke, id, undefined, true)
            : []
      const p = branch
        ? branch.start
        : (ports[key(a)] = anchor(start, via[0] ?? end, src, id))
      const q = (ports[key(b)] = anchor(
        end,
        via.at(-1) ?? branch?.start ?? start,
        dst,
        id,
      ))
      const points = [p, ...via, q]
      for (const pair of segments(points)) {
        const [s, t] = pair
        check((s[0] === t[0]) !== (s[1] === t[1]), 'invalid segment ' + id)
        const box = strip(pair, stroke / 2 + 1)
        for (const o of obs)
          check(!overlaps(o, box), 'wire collision ' + id + ' ' + o.id)
        const vertical = s[0] === t[0]
        for (const w of wires)
          if (vertical === w.vertical)
            check(
              !overlaps(w, box),
              'wire overlap ' + id + ' ' + (w.border ? 'group boundary' : w.id),
            )
        wires.push({ ...box, vertical, id })
      }
      const route = { net_id: id, points, stroke }
      if (targets.length > 1) route.sink = b
      if (branch) route.junction = branch.start
      routes.push(route)
    }
  }
  const heading_rects = Object.create(null)
  for (const { id, ...rect } of headings) {
    const g = groups[id]
    while (
      wires.some(
        (w) =>
          !w.border && overlaps(w, { ...rect, x: rect.x - 14, w: rect.w + 14 }),
      )
    ) {
      rect.x += 4
      check(rect.x + rect.w < g.x + g.w, 'no heading space ' + id)
    }
    heading_rects[id] = rect
    obstacles.push({ ...rect, id })
  }
  // View-level frame around a regular array (comb.js): not an IR group, so it
  // never changes membership; only drawn. Heading slides right past wires.
  const array_rects = Object.create(null)
  // Declared IR groups over the members take precedence: no extra frame.
  if (plan.comb && !top.groups.some((g) => g.member_ids.some((id) => plan.comb.members.includes(id)))) {
    const ms = plan.comb.members.map((m) => nodes[m])
    let x0 = Math.min(...ms.map((r) => r.x)) - 12
    const x1 = Math.max(...ms.map((r) => r.x + r.w)) + 12,
      y1 = Math.max(...ms.map((r) => r.y + r.h)) + 12
    const inst = top.instances.find((n) => n.id === plan.comb.members[0])
    const label = `${inst.module_ref ?? inst.type} array (${ms.length})`
    let y0 = Math.min(...ms.map((r) => r.y)) - 28
    const head = { x: x0 + 6, y: y0 + 4, w: width(label, 11), h: 14 }
    const blocked = () => wires.some((w) => !w.border && overlaps(w, { ...head, x: head.x - 6, w: head.w + 12 }))
    while (blocked() && head.x + head.w < x1) head.x += 4
    if (blocked() || head.x + head.w >= x1) {
      // No gap between the wires: the heading takes a margin left of the row.
      const m = Math.min(...ms.map((r) => r.x))
      x0 = m - head.w - 18
      head.x = x0 + 6
      head.y = Math.min(...ms.map((r) => r.y))
      y0 = head.y - 12 // no heading row above the members
      check(!blocked() && !obstacles.some((o) => overlaps(o, head)), 'no heading space array')
    }
    array_rects.array = { x: x0, y: y0, w: x1 - x0, h: y1 - y0, label, heading: head }
    obstacles.push({ ...head, id: 'array-heading' })
    // Bus labels keep clear of the frame edges (HG-008).
    for (const e of [
      { x: x0, y: y0 - 1, w: x1 - x0, h: 2 },
      { x: x0, y: y1 - 1, w: x1 - x0, h: 2 },
      { x: x0 - 1, y: y0, w: 2, h: y1 - y0 },
      { x: x1 - 1, y: y0, w: 2, h: y1 - y0 },
    ])
      obstacles.push({ ...e, id: 'array-frame' })
  }
  // Routes are final here, so crossings are known for every label candidate.
  const crossings = crossingPoints(routes)
  // Prefer the longest segment. Reserve the opposite side for operation arrows.
  const netById = new Map(top.nets.map((n) => [n.id, n]))
  // IFB-007: an indexed bundle labels each tap with its channel [i] next to
  // the member, and its trunk (root route, first segment) once with N × Wb.
  const labelText = (route) => routeLabel(netById.get(route.net_id), route)
  for (const route of routes) {
    route.label = placeLabel(route, labelText(route), netById.get(route.net_id).indexed ? 'last' : plan.label_segment?.[route.net_id])
    const n = netById.get(route.net_id)
    if (n.indexed && !route.junction) route.bundle_label = placeLabel(route, trunkLabel(n), 'trunk')
  }
  function placeLabel(route, labelString, pref) {
    const { net_id: id, points } = route
    const w = width(labelString, 11) + 2,
      h = 14
    const length = ([a, b]) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
    const candidates = []
    // LC-001: in an automatic plan, the root route of a broadcast net (its
    // siblings start at junctions) labels its last segment into the sink, as
    // every branch does, so repeated lanes carry the label at the same place.
    // Longer segments remain the fallback.
    const branched =
      plan.auto && !route.junction && routes.some((o) => o !== route && o.net_id === id && o.junction)
    const all = segments(points)
    const last = all.at(-1)
    const ordered = [...all].sort((a, b) => length(b) - length(a))
    if (branched && ordered.length > 1) {
      ordered.splice(ordered.indexOf(last), 1)
      ordered.unshift(last)
    }
    // A planner may name the segment for the label (e.g. comb.js: the short
    // vertical next to each array member, the same place on every member).
    if (pref && ordered.length > 1) {
      const seg = pref === 'trunk' ? all[Math.min(1, all.length - 1)] : pref === 'first' ? all[0] : last
      ordered.splice(ordered.indexOf(seg), 1)
      ordered.unshift(seg)
    }
    for (const pair of ordered) {
      const [[x, y], [u, v]] = pair
      // Automatic plans pair both sides of each position (see clearance
      // below); fixed plans keep the original order so that hand-made
      // layouts are reproduced unchanged.
      // The trunk label sits along the trunk, near the hub end, above it.
      const isTrunk = pref === 'trunk' && pair === ordered[0]
      const fs = isTrunk ? [0.2, 0.35, 0.5, 0.65, 0.8] : netById.get(id).indexed ? [0.5, 0.35, 0.65, 0.2, 0.8] : [0.5, 0.35, 0.65]
      // IFB-007: a tap's [i] sits on the side facing its own member, so it
      // never reads as the neighbour's channel.
      const tapSide = (() => {
        if (pref !== 'last' || !netById.get(id).indexed || x !== u || pair !== last) return 0
        const m = nodes[(route.sink ?? netById.get(id).sinks[0]).instance_id]
        return x < m.x + m.w / 2 ? 1 : -1
      })()
      const order = isTrunk
        ? [...fs.map((f) => [-1, f]), ...fs.map((f) => [1, f])]
        : tapSide
        ? [...fs.map((f) => [tapSide, f]), ...fs.map((f) => [-tapSide, f])]
        : plan.auto
        ? fs.flatMap((f) => [[-1, f], [1, f]])
        : [-1, 1].flatMap((sign) => [0.5, 0.35, 0.65].map((f) => [sign, f]))
      for (const [sign, f] of order) {
          const cx = x + (u - x) * f,
            cy = y + (v - y) * f
          candidates.push({
            x: cx - w / 2 + (x === u ? sign * (w / 2 + 6 + spacing) : 0),
            y: cy - h / 2 + (y === v ? sign * (h / 2 + 5 + spacing) : 0),
            w,
            h,
          })
        }
    }
    // LBL-001: further places along every segment, tried only after all the
    // places above (so a label that fits there keeps its place).
    if (plan.auto && !netById.get(id).indexed)
      for (const [[x, y], [u, v]] of ordered)
        for (const f of [0.2, 0.8, 0.12, 0.88])
          for (const sign of [-1, 1]) {
            const cx = x + (u - x) * f,
              cy = y + (v - y) * f
            candidates.push({
              x: cx - w / 2 + (x === u ? sign * (w / 2 + 6 + spacing) : 0),
              y: cy - h / 2 + (y === v ? sign * (h / 2 + 5 + spacing) : 0),
              w,
              h,
            })
          }
    // RT-006: the label's nearest wire must be its own net.
    const own = routes
        .filter((o) => o.net_id === id)
        .flatMap((o) => segments(o.points)),
      others = routes
        .filter((o) => o.net_id !== id)
        .flatMap((o) => segments(o.points))
    const unambiguous = (r) => {
      const c = [r.x + r.w / 2, r.y + r.h / 2]
      const d = Math.min(...own.map((s) => segDistance(c, s)))
      return others.every((s) => segDistance(c, s) > d + 0.5)
    }
    const free = (r) =>
        ![...obstacles, ...wires].some((o) => overlaps(r, o)) &&
        Object.values(groups).every(
          (g) =>
            !overlaps(g, r) ||
            (r.x > g.x &&
              r.y > g.y &&
              r.x + w < g.x + g.w &&
              r.y + h < g.y + g.h),
        )
    // Of the two sides of a segment, prefer the one with more room to other
    // nets' wires; the other side then keeps space for operation arrows.
    const clearance = (r) => {
      const c = [r.x + r.w / 2, r.y + r.h / 2]
      return Math.min(60, ...others.map((s) => segDistance(c, s)))
    }
    if (plan.auto) for (let i = 0; i + 1 < candidates.length; i += 2) {
      const a = candidates[i],
        b = candidates[i + 1]
      if (!(netById.get(id).indexed && pref) && clearance(b) > clearance(a) + 4) [candidates[i], candidates[i + 1]] = [b, a]
    }
    // LBL-001: a candidate that violates any attribution condition is
    // rejected while an alternative exists. Text and wires never move.
    const attributable = (r) => labelIssues(routes, id, r, crossings).length === 0
    // Prefer 3 px of air between the text and any box (no label touching a
    // resource outline); fall back to bare non-overlap.
    const airy = (r) => !obstacles.some((o) => overlaps({ x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 }, o))
    const chosen =
      candidates.find((r) => free(r) && airy(r) && attributable(r)) ??
      candidates.find((r) => free(r) && attributable(r)) ??
      candidates.find((r) => free(r) && unambiguous(r)) ??
      candidates.find(free)
    check(chosen, 'no bus label space ' + id + (route.sink ? ' ' + route.sink.instance_id : '') + ' ' + labelString)
    obstacles.push({ ...chosen, id })
    return chosen
  }
  const result = {
    schema_version: '0.1',
    id: plan.id,
    circuit_revision: plan.circuit_revision,
    units: 'px',
    view_kind: 'datapath',
    node_rects: nodes,
    group_rects: groups,
    heading_rects,
    ...(plan.comb ? { array_rects } : {}),
    port_positions: ports,
    routes,
  }
  validate('layout', result)
  verifyRoutes(top, result, plan.pins)
  return result
}

// Route only control nets requested by an Operation IR. This is an overlay
// layer derived from the frozen geometry; it never mutates the saved layout.
export function routeControlOverlay(top, l, plan, requested) {
  const wanted = new Set(requested)
  const nodes = top.instances.map((n) => ({ ...l.node_rects[n.id], id: n.id }))
  const obstacles = [...nodes]
  for (const [id, r] of Object.entries(l.heading_rects)) obstacles.push({ ...r, id: 'heading:' + id })
  // Operation wires are a temporary overlay and may cross the dimmed base
  // nets (the drawing's crossing convention is no-join). Keep only other
  // overlay wires as route obstacles; node rectangles remain hard obstacles.
  const terminal = (e, other) => {
    const rect = l.node_rects[e.instance_id], pin = plan.pins?.[key(e)]
    if (rect) return pin ? [pinPoint(rect, pin), { w: 0, h: 0 }] : [plan.centers[e.instance_id], rect]

    // Control-only top-level ports have no visible boundary block in the base
    // View IR. Render an unjoined stub beside the connected resource instead
    // of borrowing a data boundary node (which would imply an electrical join).
    const port = top.ports?.find((p) => p.id === e.port_id)
    check(e.instance_id?.startsWith('boundary_') && port, 'missing overlay terminal ' + key(e))
    const host = l.node_rects[other?.instance_id]
    check(host, 'missing overlay host for boundary port ' + e.port_id)
    const point = [host.x + host.w / 2, port.direction === 'in' ? host.y - 18 : host.y + host.h + 18]
    return [point, { x: point[0], y: point[1], w: 0, h: 0 }]
  }
  const result = []
  for (const net of top.nets.filter((n) => wanted.has(n.id))) {
    check(['control', 'clock', 'reset'].includes(net.kind), 'not a control net: ' + net.id)
    const stroke = 1.5
    const netWires = []
    const [start, src] = terminal(net.source, net.sinks[0])
    const distance = (sink) => terminal(sink, net.source)[0].reduce((d, v, i) => d + Math.abs(v - start[i]), 0)
    const targets = [...net.sinks].sort((a, b) => distance(b) - distance(a))
    for (const [i, sink] of targets.entries()) {
      const [end, dst] = terminal(sink, net.source)
      // Hidden controls have no saved port anchors. Remove only this net's
      // endpoint boxes so the router can escape/enter them via the rectangle
      // anchors; every other resource remains a hard obstacle.
      const routeObstacles = obstacles.filter((o) => o.id !== net.source.instance_id && o.id !== sink.instance_id)
      // Simultaneously selected control nets may cross one another; crossings
      // remain no-join in the SVG. Nodes, unlike wires, are never crossed.
      const branch = i ? branchRoute(end, dst, routeObstacles, netWires, stroke, net.id, true) : null
      const via = branch ? branch.via : findRoute(start, end, src, dst, routeObstacles, netWires, stroke, net.id, undefined, true)
      const points = branch
        ? [branch.start, ...via, anchor(end, via.at(-1) ?? branch.start, dst, net.id)]
        : [anchor(start, via[0] ?? end, src, net.id), ...via, anchor(end, via.at(-1) ?? start, dst, net.id)]
      const route = { net_id: net.id, points, stroke, sink }
      if (branch) route.junction = branch.start
      result.push(route)
      for (const seg of segments(points)) {
        const box = strip(seg, stroke / 2 + 1)
        netWires.push({ ...box, vertical: seg[0][0] === seg[1][0], id: net.id })
      }
    }
  }
  return result
}
