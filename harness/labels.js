// Bus-label attribution (LBL-001, docs/11-routing-spec.md).
// A bus label must read as belonging to exactly one wire. The four
// conditions below are measured on the layout JSON only: route points,
// route label rects and the net ids. Nothing here moves a wire or changes
// text size; the layout uses the same test to choose among candidate
// positions for a label.
import { segments } from './geometry.js'

// Tolerances (px). Initial profile: a label is 14 px high and placed 5-6 px
// from its own wire (layout.js), so the own-wire distance is well inside the
// 10 px limit for a correctly placed label.
export const LABEL = {
  tolerance: 1, // condition 2: "equally close" band
  own_max: 10, // condition 4: label rect to own wire
  crossing_max: 12, // condition 3: label rect to a foreign crossing point
  touch: 0.5, // contact test for segment pairs
}

// Distance between two axis-aligned boxes (0 when they touch or overlap).
export function rectDistance(a, b) {
  const gx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w))
  const gy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h))
  return Math.hypot(gx, gy)
}

const boxOf = ([[x, y], [u, v]]) => ({
  x: Math.min(x, u),
  y: Math.min(y, v),
  w: Math.abs(x - u),
  h: Math.abs(y - v),
})

// Closest pair of points, one on the label rect and one on the segment.
function closestPair(r, s) {
  const pick = (a0, a1, b0, b1) => {
    const lo = Math.max(a0, b0),
      hi = Math.min(a1, b1)
    if (lo <= hi) return [(lo + hi) / 2, (lo + hi) / 2]
    if (a1 < b0) return [a1, b0]
    return [a0, b1]
  }
  const b = boxOf(s)
  const [px, qx] = pick(r.x, r.x + r.w, b.x, b.x + b.w)
  const [py, qy] = pick(r.y, r.y + r.h, b.y, b.y + b.h)
  return [
    [px, py],
    [qx, qy],
  ]
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

function pointSegment(p, [a, b]) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  const t = len
    ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len))
    : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

// Distance between two segments (0 when they intersect or touch).
export function segmentDistance(s, t) {
  const [a, b] = s,
    [c, d] = t
  const d1 = cross(c, d, a),
    d2 = cross(c, d, b),
    d3 = cross(a, b, c),
    d4 = cross(a, b, d)
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0
  return Math.min(
    pointSegment(a, t),
    pointSegment(b, t),
    pointSegment(c, s),
    pointSegment(d, s),
  )
}

// Points where a horizontal segment of one net crosses a vertical segment of
// another net (non-collinear crossings).
export function crossingPoints(routes) {
  const segs = routes.flatMap((r) =>
    segments(r.points).map((s) => ({ net: r.net_id, s, h: s[0][1] === s[1][1] })),
  )
  const out = []
  for (const [i, a] of segs.entries())
    for (const b of segs.slice(i + 1)) {
      if (a.net === b.net || a.h === b.h) continue
      const [hz, vt] = a.h ? [a, b] : [b, a]
      const x = vt.s[0][0],
        y = hz.s[0][1]
      const t = LABEL.touch
      const inH =
        x >= Math.min(hz.s[0][0], hz.s[1][0]) - t &&
        x <= Math.max(hz.s[0][0], hz.s[1][0]) + t
      const inV =
        y >= Math.min(vt.s[0][1], vt.s[1][1]) - t &&
        y <= Math.max(vt.s[0][1], vt.s[1][1]) + t
      if (inH && inV) out.push({ point: [x, y], nets: [a.net, b.net].sort() })
    }
  return out
}

const pointBox = ([x, y]) => ({ x, y, w: 0, h: 0 })

// Conditions 1-4 for one label of one net. `routes` is the full route list of
// the layout (all nets). Returns the list of violated conditions (empty = ok).
export function labelIssues(routes, net_id, label, crossings = crossingPoints(routes)) {
  if (!label || !label.w) return ['no-label']
  const r = { x: label.x, y: label.y, w: label.w, h: label.h }
  const own = routes.filter((o) => o.net_id === net_id).flatMap((o) => segments(o.points))
  const foreign = routes.filter((o) => o.net_id !== net_id).flatMap((o) => segments(o.points))
  if (!own.length) return ['no-own-wire']
  const dOwn = Math.min(...own.map((s) => rectDistance(r, boxOf(s))))
  const nearest = own.reduce((best, s) =>
    rectDistance(r, boxOf(s)) < rectDistance(r, boxOf(best)) ? s : best,
  )
  const dFor = foreign.length
    ? Math.min(...foreign.map((s) => rectDistance(r, boxOf(s))))
    : Infinity
  const issues = []
  // 1. a foreign segment lies in the straight perpendicular gap to the own wire
  const gap = closestPair(r, nearest)
  if (dOwn > 0 && foreign.some((s) => segmentDistance(gap, s) < LABEL.touch))
    issues.push('foreign-in-gap')
  // 2. a foreign wire is as close as the own wire, within the tolerance
  if (dFor <= dOwn + LABEL.tolerance) issues.push('foreign-nearer')
  // 3. the label sits within reach of a crossing of two different nets
  if (crossings.some((c) => rectDistance(r, pointBox(c.point)) <= LABEL.crossing_max))
    issues.push('near-crossing')
  // 4. the label is too far from its own wire to be read with it
  if (dOwn > LABEL.own_max) issues.push('too-far')
  return issues
}

// Per labelled route: the measured distances and the violated conditions.
export function labelReport(routes) {
  const crossings = crossingPoints(routes)
  return routes
    .filter((r) => r.label && r.label.w)
    .map((r) => {
      const rect = { x: r.label.x, y: r.label.y, w: r.label.w, h: r.label.h }
      const own = routes.filter((o) => o.net_id === r.net_id).flatMap((o) => segments(o.points))
      const foreign = routes.filter((o) => o.net_id !== r.net_id).flatMap((o) => segments(o.points))
      const dOwn = Math.min(...own.map((s) => rectDistance(rect, boxOf(s))))
      const dFor = foreign.length
        ? Math.min(...foreign.map((s) => rectDistance(rect, boxOf(s))))
        : null
      const dCross = crossings.length
        ? Math.min(...crossings.map((c) => rectDistance(rect, pointBox(c.point))))
        : null
      const round = (x) => (x == null ? null : Math.round(x * 100) / 100)
      return {
        net: r.net_id,
        own_px: round(dOwn),
        foreign_px: round(dFor),
        crossing_px: round(dCross),
        issues: labelIssues(routes, r.net_id, r.label, crossings),
      }
    })
}
