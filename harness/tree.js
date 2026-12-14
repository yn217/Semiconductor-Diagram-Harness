// Reduction tree template (docs/32). An in-tree of instances (each instance
// feeds at most one other instance) with two or more multi-input nodes, e.g.
// an adder tree, is drawn left to right by depth: leaves stacked in a column
// in tree order, each inner node at the mean height of its inputs, input
// pins ordered by the heights of the wires that enter them. Generic: no ids
// or coordinates; the IR is only read.
import { visible, key } from './model.js'
import { boxSize } from './layout.js'

export function treePlan(top, plan, opt = {}) {
  const { colGap = 64, rowGap = 22, groupGap = 30 } = opt
  const nets = top.nets.filter(visible)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const consumers = new Map(top.instances.map((n) => [n.id, new Set()]))
  const inputs = new Map(top.instances.map((n) => [n.id, []])) // [childId, sinkKey]
  for (const n of nets) {
    const s = n.source.instance_id
    if (!inst.has(s)) return null
    for (const t of n.sinks) {
      if (!inst.has(t.instance_id) || t.instance_id === s) return null
      consumers.get(s).add(t.instance_id)
      inputs.get(t.instance_id).push([s, key(t), key(n.source)])
    }
  }
  if ([...consumers.values()].some((c) => c.size > 1)) return null
  const reducers = top.instances.filter((n) => new Set(inputs.get(n.id).map(([c]) => c)).size >= 2)
  if (reducers.length < 2) return null
  const roots = top.instances.filter((n) => consumers.get(n.id).size === 0)
  if (roots.length !== 1) return null
  // Order: depth-first from the root, children in declared port order.
  const order = [], depth = new Map(), seen = new Set()
  const visit = (id) => {
    if (seen.has(id)) return false
    seen.add(id)
    const kids = [...new Set(inputs.get(id).map(([c]) => c))]
    let d = 0
    for (const c of kids) {
      if (!visit(c)) return false
      d = Math.max(d, depth.get(c) + 1)
    }
    depth.set(id, kids.length ? d : 0)
    order.push(id)
    return true
  }
  if (!visit(roots[0].id) || seen.size !== top.instances.length) return null
  // Pins: inputs on the left, output on the right.
  const pins = {}
  const spread = (keys, side) => {
    const p = keys.length > 2 ? 24 : 16
    keys.forEach((k, i) => (pins[k] = { side, offset: keys.length > 1 ? (i - (keys.length - 1) / 2) * p : 0 }))
  }
  // Leaves get rows in depth-first order; an inner node sits at the mean.
  const owner = new Map()
  for (const g of top.groups) for (const id of g.member_ids) if (!owner.has(id)) owner.set(id, g.id)
  const size = (id) => boxSize(inst.get(id), pins)
  for (const id of order) {
    const outs = nets.filter((n) => n.source.instance_id === id).map((n) => key(n.source))
    spread([...new Set(outs)], 'right')
  }
  const y = new Map()
  let cursor = 0, lastGroup
  for (const id of order) {
    const kids = [...new Set(inputs.get(id).map(([c]) => c))]
    if (kids.length) {
      // Input pins in the order of the children's heights (no crossing).
      const keys = [...inputs.get(id)].sort((a, b) => y.get(a[0]) - y.get(b[0])).map(([, k]) => k)
      spread([...new Set(keys)], 'left')
      y.set(id, kids.reduce((t, c) => t + y.get(c), 0) / kids.length)
      continue
    }
    const h = size(id).h
    if (lastGroup !== undefined && owner.get(id) !== lastGroup) cursor += groupGap
    y.set(id, cursor + h / 2)
    cursor += h + rowGap
    lastGroup = owner.get(id)
  }
  // Columns by depth: x from the widest box of each column.
  const cols = Math.max(...depth.values()) + 1
  const colW = Array.from({ length: cols }, (_, d) => Math.max(...order.filter((id) => depth.get(id) === d).map((id) => size(id).w)))
  const colX = []
  colW.reduce((x, w, d) => ((colX[d] = x + w / 2), x + w + colGap), 0)
  const centers = Object.fromEntries(order.map((id) => [id, [Math.round(colX[depth.get(id)]), Math.round(y.get(id))]]))
  // A single input enters straight: snap the parent's pin height to it.
  return { ...plan, centers, pins: { ...pins, ...(plan.pins ?? {}) }, tree: { root: roots[0].id } }
}
