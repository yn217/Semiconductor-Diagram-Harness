// Rule judgement (docs/14 QA-001..QA-003).
// Every registered rule ends as PASS, FAIL, NOT_APPLICABLE or NOT_CHECKED.
// PASS requires a measured value compared with an expected value.
import { key, visible, json } from './model.js'
import { segments, strip, overlaps } from './geometry.js'
import { width as advance, bus, inkRect, textDx } from './layout.js'
import { recognize } from './structure.js'
import { drawingGate } from './hardgate.js'
import { viewCheck, bundleDrawingCheck, portDrivenShapes, arrowPolicy } from './view.js'
import { boxSize, funnel, boxDetail } from './layout.js'
import { render } from './render.js'
import { laneConsistency } from './lanes.js'
import { gateSize } from './gates.js'
import { pipelines } from './pipeline.js'
import { labelReport } from './labels.js'

const round = (x) => Math.round(x * 100) / 100
const STATUSES = ['PASS', 'FAIL', 'NOT_APPLICABLE', 'NOT_CHECKED']

// Rules that need semantic or visual judgement by an independent reviewer
// (QA-005). The harness never marks them PASS.
export const MANUAL = [
  /^G08$/,
  /^QA-005$/,
  /^OP-011$/,
  /^GOLD-/,
  /^REF-/,
  /^CX-/,
  /^TEST-/,
  /^ALG-/,
]

// --- geometry helpers ------------------------------------------------------
const pt = (a, b) => Math.abs(a[0] - b[0]) < 0.51 && Math.abs(a[1] - b[1]) < 0.51
function normalize(points) {
  const out = [points[0]]
  for (const p of points.slice(1)) {
    if (pt(p, out.at(-1))) continue
    if (out.length >= 2) {
      const [a, b] = [out.at(-2), out.at(-1)]
      const collinear =
        (Math.abs(a[0] - b[0]) < 0.51 && Math.abs(b[0] - p[0]) < 0.51) ||
        (Math.abs(a[1] - b[1]) < 0.51 && Math.abs(b[1] - p[1]) < 0.51)
      if (collinear) {
        out[out.length - 1] = p
        continue
      }
    }
    out.push(p)
  }
  return out
}
const bendsOf = (points) => Math.max(0, normalize(points).length - 2)
function segDistance(p, [[x, y], [u, v]]) {
  const cx = Math.max(Math.min(x, u), Math.min(p[0], Math.max(x, u)))
  const cy = Math.max(Math.min(y, v), Math.min(p[1], Math.max(y, v)))
  return Math.hypot(p[0] - cx, p[1] - cy)
}
const shrink = (r, d) => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d })
const inside = (a, b, tol = 0.5) =>
  a.x >= b.x - tol &&
  a.y >= b.y - tol &&
  a.x + a.w <= b.x + b.w + tol &&
  a.y + a.h <= b.y + b.h + tol

// --- per-drawing measurement ----------------------------------------------
function routeEnds(top, r) {
  const net = top.nets.find((n) => n.id === r.net_id)
  return { net, sink: r.sink ?? net.sinks[0] }
}

function measure(id, { top, l, comparison, source, view }, reasons = {}) {
  const structure = recognize(top)
  const feedback = new Set(structure.feedback.nets)
  const out = { id, structure: structure.kinds }
  // HG-001..HG-008 (docs/30): judged on the drawing, never on the IR alone.
  out.hard = comparison?.report?.hard ?? drawingGate(top, l)
  // IFB-001..IFB-006 / VIEW-001 (docs/32): the View IR against the Circuit IR.
  out.view_mode = top.view_ir?.mode ?? 'detail'
  // One rendering for the drawing-level checks below; a drawing that cannot be
  // rendered is already an HG-007 violation, so these checks then skip.
  let base = view?.base ?? null
  if (base === null)
    try {
      base = render(top, l).base
    } catch {
      base = null
    }
  out.view = top.view_ir
    ? {
        violations: [
          ...(source ? viewCheck(source, top).violations : [{ rule: 'IFB-005', id: top.id, message: 'Circuit IR がなく照合できない' }]),
          ...(base === null ? [] : bundleDrawingCheck(top, l, base)),
        ],
        bundles: top.view_ir.bundles.length,
        collapsed: top.view_ir.bundles.filter((b) => !b.expanded).length,
        circuit_hash_unchanged: top.view_ir.circuit_hash_unchanged,
      }
    : null
  // GL-007 / FLOW-001: arrow policy of this drawing and the heads drawn.
  out.arrow_policy = arrowPolicy(top)
  out.arrow_heads = base === null ? null : ((base).match(/<g id="net-[^>]*>.*?<\/g>/g) ?? []).filter((g) => /<path [^>]*rotate\(/.test(g)).length
  out.gate_level = top.instances.some((n) => n.gate)
  out.routes_drawn = l.routes.length
  // SYM-005: DFF outline ratio, uniform size, D and Q at the same height.
  out.dff = top.instances
    .filter((n) => n.gate === 'DFF')
    .map((n) => {
      const r = l.node_rects[n.id]
      const ports = n.ports.filter((p) => p.kind === 'data').map((p) => l.port_positions[n.id + '.' + p.id])
      return { id: n.id, w: r.w, h: r.h, ratio: Math.round((r.h / r.w) * 1000) / 1000, dq_level: ports.every((p) => p && Math.abs(p[1] - (r.y + r.h / 2)) < 0.01) }
    })
  // SYM-006: gate outlines equal the Symbol Library size of their kind.
  out.gate_sizes = top.instances
    .filter((n) => n.gate)
    .map((n) => {
      const r = l.node_rects[n.id], s = gateSize(n)
      return { id: n.id, gate: n.gate, w: r.w, h: r.h, ok: r.w === s.w && r.h === s.h, expected: s.w + 'x' + s.h }
    })
  // SYM-007: a 1:N / N:1 switch is drawn as a trapezoid (data-symbol).
  out.funnels = top.instances
    .filter((n) => funnel(n))
    .map((n) => ({ id: n.id, kind: funnel(n).kind, drawn: base === null ? null : new RegExp(`<g id="node-${n.id}" data-symbol="${funnel(n).kind}"><path `).test(base) }))
  // VIEW-004: boxes stretched by port pitch rather than by their text.
  out.port_shapes = portDrivenShapes(top, l, (n) => boxSize(n, null))
  // LC-001 (docs/31): attribute-by-attribute consistency of repeated lanes.
  out.lanes = laneConsistency(top, l, structure)
  const nets = new Map(top.nets.map((n) => [n.id, n]))
  const shown = top.nets.filter(visible)

  // FLOW-001: arrow ends on every visible sink, no data resource left isolated.
  const touched = new Set(
    shown.flatMap((n) => [n.source, ...n.sinks].map((e) => e.instance_id)),
  )
  out.isolated_data = top.instances
    .filter((n) => !touched.has(n.id))
    .filter((n) => (n.ports ?? []).some(visible))
    .map((n) => n.id)
  out.control_only = top.instances
    .filter((n) => !touched.has(n.id) && !(n.ports ?? []).some(visible))
    .map((n) => n.id)
  out.bad_terminal = []
  out.non_orthogonal = []
  out.penetrations = []
  out.bends = []
  for (const r of l.routes) {
    const { net, sink } = routeEnds(top, r)
    const tag = r.net_id + '>' + key(sink)
    const srcPos = l.port_positions[key(net.source)]
    const dstPos = l.port_positions[key(sink)]
    if (!dstPos || !pt(r.points.at(-1), dstPos)) out.bad_terminal.push(tag + ' sink')
    if (!r.junction && (!srcPos || !pt(r.points[0], srcPos)))
      out.bad_terminal.push(tag + ' source')
    if (r.junction && !pt(r.points[0], r.junction)) out.bad_terminal.push(tag + ' junction')
    // G03 / RT-002: a junction must sit on another drawn segment of the same net.
    if (
      r.junction &&
      !l.routes.some(
        (o) =>
          o !== r &&
          o.net_id === r.net_id &&
          segments(o.points).some((sg) => segDistance(r.junction, sg) < 0.6),
      )
    )
      out.bad_terminal.push(tag + ' junction off-net')
    for (const [[x, y], [u, v]] of segments(r.points))
      if (Math.abs(x - u) > 0.51 && Math.abs(y - v) > 0.51) out.non_orthogonal.push(tag)
    // RT-001 / G04: a wire may only touch the rectangles of its own endpoints.
    const own = new Set([net.source.instance_id, sink.instance_id])
    for (const pair of segments(r.points)) {
      const s = strip(pair, r.stroke / 2)
      for (const [nid, rect] of Object.entries(l.node_rects))
        if (!own.has(nid) && overlaps(s, shrink(rect, 1)))
          out.penetrations.push(tag + ' x ' + nid)
    }
    const len = segments(r.points).reduce((a, [[x, y], [u, v]]) => a + Math.abs(x - u) + Math.abs(y - v), 0)
    const [s0, e0] = [r.points[0], r.points.at(-1)]
    const direct = Math.abs(s0[0] - e0[0]) + Math.abs(s0[1] - e0[1])
    out.bends.push({
      route: tag,
      bends: bendsOf(r.points),
      length: round(len),
      direct: round(direct),
      feedback: feedback.has(tag),
      // A recognised feedback loop (exit, return track, entry) is its own
      // documented reason; RT-010 still leaves it NOT_CHECKED, never PASS.
      reason: reasons[tag] ?? (feedback.has(tag) ? 'feedback return loop (structure.js SCC)' : null),
    })
  }
  out.penetrations = [...new Set(out.penetrations)]
  // G04 / LAY-003: resource frames must not overlap each other.
  out.frame_overlaps = []
  const rects = Object.entries(l.node_rects)
  for (const [i, [a, ra]] of rects.entries())
    for (const [b, rb] of rects.slice(i + 1))
      if (overlaps(shrink(ra, 0.5), shrink(rb, 0.5))) out.frame_overlaps.push(a + '/' + b)

  // RT-002: different nets must not share a collinear segment.
  const segs = l.routes.flatMap((r) =>
    segments(normalize(r.points)).map((s) => ({ id: r.net_id, s })),
  )
  out.shared_segments = []
  for (const [i, a] of segs.entries())
    for (const b of segs.slice(i + 1)) {
      if (a.id === b.id) continue
      const [[ax, ay], [au, av]] = a.s,
        [[bx, by], [bu, bv]] = b.s
      const horiz = (y1, y2) => Math.abs(y1 - y2) < 0.51
      let shared = 0
      if (horiz(ay, av) && horiz(by, bv) && horiz(ay, by))
        shared =
          Math.min(Math.max(ax, au), Math.max(bx, bu)) -
          Math.max(Math.min(ax, au), Math.min(bx, bu))
      else if (horiz(ax, au) && horiz(bx, bu) && horiz(ax, bx))
        shared =
          Math.min(Math.max(ay, av), Math.max(by, bv)) -
          Math.max(Math.min(ay, av), Math.min(by, bv))
      if (shared > 1) out.shared_segments.push([a.id, b.id, round(shared)])
    }

  // RT-003: stroke grows with physical width; every route carries a label.
  const byWidth = new Map()
  for (const r of l.routes.filter((r) => nets.get(r.net_id).kind !== 'bundle')) {
    const w = nets.get(r.net_id).physical_width_bits
    if (!byWidth.has(w)) byWidth.set(w, new Set())
    byWidth.get(w).add(r.stroke)
  }
  out.stroke_by_width = [...byWidth]
    .sort((a, b) => a[0] - b[0])
    .map(([w, s]) => [w, [...s]])
  out.stroke_inversions = []
  out.stroke_inconsistent = out.stroke_by_width.filter(([, s]) => s.length > 1).map(([w]) => w)
  for (const [i, [w, s]] of out.stroke_by_width.entries())
    for (const [w2, s2] of out.stroke_by_width.slice(i + 1))
      if (Math.max(...s) > Math.min(...s2)) out.stroke_inversions.push([w, w2])
  out.unlabeled = l.routes.filter((r) => !r.label || !r.label.w).map((r) => r.net_id)

  // RT-006: the nearest wire to every bus label is its own net.
  out.misattributed_labels = []
  for (const r of l.routes) {
    if (!r.label) continue
    const c = [r.label.x + r.label.w / 2, r.label.y + r.label.h / 2]
    const own = Math.min(
      ...l.routes
        .filter((o) => o.net_id === r.net_id)
        .flatMap((o) => segments(o.points).map((s) => segDistance(c, s))),
    )
    let other = Infinity,
      otherId = null
    for (const o of l.routes) {
      if (o.net_id === r.net_id) continue
      for (const s of segments(o.points)) {
        const d = segDistance(c, s)
        if (d < other) [other, otherId] = [d, o.net_id]
      }
    }
    if (other + 0.5 < own)
      out.misattributed_labels.push({
        net: r.net_id,
        own_px: round(own),
        nearest_other: otherId,
        other_px: round(other),
      })
  }
  // LBL-001: each bus label must read as belonging to its own wire
  // (foreign-in-gap, foreign-nearer, near-crossing, too-far; see labels.js).
  out.ambiguous_labels = labelReport(l.routes)
    .filter((x) => x.issues.length)
    .map((x) => x.net + ': ' + x.issues.join(',') + ' (own ' + x.own_px + 'px, foreign ' + x.foreign_px + 'px, crossing ' + x.crossing_px + 'px)')
  // Same net labelled more than once on a shared trunk reads as two buses.
  out.repeated_labels = []
  for (const net of shown) {
    const rs = l.routes.filter((r) => r.net_id === net.id && r.label)
    for (const [i, a] of rs.entries())
      for (const b of rs.slice(i + 1)) {
        const shared = segments(a.points).some((s) =>
          segDistance([b.label.x + b.label.w / 2, b.label.y + b.label.h / 2], s) <
            b.label.h,
        )
        if (shared && !b.junction) out.repeated_labels.push(net.id)
      }
  }
  out.repeated_labels = [...new Set(out.repeated_labels)]

  // FLOW-007 / RT-006: parallel nets between the same instance pair whose
  // labels carry width only cannot be told apart.
  const pairs = new Map()
  for (const n of shown)
    for (const s of n.sinks) {
      const k = n.source.instance_id + '>' + s.instance_id
      if (!pairs.has(k)) pairs.set(k, [])
      pairs.get(k).push(n)
    }
  out.ambiguous_parallel = [...pairs]
    .filter(([, ns]) => new Set(ns.map(bus)).size < ns.length)
    .map(([k, ns]) => ({ pair: k, nets: ns.map((n) => n.id) }))

  // CMP-001: box padding from measured ink (quality.js) for text boxes.
  const report = comparison?.report
  out.padding = (report?.nodes ?? [])
    .filter((n) => n.ink_ratio != null)
    .map((n) => {
      const inst = top.instances.find((i) => i.id === n.id)
      const ports = (inst?.ports ?? []).filter(visible).length
      const lines = inst?.detail ? 2 : 1
      const rect = l.node_rects[n.id]
      // CMP-001 port-spacing exception, bounded by what the pins need:
      // a pin at offset o from the centre needs 2 x (|o| + 8) px (layout.js).
      let tb = 0,
        lr = 0
      const cx = rect.x + rect.w / 2,
        cy = rect.y + rect.h / 2
      for (const [k, [x, y]] of Object.entries(l.port_positions)) {
        if (!k.startsWith(n.id + '.')) continue
        if (Math.abs(y - rect.y) < 0.6 || Math.abs(y - rect.y - rect.h) < 0.6)
          tb = Math.max(tb, 2 * (Math.abs(x - cx) + 8))
        else lr = Math.max(lr, 2 * (Math.abs(y - cy) + 8))
      }
      const text = Math.max(advance(inst.label), advance(boxDetail(inst) || '', 11))
      const cxx = rect.x + rect.w / 2 + textDx(inst),
        cyy = rect.y + rect.h / 2
      const inks = [inkRect(inst.label, cxx, cyy - (inst.detail ? 7 : 0))]
      if (inst.detail) inks.push(inkRect(boxDetail(inst), cxx, cyy + 7, 11))
      const clip = inks.some((k) => !inside(k, rect, 0))
      const rowsOverlap = inks.length === 2 && overlaps(inks[0], inks[1])
      // Symbol parts drawn by render.js: register clock mark, memory/fifo/module inner frame.
      let symbolClash = false
      if (inst.type === 'register')
        symbolClash = inks.some((k) => overlaps(k, { x: rect.x, y: rect.y + rect.h - 9, w: 4.5, h: 8 }))
      const inset = { memory: 2.5, fifo: 2.5, module: 2 }[inst.type]
      if (inset)
        symbolClash ||= inks.some((k) => !inside(k, shrink(rect, inset + 0.5), 0))
      return {
        id: n.id,
        padding_px: n.padding_px,
        ports,
        lines,
        w: rect.w,
        h: rect.h,
        text_advance: text,
        w_max: Math.max(text + 10 + (['fifo', 'port'].includes(inst.type) ? 8 : 0), tb),
        h_max: Math.max(lines * 14.4 + 2 * 3, lr),
        pin_width: tb > text + 10,
        pin_height: lr > lines * 14.4 + 6,
        ink_clipped: clip,
        rows_overlap: rowsOverlap,
        symbol_clash: symbolClash,
        gate: inst?.gate ?? null,
      }
    })
  out.geometry_issues = (report?.issues ?? []).map((i) => ({ rule: i.rule, text: i.id + ' ' + i.message }))
  out.crossings = report?.metrics?.crossings ?? null

  // HIER-003 / G05 / GRP-003: groups.
  out.group_member_outside = []
  out.group_crossing = []
  out.group_trivial = []
  const gs = top.groups.filter((g) => l.group_rects[g.id])
  for (const g of gs) {
    const gr = l.group_rects[g.id]
    for (const m of g.member_ids)
      if (!l.node_rects[m] || !inside(l.node_rects[m], gr))
        out.group_member_outside.push(g.id + ':' + m)
    // CMP-002: frame = members' box + margin (>= 4 px each side, >= 14 px
    // heading band on top) and a non-empty heading.
    const rs = g.member_ids.map((m) => l.node_rects[m]).filter(Boolean)
    if (rs.length) {
      const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y))
      const x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h))
      const m = { left: x0 - gr.x, right: gr.x + gr.w - x1, top: y0 - gr.y, bottom: gr.y + gr.h - y1 }
      out.group_frame ??= []
      out.group_frame.push({ id: g.id, margins: m, heading: !!(g.label ?? g.name ?? g.title) })
    }
    if (g.member_ids.length < 2) out.group_trivial.push(g.id + ' (1 member)')
    if (g.member_ids.length >= top.instances.length)
      out.group_trivial.push(g.id + ' (all resources)')
  }
  for (const [i, a] of gs.entries())
    for (const b of gs.slice(i + 1)) {
      const ra = l.group_rects[a.id],
        rb = l.group_rects[b.id]
      if (overlaps(ra, rb) && !inside(ra, rb) && !inside(rb, ra))
        out.group_crossing.push(a.id + '/' + b.id)
    }
  // GL-004 / GL-005: SEL value labels must sit beside the pin they name.
  // render (gates.js) draws input i's label at y + 8 + 16 i.
  out.sel = []
  for (const n of top.instances.filter((n) => n.gate === 'SEL')) {
    const r = l.node_rects[n.id]
    const inputs = n.ports.filter((p) => p.kind === 'data' && p.direction === 'in')
    const rows = inputs.map((p, i) => ({
      port: p.id,
      value: p.id === n.select.zero ? '0' : '1',
      label_y: r.y + 8 + i * 16,
      pin_y: l.port_positions[n.id + '.' + p.id]?.[1] ?? null,
    }))
    out.sel.push({
      id: n.id,
      w: r.w,
      h: r.h,
      mismatched: rows.filter((x) => x.pin_y == null || Math.abs(x.pin_y - x.label_y) > 4).map((x) => x.port + '=' + x.value),
      rows,
    })
  }
  out.groups = gs.length
  out.routes = l.routes.length
  out.hidden_control = top.nets.filter((n) => !visible(n)).length
  out.visible_control_routes = l.routes
    .filter((r) => !visible(nets.get(r.net_id)))
    .map((r) => r.net_id)
  return out
}

// --- rule table -----------------------------------------------------------
// Each validator returns { status, measured, expected, affected_ids, reason }.
const pass = (measured, expected, reason) => ({
  status: 'PASS',
  measured,
  expected,
  affected_ids: [],
  reason,
})
const fail = (measured, expected, affected_ids, reason) => ({
  status: 'FAIL',
  measured,
  expected,
  affected_ids,
  reason,
})
const verdict = (bad, measured, expected, reason) =>
  bad.length ? fail(measured, expected, bad, reason) : pass(measured, expected, reason)
const na = (reason) => ({
  status: 'NOT_APPLICABLE',
  measured: null,
  expected: null,
  affected_ids: [],
  reason,
})
const notChecked = (reason) => ({ status: 'NOT_CHECKED', measured: null, expected: null, affected_ids: [], reason })
const all = (ctx, f) => ctx.views.flatMap((v) => f(v).map((x) => v.id + ': ' + (typeof x === 'string' ? x : JSON.stringify(x))))

// --- overlay measurement (OVL-002 / OP-002 / OP-007 / OP-009 / SQ-008) ---
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
const over = (fg, a, bg = [1, 1, 1]) => fg.map((c, i) => c * a + bg[i] * (1 - a))
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return round((x + 0.05) / (y + 0.05))
}
export function overlayMeasure(o) {
  const base = Number(o.svg.match(/#base rect,#base polyline,#base path,#base circle\{opacity:([\d.]+)\}/)?.[1])
  const baseText = Number(o.svg.match(/#base text\{opacity:([\d.]+)\}/)?.[1])
  const arrows = [...o.svg.matchAll(/<g class="op-arrow( op-full-route)?" data-net="([^"]+)" data-off="(-?[\d.]+)" opacity="([\d.]+)">([\s\S]*?)<\/g>/g)].map((m) => {
    const activeWidth = m[5].match(/<polyline class="op-active"[^>]*stroke-width="([\d.]+)"/)
    const widthMatch = activeWidth ?? m[5].match(/<polyline points=[^>]*stroke-width="([\d.]+)"/)
    return { full_route: !!m[1], net: m[2], off: Number(m[3]), opacity: Number(m[4]), width: Number(widthMatch?.[1] ?? NaN) }
  })
  const targets = new Set(o.op.steps.flatMap((s) => s.net_refs.map((r) => r.split('@')[0])))
  const ink = hex(o.ink), accent = hex(o.accent)
  return {
    scope: o.scope,
    id: o.id,
    base_opacity: base,
    base_text_opacity: baseText,
    arrows: arrows.length,
    arrow_opacity: [...new Set(arrows.map((a) => a.opacity))],
    arrow_offset_px: [...new Set(arrows.filter((a) => !a.full_route).map((a) => Math.abs(a.off)))],
    arrow_width_px: [...new Set(arrows.filter((a) => !a.full_route).map((a) => a.width))],
    full_route_width_px: [...new Set(arrows.filter((a) => a.full_route).map((a) => a.width))],
    base_contrast: contrast(over(ink, base || 0), [1, 1, 1]),
    arrow_contrast: arrows.length ? contrast(over(accent, arrows[0].opacity), [1, 1, 1]) : null,
    off_target: [...new Set(arrows.filter((a) => !targets.has(a.net)).map((a) => a.net))],
    untargeted_steps: [...targets].filter((t) => !arrows.some((a) => a.net === t)),
  }
}
function overlayVerdict(ctx, part) {
  if (!ctx.overlays?.length) return na('no operation overlay is produced for this input')
  const ms = ctx.overlays.map(overlayMeasure)
  const bad = []
  for (const m of ms) {
    const t = m.scope + '/' + m.id
    if (part === 'all') {
      if (!(m.base_opacity >= 0.2 && m.base_opacity <= 0.45)) bad.push(t + ' base opacity ' + m.base_opacity)
      if (!(m.base_text_opacity >= 0.65 && m.base_text_opacity <= 0.8)) bad.push(t + ' base text ' + m.base_text_opacity)
      for (const a of m.arrow_opacity) if (a < 0.65 || a > 0.85) bad.push(t + ' arrow opacity ' + a)
      for (const d of m.arrow_offset_px) if (d < 6 || d > 12) bad.push(t + ' arrow offset ' + d)
      for (const w of m.arrow_width_px) if (w < 6 || w > 10) bad.push(t + ' arrow width ' + w)
      for (const w of m.full_route_width_px) if (w < 2.5 || w > 4) bad.push(t + ' full-route width ' + w)
    }
    if (part === 'all' || part === 'contrast') {
      // Base structure still discernible, operation arrows clearly dominant.
      if (m.base_contrast < 1.4) bad.push(t + ' base contrast ' + m.base_contrast)
      if (m.arrow_contrast == null || m.arrow_contrast < 1.5 * m.base_contrast)
        bad.push(t + ' arrow contrast ' + m.arrow_contrast + ' vs base ' + m.base_contrast)
    }
    if (part === 'targets' || part === 'all') {
      for (const n of m.off_target) bad.push(t + ' highlights non-target net ' + n)
      for (const n of m.untargeted_steps) bad.push(t + ' step net without arrow ' + n)
    }
  }
  return verdict(
    bad,
    ms,
    {
      base_opacity: '0.20–0.45 (default 0.30)',
      base_text_opacity: '0.65–0.80',
      arrow_opacity: '0.65–0.85 (default 0.82)',
      arrow_offset_px: '6–12',
      arrow_width_px: '6–10',
      full_route_width_px: '2.5–4.0 for continuous net tracing',
      composite: 'base contrast ≥ 1.4:1 on white, arrow contrast ≥ 1.5 × base',
      targets: 'arrows only on nets referenced by steps',
    },
    'parsed from overlay SVG; visual check remains OP-011',
  )
}

function pipelineResults(ctx) {
  return ctx.circuit.modules.filter((m) => m.pipelines?.length).flatMap((m) => pipelines(m))
}
export const VALIDATORS = {
  'GL-004': (ctx) => {
    const bad = ctx.views.flatMap((v) => v.sel.filter((s) => s.mismatched.length).map((s) => v.id + ': ' + s.id + ' ' + s.mismatched.join(',')))
    return verdict(bad, ctx.views.flatMap((v) => v.sel), 'each SEL input pin beside its drawn 0/1 value', 'pin y vs drawn label row')
  },
  'GL-005': (ctx) => {
    const bad = ctx.views.flatMap((v) => v.sel.filter((s) => s.w < 12 || s.w > 16 || s.h !== 32).map((s) => v.id + ': ' + s.id + ' ' + s.w + 'x' + s.h))
    return verdict(bad, ctx.views.flatMap((v) => v.sel.map((s) => [s.id, s.w, s.h])), 'SEL 12–16 px wide, 32 px high', 'node_rects')
  },
  'GL-006': (ctx) => {
    const sels = ctx.circuit.modules.flatMap((m) => m.instances.filter((n) => n.gate === 'SEL').map((n) => ({ id: m.id + '/' + n.id, ...n.select })))
    const bad = sels.filter((s) => !s.meaning?.trim() || s.zero === s.one).map((s) => s.id)
    return verdict(bad, sels, 'select signal, meaning and distinct 0/1 inputs recorded', 'gates.js truth-table check')
  },
  'FF-002': (ctx) => {
    const r = pipelineResults(ctx)
    if (!r.length) return { status: 'NOT_CHECKED', measured: null, expected: 'pipeline comparisons defined', affected_ids: [], reason: 'no pipelines section in circuit.json' }
    const bad = r.filter((p) => !p.start || !p.end || !p.paths.length).map((p) => p.id)
    return verdict(bad, r.map((p) => ({ id: p.id, start: p.start, end: p.end, paths: p.paths.length })), 'common start and join defined, FF count per path', 'pipeline.js')
  },
  'FF-004': (ctx) => {
    const r = pipelineResults(ctx)
    if (!r.length) return { status: 'NOT_CHECKED', measured: null, expected: 'pipeline comparisons defined', affected_ids: [], reason: 'no pipelines section in circuit.json' }
    const mismatch = r.filter((p) => p.status === 'MISMATCH').map((p) => p.module_id + '/' + p.id + ' spread ' + p.spread)
    const unknown = r.filter((p) => p.status === 'UNKNOWN').map((p) => p.module_id + '/' + p.id)
    const measured = r.map((p) => ({ id: p.id, status: p.status, spread: p.spread }))
    if (mismatch.length) return fail(measured, 'stages equal at each join or a recorded exception', mismatch, 'FF stage mismatch at join')
    if (unknown.length) return { status: 'NOT_CHECKED', measured, expected: 'comparable paths', affected_ids: unknown, reason: 'UNKNOWN paths (feedback/CDC/variable latency) need review' }
    return pass(measured, 'stages equal at each join or a recorded exception', 'pipeline.js')
  },
  'FF-007': (ctx) => {
    const r = pipelineResults(ctx)
    if (!r.length) return { status: 'NOT_CHECKED', measured: null, expected: 'pipeline records', affected_ids: [], reason: 'no pipelines section in circuit.json' }
    const keys = ['start', 'end', 'expected', 'clock_domain', 'condition', 'status']
    const bad = r.filter((p) => keys.some((k) => !(k in p)) || p.paths.some((x) => !('ff' in x) || !('delta' in x))).map((p) => p.id)
    return verdict(bad, r.map((p) => p.id), 'start, end, FF IDs, stages, expected, delta, clock, condition, verdict stored', 'pipeline.js result fields')
  },
  G01: (ctx) =>
    pass(
      { schemas: ['circuit', 'placement', 'layout'], definitions: ctx.views.length },
      'circuit/placement schema valid, unique IDs, references resolved',
      'model.inspect() passed (an error aborts the run as FAIL)',
    ),
  G03: (ctx) => {
    const bad = []
    for (const m of ctx.circuit.modules)
      for (const n of m.nets) {
        const ends = [n.source, ...n.sinks]
        for (const e of ends) {
          const inst = m.instances.find((i) => i.id === e.instance_id)
          const port = e.instance_id === null
            ? m.ports.find((p) => p.id === e.port_id)
            : inst?.ports.find((p) => p.id === e.port_id)
          if (!port) bad.push(m.id + '/' + n.id + ' missing ' + key(e))
          else if (port.width_bits !== n.payload_width_bits && port.width_bits !== n.physical_width_bits)
            bad.push(m.id + '/' + n.id + ' ' + key(e) + ' ' + port.width_bits + '≠' + n.physical_width_bits)
        }
      }
    const junk = all(ctx, (v) => v.bad_terminal.filter((t) => t.includes(' junction')))
    return verdict([...bad, ...junk], { width_mismatch: bad, junction_errors: junk }, 'port width equals net width at every endpoint; junctions on their own net', 'circuit + layout')
  },
  'ARCH-003': (ctx) => {
    const shown = all(ctx, (v) => v.visible_control_routes)
    return verdict(
      shown,
      {
        hidden_control_nets: ctx.views.reduce((s, v) => s + v.hidden_control, 0),
        control_only_resources: all(ctx, (v) => v.control_only),
      },
      'no control/clock/reset route drawn; control-only resources may remain',
      'control_only_resources are kept by ARCH-003 but have no drawn wire: confirm in review',
    )
  },
  'FLOW-001': (ctx) => {
    const isolated = all(ctx, (v) => v.isolated_data)
    const term = all(ctx, (v) => v.bad_terminal.filter((t) => t.endsWith('sink')))
    // Direction: sink arrows, or (GL-007) the gate symbols' input/output sides.
    const heads = ctx.views.filter((v) => v.arrow_policy === 'sink' && v.arrow_heads !== null && v.arrow_heads !== v.routes_drawn).map((v) => v.id + ': ' + v.arrow_heads + ' arrows for ' + v.routes_drawn + ' sinks')
    return verdict([...isolated, ...term, ...heads], { isolated_data_resources: isolated, sink_off_port: term, missing_heads: heads, policies: ctx.views.map((v) => [v.id, v.arrow_policy]) }, 'every visible sink ends on its port with an arrow (or, in a gate-level view, at the symbol input side); no data resource without a drawn net', 'layout routes + rendered SVG')
  },
  'SYM-005': (ctx) => {
    const all_ = ctx.views.flatMap((v) => v.dff.map((d) => ({ ...d, view: v.id })))
    if (!all_.length) return na('no D flip-flop symbol in this circuit')
    const bad = [
      ...all_.filter((d) => d.ratio < 1.1 || d.ratio > 1.2).map((d) => d.view + ': ' + d.id + ' ratio ' + d.ratio),
      ...all_.filter((d) => !d.dq_level).map((d) => d.view + ': ' + d.id + ' D/Q not at mid-height'),
      ...ctx.views.filter((v) => new Set(v.dff.map((d) => d.w + 'x' + d.h)).size > 1).map((v) => v.id + ': DFF sizes differ'),
    ]
    return verdict(bad, { dff: all_.length, sizes: [...new Set(all_.map((d) => d.w + 'x' + d.h))] }, 'DFF height:width 1.10-1.20 (standard 1.15), D/Q level, one size per drawing', 'layout node_rects and port_positions')
  },
  'SYM-006': (ctx) => {
    const all_ = ctx.views.flatMap((v) => (v.gate_sizes ?? []).map((g) => ({ ...g, view: v.id })))
    if (!all_.length) return na('no gate symbol in this circuit')
    const bad = all_.filter((g) => !g.ok).map((g) => g.view + ': ' + g.id + ' ' + g.gate + ' ' + g.w + 'x' + g.h + ' (library ' + g.expected + ')')
    return verdict(bad, { gates: all_.length, kinds: [...new Set(all_.map((g) => g.gate + ' ' + g.w + 'x' + g.h))] }, 'each gate outline equals the Symbol Library size of its kind (harness/gates.js)', 'layout node_rects')
  },
  'SYM-007': (ctx) => {
    const all_ = ctx.views.flatMap((v) => (v.funnels ?? []).map((f) => ({ ...f, view: v.id })))
    if (!all_.length) return na('no 1:N or N:1 switch in this circuit')
    if (all_.some((f) => f.drawn === null)) return notChecked('drawing not rendered')
    const bad = all_.filter((f) => !f.drawn).map((f) => f.view + ': ' + f.id + ' ' + f.kind + ' not drawn as a trapezoid')
    return verdict(bad, { funnels: all_.map((f) => f.id + ' ' + f.kind) }, '1:N / N:1 switches drawn as trapezoids', 'rendered SVG node symbols')
  },
  'GL-007': (ctx) => {
    const gate = ctx.views.filter((v) => v.gate_level)
    const bad = [
      ...gate.filter((v) => v.arrow_policy === 'none' && v.arrow_heads).map((v) => v.id + ': ' + v.arrow_heads + ' arrow heads in a gate-level view'),
      ...ctx.views.filter((v) => v.arrow_policy === 'sink' && v.arrow_heads !== null && v.arrow_heads !== v.routes_drawn).map((v) => v.id + ': ' + v.arrow_heads + '/' + v.routes_drawn + ' sink arrows'),
    ]
    return verdict(bad, { policies: ctx.views.map((v) => [v.id, v.arrow_policy, v.arrow_heads]) }, 'no arrow heads between gates in gate-level views; sink arrows elsewhere', 'rendered SVG arrow paths')
  },
  'RT-001': (ctx) => {
    const a = all(ctx, (v) => v.non_orthogonal),
      b = all(ctx, (v) => v.penetrations),
      c = all(ctx, (v) => v.bad_terminal.filter((t) => !t.includes(' junction'))),
      d = all(ctx, (v) => v.geometry_issues.filter((i) => i.rule === 'RT-001').map((i) => i.text))
    return verdict([...a, ...b, ...c, ...d], { non_orthogonal: a, penetrations: b, bad_terminals: c, arrow_tips: d }, 'orthogonal, terminates on ports, crosses no foreign resource', 'layout geometry')
  },
  'G04': (ctx) => {
    const b = all(ctx, (v) => v.penetrations),
      g = all(ctx, (v) => v.geometry_issues.filter((i) => i.rule === 'LAY-003').map((i) => i.text)),
      f = all(ctx, (v) => v.frame_overlaps)
    return verdict([...b, ...g, ...f], { penetrations: b, overlap_issues: g, frame_overlaps: f }, 'zero text/frame/wire overlap and zero resource penetration', 'quality.evaluate + RT-001 penetration')
  },
  'LAY-003': (ctx) => VALIDATORS.G04(ctx),
  ...Object.fromEntries(
    ['HG-001', 'HG-002', 'HG-003', 'HG-004', 'HG-005', 'HG-006', 'HG-007', 'HG-008'].map((id) => [
      id,
      (ctx) => {
        const bad = all(ctx, (v) => v.hard.violations.filter((x) => x.rule === id).map((x) => x.id + ' ' + x.message))
        return verdict(bad, { violations: bad.length }, 'no ' + id + ' violation on the rendered drawing', 'harness/hardgate.js: layout geometry and rendered SVG')
      },
    ]),
  ),
  ...Object.fromEntries(
    ['IFB-001', 'IFB-002', 'IFB-003', 'IFB-004', 'IFB-005', 'IFB-006', 'IFB-007'].map((id) => [
      id,
      (ctx) => {
        if (!ctx.views.some((v) => v.view)) return na('no View IR transformation (drawing is the projected Circuit IR)')
        const bad = all(ctx, (v) => (v.view?.violations ?? []).filter((x) => x.rule === id).map((x) => x.id + ' ' + x.message))
        return verdict(bad, { violations: bad.length, bundles: ctx.views.map((v) => [v.id, v.view?.bundles ?? 0]) }, 'no ' + id + ' violation between View IR and Circuit IR', 'harness/view.js: View IR map, expansion round trip, rendered SVG')
      },
    ]),
  ),
  'VIEW-001': (ctx) => {
    const views = ctx.views.filter((v) => v.view)
    if (!views.length) return na('Detail view: the drawing is the projected Circuit IR')
    const bad = views.filter((v) => v.view.circuit_hash_unchanged !== true).map((v) => v.id + ': Circuit IR changed or not checked')
    return verdict(bad, { views: views.map((v) => v.id) }, 'Circuit IR hash identical before and after view planning', 'hash comparison in run.js')
  },
  'VIEW-004': (ctx) => {
    const bad = all(ctx, (v) => v.port_shapes)
    return verdict(bad, { stretched: bad.length, modes: ctx.views.map((v) => [v.id, v.view_mode]) }, 'no box stretched beyond 4:1 by port pitch alone (logical views)', 'layout node_rects against text-only boxSize')
  },
  'LC-001': (ctx) => {
    const sets = ctx.views.flatMap((v) => v.lanes.map((x) => ({ view: v.id, ...x })))
    if (!sets.length) return na('no repeated lanes recognised (structure.parallel is empty)')
    const bad = sets.flatMap((x) => [
      ...x.structural.map((e) => x.view + ': structural ' + e.edge + ' missing in ' + e.missing.join(',')),
      ...x.mismatches.map((m) => x.view + ': ' + m.lane + ' ' + m.attribute + ' ' + m.element),
    ])
    return verdict(
      bad,
      sets.map((x) => ({ view: x.view, kind: x.kind, lanes: x.lanes, consistency: x.consistency, aspects: x.aspects, allowed: x.allowed.length })),
      'repeated lanes identical in every compared attribute (symbols, ports, routes, bends, feedback, labels, frame)',
      'harness/lanes.js on layout.json',
    )
  },
  'RT-002': (ctx) => {
    const s = all(ctx, (v) => v.shared_segments)
    return verdict(s, { shared_segments: s }, 'no collinear overlap between different nets', 'normalized segments')
  },
  'RT-003': (ctx) => {
    const inv = all(ctx, (v) => v.stroke_inversions),
      inc = all(ctx, (v) => v.stroke_inconsistent),
      un = all(ctx, (v) => v.unlabeled)
    return verdict([...inv, ...inc, ...un], { stroke_by_width: ctx.views.map((v) => [v.id, v.stroke_by_width]), inversions: inv, inconsistent: inc, unlabeled: un }, 'stroke non-decreasing in width, one stroke per width, every bus labelled', 'layout routes')
  },
  'RT-006': (ctx) => {
    const m = all(ctx, (v) => v.misattributed_labels),
      r = all(ctx, (v) => v.repeated_labels),
      p = all(ctx, (v) => v.ambiguous_parallel)
    return verdict([...m, ...r, ...p], { nearer_to_other_net: m, repeated_on_trunk: r, parallel_width_only: p }, 'label nearest to its own wire, once per trunk, parallel buses distinguishable', 'label centre to segment distance')
  },
  'LBL-001': (ctx) => {
    const bad = all(ctx, (v) => v.ambiguous_labels)
    return verdict(bad, { ambiguous_labels: bad, conditions: 'foreign-in-gap, foreign-nearer, near-crossing, too-far' }, 'each bus label: own wire within 10 px, no foreign wire in the gap, no foreign crossing within 12 px, no foreign wire as near as own', 'labels.js on layout routes and label rects')
  },
  'FLOW-007': (ctx) => {
    const p = all(ctx, (v) => v.ambiguous_parallel)
    return verdict(p, { parallel_width_only: p }, 'parallel buses between one resource pair carry a distinguishing name', 'bus labels show width only')
  },
  'RT-013': (ctx) => {
    const hist = { 0: 0, 1: 0, 2: 0, '3+': 0 }
    const b = ctx.views.flatMap((v) => v.bends)
    for (const { bends } of b) hist[bends >= 3 ? '3+' : bends]++
    return pass(
      { per_route: hist, max: Math.max(0, ...b.map((x) => x.bends)), mean: b.length ? round(b.reduce((s, x) => s + x.bends, 0) / b.length) : 0 },
      'bends counted after collinear normalisation',
      'histogram recorded per source-sink route',
    )
  },
  // CMP-001 (2026-12): five separate measurements, docs/06.
  'CMP-001': (ctx) => {
    const m = { layout_width: [], layout_height: [], ink_clipped: [], rows_overlap: [], symbol_clash: [] }
    for (const v of ctx.views)
      for (const n of v.padding) {
        if (n.gate) continue
        const t = v.id + ': ' + n.id
        if (n.w > n.w_max + 0.5) m.layout_width.push(t + ' w ' + n.w + ' > ' + round(n.w_max))
        if (n.h > n.h_max + 0.5) m.layout_height.push(t + ' h ' + n.h + ' > ' + round(n.h_max))
        if (n.ink_clipped || Math.min(...n.padding_px) < 0) m.ink_clipped.push(t)
        if (n.rows_overlap) m.rows_overlap.push(t)
        if (n.symbol_clash) m.symbol_clash.push(t)
      }
    const bad = Object.values(m).flat()
    return verdict(
      bad,
      {
        ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.length])),
        checked: ctx.views.reduce((s, v) => s + v.padding.length, 0),
        pin_sized: all(ctx, (v) => v.padding.filter((n) => n.pin_width || n.pin_height).map((n) => n.id)),
      },
      {
        layout_width: 'font advance + 2×5 px (fifo and port symbol +8), or pin span 2×(|offset|+8)',
        layout_height: 'lines × 14.4 + 2×3 px, or pin span',
        ink: 'glyph ink inside the box, rows not overlapping',
        symbols: 'no ink on register clock mark or inside memory/fifo/module inner frame',
      },
      'layout region and drawn glyphs measured separately',
    )
  },
  // LAY-002: no unnecessary detour. Feedback loops are exempt here because a
  // loop must return against the flow; their bends are still counted.
  'LAY-002': (ctx) => {
    const bad = ctx.views.flatMap((v) =>
      v.bends
        .filter((b) => !b.feedback && b.length - b.direct > Math.max(24, 0.25 * b.direct))
        .map((b) => v.id + ': ' + b.route + ' length ' + b.length + ' vs direct ' + b.direct),
    )
    return verdict(
      bad,
      { detours: bad, feedback_routes: ctx.views.flatMap((v) => v.bends.filter((b) => b.feedback).map((b) => b.route)) },
      'non-feedback route length ≤ Manhattan distance + max(24 px, 25 %)',
      'detour vs Manhattan distance; feedback from SCC (structure.js)',
    )
  },
  // RT-010 (2026-12): 3+ bends are not forbidden, but a recorded reason alone
  // never passes. Without reason -> FAIL; with reason -> review required.
  'RT-010': (ctx) => {
    const many = ctx.views.flatMap((v) => v.bends.filter((x) => x.bends >= 3).map((x) => ({ ...x, view: v.id })))
    const noReason = many.filter((x) => !x.reason).map((x) => x.view + ': ' + x.route + ' (' + x.bends + ')')
    const withReason = many.filter((x) => x.reason).map((x) => x.view + ': ' + x.route + ' — ' + x.reason)
    const measured = { without_reason: noReason, with_reason: withReason }
    if (noReason.length) return fail(measured, '3+ bends need a reason and an evaluated alternative', noReason, 'placement.bend_reasons missing')
    if (withReason.length)
      return { status: 'NOT_CHECKED', measured, expected: 'alternatives (block/pin/orientation) evaluated', affected_ids: withReason, reason: 'reason recorded; relocation alternatives need review' }
    return pass(measured, 'no route with 3+ bends', 'bend histogram')
  },
  'OVL-002': (ctx) => overlayVerdict(ctx, 'all'),
  'OP-002': (ctx) => overlayVerdict(ctx, 'all'),
  'OP-007': (ctx) => overlayVerdict(ctx, 'contrast'),
  'OP-009': (ctx) => overlayVerdict(ctx, 'all'),
  'SQ-008': (ctx) => overlayVerdict(ctx, 'targets'),
  // SQ-002: structures were recognised from the IR (placement use is not
  // implemented yet, so this records recognition only and never passes the
  // placement half of the rule).
  'SQ-002': (ctx) => ({
    status: 'NOT_CHECKED',
    measured: ctx.views.map((v) => [v.id, v.structure]),
    expected: 'structure-specific placement candidates',
    affected_ids: [],
    reason: 'structures recognised (structure.json); structure-specific placement not implemented',
  }),
  'HIER-003': (ctx) => {
    const o = all(ctx, (v) => v.group_member_outside),
      c = all(ctx, (v) => v.group_crossing)
    return verdict([...o, ...c], { member_outside: o, crossing_groups: c }, 'members inside their group; groups nested or disjoint', 'group_rects')
  },
  G05: (ctx) => VALIDATORS['HIER-003'](ctx),
  'GRP-003': (ctx) => {
    const t = all(ctx, (v) => v.group_trivial)
    return verdict(t, { trivial_groups: t }, 'no single-member or all-resource dashed group', 'groups')
  },
  'CMP-002': (ctx) => {
    const fr = ctx.views.flatMap((v) => (v.group_frame ?? []).map((f) => ({ ...f, view: v.id })))
    if (!fr.length) return na('no drawn groups')
    const bad = fr
      .filter((f) => !f.heading || f.margins.top < 14 || Math.min(f.margins.left, f.margins.right, f.margins.bottom) < 4)
      .map((f) => f.view + ': ' + f.id + ' ' + JSON.stringify(f.margins) + (f.heading ? '' : ' no heading'))
    return verdict(bad, { checked: fr.length, frames: fr }, 'frame encloses members with >= 4 px each side and a >= 14 px non-empty heading band', 'group frame vs members bounding box')
  },
  'RT-008': (ctx) =>
    ctx.topologyError
      ? fail({ error: ctx.topologyError }, 'drawn routes = model source-sink set', ['layout'], 'quality.signature() mismatch')
      : pass(ctx.evidence['RT-008'].length, 'every drawn route maps to a source-sink of the model and vice versa', 'quality.signature() enforces equality'),
  'CMP-007': (ctx) =>
    ctx.topologyError
      ? fail({ error: ctx.topologyError }, 'resource/net/port sets identical to the model', ['layout'], 'quality.signature() mismatch')
      : pass(ctx.evidence['CMP-007'] ?? ctx.views.map((v) => v.id), 'resource/net/port sets identical before and after compaction', 'quality.signature() checked per definition'),
  // G02: no unintended loss of resources or data connections.
  G02: (ctx) =>
    ctx.topologyError
      ? fail({ error: ctx.topologyError }, 'all model resources and visible data connections drawn', ['layout'], 'resource/net/port set mismatch')
      : pass(
          ctx.views.map((v) => ({ id: v.id, routes: v.routes })),
          'all model resources and visible data connections drawn',
          'quality.signature() equality per definition',
        ),
  'GRP-005': (ctx) =>
    ctx.evidence['GRP-005']
      ? pass(ctx.evidence['GRP-005'].links.length, 'parent ports map to child boundary ports by ID, width, direction', 'hierarchy.js checks each link')
      : na('single-level circuit: no parent/child port mapping'),
  G06: (ctx) =>
    ctx.evidence.G06
      ? pass(ctx.evidence.G06, 'base layer hash identical in every overlay', 'run.js compares base hashes')
      : na('no operations given'),
  'OP-006': (ctx) => VALIDATORS.G06(ctx),
}

// Applicability (QA-002, instruction §4.2). NOT_APPLICABLE only when the
// input proves the rule has no target. Missing input is NOT_CHECKED.
export function applicability(rule, ctx) {
  const id = rule.rule_id
  const na = (reason) => ({ na: reason })
  const missing = (reason) => ({ missing: reason })
  if (/^(OVL|OP)-/.test(id) && !ctx.operations)
    return na('no operation overlay is produced for this input')
  if (/^(GL|FF)-/.test(id) && !ctx.gates)
    return na('circuit contains no gate-level instance')
  if (/^DH-/.test(id) && !ctx.expansion)
    return ctx.hierarchy
      ? missing('hierarchical circuit without expansion section')
      : na('single-level circuit: no instance hierarchy')
  if (/^(BW|PHY|PL)-/.test(id) && !ctx.analysis)
    return missing('analysis.json not provided: bandwidth/physical inputs missing')
  if (id === 'G07' && !ctx.analysis) return missing('analysis.json not provided')
  if (id === 'HIER-005' && !ctx.macros)
    return ctx.analysis
      ? na('analysis.json declares no hard macro')
      : missing('no physical data to confirm absence of hard macros')
  return null
}

export function judge(rules, ctx) {
  const results = rules.map((rule) => {
    const base = { ...rule, artifact_hash: ctx.artifact_hash, validator_version: ctx.version }
    const app = applicability(rule, ctx)
    if (app?.na) return { ...base, method: 'auto', ...na(app.na), action: null }
    if (app?.missing)
      return {
        ...base,
        method: 'input_missing',
        status: 'NOT_CHECKED',
        measured: null,
        expected: rule.expected,
        affected_ids: [],
        reason: app.missing,
        action: 'Provide the missing input and regenerate',
      }
    if (MANUAL.some((re) => re.test(rule.rule_id)))
      return {
        ...base,
        method: 'manual',
        status: 'NOT_CHECKED',
        measured: null,
        expected: rule.expected,
        affected_ids: [],
        reason: 'manual review required (QA-005)',
        action: 'Independent reviewer compares input spec and image: ' + rule.source,
      }
    const v = VALIDATORS[rule.rule_id]
    if (!v)
      return {
        ...base,
        method: 'unimplemented',
        status: 'NOT_CHECKED',
        measured: null,
        expected: rule.expected,
        affected_ids: [],
        reason: 'validator not implemented',
        action: 'Implement or review ' + rule.source,
      }
    let r
    try {
      r = v(ctx)
      if (!r || !['PASS', 'FAIL', 'NOT_CHECKED', 'NOT_APPLICABLE'].includes(r.status))
        throw new Error('validator returned no verdict')
    } catch (error) {
      // An internal error is never a PASS (instruction §4.2).
      return {
        ...base,
        method: 'error',
        status: 'NOT_CHECKED',
        measured: null,
        expected: rule.expected,
        affected_ids: [],
        reason: 'validator error: ' + error.message,
        action: 'Fix the validator',
      }
    }
    return {
      ...base,
      // A validator that measured only part of the rule reports NOT_CHECKED.
      method: r.status === 'NOT_CHECKED' ? 'partial' : 'auto',
      ...r,
      action: r.status === 'FAIL' ? 'Fix ' + r.affected_ids.slice(0, 5).join(', ') : null,
    }
  })
  const self = selfCheck(results, ctx.artifact_hash)
  const ids = new Set(results.map((r) => r.rule_id))
  for (const r of results)
    if (r.rule_id in self) {
      Object.assign(r, self[r.rule_id]
        ? pass({ rules: results.length, unique_ids: ids.size }, r.expected, 'compliance record self-check')
        : fail({ rules: results.length }, r.expected, [r.rule_id], 'compliance record self-check'), { method: 'auto' })
    }
  return results
}

// Self-checks of the compliance record itself (QA-001..QA-004).
export function selfCheck(results, artifact_hash) {
  const ids = new Set(results.map((r) => r.rule_id))
  return {
    'QA-001': results.length > 0 && ids.size === results.length,
    'QA-002': results.every(
      (r) =>
        STATUSES.includes(r.status) &&
        (r.status !== 'NOT_APPLICABLE' || !!r.reason) &&
        (r.status !== 'PASS' || r.measured != null),
    ),
    'QA-003': results.every(
      (r) =>
        r.artifact_hash &&
        r.validator_version &&
        'measured' in r &&
        'expected' in r &&
        'affected_ids' in r &&
        r.reason,
    ),
    'QA-004': !!artifact_hash && results.every((r) => r.artifact_hash === artifact_hash),
  }
}
export function overall(results) {
  const must = results.filter((r) => r.severity === 'MUST')
  if (must.some((r) => r.status === 'FAIL')) return 'FAIL'
  if (must.some((r) => r.status === 'NOT_CHECKED')) return 'BLOCKED'
  return 'PASS'
}

export function summary(results) {
  const count = (f) => results.filter(f).length
  return {
    total: results.length,
    pass: count((r) => r.status === 'PASS'),
    fail_must: count((r) => r.status === 'FAIL' && r.severity === 'MUST'),
    fail_should: count((r) => r.status === 'FAIL' && r.severity === 'SHOULD'),
    not_applicable: count((r) => r.status === 'NOT_APPLICABLE'),
    manual: count((r) => r.method === 'manual'),
    unimplemented: count((r) => r.method === 'unimplemented'),
    input_missing: count((r) => r.method === 'input_missing'),
    validator_error: count((r) => r.method === 'error'),
    partial: count((r) => r.method === 'partial'),
  }
}

export const measureAll = (drawings, reasons = {}) =>
  [...drawings].map(([id, d]) => measure(id, d, reasons[id] ?? {}))
