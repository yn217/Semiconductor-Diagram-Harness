// Lane grid template (#30): k parallel lanes of the same chain of resource
// types (e.g. subtract -> exp -> scale per vector element) whose results are
// combined by shared resources (reduction trees) that may feed back into all
// lanes (broadcast of a row max or 1/sum). Lanes are rows, chain stages are
// columns; x of every resource follows its longest-path layer over the
// visible nets (feedback broken by DFS), so the shared resources sit in a
// band under the lanes in the column of their data-flow step, and broadcast
// results climb straight up into the lane columns. Generic: the lanes are
// found from the IR's connectivity and types, never from ids.
import { visible, key } from './model.js'
import { boxSize } from './layout.js'

export function laneGridPlan(top, plan, opt = {}) {
  const { colGap = 56, rowGap = 26, bandGap = 40 } = opt
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const nets = top.nets.filter(visible)
  const edges = nets.flatMap((n) => n.sinks.map((s) => ({ n, s, from: n.source.instance_id, to: s.instance_id })))
  const succ = (id) => [...new Set(edges.filter((e) => e.from === id).map((e) => e.to))]
  const pred = (id) => [...new Set(edges.filter((e) => e.to === id).map((e) => e.from))]
  const type = (id) => inst.get(id)?.type
  // Lane heads: k >= 3 resources of one type, each fed by its own net from a
  // common source (one net per head).
  let lanes = null
  for (const n of top.instances) {
    const outs = nets.filter((x) => x.source.instance_id === n.id)
    const heads = new Map()
    for (const x of outs)
      for (const s of x.sinks) {
        const t = type(s.instance_id)
        if (!t || t === 'boundary') continue
        heads.set(t, [...(heads.get(t) ?? []), s.instance_id])
      }
    for (const ids of heads.values()) {
      const u = [...new Set(ids)]
      if (u.length >= 3 && u.length === ids.length && (!lanes || u.length > lanes.length)) lanes = u.map((id) => [id])
    }
  }
  if (!lanes) return null
  // Extend every lane by the successor of the same type that only that lane
  // owns (a resource shared by lanes, e.g. an adder of two lanes, ends it).
  for (;;) {
    const next = lanes.map((l) => succ(l.at(-1)).filter((v) => !lanes.some((m) => m.includes(v)) && pred(v).every((p) => !lanes.some((m) => m !== l && m.includes(p)))))
    const t = next[0].map(type)
    const pick = next.map((cands) => cands.filter((v) => t.includes(type(v))))
    const common = t.find((tt) => pick.every((c) => c.filter((v) => type(v) === tt).length === 1))
    if (!common) break
    lanes.forEach((l, i) => l.push(pick[i].find((v) => type(v) === common)))
  }
  if (lanes[0].length < 2) return null
  const inLane = new Map(lanes.flatMap((l, i) => l.map((id, s) => [id, [i, s]])))
  // Layers: longest path, back edges (DFS) removed.
  const state = new Map(),
    back = new Set()
  const visit = (v) => {
    state.set(v, 1)
    for (const e of edges.filter((x) => x.from === v)) {
      if (state.get(e.to) === 1) back.add(e)
      else if (!state.get(e.to)) visit(e.to)
    }
    state.set(v, 2)
  }
  for (const n of top.instances) if (!pred(n.id).length) visit(n.id)
  for (const n of top.instances) if (!state.get(n.id)) visit(n.id)
  const fwd = edges.filter((e) => !back.has(e))
  const layer = new Map(top.instances.map((n) => [n.id, 0]))
  for (let changed = true; changed; ) {
    changed = false
    for (const e of fwd)
      if (layer.get(e.to) < layer.get(e.from) + 1) {
        layer.set(e.to, layer.get(e.from) + 1)
        changed = true
      }
  }
  // All lanes share their stage's layer (the deepest of the stage).
  for (let s = 0; s < lanes[0].length; s++) {
    const d = Math.max(...lanes.map((l) => layer.get(l[s])))
    for (const l of lanes) layer.set(l[s], d)
  }
  const size = (id) => boxSize(inst.get(id), null)
  const depth = Math.max(...layer.values()) + 1
  const colW = Array.from({ length: depth }, (_, k) => Math.max(40, ...top.instances.filter((n) => layer.get(n.id) === k).map((n) => size(n.id).w)))
  const colX = []
  let x = 0
  for (let k = 0; k < depth; k++) {
    colX.push(x + colW[k] / 2)
    x += colW[k] + colGap
  }
  const centers = {}
  const rowH = Math.max(...lanes.flat().map((id) => size(id).h)) + rowGap
  lanes.forEach((l, i) => l.forEach((id) => (centers[id] = [colX[layer.get(id)], i * rowH])))
  const laneBottom = (lanes.length - 1) * rowH + rowH / 2
  // Everything else: per column, stacked under the lanes in DFS order.
  const lanesMid = ((lanes.length - 1) * rowH) / 2
  const bottom = new Map(),
    top_ = new Map()
  for (const n of top.instances) {
    if (inLane.has(n.id)) continue
    const k = layer.get(n.id)
    const s = size(n.id)
    // Boundary ports and the lanes' common source sit level with the lanes;
    // shared resources go to the band (lane wires pass above them).
    // (one net per lane head, not a broadcast of one net to all heads)
    const headNets = new Set(nets.filter((x) => x.source.instance_id === n.id && x.sinks.some((t) => lanes.some((l) => l[0] === t.instance_id))).map((x) => x.id))
    const feedsHeads = lanes.every((l) => pred(l[0]).includes(n.id)) && headNets.size === lanes.length
    if ((type(n.id) === 'boundary' || feedsHeads) && !lanes.some((l) => l.some((id) => layer.get(id) === k))) {
      centers[n.id] = [colX[k], lanesMid]
      continue
    }
    // split: shared steps before the first lane stage go to a band above.
    if (opt.split && k < layer.get(lanes[0][0])) {
      top_.set(k, [...(top_.get(k) ?? []), n.id])
      continue
    }
    const y = bottom.get(k) ?? laneBottom + bandGap
    centers[n.id] = [colX[k], y + s.h / 2]
    bottom.set(k, y + s.h + rowGap)
  }
  // The band above keeps lane order: its first member at the top, so the
  // wires from the lanes' source climb without crossing.
  for (const [k, ids] of top_) {
    const total = ids.reduce((t, id) => t + size(id).h, 0) + rowGap * (ids.length - 1)
    let y = -rowH / 2 - bandGap - total
    for (const id of ids) {
      centers[id] = [colX[k], y + size(id).h / 2]
      y += size(id).h + rowGap
    }
  }
  // Tree alignment: a band resource alone in its column, fed only by band
  // resources, sits at the mean height of its inputs (the root between its
  // leaves), in column order so chains follow (root -> register -> 1/x).
  const band = (id) => !inLane.has(id) && type(id) !== 'boundary' && centers[id]
  const order = top.instances.map((n) => n.id).filter(band).sort((a, b) => layer.get(a) - layer.get(b))
  for (const id of order) {
    const ps = pred(id).filter((p) => !back.has(edges.find((e) => e.from === p && e.to === id)))
    const alone = order.filter((o) => layer.get(o) === layer.get(id)).length === 1
    if (alone && ps.length && ps.every(band)) centers[id][1] = ps.reduce((t, p) => t + centers[p][1], 0) / ps.length
  }
  // Pins: side from relative position; on one side, ordered by the peer's
  // coordinate across that side (16 px pitch).
  const pins = {}
  const side = (u, v) => {
    const [ax, ay] = centers[u], [bx, by] = centers[v]
    // Between columns: left/right (wires turn in the column gap); inside a
    // column: top/bottom.
    return Math.abs(bx - ax) > 1 ? (bx > ax ? 'right' : 'left') : by > ay ? 'bottom' : 'top'
  }
  const opp = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }
  const bySide = new Map()
  const put = (k, id, s) => {
    pins[k] = { side: s, offset: 0 }
    const kk = id + '|' + s
    bySide.set(kk, [...new Set([...(bySide.get(kk) ?? []), k])])
  }
  for (const e of edges) {
    const s = side(e.from, e.to)
    if (!pins[key(e.n.source)]) put(key(e.n.source), e.from, s)
    put(key(e.s), e.to, opp[s])
  }
  for (const [kk, keys] of bySide) {
    const s = kk.split('|')[1]
    const at = (k) => {
      const e = edges.find((x) => key(x.s) === k) ?? edges.find((x) => key(x.n.source) === k)
      const peer = key(e.s) === k ? e.from : e.to
      return centers[peer][['left', 'right'].includes(s) ? 1 : 0]
    }
    keys.sort((a, b) => at(a) - at(b))
    keys.forEach((k, i) => (pins[k].offset = keys.length > 1 ? (i - (keys.length - 1) / 2) * 16 : 0))
    // A lane wire stays straight along its row (offset 0); the one other
    // input on that side (a broadcast) moves 16 px toward its source.
    const id = kk.split('|')[0]
    const peerOf = (k) => {
      const e = edges.find((x) => key(x.s) === k) ?? edges.find((x) => key(x.n.source) === k)
      return key(e.s) === k ? e.from : e.to
    }
    const laneKey = keys.find((k) => inLane.has(id) && inLane.has(peerOf(k)) && inLane.get(peerOf(k))[0] === inLane.get(id)[0])
    if (laneKey && keys.length === 2 && ['left', 'right'].includes(s)) {
      const other = keys.find((k) => k !== laneKey)
      pins[laneKey].offset = 0
      pins[other].offset = centers[peerOf(other)][1] > centers[id][1] ? 16 : -16
    }
  }
  const round = Object.fromEntries(Object.entries(centers).map(([id, [a, b]]) => [id, [Math.round(a), Math.round(b)]]))
  // Nets inside a band (between shared resources) are routed first: short
  // and boxed in, they must not lose their path to the lanes' branch wires.
  const shared = (id) => !inLane.has(id) && type(id) !== 'boundary'
  const route_first = nets.filter((x) => shared(x.source.instance_id) && x.sinks.every((t) => shared(t.instance_id))).map((x) => x.id)
  return { ...plan, centers: round, pins: { ...pins, ...(plan.pins ?? {}) }, route_first: [...(plan.route_first ?? []), ...route_first], lanegrid: { lanes } }
}
