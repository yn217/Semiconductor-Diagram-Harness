import { segments, strip, overlaps } from './geometry.js'
export function tipBounds(route) {
  const [x, y] = route.points.at(-1),
    [u, v] = route.points.at(-2)
  return strip(
    [
      [x, y],
      [x - 9 * Math.sign(x - u), y - 9 * Math.sign(y - v)],
    ],
    5,
  )
}
export function overlayObstacles(l) {
  const blocked = [
    ...Object.values(l.node_rects),
    ...l.routes.flatMap((r) => [
      r.label,
      tipBounds(r),
      ...segments(r.points).map((p) => strip(p, r.stroke / 2)),
    ]),
  ]
  for (const id of Object.keys(l.heading_rects)) {
    blocked.push(l.heading_rects[id])
  }
  for (const r of l.routes)
    if (r.junction) {
      const [x, y] = r.junction
      blocked.push({ x: x - 5.5, y: y - 5.5, w: 11, h: 11 })
    }
  return blocked
}
export function reserveArrow(route, blocked) {
  const spansByRoute = segments(route.points)
  if (route.sink) spansByRoute.reverse()
  for (const [[a, b], [c, d]] of spansByRoute) {
    const dx = Math.sign(c - a),
      dy = Math.sign(d - b)
    if (Math.abs(c - a) + Math.abs(d - b) < 42) continue
    const length = Math.abs(c - a) + Math.abs(d - b)
    const spans = [[0, length]]
    if (length >= 90) spans.push([0, 46], [length - 46, length])
    for (const [from, to] of spans) {
      for (const off of [10, -10, 12, -12, 8, -8]) {
        const inset = route.sink ? 16 : 12
        const start = [
          a + dx * (from + inset) - dy * off,
          b + dy * (from + inset) + dx * off,
        ]
        const end = [a + dx * (to - 7) - dy * off, b + dy * (to - 7) + dx * off]
        const [u, v] = start
        const badge = { x: u - 7, y: v - 7, w: 14, h: 14 }
        const band = strip([start, end], 5)
        if (blocked.some((o) => overlaps(o, band) || overlaps(o, badge)))
          continue
        blocked.push(band, badge)
        return { start, end, off }
      }
    }
  }
}
export function reserveAll(l) {
  const blocked = overlayObstacles(l),
    arrows = new Map()
  // Shortest routes first: they have the fewest places for an arrow, and a
  // longer neighbour's arrow could otherwise take the only one.
  const len = (r) => segments(r.points).reduce((t, [[a, b], [c, d]]) => t + Math.abs(c - a) + Math.abs(d - b), 0)
  for (const route of [...l.routes].sort((p, q) => len(p) - len(q))) {
    const arrow = reserveArrow(route, blocked)
    if (arrow) arrows.set(route, arrow)
  }
  for (const [route, arrow] of arrows) {
    if (!route.sink || route.junction || route.points.length < 3) continue
    const trunk = reserveArrow({ points: route.points.slice(0, 2) }, blocked)
    if (trunk) arrow.trunk = trunk
  }
  return arrows
}
// OP-003 fallback (2026-12-13 review: the base drawing is never enlarged for
// overlay arrows): when no offset arrow fits, highlight the wire itself with
// a semi-transparent band and put the step number on the wire where the
// badge hides no text, resource or other wire.
export function wireHighlight(route, blocked) {
  const own = segments(route.points).map((p) => strip(p, route.stroke / 2))
  // The route's own wire strips (overlayObstacles may build them with a
  // different half-width): any obstacle lying within one of its segments.
  const same = (a, b) => b.x >= a.x - 2 && b.y >= a.y - 2 && b.x + b.w <= a.x + a.w + 2 && b.y + b.h <= a.y + a.h + 2
  const others = blocked.filter((o) => !own.some((s) => same(s, o)))
  const length = ([[a, b], [c, d]]) => Math.abs(c - a) + Math.abs(d - b)
  for (const [[a, b], [c, d]] of segments(route.points).sort((p, q) => length(q) - length(p)))
    // Preferred places first, then every pixel along the segment.
    for (const t of [0.5, 0.35, 0.65, 0.2, 0.8, ...Array.from({ length: Math.floor(length([[a, b], [c, d]])) + 1 }, (_, i) => i / Math.max(1, length([[a, b], [c, d]])))]) {
      const u = a + (c - a) * t, v = b + (d - b) * t
      const badge = { x: u - 7, y: v - 7, w: 14, h: 14 }
      if (others.some((o) => overlaps(o, badge))) continue
      blocked.push(badge)
      return { wire: true, off: 0, badge: [u, v] }
    }
}
