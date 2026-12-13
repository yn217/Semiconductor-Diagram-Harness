// Visual quality measures (docs/33). Hard gates say a drawing is legal; these
// say how it reads. Measured on the layout only, never used to change the IR.
import { segments } from './geometry.js'
import { labelReport } from './labels.js'

const len = ([[a, b], [c, d]]) => Math.abs(c - a) + Math.abs(d - b)
const round = (x) => Math.round(x * 100) / 100

export function visualMetrics(l, top) {
  const routes = l.routes
  // Visual Ink: drawn wire area (stroke × length); a double line or a
  // detour costs ink, a bundle trunk saves it.
  const ink = routes.reduce((t, r) => t + segments(r.points).reduce((s, g) => s + len(g), 0) * r.stroke, 0)
  // Label Ambiguity: bus labels violating any LBL-001 attribution condition.
  const ambiguous = labelReport(routes).filter((x) => x.issues.length).length
  // Local density: the most wire length inside one 40 px cell (concentration).
  const cell = 40, grid = new Map()
  for (const r of routes)
    for (const [[a, b], [c, d]] of segments(r.points)) {
      const n = Math.max(1, Math.ceil(len([[a, b], [c, d]]) / 4))
      for (let i = 0; i < n; i++) {
        const x = a + ((c - a) * (i + 0.5)) / n, y = b + ((d - b) * (i + 0.5)) / n
        const k = Math.floor(x / cell) + ',' + Math.floor(y / cell)
        grid.set(k, (grid.get(k) ?? 0) + len([[a, b], [c, d]]) / n)
      }
    }
  const peakDensity = round(Math.max(0, ...grid.values()) / cell)
  // Detours: the LAY-002 criterion on the layout alone (length over the
  // Manhattan distance of its ends by more than max(24 px, 25 %)). A
  // feedback loop counts too; it is the same for every candidate of a
  // circuit, so comparisons stay fair.
  const detours = routes.filter((r) => {
    const [a, b] = r.points[0], [c, d] = r.points.at(-1)
    const m = Math.abs(c - a) + Math.abs(d - b)
    return segments(r.points).reduce((s, g) => s + len(g), 0) - m > Math.max(24, 0.25 * m)
  }).length
  // Port alignment: share of routes drawn as one straight segment.
  const straight = routes.length ? round(routes.filter((r) => r.points.length === 2).length / routes.length) : 1
  return { ink: Math.round(ink), ambiguousLabels: ambiguous, peakDensity, detours, straight, repeatMismatch: top ? repeatMismatch(l, top) : 0, asymmetry: top ? asymmetry(l, top) : 0 }
}

// Repetition consistency: groups with the same member types (in declaration
// order) are repeats of one structure. Each must place its members at the
// same offsets from its frame, and its wires must enter and leave each member
// from the same directions. Returns the number of repeat groups that differ
// from the first one of their kind.
function repeatMismatch(l, top) {
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const dir = ([[a, b], [c, d]]) => (c > a ? 'R' : c < a ? 'L' : d > b ? 'D' : 'U')
  const sig = (g) => {
    const fr = l.group_rects[g.id]
    if (!fr) return null
    return g.member_ids.map((id) => {
      const r = l.node_rects[id]
      if (!r) return 'missing'
      const ins = l.routes.filter((x) => (x.sink?.instance_id ?? top.nets.find((n) => n.id === x.net_id)?.sinks[0]?.instance_id) === id).map((x) => dir(segments(x.points).at(-1))).sort().join('')
      const outs = l.routes.filter((x) => !x.junction && top.nets.find((n) => n.id === x.net_id)?.source.instance_id === id).map((x) => dir(segments(x.points)[0])).sort().join('')
      return [inst.get(id)?.type, Math.round(r.x - fr.x), Math.round(r.y - fr.y), ins, outs].join(':')
    }).join('|')
  }
  const kinds = new Map()
  for (const g of top.groups) {
    const k = g.member_ids.map((id) => inst.get(id)?.type).join(',')
    kinds.set(k, [...(kinds.get(k) ?? []), g])
  }
  let bad = 0
  for (const gs of kinds.values()) {
    if (gs.length < 2) continue
    const first = sig(gs[0])
    for (const g of gs.slice(1)) if (sig(g) !== first) bad++
  }
  return bad
}

// Symmetry (docs/33): pairs of groups with the same member types whose
// placements are neither a translated copy nor a left/right mirror image of
// each other (member type and box position relative to the group frame,
// 2 px tolerance). Wires are not compared.
function asymmetry(l, top) {
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  // Box centres relative to the group's mean centre, 8 px cells; sizes are
  // not compared (labels such as Full / Empty compare differ in width).
  const shape = (g, mirror) => {
    const rs = g.member_ids.map((id) => l.node_rects[id])
    if (rs.some((r) => !r)) return 'missing'
    const cs = rs.map((r) => [r.x + r.w / 2, r.y + r.h / 2])
    const mx = cs.reduce((t, c) => t + c[0], 0) / cs.length, my = cs.reduce((t, c) => t + c[1], 0) / cs.length
    return g.member_ids
      .map((id, i) => [inst.get(id)?.type, Math.round(((mirror ? -1 : 1) * (cs[i][0] - mx)) / 8), Math.round((cs[i][1] - my) / 8)].join(':'))
      .sort()
      .join('|')
  }
  const kinds = new Map()
  for (const g of top.groups) {
    const k = g.member_ids.map((id) => inst.get(id)?.type).sort().join(',')
    kinds.set(k, [...(kinds.get(k) ?? []), g])
  }
  let bad = 0
  for (const gs of kinds.values())
    for (let i = 1; i < gs.length; i++) {
      const a = shape(gs[0], false)
      if (shape(gs[i], false) !== a && shape(gs[i], true) !== a) bad++
    }
  return bad
}
