// Mirror template (docs/32, #21): two declared groups with the same multiset
// of instance types (e.g. the write and read clock domains of an async FIFO)
// are drawn as mirror images: group A on the left, group B on the right,
// ungrouped shared resources (e.g. the FIFO RAM) in a centre column.
// Inside a group, chains are ranked by longest path (feedback edges removed).
// A chain fed from the other group (a synchroniser) runs outward from the
// centre; the others run toward it. Generic: no ids or coordinates; the IR is
// only read. Pin sides follow the placed relative positions.
import { visible, key } from './model.js'
import { boxSize } from './layout.js'

export function mirrorPlan(top, plan, opt = {}) {
  const { colGap = 56, rowGap = 40, midGap = 90 } = opt
  if (top.groups.length !== 2) return null
  const [A, B] = top.groups
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const sig = (g) => g.member_ids.map((id) => inst.get(id)?.type).sort().join(',')
  if (sig(A) !== sig(B) || A.member_ids.length < 3) return null
  const owner = new Map()
  for (const g of [A, B]) for (const id of g.member_ids) owner.set(id, g.id)
  const nets = top.nets.filter(visible)
  const edges = nets.flatMap((n) => n.sinks.map((s) => ({ n, s, from: n.source.instance_id, to: s.instance_id })))
  // Both groups must exchange at least one net each way (a crossing pair).
  const cross = (g, h) => edges.some((e) => owner.get(e.from) === g.id && owner.get(e.to) === h.id)
  if (!cross(A, B) || !cross(B, A)) return null
  const middle = top.instances.filter((n) => n.type !== 'boundary' && !owner.has(n.id)).map((n) => n.id)
  const pins = {}
  const centers = {}
  const size = (id) => boxSize(inst.get(id), null)
  // Ranks inside a group: longest path over intra-group edges, DFS cycle break.
  function ranks(g) {
    const ids = g.member_ids
    const inner = edges.filter((e) => owner.get(e.from) === g.id && owner.get(e.to) === g.id && e.from !== e.to)
    const state = new Map(), back = new Set()
    const dfs = (u) => {
      state.set(u, 1)
      for (const e of inner.filter((x) => x.from === u)) {
        if (state.get(e.to) === 1) back.add(e)
        else if (!state.has(e.to)) dfs(e.to)
      }
      state.set(u, 2)
    }
    for (const id of ids) if (!state.has(id)) dfs(id)
    const fwd = inner.filter((e) => !back.has(e))
    const r = new Map(ids.map((id) => [id, 0]))
    for (let k = 0; k < ids.length; k++) for (const e of fwd) r.set(e.to, Math.max(r.get(e.to), r.get(e.from) + 1))
    // Chains: weakly connected components of the forward edges, cut at join
    // nodes (2+ forward inputs, e.g. a full/empty compare); a join is then
    // appended to the chain fed from the other group (its synchroniser).
    const indeg = (id) => fwd.filter((e) => e.to === id).length
    const joins = new Set(ids.filter((id) => indeg(id) > 1))
    const link = fwd.filter((e) => !joins.has(e.to))
    const comp = new Map()
    let c = 0
    for (const id of ids.filter((x) => !joins.has(x))) {
      if (comp.has(id)) continue
      const stack = [id]
      comp.set(id, c)
      while (stack.length) {
        const u = stack.pop()
        for (const e of link) for (const [a, b] of [[e.from, e.to], [e.to, e.from]]) if (a === u && !comp.has(b)) comp.set(b, c), stack.push(b)
      }
      c++
    }
    const other = g === A ? B : A
    const fedByOther = (k) => ids.some((id) => comp.get(id) === k && edges.some((e) => e.to === id && owner.get(e.from) === other.id))
    for (const j of joins) {
      const preds = fwd.filter((e) => e.to === j).map((e) => e.from).filter((p) => comp.has(p))
      const host = preds.find((p) => fedByOther(comp.get(p))) ?? preds[0]
      comp.set(j, comp.get(host))
      r.set(j, r.get(host) + 1)
    }
    // Ranks restart inside each chain.
    for (let k = 0; k < c; k++) {
      const m = Math.min(...ids.filter((id) => comp.get(id) === k).map((id) => r.get(id)))
      for (const id of ids) if (comp.get(id) === k) r.set(id, r.get(id) - m)
    }
    return { r, comp, count: c }
  }
  function placeGroup(g, side) {
    const { r, comp, count } = ranks(g)
    const other = g === A ? B : A
    const rows = []
    for (let k = 0; k < count; k++) {
      const ids = g.member_ids.filter((id) => comp.get(id) === k)
      const fedByOther = ids.some((id) => edges.some((e) => e.to === id && owner.get(e.from) === other.id))
      rows.push({ ids, outward: fedByOther })
    }
    // Chains toward the centre first (top), synchronisers below.
    rows.sort((a, b) => Number(a.outward) - Number(b.outward))

    // One column width for both groups, so the two sides mirror exactly.
    const colW = Math.max(...[...A.member_ids, ...B.member_ids].map((id) => size(id).w))
    let y = 0
    for (const row of rows) {
      // Room above each row for wires leaving upward (and the group heading).
      y += 24
      const byRank = new Map()
      for (const id of row.ids) byRank.set(r.get(id), [...(byRank.get(r.get(id)) ?? []), id])
      let h = 0
      for (const [rk, list] of byRank) {
        // Distance from the centre in columns.
        // Every chain starts at the centre: the pointer next to the shared
        // RAM it addresses, the synchroniser next to the domain it comes from.
        const d = rk
        const x = side * (midGap + colW / 2 + d * (colW + colGap))
        list.forEach((id, i) => {
          const s = size(id)
          centers[id] = [x, y + i * (s.h + 16) + s.h / 2]
          h = Math.max(h, (list.length - 1) * (s.h + 16) + s.h)
        })
      }
      y += h + rowGap
    }
    return y
  }
  const hA = placeGroup(A, -1)
  const hB = placeGroup(B, 1)
  // Centre column: shared resources stacked at mid height.
  let y = Math.max(0, (Math.max(hA, hB) - rowGap) / 2 - middle.reduce((t, id) => t + size(id).h + 24, -24) / 2)
  for (const id of middle) {
    const s = size(id)
    centers[id] = [0, y + s.h / 2]
    y += s.h + 24
  }
  // Boundaries: next to the instance they connect to, outside the drawing.
  const xs = Object.values(centers).map(([x]) => x)
  const ys = Object.values(centers).map(([, v]) => v)
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
  for (const b of top.instances.filter((n) => n.type === 'boundary')) {
    const e = edges.find((x) => x.from === b.id || x.to === b.id)
    if (!e) return null
    const peer = e.from === b.id ? e.to : e.from
    if (!centers[peer]) return null
    const [px] = centers[peer]
    const s = size(b.id)
    if (!owner.has(peer)) centers[b.id] = [px, e.from === b.id ? minY - 70 - s.h / 2 : maxY + 70 + s.h / 2]
    else centers[b.id] = [px < 0 ? Math.min(...xs) - 150 : Math.max(...xs) + 150, centers[peer][1]]
    if (Object.entries(centers).some(([id, [x, v]]) => id !== b.id && Math.abs(x - centers[b.id][0]) < 60 && Math.abs(v - centers[b.id][1]) < 30))
      centers[b.id][1] += 60
  }
  if (top.instances.some((n) => !centers[n.id])) return null
  // Pin sides from relative positions; several pins on one side are spread.
  const side = (u, v) => {
    const [ax, ay] = centers[u], [bx, by] = centers[v]
    return Math.abs(bx - ax) >= Math.abs(by - ay) ? (bx > ax ? 'right' : 'left') : by > ay ? 'bottom' : 'top'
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
  }
  const round = Object.fromEntries(Object.entries(centers).map(([id, [a, b]]) => [id, [Math.round(a), Math.round(b)]]))
  return { ...plan, centers: round, pins: { ...pins, ...(plan.pins ?? {}) }, mirror: { left: A.id, right: B.id } }
}
