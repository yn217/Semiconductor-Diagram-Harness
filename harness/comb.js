// Bank Array comb template (v0.12, docs/32 D). An array of identical
// instances (one module_ref, 3 or more, identical external driver and
// receiver sets) sits in one row; the hubs (those drivers and receivers) sit
// above and below it, with the chains attached to them beside each hub.
// Ports face their connections: bank pins to top hubs on the top side, to
// bottom hubs on the bottom side; hub pins toward the array on the side that
// faces it. Generic: no instance ids or coordinates; group membership only
// decides which hubs share a side, never changes the IR.
import { visible, key } from './model.js'
import { boxSize } from './layout.js'
import { arrayOf } from './array.js'

export { arrayOf }

export function combPlan(top, plan, opt = {}) {
  const arr = arrayOf(top)
  if (!arr) return null
  const { gap = 40, rowGap = 40, track = 12, hubGap = 40, chainGap = 48, hubPad = 20 } = opt
  const nets = top.nets.filter(visible)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const members = [...arr.members].sort((a, b) => (inst.get(a).generate_index ?? 0) - (inst.get(b).generate_index ?? 0) || arr.members.indexOf(a) - arr.members.indexOf(b))
  const hubs = [...arr.drivers, ...arr.receivers]
  const isHub = new Set(hubs), isMember = new Set(members)
  // Chains: every other instance joins the hub it reaches first (BFS over
  // non-member edges), upstream (drives toward the hub) or downstream.
  const adj = new Map(top.instances.map((n) => [n.id, []]))
  for (const n of nets) for (const s of n.sinks) {
    adj.get(n.source.instance_id).push([s.instance_id, 'down'])
    adj.get(s.instance_id).push([n.source.instance_id, 'up'])
  }
  const home = new Map(hubs.map((h) => [h, { hub: h, dir: 'hub', depth: 0 }]))
  let frontier = [...hubs]
  while (frontier.length) {
    const next = []
    for (const id of frontier)
      for (const [o, dir] of adj.get(id)) {
        if (home.has(o) || isMember.has(o)) continue
        const h = home.get(id)
        home.set(o, { hub: h.hub, dir: h.dir === 'hub' ? dir : h.dir, depth: h.depth + 1 })
        next.push(o)
      }
    frontier = next
  }
  if (top.instances.some((n) => !isMember.has(n.id) && !home.has(n.id))) return null
  // Sides: hubs in one declared group share a side; the group (or lone hub)
  // with the most hubs goes on top, the rest below.
  const owner = new Map()
  for (const g of top.groups) for (const id of g.member_ids) if (!owner.has(id)) owner.set(id, g.id)
  const clusters = new Map()
  for (const h of hubs) clusters.set(owner.get(h) ?? h, [...(clusters.get(owner.get(h) ?? h) ?? []), h])
  const ranked = [...clusters.values()].sort((a, b) => b.length - a.length)
  const side = new Map()
  const flowSides = ranked.every((c) => c.length === 1)
  if (flowSides)
    // No group decides the sides: the flow does, drivers above the array and
    // receivers below it (writes enter from the top, reads leave at the
    // bottom; no hub's pins share a member side with the other kind).
    for (const h of hubs) side.set(h, arr.drivers.includes(h) ? 'top' : 'bottom')
  else ranked.forEach((c, i) => c.forEach((h) => side.set(h, i === 0 && ranked.length > 1 ? 'top' : 'bottom')))
  // Bridges: a chain instance whose fanout (or fanin) reaches both sides
  // (e.g. an input feeding a driver above and a chain below; an instance's
  // side is its hub's) sits level with the array beside it, left when it
  // drives, right when it receives, so its wires reach both sides without
  // crossing the array.
  const bridge = new Map()
  const sideOf = (o) => side.get(isHub.has(o) ? o : home.get(o)?.hub)
  for (const n of top.instances) {
    if (isMember.has(n.id) || isHub.has(n.id)) continue
    for (const [dir, place] of [['down', 'left'], ['up', 'right']]) {
      const near = adj.get(n.id).filter(([o, d]) => d === dir && !isMember.has(o))
      if (new Set(near.map(([o]) => sideOf(o))).size === 2) bridge.set(n.id, place)
    }
  }
  // Within a side: drivers left of receivers, then declaration order.
  const order = (s) => hubs.filter((h) => side.get(h) === s).sort((a, b) => Number(arr.receivers.includes(a)) - Number(arr.receivers.includes(b)))
  const rows = { top: order('top'), bottom: order('bottom') }

  // Pins.
  const pins = {}
  // Pin pitch 24 for 3+ pins: the minimum that keeps the 12 px pin
  // clearance and a label-free gap, so hubs are sized by their text, not
  // stretched by their pins (2026-12-13 review).
  const spread = (keys, s, pitch) => {
    const p = pitch ?? (keys.length > 2 ? 24 : 16)
    keys.forEach((k, i) => (pins[k] = { side: s, offset: keys.length > 1 ? (i - (keys.length - 1) / 2) * p : 0 }))
  }
  const hubX = new Map([...rows.top, ...rows.bottom].map((h, i) => [h, rows.top.includes(h) ? rows.top.indexOf(h) : rows.bottom.indexOf(h)]))
  for (const m of members) {
    for (const s of ['top', 'bottom']) {
      const keys = []
      for (const h of rows[s])
        for (const n of nets) {
          if (n.source.instance_id === h) for (const t of n.sinks) if (t.instance_id === m) keys.push(key(t))
          if (n.source.instance_id === m && n.sinks.some((t) => t.instance_id === h)) keys.push(key(n.source))
        }
      // opt.flip[side]: member pins in reverse hub order (searched in auto.js).
      const ks = [...new Set(keys)]
      // Indexed taps carry a [i] label beside them: 36 px between taps.
      const tapped = nets.some((n) => n.indexed && n.sinks.some((t) => ks.includes(key(t))))
      spread(opt.flip?.[s] ? ks.reverse() : ks, s, tapped && ks.length > 1 ? 48 : undefined)
    }
  }
  for (const h of hubs) {
    const toward = side.get(h) === 'top' ? 'bottom' : 'top'
    const arrayKeys = [], ins = [], outs = []
    for (const n of nets) {
      if (n.source.instance_id === h) {
        if (n.sinks.some((t) => isMember.has(t.instance_id))) arrayKeys.push([key(n.source), members.indexOf(n.sinks[0].instance_id)])
        else outs.push(key(n.source))
      }
      for (const t of n.sinks)
        if (t.instance_id === h) {
          if (isMember.has(n.source.instance_id)) arrayKeys.push([key(t), members.indexOf(n.source.instance_id)])
          else ins.push(key(t))
        }
    }
    spread(arrayKeys.sort((a, b) => a[1] - b[1]).map(([k]) => k), toward)
    spread([...new Set(ins)], 'left')
    spread([...new Set(outs)], 'right')
  }
  for (const n of top.instances) {
    if (isMember.has(n.id) || isHub.has(n.id)) continue
    const ins = [], outs = []
    for (const net of nets) {
      if (net.source.instance_id === n.id) outs.push(key(net.source))
      for (const t of net.sinks) if (t.instance_id === n.id) ins.push(key(t))
    }
    spread([...new Set(ins)], 'left')
    spread([...new Set(outs)], 'right')
  }
  const size = (id) => boxSize(inst.get(id), pins)

  // Coordinates. Array row at y = 0, members tightly spaced.
  const centers = {}
  const mw = Math.max(...members.map((id) => size(id).w)), mh = Math.max(...members.map((id) => size(id).h))
  const pitch = mw + gap
  members.forEach((id, i) => (centers[id] = [i * pitch, 0]))
  const rowCenter = ((members.length - 1) * pitch) / 2
  const unitsOf = (s) =>
    rows[s].map((h) => {
      const cols = new Map()
      for (const [id, v] of home) if (v.hub === h && !bridge.has(id)) {
        const c = v.dir === 'up' ? -v.depth : v.depth
        cols.set(c, [...(cols.get(c) ?? []), id])
      }
      const keys = [...cols.keys()].sort((a, b) => a - b)
      const widths = keys.map((c) => Math.max(...cols.get(c).map((id) => size(id).w)))
      const heights = keys.map((c) => cols.get(c).reduce((t, id) => t + size(id).h, 0) + (cols.get(c).length - 1) * 16)
      return { h, cols, keys, widths, heights, w: widths.reduce((a, b) => a + b, 0) + (keys.length - 1) * chainGap }
    })
  const sideUnits = { top: unitsOf('top'), bottom: unitsOf('bottom') }
  // Hubs next to the array centre: the boundary between the drivers' units
  // and the receivers' units sits on the centre of the member row.
  for (const s of ['top', 'bottom']) {
    const units = sideUnits[s]
    if (!units.length) continue
    const isDrv = (u) => arr.drivers.includes(u.h)
    const left = units.filter(isDrv), right = units.filter((u) => !isDrv(u))
    const wl = left.reduce((t, u) => t + u.w, 0) + Math.max(0, left.length - 1) * hubGap
    let x = rowCenter - (left.length && right.length ? wl + hubGap / 2 : (wl + right.reduce((t, u) => t + u.w, 0)) / 2)
    for (const u of [...left, ...right]) {
      u.x0 = x
      x += u.w + hubGap
    }
    if (flowSides) {
      // Flow sides: the hub with the most member nets sits over the array
      // centre (its fan is symmetric); the other units pack outward from it,
      // drivers to its left, receivers to its right.
      const links = (h) => nets.filter((n) => (n.source.instance_id === h && n.sinks.some((t) => isMember.has(t.instance_id))) || (isMember.has(n.source.instance_id) && n.sinks.some((t) => t.instance_id === h))).length
      const main = [...units].sort((a, b) => links(b.h) - links(a.h))[0]
      const i0 = main.keys.indexOf(0)
      const before = main.widths.slice(0, i0).reduce((t, w) => t + w + chainGap, 0)
      main.x0 = rowCenter - before - main.widths[i0] / 2
      let l = main.x0, r = main.x0 + main.w
      for (const u of units) {
        if (u === main) continue
        if (isDrv(u)) (u.x0 = l - hubGap - u.w), (l = u.x0)
        else (u.x0 = r + hubGap), (r = u.x0 + u.w)
      }
    }
  }
  for (const s of ['left', 'right']) {
    const ids = [...bridge].filter(([, b]) => b === s).map(([id]) => id)
    let y = -(ids.reduce((t, id) => t + size(id).h, 0) + (ids.length - 1) * 16) / 2
    for (const id of ids) {
      const { w, h } = size(id)
      const x = s === 'left' ? -mw / 2 - gap - w / 2 : (members.length - 1) * pitch + mw / 2 + gap + w / 2
      centers[id] = [x, y + h / 2]
      y += h + 16
    }
  }
  // Explicit channel assignment (before detailed routing): every hub-member
  // net gets its own horizontal track between the hub row and the member row.
  const tracked = { top: [], bottom: [] }
  for (const s of ['top', 'bottom'])
    for (const h of rows[s])
      for (const n of nets) {
        const toMember = n.source.instance_id === h && isMember.has(n.sinks[0].instance_id)
        const fromMember = isMember.has(n.source.instance_id) && n.sinks[0].instance_id === h
        if (toMember || fromMember) tracked[s].push({ net: n, hub: h, member: toMember ? n.sinks[0].instance_id : n.source.instance_id, hubKey: toMember ? key(n.source) : key(n.sinks[0]), memberKey: toMember ? key(n.sinks[0]) : key(n.source), toMember })
      }
  // A hollow bundle trunk (view.js indexed bundles) needs a wider track.
  // An indexed trunk keeps room for its N × Wb label along it.
  const gapOf = (n) => (n.indexed ? Math.max(track, 24) : n.kind === 'bundle' ? Math.max(track, 18) : track)
  const hubPadOf = (s) => (tracked[s].some((x) => x.net.indexed) ? Math.max(hubPad, 34) : hubPad)
  const hubH = (s) => Math.max(0, ...sideUnits[s].map((u) => Math.max(...u.heights)))
  for (const s of ['top', 'bottom']) {
    if (!sideUnits[s].length) continue
    const band = tracked[s].reduce((t, x) => t + gapOf(x.net), 0)
    const yHub = (s === 'top' ? -1 : 1) * (mh / 2 + rowGap + band + hubPadOf(s) + hubH(s) / 2)
    for (const u of sideUnits[s]) {
      let x = u.x0
      u.keys.forEach((c, i) => {
        const cx = x + u.widths[i] / 2
        let y = yHub - u.heights[i] / 2
        for (const id of u.cols.get(c)) {
          const { h } = size(id)
          centers[id] = [cx, y + h / 2]
          y += h + 16
        }
        x += u.widths[i] + chainGap
      })
    }
  }
  const round = Object.fromEntries(Object.entries(centers).map(([id, [x, y]]) => [id, [Math.round(x), Math.round(y)]]))
  // Pin points (layout.js pinPoint): bottom/top side at centre x + offset.
  const pinXY = (k) => {
    const id = k.split('.')[0], [cx, cy] = round[id], { h } = size(id), p = pins[k]
    return p.side === 'bottom' ? [cx + p.offset, cy + h / 2] : p.side === 'top' ? [cx + p.offset, cy - h / 2] : null
  }
  const via = {}, label_segment = {}, primary = {}, branch_via = {}
  for (const s of ['top', 'bottom']) {
    const list = tracked[s].map((t) => {
      const hx = pinXY(t.hubKey)[0]
      // A hub net to several members is a broadcast (e.g. a set address):
      // like an indexed bundle it gets one trunk and straight drops, but
      // its branches are real junctions (drawn with dots).
      const broadcast = t.toMember && t.net.sinks.length > 1 && t.net.sinks.every((e) => isMember.has(e.instance_id))
      if (!t.net.indexed && !broadcast) return { ...t, hx, mx: pinXY(t.memberKey)[0] }
      // Indexed bundle: one trunk to the farthest tap; the other taps branch
      // straight off it (layout.js branchRoute).
      const taps = t.net.sinks.map((e) => ({ k: key(e), x: pinXY(key(e))[0] }))
      const far = taps.reduce((a, b) => (Math.abs(b.x - hx) > Math.abs(a.x - hx) ? b : a))
      return { ...t, hx, mx: far.x, memberKey: far.k, taps }
    })
    if (!list.length) continue
    const memberEdge = s === 'top' ? -mh / 2 - rowGap : mh / 2 + rowGap // track nearest the members
    const dir = s === 'top' ? -1 : 1 // away from the members
    // Families (one per hub) take separate bands; within a family, wires
    // going right are ordered so that they never cross each other.
    const families = rows[s].map((h) => list.filter((t) => t.hub === h))
    const orderWithin = (f) => {
      const right = f.filter((t) => t.mx > t.hx).sort((a, b) => a.mx - b.mx)
      const left = f.filter((t) => t.mx < t.hx).sort((a, b) => b.mx - a.mx)
      return [...right, ...left]
    }
    const tracksFor = (famOrder) => {
      const ys = new Map()
      let k = 0
      for (const f of famOrder)
        for (const t of orderWithin(f))
          if (t.mx !== t.hx || t.taps) {
            ys.set(t.net.id, memberEdge + dir * (k + gapOf(t.net) - track))
            k += gapOf(t.net)
          }
      return ys
    }
    const crossings = (ys) => {
      const segs = list.flatMap((t) => {
        const y = ys.get(t.net.id)
        if (y == null) return [{ v: true, x: t.hx, y0: -1e9, y1: 1e9, id: t.net.id, straight: true, hy: pinXY(t.hubKey)[1], my: pinXY(t.memberKey)[1] }]
        const hy = pinXY(t.hubKey)[1], my = pinXY(t.memberKey)[1]
        if (t.taps) {
          const xs = [t.hx, ...t.taps.map((p) => p.x)]
          return [
            { v: true, x: t.hx, y0: Math.min(hy, y), y1: Math.max(hy, y), id: t.net.id },
            { v: false, y, x0: Math.min(...xs), x1: Math.max(...xs), id: t.net.id },
            ...t.taps.map((p) => ({ v: true, x: p.x, y0: Math.min(my, y), y1: Math.max(my, y), id: t.net.id })),
          ]
        }
        return [
          { v: true, x: t.hx, y0: Math.min(hy, y), y1: Math.max(hy, y), id: t.net.id },
          { v: false, y, x0: Math.min(t.hx, t.mx), x1: Math.max(t.hx, t.mx), id: t.net.id },
          { v: true, x: t.mx, y0: Math.min(my, y), y1: Math.max(my, y), id: t.net.id },
        ]
      })
      for (const sg of segs) if (sg.straight) [sg.y0, sg.y1] = [Math.min(sg.hy, sg.my), Math.max(sg.hy, sg.my)]
      let c = 0
      for (const a of segs) if (a.v) for (const b of segs) if (!b.v && a.id !== b.id && a.x > b.x0 && a.x < b.x1 && b.y > a.y0 && b.y < a.y1) c++
      return c
    }
    // Band order: try every rotation of the families; keep the fewest crossings.
    let best = null
    for (let r = 0; r < families.length; r++) {
      const order = [...families.slice(r), ...families.slice(0, r)]
      for (const ord of [order, [...order].reverse()]) {
        const ys = tracksFor(ord), c = crossings(ys)
        if (!best || c < best.c) best = { ys, c }
      }
    }
    for (const t of list) {
      const y = best.ys.get(t.net.id)
      const [ax, ay] = t.toMember ? [t.hx, null] : [t.mx, null]
      void ax, void ay
      via[t.net.id] = y == null ? [] : t.toMember ? [[t.hx, y], [t.mx, y]] : [[t.mx, y], [t.hx, y]]
      if (t.taps && y != null) {
        primary[t.net.id] = t.memberKey
        // Taps on the trunk drop straight down; taps beyond the hub on the
        // other side extend the trunk from the hub corner (farthest first).
        const lo = Math.min(t.hx, t.mx), hi = Math.max(t.hx, t.mx)
        const opposite = t.taps.filter((p) => p.k !== t.memberKey && (p.x < lo || p.x > hi))
        const farOpp = opposite.reduce((a, b) => (!a || Math.abs(b.x - t.hx) > Math.abs(a.x - t.hx) ? b : a), null)
        branch_via[t.net.id] = Object.fromEntries(
          t.taps.filter((p) => p.k !== t.memberKey).map((p) => [p.k, p === farOpp ? [[t.hx, y], [p.x, y]] : [[p.x, y]]]),
        )
      }
      // Bus-width label on the short vertical next to the member.
      label_segment[t.net.id] = t.toMember ? 'last' : 'first'
    }
  }
  return { ...plan, centers: round, pins: { ...pins, ...plan.pins }, via: { ...via, ...(plan.via ?? {}) }, primary: { ...primary, ...(plan.primary ?? {}) }, branch_via, label_segment, comb: { members, rows } }
}
