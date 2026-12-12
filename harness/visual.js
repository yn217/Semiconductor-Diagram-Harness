// Visual quality measures (docs/33). Hard gates say a drawing is legal; these
// say how it reads. Measured on the layout only, never used to change the IR.
import { segments } from './geometry.js'
import { labelReport } from './labels.js'

const len = ([[a, b], [c, d]]) => Math.abs(c - a) + Math.abs(d - b)
const round = (x) => Math.round(x * 100) / 100

export function visualMetrics(l) {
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
  return { ink: Math.round(ink), ambiguousLabels: ambiguous, peakDensity, detours, straight }
}
