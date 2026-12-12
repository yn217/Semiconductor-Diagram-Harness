// Parallel lane template (docs/32). A split hub (e.g. a VC demux) feeds two
// or more declared groups (lanes), each lane drives one merge hub (e.g. a VC
// MUX): split on the left, lanes stacked with the same inner arrangement,
// merge on the right, the chains before the split and after the merge in
// line with them. A lane member that only taps the lane's output net (e.g. a
// route compute reading the queue head) sits below and right of its driver,
// so the lane's own wire runs straight to the merge. Generic: no ids or
// coordinates; the IR is only read.
import { visible, key } from './model.js'
import { boxSize } from './layout.js'

export function parallelPlan(top, plan, opt = {}) {
  const { laneGap = 34, colGap = 64, tapGap = 22 } = opt
  const nets = top.nets.filter(visible)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const owner = new Map()
  for (const g of top.groups) for (const id of g.member_ids) if (!owner.has(id)) owner.set(id, g.id)
  // Split: a node whose visible outputs enter 2+ groups, one net per group.
  const groupsFed = (id) => nets.filter((n) => n.source.instance_id === id && n.sinks.length === 1 && owner.has(n.sinks[0].instance_id) && !owner.has(id))
  const groupsFeeding = (id) => nets.filter((n) => owner.has(n.source.instance_id) && !owner.has(id) && n.sinks.some((s) => s.instance_id === id))
  const split = top.instances.find((n) => new Set(groupsFed(n.id).map((e) => owner.get(e.sinks[0].instance_id))).size >= 2)
  if (!split) return null
  const lanes = [...new Set(groupsFed(split.id).map((e) => owner.get(e.sinks[0].instance_id)))]
  const merge = top.instances.find((n) => n.id !== split.id && lanes.every((g) => groupsFeeding(n.id).some((e) => owner.get(e.source.instance_id) === g)))
  if (!merge) return null
  // Every visible net touching a lane: from the split, to the merge (with
  // inner taps allowed), or inside the lane.
  for (const n of nets) {
    const ends = [n.source.instance_id, ...n.sinks.map((s) => s.instance_id)]
    const ls = new Set(ends.map((e) => owner.get(e)).filter(Boolean))
    if (!ls.size) continue
    if (ls.size > 1) return null
    if (ends.some((e) => !owner.has(e) && e !== split.id && e !== merge.id)) return null
  }
  const pins = {}
  const spread = (keys, side, pitch) => {
    const p = pitch ?? (keys.length > 2 ? 24 : 16)
    keys.forEach((k, i) => (pins[k] = { side, offset: keys.length > 1 ? (i - (keys.length - 1) / 2) * p : 0 }))
  }
  // Lane inner arrangement: the entry (fed by the split) and taps.
  const laneOf = (g) => {
    const members = top.groups.find((x) => x.id === g).member_ids
    const entryNet = groupsFed(split.id).find((e) => owner.get(e.sinks[0].instance_id) === g)
    const entry = entryNet.sinks[0].instance_id
    const out = nets.find((n) => owner.get(n.source.instance_id) === g && n.sinks.some((s) => s.instance_id === merge.id))
    const driver = out.source.instance_id
    const taps = out.sinks.filter((s) => s.instance_id !== merge.id).map((s) => s.instance_id)
    const rest = members.filter((id) => id !== entry && id !== driver && !taps.includes(id))
    // Only shapes made of an entry/driver, its taps and control-only members.
    if (rest.some((id) => nets.some((n) => n.source.instance_id === id || n.sinks.some((s) => s.instance_id === id)))) return null
    return { g, entry, driver, taps, entryNet, out, rest }
  }
  const L = lanes.map(laneOf)
  if (L.some((l) => !l || l.entry !== l.driver)) return null
  for (const l of L) {
    pins[key(l.entryNet.sinks[0])] = { side: 'left', offset: 0 }
    pins[key(l.out.source)] = { side: 'right', offset: 0 }
    for (const t of l.out.sinks) if (t.instance_id !== merge.id) pins[key(t)] = { side: 'top', offset: 0 }
  }
  spread(L.map((l) => key(l.entryNet.source)), 'right')
  spread(L.map((l) => key(l.out.sinks.find((s) => s.instance_id === merge.id))), 'left')
  // Chains before the split and after the merge (single paths only).
  const chain = (start, back) => {
    const out = []
    let cur = start
    for (;;) {
      const e = nets.filter((n) => (back ? n.sinks.some((s) => s.instance_id === cur) : n.source.instance_id === cur))
      if (e.length !== 1) break
      const nxt = back ? e[0].source.instance_id : e[0].sinks.length === 1 ? e[0].sinks[0].instance_id : null
      if (!nxt || owner.has(nxt) || out.includes(nxt) || nxt === split.id || nxt === merge.id) break
      const n = e[0]
      if (back) (pins[key(n.source)] = { side: 'right', offset: 0 }), (pins[key(n.sinks[0])] ??= { side: 'left', offset: 0 })
      else (pins[key(n.source)] ??= { side: 'right', offset: 0 }), (pins[key(n.sinks[0])] = { side: 'left', offset: 0 })
      out.push(nxt)
      cur = nxt
    }
    return out
  }
  const before = chain(split.id, true), after = chain(merge.id, false)
  const placed = new Set([split.id, merge.id, ...before, ...after, ...L.flatMap((l) => [l.entry, ...l.taps, ...l.rest])])
  const loose = top.instances.filter((n) => !placed.has(n.id))
  if (loose.some((n) => nets.some((e) => e.source.instance_id === n.id || e.sinks.some((s) => s.instance_id === n.id)))) return null
  const size = (id) => boxSize(inst.get(id), pins)
  // Lanes: rows of equal pitch; each lane's driver at the same x.
  const laneH = Math.max(...L.map((l) => size(l.entry).h + (l.taps.length ? tapGap + Math.max(...l.taps.map((t) => size(t).h)) : 0) + Math.max(0, ...l.rest.map((r) => size(r).h + 12))))
  const pitch = laneH + 22 + laneGap // group pad + heading + gap
  const centers = {}
  const xSplit = 0
  const xLane = xSplit + size(split.id).w / 2 + colGap + Math.max(...L.map((l) => size(l.entry).w)) / 2
  const tapW = Math.max(0, ...L.flatMap((l) => l.taps.map((t) => size(t).w)))
  const laneRight = xLane + Math.max(...L.map((l) => size(l.entry).w)) / 2 + (tapW ? 24 + tapW : 0)
  const xMerge = laneRight + colGap + size(merge.id).w / 2
  L.forEach((l, i) => {
    const y = i * pitch
    const eh = size(l.entry).h
    centers[l.entry] = [xLane, y]
    let ty = y + eh / 2 + tapGap
    for (const t of l.taps) {
      const { w, h } = size(t)
      centers[t] = [xLane + size(l.entry).w / 2 + 24 + w / 2, ty + h / 2]
      ty += h + 12
    }
    let ry = Math.max(ty, y + eh / 2 + 12)
    for (const r of l.rest) {
      const { h } = size(r)
      centers[r] = [xLane, ry + h / 2]
      ry += h + 12
    }
  })
  const midY = ((L.length - 1) * pitch) / 2
  centers[split.id] = [xSplit, midY]
  centers[merge.id] = [xMerge, midY]
  let x = xSplit - size(split.id).w / 2
  for (const id of before) {
    x -= colGap + size(id).w
    centers[id] = [x + size(id).w / 2, midY]
  }
  x = xMerge + size(merge.id).w / 2
  for (const id of after) {
    centers[id] = [x + colGap + size(id).w / 2, midY]
    x += colGap + size(id).w
  }
  // Ungrouped control-only resources: a row above the lanes, left aligned.
  let cx = Math.min(...Object.entries(centers).map(([id, [px]]) => px - size(id).w / 2))
  const topY = -size(L[0].entry).h / 2 - 22 - 40
  for (const n of loose) {
    const { w } = size(n.id)
    centers[n.id] = [cx + w / 2, topY]
    cx += w + 24
  }
  const round = Object.fromEntries(Object.entries(centers).map(([id, [a, b]]) => [id, [Math.round(a), Math.round(b)]]))
  return { ...plan, centers: round, pins: { ...pins, ...(plan.pins ?? {}) }, lanes: { split: split.id, merge: merge.id } }
}
