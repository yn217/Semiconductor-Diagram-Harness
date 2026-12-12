// Regular arrays (docs/32 D): instances of one module_ref, 3 or more, with
// identical external driver and receiver sets. Leaf instances without a
// module_ref form an array the same way when they share one primitive type
// (e.g. the tag and data RAMs of a set-associative way array): the identical
// driver and receiver sets, not the name, make them one array. Shared by the comb template
// and the indexed-bundle view planner.
import { visible } from './model.js'

export function arrayOf(top, min = 3) {
  const nets = top.nets.filter(visible)
  const byRef = new Map()
  for (const n of top.instances) if (n.module_ref) byRef.set(n.module_ref, [...(byRef.get(n.module_ref) ?? []), n.id])
  for (const n of top.instances) if (!n.module_ref && n.type) byRef.set('type:' + n.type, [...(byRef.get('type:' + n.type) ?? []), n.id])
  for (const ids of byRef.values()) {
    if (ids.length < min) continue
    const set = new Set(ids)
    const ends = ids.map((m) => {
      const d = new Set(), r = new Set()
      for (const n of nets) {
        // An indexed bundle drawn from a hub (view.js) keeps the logical
        // direction in n.flow: 'reverse' means the members drive the hub.
        const rev = n.flow === 'reverse'
        if (n.sinks.some((s) => s.instance_id === m) && !set.has(n.source.instance_id)) (rev ? r : d).add(n.source.instance_id)
        if (n.source.instance_id === m) for (const s of n.sinks) if (!set.has(s.instance_id)) r.add(s.instance_id)
      }
      return [[...d].sort().join(), [...r].sort().join()]
    })
    if (ends.some(([d, r]) => d !== ends[0][0] || r !== ends[0][1])) continue
    const drivers = ends[0][0] ? ends[0][0].split(',') : []
    const receivers = ends[0][1] ? ends[0][1].split(',') : []
    if (!drivers.length || !receivers.length || drivers.some((d) => receivers.includes(d))) continue
    return { members: ids, drivers, receivers }
  }
}

