import { key, visible, check } from './model.js'
import { anchor, segments, pinPoint } from './geometry.js'

const equal = (p, q) => p && q && p[0] === q[0] && p[1] === q[1]
function interior([x, y], [[a, b], [u, v]]) {
  return a === u
    ? x === a && y > Math.min(b, v) && y < Math.max(b, v)
    : y === b && x > Math.min(a, u) && x < Math.max(a, u)
}

// Reconstruct the tree from the persisted geometry instead of trusting the
// routing order to imply connectivity. A dot must have exactly one parent.
export function verifyRoutes(top, l, pins = {}) {
  const expected = top.nets.filter(visible)
  const endpoints = new Set(),
    seen = new Map(),
    tracks = []
  function terminal(end, p, next) {
    const id = key(end),
      r = l.node_rects[end.instance_id]
    const midpoint = [r.x + r.w / 2, r.y + r.h / 2]
    const pin = pins[id]
    const expected = pin ? pinPoint(r, pin) : anchor(midpoint, next, r, id)
    const outward =
      (p[0] === r.x && next[0] < p[0]) ||
      (p[0] === r.x + r.w && next[0] > p[0]) ||
      (p[1] === r.y && next[1] < p[1]) ||
      (p[1] === r.y + r.h && next[1] > p[1])
    check(
      outward &&
        !endpoints.has(id) &&
        equal(l.port_positions[id], p) &&
        equal(expected, p),
      'terminal mismatch ' + id,
    )
    endpoints.add(id)
  }
  for (const net of expected) {
    const paths = l.routes.filter((r) => r.net_id === net.id)
    check(paths.length === net.sinks.length, 'sink count ' + net.id)
    const sinks = new Set(net.sinks.map(key))
    for (const [i, r] of paths.entries()) {
      const path = r.points,
        start = path[0],
        sink = r.sink ?? net.sinks[0]
      check(
        (paths.length === 1 || r.sink) && sinks.delete(key(sink)),
        'unexpected sink ' + net.id,
      )
      terminal(sink, path.at(-1), path.at(-2))
      if (i === 0) {
        check(!r.junction, 'junction on root ' + net.id)
        terminal(net.source, start, path[1])
      } else {
        let parents = tracks.filter((t) => interior(start, t.pair))
        // IFB-007: an indexed bundle's tap may also leave a bend of its own
        // trunk (a T at the hub corner); both segments there are this net's.
        if (net.indexed && !parents.length) {
          const at = tracks.filter((t) => t.id === net.id && (equal(start, t.pair[0]) || equal(start, t.pair[1])))
          if (at.length === 2) parents = [at[0]]
        }
        check(
          equal(start, r.junction) &&
            parents.length === 1 &&
            parents[0].id === net.id &&
            !seen.has(start.join(',')),
          'invalid junction ' + net.id,
        )
        seen.set(start.join(','), start)
      }
      for (const pair of segments(path)) {
        const [[x, y], [u, v]] = pair
        check((x === u) !== (y === v), 'non-orthogonal ' + net.id)
        for (const dot of seen.values()) {
          const branchStart =
            r.junction && pair[0] === start && equal(dot, start)
          check(
            branchStart ||
              (!interior(dot, pair) &&
                !equal(dot, pair[0]) &&
                !equal(dot, pair[1])),
            'junction crossing ' + net.id,
          )
        }
        tracks.push({ pair, id: net.id })
      }
    }
  }
  check(
    l.routes.length === expected.reduce((n, r) => n + r.sinks.length, 0),
    'extra route',
  )
  check(
    Object.keys(l.port_positions).length === endpoints.size,
    'extra terminal',
  )
}
