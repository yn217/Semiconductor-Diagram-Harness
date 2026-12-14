// Project each endpoint to the instance visible at the top of its hierarchy.
export function measureStateProximity(root, semanticReport, layout) {
  const project = endpoint => {
    const prefix = root + '/'
    if (!endpoint.instance_id.startsWith(prefix)) return null
    return endpoint.instance_id.slice(prefix.length).split('/')[0]
  }
  const pairs = new Map()
  const unresolved = []
  for (const state of semanticReport.state_dependencies) {
    for (const dependency of state.dependencies) {
      for (const link of dependency.links) {
        const from = project(link.source)
        const to = project(link.sink)
        if (from && from === to) continue
        const a = layout.node_rects[from]
        const b = layout.node_rects[to]
        if (!from || !to || !a || !b) {
          unresolved.push({ state: state.id, role: dependency.role, segments: link.segments })
          continue
        }
        const key = JSON.stringify([from, to].sort())
        if (!pairs.has(key)) {
          const gap = Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w)
            + Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h)
          pairs.set(key, { instances: JSON.parse(key), gap_px: gap, evidence: [] })
        }
        pairs.get(key).evidence.push({ state: state.id, role: dependency.role, segments: link.segments })
      }
    }
  }
  const measured = [...pairs.values()]
  return { pairs: measured, total_gap_px: measured.reduce((sum, pair) => sum + pair.gap_px, 0), unresolved }
}
