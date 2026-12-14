import { DFF } from './gates.js'
import { bounds, segments, strip, overlaps } from './geometry.js'
import { inkRect, routeLabel, trunkLabel, textDx, boxDetail } from './layout.js'
import { reserveAll, tipBounds } from './arrows.js'
import { check, visible, key, json, hash } from './model.js'
import { drawingGate } from './hardgate.js'
import { visualMetrics } from './visual.js'
import { portDrivenShapes } from './view.js'
import { boxSize } from './layout.js'

const area = (r) => r.w * r.h
const edges = (inner, outer) => [
  inner.x - outer.x,
  inner.y - outer.y,
  outer.x + outer.w - inner.x - inner.w,
  outer.y + outer.h - inner.y - inner.h,
]
const round = (x) => Math.round(x * 100) / 100

// Include every terminal, even if several sinks share a single bus.
export function signature(top, l) {
  const ids = top.instances.map((n) => n.id).sort()
  check(
    json(ids) === json(Object.keys(l.node_rects).sort()),
    'CMP-007 resource set',
  )
  const nets = top.nets.filter(visible)
  const sinks = nets
    .flatMap((n) => n.sinks.map((p) => n.id + '.' + key(p)))
    .sort()
  const actual = l.routes
    .map(
      (r) =>
        r.net_id +
        '.' +
        key(r.sink ?? nets.find((n) => n.id === r.net_id).sinks[0]),
    )
    .sort()
  check(json(sinks) === json(actual), 'CMP-007 net set')
  const ports = [
    ...nets.map((n) => key(n.source)),
    ...nets.flatMap((n) => n.sinks.map(key)),
  ].sort()
  check(
    json(ports) === json(Object.keys(l.port_positions).sort()),
    'CMP-007 port set',
  )
  return hash(json({ ids, sinks, ports, nets }))
}

export function evaluate(top, l) {
  const topology = signature(top, l)
  const nodes = [],
    issues = [],
    labels = [],
    lines = [],
    tips = [],
    crossingPairs = []
  let length = 0,
    bends = 0
  function issue(rule, id, message) {
    issues.push({ rule, id, message })
  }
  const arrows = reserveAll(l),
    missing = [],
    missingNets = []
  for (const n of top.instances) {
    const box = l.node_rects[n.id],
      cx = box.x + box.w / 2,
      cy = box.y + box.h / 2
    if (n.gate && !['SEL', 'DFF'].includes(n.gate)) {
      nodes.push({
        id: n.id,
        padding_px: [0, 0, 0, 0],
        ink_ratio: null,
        box_area: area(box),
      })
      continue
    }
    const texts =
      n.gate === 'SEL'
        ? [
            inkRect('0', cx - 0.5, cy - 8, 10),
            inkRect('1', cx - 0.5, cy + 8, 10),
          ]
        : n.gate === 'DFF'
          ? [
              inkRect('FF' + n.stage, cx, cy - (DFF.h / 2 - DFF.name_y), 11),
              inkRect('D', cx - (DFF.w / 2 - DFF.dq_inset), cy, 10),
              inkRect('Q', cx + (DFF.w / 2 - DFF.dq_inset), cy, 10),
            ]
          : [inkRect(n.label, cx + textDx(n), cy - (n.detail ? 7 : 0))]
    if (n.detail) texts.push(inkRect(boxDetail(n), cx + textDx(n), cy + 7, 11))
    const padding = edges(bounds(texts), box)
    if (Math.min(...padding) < 0 || (texts.length === 2 && overlaps(...texts)))
      issue('LAY-003', n.id, '文字のはみ出し、または行同士の重なり')
    const ratio = texts.reduce((s, t) => s + area(t), 0) / area(box)
    nodes.push({
      id: n.id,
      padding_px: padding.map(round),
      ink_ratio: round(ratio),
      box_area: area(box),
    })
  }
  for (const g of top.groups) {
    const r = l.heading_rects[g.id]
    labels.push({
      id: g.id,
      box: inkRect(g.label, r.x + 1, r.y + 7, 11, 'left'),
    })
  }
  const nets = new Map(top.nets.map((n) => [n.id, n]))
  for (const r of l.routes) {
    const id = r.net_id,
      b = r.label
    labels.push({
      id,
      box: inkRect(routeLabel(nets.get(id), r), b.x + b.w / 2, b.y + b.h / 2, 11),
    })
    if (r.bundle_label)
      labels.push({ id, box: inkRect(trunkLabel(nets.get(id)), r.bundle_label.x + r.bundle_label.w / 2, r.bundle_label.y + r.bundle_label.h / 2, 11) })
    if (!arrows.has(r)) missing.push(id + (r.sink ? '.' + key(r.sink) : '')), missingNets.push(id)
    const tip = tipBounds(r)
    tips.push({ id, box: tip })
    bends += r.points.length - 2
    for (const pair of segments(r.points)) {
      const [[x, y], [u, v]] = pair,
        dist = Math.abs(x - u) + Math.abs(y - v)
      if (pair[1] === r.points.at(-1) && dist < 10)
        issue('RT-001', id, '矢印先端の長さ不足')
      length += dist
      const box = strip(pair, r.stroke / 2)
      for (const prev of lines)
        if (prev.id !== id && overlaps(prev.box, box))
          crossingPairs.push([prev.id, id])
      lines.push({ id, box })
    }
  }
  const boxes = Object.entries(l.node_rects).map(([id, box]) => ({ id, box }))
  for (const [i, a] of labels.entries()) {
    for (const b of [...labels.slice(i + 1), ...boxes, ...lines, ...tips])
      if (overlaps(a.box, b.box))
        issue('LAY-003', a.id, '文字と図形の重なり ' + b.id)
  }
  for (const [i, a] of tips.entries()) {
    for (const b of [
      ...boxes,
      ...tips.slice(i + 1),
      ...lines.filter((r) => r.id !== a.id),
    ])
      if (overlaps(a.box, b.box))
        issue('RT-001', a.id, '矢印先端の重なり ' + b.id)
  }
  const groups = top.groups.map((g) => ({
    id: g.id,
    member_fraction: round(
      g.member_ids.reduce((s, id) => s + area(l.node_rects[id]), 0) /
        area(l.group_rects[g.id]),
    ),
  }))
  const closeGroups = []
  for (const [i, g] of top.groups.entries()) {
    const a = l.group_rects[g.id]
    for (const other of top.groups.slice(i + 1)) {
      const b = l.group_rects[other.id]
      const dx = Math.max(0, b.x - a.x - a.w, a.x - b.x - b.w)
      const dy = Math.max(0, b.y - a.y - a.h, a.y - b.y - b.h)
      const gap = Math.hypot(dx, dy)
      if (gap < 6) closeGroups.push({ ids: [g.id, other.id], gap })
    }
  }
  const rect = bounds([
    ...lines.map((s) => s.box),
    ...boxes.map((n) => n.box),
    ...Object.values(l.group_rects),
    ...Object.values(l.array_rects ?? {}),
    ...l.routes.map((r) => r.label),
  ])
  const footprint = area(rect),
    aspect = rect.w / rect.h,
    crossings = crossingPairs.length
  const fill = nodes.reduce((s, n) => s + n.box_area, 0) / footprint
  const warnings = []
  for (const { ids, gap } of closeGroups)
    warnings.push({
      rule: 'CMP-003',
      id: ids.join('/'),
      message: 'グループ間隔 ' + round(gap) + ' px。点線の識別を確認',
    })
  for (const id of missing)
    warnings.push({
      rule: 'OP-003',
      id,
      message: '全経路同時の矢印用スペース不足',
    })
  for (const [a, b] of crossingPairs)
    warnings.push({ rule: 'RT-005', id: a, message: '交差 ' + b })
  if (aspect > 3 || aspect < 1 / 3)
    warnings.push({
      rule: 'LAY-008',
      id: top.id,
      message: '細長い配置。折り返しや列配置を比較',
    })
  for (const n of nodes)
    if (n.ink_ratio != null && n.ink_ratio < 0.13)
      warnings.push({
        rule: 'CMP-006',
        id: n.id,
        message: '文字占有率が低い。端子・固定制約を確認',
      })
  const paths = l.routes.length
  const labeled = nodes.filter((n) => n.ink_ratio != null)
  const points = {
    routing: paths
      ? round(
          15 / (1 + (crossings * 3 + bends / 2 + missing.length * 2) / paths),
        )
      : null,
    density: round(10 * Math.min(1, fill / 0.3)),
    text: !labeled.length
      ? null
      : round(
          (5 *
            labeled.filter((n) => n.ink_ratio >= 0.13 && n.ink_ratio <= 0.65)
              .length) /
            labeled.length,
        ),
    balance: round(5 * Math.min(1, aspect / 0.8, 2 / aspect)),
  }
  const subtotal = round(
    Object.values(points).reduce((a, b) => a + (b ?? 0), 0),
  )
  const metrics = {
    length,
    crossings,
    bends,
    area: footprint,
    aspect,
    aspectPenalty: Math.abs(Math.log(aspect / 1.45)),
    missingArrows: missing.length,
    // OVL-002 / OP-002: arrows missing on nets an operation references.
    missingOpArrows: top.op_nets ? missingNets.filter((id) => top.op_nets.has(id)).length : 0,
    closeGroups: closeGroups.length,
    fill: round(fill),
    subtotal,
    maximum: (paths ? 35 : 20) - (labeled.length ? 0 : 5),
    ...visualMetrics(l, top),
    // VIEW-004: boxes stretched beyond 4:1 by their pin column.
    stretched: portDrivenShapes(top, l, (n) => boxSize(n, null)).length,
  }
  metrics.cost =
    length +
    32 * bends +
    160 * crossings +
    Math.sqrt(footprint) +
    100 * metrics.aspectPenalty +
    400 * missing.length +
    120 * closeGroups.length
  // Hard gate (docs/30): connectivity rebuilt from the drawing, rendered SVG.
  const hard = drawingGate(top, l)
  return {
    topology,
    hard,
    metrics,
    points,
    nodes,
    groups,
    missing,
    closeGroups,
    crossingPairs,
    warnings,
    issues,
  }
}
export function acceptGeometry(report) {
  check(!report.issues.length, 'geometry ' + JSON.stringify(report.issues))
  check(!report.hard || report.hard.legal, 'hard gate ' + JSON.stringify(report.hard?.violations.slice(0, 5)))
  return report
}
