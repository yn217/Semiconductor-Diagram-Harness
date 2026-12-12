// Shared helpers for the external-library PoCs (directive v0.10 §4): load a
// Circuit IR, convert a foreign layout into the harness layout format and
// measure it with the same metrics and rule engine as the own engine.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { inspect, visible, key, check } from '../../harness/model.js'
import { automatic } from '../../harness/hierarchy.js'
import { boxSize, width, bus } from '../../harness/layout.js'
import { evaluate } from '../../harness/quality.js'
import { layoutMetrics } from '../../harness/metrics.js'
import { render, svg, png } from '../../harness/render.js'
import { segments } from '../../harness/geometry.js'
import { recognize } from '../../harness/structure.js'
import { measureAll } from '../../harness/rules.js'
import { drawingGate } from '../../harness/hardgate.js'

export function load(ex) {
  const circuit = JSON.parse(readFileSync(join('examples', ex, 'circuit.json')))
  const plan = automatic(circuit.revision)
  const top = inspect(circuit, plan)
  return { circuit, top, nets: top.nets.filter(visible), structure: recognize(top) }
}
export const textSize = (n) => boxSize(n, {})
export const labelSize = (net) => ({ w: width(bus(net), 11) + 2, h: 14 })

const onSegment = ([x, y], [[a, b], [c, d]]) =>
  (a === c && x === a && y >= Math.min(b, d) && y <= Math.max(b, d)) ||
  (b === d && y === b && x >= Math.min(a, c) && x <= Math.max(a, c))

// Remove repeated and collinear points (foreign routers emit both).
export function clean(points) {
  const p = points.map(([x, y]) => [Math.round(x * 2) / 2, Math.round(y * 2) / 2])
  const out = []
  for (const q of p) {
    if (out.length && out.at(-1)[0] === q[0] && out.at(-1)[1] === q[1]) continue
    out.push(q)
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3)
      if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) out.splice(-2, 1)
      else break
    }
  }
  return out
}

// Multi-sink nets come back as one polyline per sink sharing a prefix. The
// harness format wants the first sink routed in full and every other sink
// as a branch from a junction on an earlier route of the same net.
export function toRoutes(top, perSink) {
  const routes = []
  for (const net of top.nets.filter(visible)) {
    const mine = perSink.filter((r) => r.net_id === net.id)
    const placed = []
    for (const [i, r] of mine.entries()) {
      const route = { net_id: net.id, points: r.points, stroke: r.stroke }
      if (mine.length > 1) route.sink = r.sink
      if (i) {
        // Last point of this polyline that still lies on an earlier route.
        const earlier = placed.flatMap((x) => segments(x.points))
        let k = 0
        const pts = r.points
        // A whole segment is shared only if one earlier segment holds both ends.
        while (k + 1 < pts.length && earlier.some((s) => onSegment(pts[k], s) && onSegment(pts[k + 1], s))) k++
        // Walk along segment k to the last shared coordinate.
        let j = pts[k]
        const [s, t] = [pts[k], pts[k + 1]]
        if (t) {
          const dx = Math.sign(t[0] - s[0]),
            dy = Math.sign(t[1] - s[1])
          let q = [...s]
          while ((q[0] !== t[0] || q[1] !== t[1]) && earlier.some((e) => onSegment([q[0] + dx * 0.5, q[1] + dy * 0.5], e))) q = [q[0] + dx * 0.5, q[1] + dy * 0.5]
          j = q
        }
        route.points = clean([j, ...pts.slice(k + 1)])
        route.junction = [...j]
      }
      placed.push(route)
      routes.push(route)
    }
  }
  return routes
}

// Measure a converted layout. Geometry issues and topology errors are
// reported, not thrown, so that a library's defects show up as numbers.
export function measure(top, l) {
  const out = {}
  try {
    const r = evaluate(top, l)
    Object.assign(out, {
      crossings: r.metrics.crossings,
      missing_arrows: r.metrics.missingArrows,
      geometry_issues: r.issues.length,
      issue_kinds: [...new Set(r.issues.map((i) => i.rule + ' ' + i.message.split(' ')[0]))].slice(0, 6),
    })
  } catch (e) {
    out.topology_error = e.message
  }
  // Hard gate (docs/30) on the same layout and its rendered SVG.
  const g = drawingGate(top, l)
  out.hard_gate = g.legal ? 'LEGAL' : 'ILLEGAL'
  out.hard_counts = g.counts
  out.hard_examples = g.violations.slice(0, 8).map((x) => x.rule + ' ' + x.id + ' ' + x.message)
  // Same per-view facts the rule engine uses (RT-002 shared segments etc.).
  try {
    const [v] = measureAll([['poc', { top, l }]])
    for (const k of ['shared_segments', 'frame_overlaps', 'misattributed_labels', 'stroke_inversions'])
      if (Array.isArray(v[k])) out[k] = v[k].length
  } catch (e) {
    out.rule_facts_error = e.message
  }
  try {
    Object.assign(out, layoutMetrics(top, l))
  } catch (e) {
    out.metrics_error = e.message
  }
  delete out.lanes
  delete out.group_whitespace
  return out
}

export function save(dir, name, top, l, result) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, name + '.layout.json'), JSON.stringify(l))
  try {
    const s = svg(render(top, l))
    writeFileSync(join(dir, name + '.svg'), s)
    writeFileSync(join(dir, name + '.png'), png(s))
  } catch (e) {
    result.render_error = e.message
  }
  writeFileSync(join(dir, name + '.metrics.json'), JSON.stringify(result, null, 1))
}

export function headingRects(top, groups) {
  return Object.fromEntries(
    top.groups.filter((g) => groups[g.id]).map((g) => [g.id, { x: groups[g.id].x + 5, y: groups[g.id].y + 2, w: width(g.label, 11) + 2, h: 14 }]),
  )
}
export { key, check, visible }
