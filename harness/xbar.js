// Switch template (xbar, docs/32 extension). Two regular arrays (one
// module_ref each, 3 or more members) that connect to the same hub set; the
// only other instances are boundary ports, each on exactly one member. The
// array whose members mainly drive the hubs (more member-to-hub than
// hub-to-member nets) is the input column, on the left; the other is the
// output column, on the right. The datapath hub (most bits exchanged with the
// arrays) sits on the centre line, aligned with the column centres; control
// hubs stack above it in declaration order. Members keep declaration order.
// Member pins face the hubs, boundary pins face the outer edge; hub pins are
// ordered by member, so pin order alone does not cross wires. Each bent
// member-hub net takes its own vertical track in the band between column and
// hubs (plan.via, as comb.js); the track order with the fewest crossings wins.
// Generic: no instance ids, port names or coordinates are used. Returns null
// when the structure does not match, so the caller skips the candidate.
import { visible, key } from './model.js'
import { boxSize } from './layout.js'

export function xbarPlan(top, plan, opt = {}) {
  const { track = 24, rowGap = 24, margin = 14, portGap = 64, hubGap = 44, hubRow = false, minBand = 48 } = opt
  // Structure uses every net (control nets included: they are connectivity).
  // Geometry uses only the visible nets, which are the only ones drawn.
  const nets = top.nets
  const vis = top.nets.filter(visible)
  if (nets.some((n) => n.sinks.length !== 1)) return null
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const order = new Map(top.instances.map((n, i) => [n.id, i]))
  const isBoundary = (id) => inst.get(id)?.type === 'boundary'
  const adj = (id) =>
    nets.flatMap((n) => {
      const a = n.source.instance_id,
        b = n.sinks[0].instance_id
      return a === id ? [b] : b === id ? [a] : []
    })
  const refs = new Map()
  for (const n of top.instances)
    if (n.module_ref && !isBoundary(n.id)) refs.set(n.module_ref, [...(refs.get(n.module_ref) ?? []), n.id])
  const arrays = [...refs.values()].filter((ids) => ids.length >= 3)
  for (let i = 0; i < arrays.length; i++)
    for (let j = i + 1; j < arrays.length; j++) {
      const found = pair(arrays[i], arrays[j])
      if (found) return found
    }
  return null

  function pair(A, B) {
    const members = [...A, ...B]
    const set = new Set(members)
    // Hub candidates are declared instances that are not boundary ports.
    // Hidden control nets may name boundary ports the view dropped; those
    // ids are not instances, so they are neither hubs nor members.
    const hubsOf = (m) => [...new Set(adj(m).filter((o) => inst.has(o) && !isBoundary(o)))].sort((p, q) => order.get(p) - order.get(q))
    const H = hubsOf(A[0])
    if (!H.length || H.some((h) => set.has(h))) return null
    if (members.some((m) => hubsOf(m).join() !== H.join())) return null
    for (const o of top.instances) {
      if (set.has(o.id) || H.includes(o.id)) continue
      const nb = adj(o.id)
      if (!isBoundary(o.id) || nb.length !== 1 || !set.has(nb[0])) return null
    }
    // Direction: net count from the array into the hubs, minus the reverse.
    const score = (list) => {
      let out = 0,
        back = 0
      for (const n of nets) {
        const s = n.source.instance_id,
          t = n.sinks[0].instance_id
        if (list.includes(s) && H.includes(t)) out++
        if (H.includes(s) && list.includes(t)) back++
      }
      return out - back
    }
    const sa = score(A),
      sb = score(B)
    let inCol, outCol
    if (sa > 0 && sb < 0) [inCol, outCol] = [A, B]
    else if (sb > 0 && sa < 0) [inCol, outCol] = [B, A]
    else return null
    // Datapath hub: most bits exchanged with the arrays; controls stack above.
    const bits = (h) =>
      nets
        .filter((n) => (n.source.instance_id === h && set.has(n.sinks[0].instance_id)) || (n.sinks[0].instance_id === h && set.has(n.source.instance_id)))
        .reduce((t, n) => t + n.physical_width_bits, 0)
    const D = H.reduce((a, b) => (bits(b) > bits(a) ? b : a))
    const stack = [D, ...H.filter((h) => h !== D)]
    const rank = new Map(stack.map((h, i) => [h, i]))
    for (const n of nets) {
      const a = n.source.instance_id,
        b = n.sinks[0].instance_id
      if (H.includes(a) && H.includes(b) && Math.abs(rank.get(a) - rank.get(b)) !== 1) return null
    }
    const toward = (h, g) => (rank.get(g) > rank.get(h) ? 'top' : 'bottom')
    const colOf = (m) => (inCol.includes(m) ? 'in' : 'out')
    const colIndex = new Map([...inCol.map((m, i) => [m, i]), ...outCol.map((m, i) => [m, i])])

    // Pins. A slot is one side of one owner; its pins are spread by order.
    const slots = new Map()
    const add = (owner, side, k, a, b, outer = false) => {
      const s = owner + '|' + side
      slots.set(s, [...(slots.get(s) ?? []), { owner, side, k, a, b, outer }])
    }
    let idx = 0
    for (const n of vis) {
      const ends = [
        [n.source, n.source.instance_id, n.sinks[0].instance_id],
        [n.sinks[0], n.sinks[0].instance_id, n.source.instance_id],
      ]
      idx++
      for (const [e, owner, other] of ends) {
        const k = key(e)
        if (isBoundary(owner)) {
          if (!set.has(other)) return null
          add(owner, colOf(other) === 'in' ? 'right' : 'left', k, 0, idx, true)
        } else if (H.includes(owner)) {
          if (H.includes(other)) add(owner, toward(owner, other), k, 0, idx)
          else if (set.has(other)) add(owner, colOf(other) === 'in' ? 'left' : 'right', k, colIndex.get(other), idx)
          else return null
        } else if (set.has(owner)) {
          if (H.includes(other)) add(owner, colOf(owner) === 'in' ? 'right' : 'left', k, -rank.get(other), idx)
          else if (isBoundary(other)) add(owner, colOf(owner) === 'in' ? 'left' : 'right', k, 0, idx, true)
          else return null
        } else return null
      }
    }
    const pins = {}
    const assign = (list, pitch) => {
      list.sort((p, q) => p.a - q.a || p.b - q.b)
      list.forEach((e, i) => {
        pins[e.k] = { side: e.side, offset: list.length > 1 ? (i - (list.length - 1) / 2) * pitch : 0 }
      })
    }
    const defaultPitch = (list) => (list.length > 2 || list[0].outer ? 24 : 16)
    // Member and boundary pins first: their box sizes set the row pitch.
    for (const list of slots.values()) if (!H.includes(list[0].owner)) assign(list, defaultPitch(list))
    const size = (id) => boxSize(inst.get(id), pins)

    // Member rows (centred on the centre line; both columns share the pitch).
    const rowPitch = Math.max(...members.map((m) => size(m).h)) + rowGap
    // Hub pins: on the member rows (straight wires) or the default pitch.
    for (const list of slots.values()) if (H.includes(list[0].owner)) assign(list, hubRow ? rowPitch : defaultPitch(list))
    const cy = new Map()
    for (const col of [inCol, outCol]) col.forEach((m, i) => cy.set(m, Math.round((i - (col.length - 1) / 2) * rowPitch)))
    // Hubs: datapath on the centre line, controls stacked above it.
    const centre = new Map([[D, [0, 0]]])
    let top0 = -size(D).h / 2
    for (const c of stack.slice(1)) {
      const h = size(c).h,
        y = Math.round(top0 - hubGap - h / 2)
      centre.set(c, [0, y])
      top0 = y - h / 2
    }
    const maxHalf = Math.max(...H.map((h) => size(h).w)) / 2
    // Y of a pin: hubs have fixed centres, members sit in their rows.
    const yOf = (endpoint) => {
      const id = endpoint.instance_id
      const base = centre.has(id) ? centre.get(id)[1] : cy.get(id)
      return base + pins[key(endpoint)].offset
    }
    // A member-hub net: exactly one end is a member of the two arrays.
    const memberHub = (n) => {
      const s = n.source.instance_id,
        t = n.sinks[0].instance_id
      return (set.has(s) && H.includes(t)) || (set.has(t) && H.includes(s))
    }
    const memberEnd = (n) => (set.has(n.source.instance_id) ? n.source.instance_id : n.sinks[0].instance_id)
    const straight = (n) => yOf(n.source) === yOf(n.sinks[0])
    // Band width: one track per bent member-hub net on that side.
    const bandOf = (col) => {
      const k = vis.filter((n) => memberHub(n) && !straight(n) && col.includes(memberEnd(n))).length
      return Math.max(minBand, (k ? (k - 1) * track : 0) + 2 * margin)
    }
    const inBand = bandOf(inCol), outBand = bandOf(outCol)
    const xIn = -(maxHalf + inBand), xOut = maxHalf + outBand
    // Member centres: their hub-facing edge lands on the band edge.
    const cx = new Map()
    for (const [col, edge, dir] of [[inCol, xIn, -1], [outCol, xOut, 1]])
      for (const m of col) {
        const w = size(m).w
        cx.set(m, Math.round(edge + (dir * w) / 2))
      }
    // Boundary ports: outside their member, on the member's pin row.
    for (const n of vis) {
      const s = n.source.instance_id,
        t = n.sinks[0].instance_id
      const b = isBoundary(s) ? s : isBoundary(t) ? t : null
      if (!b || (!set.has(s) && !set.has(t))) continue
      const m = b === s ? t : s
      const inside = inCol.includes(m)
      const mw = size(m).w,
        bw = size(b).w
      const edge = inside ? cx.get(m) - mw / 2 : cx.get(m) + mw / 2
      const x = Math.round(inside ? edge - portGap - bw / 2 : edge + portGap + bw / 2)
      const memberEndpoint = b === s ? n.sinks[0] : n.source
      centre.set(b, [x, cy.get(m) + pins[key(memberEndpoint)].offset])
    }
    for (const id of set) centre.set(id, [cx.get(id), cy.get(id)])
    for (const h of H) if (!centre.has(h)) return null

    // Member-hub nets: per-net vertical tracks, order chosen by crossings.
    const edgeX = (endpoint, id) => {
      const [x] = centre.get(id)
      const { w } = size(id)
      const side = pins[key(endpoint)].side
      return side === 'left' ? x - w / 2 : side === 'right' ? x + w / 2 : x
    }
    const via = {}
    for (const col of [inCol, outCol]) {
      const items = vis
        .filter((n) => memberHub(n) && col.includes(memberEnd(n)))
        .map((n) => {
          const src = n.source,
            dst = n.sinks[0]
          const member = set.has(src.instance_id) ? src : dst
          return {
            id: n.id,
            m: member.instance_id,
            yS: yOf(src),
            yT: yOf(dst),
            xS: edgeX(src, src.instance_id),
            xT: edgeX(dst, dst.instance_id),
            straight: yOf(src) === yOf(dst),
            idx: nets.indexOf(n),
            span: Math.abs(yOf(src) - yOf(dst)),
          }
        })
      const bent = items.filter((it) => !it.straight)
      const tracks = (ordered) => {
        const t = new Map()
        const dir = col === inCol ? 1 : -1
        const edge = col === inCol ? xIn : xOut
        ordered.forEach((it, k) => t.set(it.id, edge + dir * (margin + k * track)))
        return t
      }
      const crossings = (t) => {
        let c = 0
        for (const a of bent) {
          const xa = t.get(a.id)
          const y1 = Math.min(a.yS, a.yT), y2 = Math.max(a.yS, a.yT)
          for (const b of bent) {
            if (a === b) continue
            const xb = t.get(b.id)
            for (const [y, x0, x1] of [[b.yS, b.xS, xb], [b.yT, xb, b.xT]]) {
              const lo = Math.min(x0, x1), hi = Math.max(x0, x1)
              if (y > y1 && y < y2 && xa > lo && xa < hi) c++
            }
          }
        }
        return c
      }
      const byMember = [...bent].sort((p, q) => colIndex.get(p.m) - colIndex.get(q.m) || p.idx - q.idx)
      const candidates = [byMember, [...byMember].reverse(), [...bent].sort((p, q) => p.span - q.span || p.idx - q.idx), [...bent].sort((p, q) => q.span - p.span || p.idx - q.idx)]
      let best = null
      for (const ordered of candidates) {
        const t = tracks(ordered)
        const c = crossings(t)
        if (!best || c < best.c) best = { c, t }
      }
      for (const it of items) {
        if (it.straight) via[it.id] = []
        else via[it.id] = [[best.t.get(it.id), it.yS], [best.t.get(it.id), it.yT]]
      }
    }
    // Hub-hub and boundary nets are straight by construction.
    for (const n of vis) if (!Object.hasOwn(via, n.id)) via[n.id] = []

    const centers = Object.fromEntries([...centre].map(([id, [x, y]]) => [id, [x, y]]))
    return { ...plan, centers, pins: { ...pins, ...plan.pins }, via: { ...via, ...(plan.via ?? {}) } }
  }
}
