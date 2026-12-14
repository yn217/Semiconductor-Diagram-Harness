import { anchor, overlaps, segments, strip } from './geometry.js'
import { check } from './model.js'

// Enumerate elbows and tracks beside expanded obstacles. Use the same port
// anchors for cost evaluation and final validation.
export function findRoute(
  start,
  end,
  src,
  dst,
  obstacles,
  wires,
  stroke,
  id,
  parent,
  extended = false,
) {
  const [x, y] = start,
    [u, v] = end
  let best,
    cost = Infinity,
    // Interior segments shorter than this are rejected; relaxed once, below,
    // for an unavoidable small jog between misaligned pins.
    minInterior = 14
  function consider(via) {
    const path = [start, ...via, end]
    if (segments(path).some(([[a, b], [c, d]]) => (a === c) === (b === d)))
      return
    const p = anchor(start, path[1], src, id),
      q = anchor(end, path.at(-2), dst, id)
    let score = via.length * 32
    const all = segments([p, ...via, q])
    for (const [k, pair] of all.entries()) {
      const [[a, b], [c, d]] = pair
      const length = Math.abs(c - a) + Math.abs(d - b)
      if (length < (k && k < all.length - 1 ? minInterior : 14)) return
      score += length
      if (score >= cost) return
      const band = strip(pair, stroke / 2 + 4)
      if (obstacles.some((o) => overlaps(o, band))) return
      for (const wire of wires) {
        if (!overlaps(wire, band)) continue
        if (wire.vertical === (a === c)) return
        if (wire.border) continue
        if (wire === parent && a === x && b === y) continue
        if (wire.id === id) return
        // A crossing must be interior to both segments, away from
        // their bends and arrowheads. No dots at unrelated crossings.
        const cx = wire.vertical ? wire.x + wire.w / 2 : a
        const cy = wire.vertical ? b : wire.y + wire.h / 2
        const edge = wire.vertical ? cy - wire.y : cx - wire.x
        if (
          Math.min(
            edge,
            (wire.vertical ? wire.h : wire.w) - edge,
            Math.abs(cx - a) + Math.abs(cy - b),
            Math.abs(cx - c) + Math.abs(cy - d),
          ) < 12
        )
          return
        score += 96
      }
    }
    if (score < cost) {
      best = via
      cost = score
    }
  }
  consider([])
  if (best) return parent ? { via: best, cost } : best
  consider([[x, v]])
  consider([[u, y]])
  const xs = new Set([(x + u) / 2]),
    ys = new Set([(y + v) / 2])
  // Parallel tracks beside the midpoint, so that several wires can share a
  // channel between two columns or rows without overlapping.
  // Automatic plans only (fixed plans reproduce their reviewed geometry).
  if (extended) for (const step of [10, -10, 20, -20, 30, -30, 40, -40]) {
    xs.add((x + u) / 2 + step)
    ys.add((y + v) / 2 + step)
  }
  // Tight detours next to either terminal (local feedback loops).
  if (extended) for (const step of [16, -16, 24, -24]) {
    xs.add(x + step).add(u + step)
    ys.add(y + step).add(v + step)
  }
  for (const o of obstacles) {
    xs.add(o.x - 32).add(o.x + o.w + 32)
    ys.add(o.y - 40).add(o.y + o.h + 30)
  }
  for (const a of xs)
    consider([
      [a, y],
      [a, v],
    ])
  for (const b of ys)
    consider([
      [x, b],
      [u, b],
    ])
  if (!best) {
    // Bound the fallback search on crowded designs.
    const near = (tracks, c) =>
      [...tracks].sort((a, b) => Math.abs(a - c) - Math.abs(b - c)).slice(0, 20)
    for (const a of near(xs, (x + u) / 2))
      for (const b of near(ys, (y + v) / 2)) {
        consider([
          [a, y],
          [a, b],
          [u, b],
        ])
        consider([
          [x, b],
          [a, b],
          [a, v],
        ])
      }
  }
  // Four bends through two channels (e.g. into the far column of a 2D bank
  // array past the near column). Automatic plans only, after every simpler
  // shape failed. The first turn is taken from the 12 tracks nearest the
  // start, the last from the 12 nearest the end; the middle track from all.
  if (!best && extended) {
    const near = (tracks, c, n = 12) =>
      [...tracks].sort((a, b) => Math.abs(a - c) - Math.abs(b - c)).slice(0, n)
    for (const a of near(xs, x))
      for (const b of near(ys, (y + v) / 2, Infinity))
        for (const a2 of near(xs, u)) {
          if (a2 === a) continue
          consider([[a, y], [a, b], [a2, b], [a2, v]])
        }
    for (const b of near(ys, y))
      for (const a of near(xs, (x + u) / 2, Infinity))
        for (const b2 of near(ys, v)) {
          if (b2 === b) continue
          consider([[x, b], [a, b], [a, b2], [u, b2]])
        }
  }
  // Terminal-relative tier: the first turn is taken from the tracks nearest
  // the start (a feedback wire leaving a block's side must go beside that
  // block before turning), the last from the tracks nearest the end. The
  // middle track comes from every horizontal/vertical track. Automatic plans
  // only, after every simpler shape failed; the midpoint-based tiers above
  // cannot reach tracks that hug one terminal on a wide plan.
  if (!best && extended) {
    const near = (tracks, c, n) =>
      [...tracks].sort((a, b) => Math.abs(a - c) - Math.abs(b - c)).slice(0, n)
    for (const a of near(xs, x, 12)) for (const b of ys) consider([[a, y], [a, b], [u, b]])
    for (const b of near(ys, y, 12)) for (const a of xs) consider([[x, b], [a, b], [a, v]])
    for (const a of near(xs, u, 12)) for (const b of ys) consider([[x, b], [a, b], [a, v]])
    for (const b of near(ys, v, 12)) for (const a of xs) consider([[a, y], [a, b], [u, b]])
  }
  if (!best && !parent && extended) {
    minInterior = 4
    for (const a of [...xs].sort((p, q) => Math.abs(p - (x + u) / 2) - Math.abs(q - (x + u) / 2)).slice(0, 12))
      consider([
        [a, y],
        [a, v],
      ])
  }
  if (parent) return best && { via: best, cost }
  // Diagnostic (#30): the failing ends, obstacles and wires so far ride on
  // the error; a diagnostic drawing is never a generation result.
  if (!best) throw Object.assign(new Error('no automatic route ' + id), { diag: { id, start, end, obstacles, wires } })
  return best
}

// A branch starts strictly inside an earlier segment of this same net.
// The projected sink and a few interior tracks bound the search.
export function branchRoute(end, dst, obstacles, wires, stroke, id, extended = false) {
  let best
  const search = (dense) => {
  for (const parent of wires.filter((w) => w.id === id)) {
    const { x, y, w, h, vertical } = parent
    const length = vertical ? h : w
    const projection = vertical ? end[1] - y : end[0] - x
    // Dense samples along the parent segment only as a fallback.
    const extra = dense ? Array.from({ length: Math.min(24, Math.floor(length / 12)) }, (_, i) => 16 + i * 12) : []
    for (const d of new Set([
      ...extra,
      projection,
      // RT-010 / LAY-002: a sink port on the top or bottom edge cannot be
      // entered from a junction at its own height without a U-turn. Branch
      // before or after the projection so an L-shape is available.
      projection - 30,
      projection + 30,
      projection - 40,
      projection + 40,
      length / 2,
      length / 4,
      (3 * length) / 4,
      24,
      length - 24,
    ])) {
      if (d < 16 || length - d < 16) continue
      const start = vertical ? [x + w / 2, y + d] : [x + d, y + h / 2]
      const halo = { x: start[0] - 10, y: start[1] - 10, w: 20, h: 20 }
      if (wires.some((other) => other !== parent && overlaps(halo, other)))
        continue
      const candidate = findRoute(
        start,
        end,
        { w: 0, h: 0 },
        dst,
        obstacles,
        wires,
        stroke,
        id,
        parent,
        extended,
      )
      if (candidate && (!best || candidate.cost < best.cost))
        best = { ...candidate, start }
    }
  }
  }
  search(false)
  if (!best && extended) search(true)
  if (!best) throw Object.assign(new Error('no junction for ' + id), { diag: { id, start: end, end: dst, obstacles, wires } })
  return best
}
