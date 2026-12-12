// Layout quality metrics requested in the placement directive (§5). Pure
// functions of the Circuit IR and a layout: same font, same display settings,
// no scaling. Resource or net omissions are rejected by quality.signature.
import { segments, bounds } from './geometry.js'
import { visible } from './model.js'
import { recognize } from './structure.js'
import { laneConsistency } from './lanes.js'

const round = (x) => Math.round(x * 100) / 100
const len = (pts) =>
  segments(pts).reduce((s, [[a, b], [c, d]]) => s + Math.abs(c - a) + Math.abs(d - b), 0)
const area = (r) => r.w * r.h

// Union area of axis-aligned rectangles (coordinate compression).
function unionArea(rects) {
  const xs = [...new Set(rects.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b)
  let total = 0
  for (let i = 0; i + 1 < xs.length; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]]
    const spans = rects
      .filter((r) => r.x <= x0 && r.x + r.w >= x1)
      .map((r) => [r.y, r.y + r.h])
      .sort((a, b) => a[0] - b[0])
    let covered = 0,
      end = -Infinity
    for (const [a, b] of spans) {
      if (b <= end) continue
      covered += b - Math.max(a, end)
      end = b
    }
    total += covered * (x1 - x0)
  }
  return total
}

// Shape of a lane: node offsets and route shapes relative to the lane origin.
function laneShape(l, ids, routes) {
  const rects = ids.map((id) => l.node_rects[id])
  const o = bounds(rects)
  const nodes = ids.map((id) => {
    const r = l.node_rects[id]
    return [round(r.x - o.x), round(r.y - o.y)]
  })
  const shapes = routes.map((r) => r.points.map(([x, y]) => [round(x - o.x), round(y - o.y)]))
  return JSON.stringify({ nodes, shapes })
}

// opts.repeated = false skips the lane comparison (docs/31). Candidate scoring
// does not use it, so the placement loop does not pay for it.
export function layoutMetrics(top, l, structure = recognize(top), opts = {}) {
  const nets = new Map(top.nets.map((n) => [n.id, n]))
  const routeLen = l.routes.map((r) => len(r.points))
  const bendCounts = l.routes.map((r) => r.points.length - 2)
  const fb = new Set(structure.feedback.nets.map((s) => s.split('>')[0]))
  const frame = bounds([
    ...Object.values(l.node_rects),
    ...Object.values(l.group_rects),
    ...Object.values(l.array_rects ?? {}),
    ...l.routes.flatMap((r) => [r.label, ...r.points.map(([x, y]) => ({ x, y, w: 0, h: 0 }))]),
  ])
  const ink = [
    ...Object.values(l.node_rects),
    ...l.routes.map((r) => r.label),
    ...Object.values(l.heading_rects),
  ]
  // Neighbour distance: gap from each box to its nearest box.
  const boxes = Object.values(l.node_rects)
  const gaps = boxes.map((a) =>
    Math.min(
      ...boxes
        .filter((b) => b !== a)
        .map((b) => {
          const dx = Math.max(0, b.x - a.x - a.w, a.x - b.x - b.w)
          const dy = Math.max(0, b.y - a.y - a.h, a.y - b.y - b.h)
          return Math.hypot(dx, dy)
        }),
    ),
  )
  // Lanes: groups recognised as parallel (same member type signature).
  const laneGroups = (structure.parallel ?? []).filter((p) => p.kind === 'group')
  const lanes = laneGroups.map((p) => {
    const members = p.lanes.map((gid) => top.groups.find((g) => g.id === gid)?.member_ids ?? [])
    const shapes = members.map((ids) =>
      laneShape(
        l,
        ids,
        l.routes.filter((r) => {
          const n = nets.get(r.net_id)
          const sink = r.sink?.instance_id ?? n.sinks[0].instance_id
          return ids.includes(n.source.instance_id) && ids.includes(sink)
        }),
      ),
    )
    // Gap from each lane frame to its nearest sibling lane, any direction.
    const rects = p.lanes.map((gid) => l.group_rects[gid]).filter(Boolean)
    const gapsY = rects.map((a) =>
      round(
        Math.min(
          ...rects
            .filter((b) => b !== a)
            .map((b) => Math.hypot(Math.max(0, b.x - a.x - a.w, a.x - b.x - b.w), Math.max(0, b.y - a.y - a.h, a.y - b.y - b.h))),
        ),
      ),
    )
    const same = shapes.filter((s) => s === shapes[0]).length
    return { groups: p.lanes, offset_consistency: round(same / shapes.length), gaps: gapsY }
  })
  const repeated = opts.repeated === false ? [] : laneConsistency(top, l, structure)
  const groupWhitespace = Object.fromEntries(
    top.groups.map((g) => {
      const r = l.group_rects[g.id]
      const inside = g.member_ids.map((id) => l.node_rects[id])
      return [g.id, round(1 - unionArea(inside) / area(r))]
    }),
  )
  // Pipeline stage alignment: share of DFFs with the same stage sharing an x.
  const ffs = top.instances.filter((n) => n.gate === 'DFF' && n.stage != null)
  const byStage = Map.groupBy(ffs, (n) => n.stage)
  const aligned = [...byStage.values()].filter(
    (g) => new Set(g.map((n) => Math.round(l.node_rects[n.id].x + l.node_rects[n.id].w / 2))).size === 1,
  ).length
  return {
    total_length: round(routeLen.reduce((a, b) => a + b, 0)),
    weighted_length: round(
      l.routes.reduce((s, r, i) => s + routeLen[i] * nets.get(r.net_id).physical_width_bits, 0),
    ),
    total_bends: bendCounts.reduce((a, b) => a + b, 0),
    max_bends: Math.max(0, ...bendCounts),
    area: round(area(frame)),
    width: round(frame.w),
    height: round(frame.h),
    whitespace_ratio: round(1 - unionArea(ink) / area(frame)),
    neighbour_gap_mean: round(gaps.reduce((a, b) => a + b, 0) / gaps.length),
    feedback_length: round(
      l.routes.reduce((s, r, i) => s + (fb.has(r.net_id) ? routeLen[i] : 0), 0),
    ),
    lanes,
    lane_gap_mean: (() => {
      const all = lanes.flatMap((x) => x.gaps)
      return all.length ? round(all.reduce((a, b) => a + b, 0) / all.length) : null
    })(),
    // lane_consistency: every compared attribute (docs/31-lane-consistency.md).
    // lane_offset_consistency: the earlier definition (node offsets and
    // intra-lane route shapes only), kept for comparison with old reports.
    lane_consistency: repeated.length ? round(Math.min(...repeated.map((x) => x.consistency))) : null,
    lane_offset_consistency: lanes.length ? round(Math.min(...lanes.map((x) => x.offset_consistency))) : null,
    repeated_structure: repeated,
    group_whitespace: groupWhitespace,
    stage_alignment: byStage.size ? round(aligned / byStage.size) : null,
    min_font_px: 10,
    visible_nets: top.nets.filter(visible).length,
  }
}
