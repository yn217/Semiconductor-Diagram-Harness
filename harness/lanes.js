// Visual consistency of repeated structure (review directive §5).
// Lanes recognised as parallel (structure.parallel) are compared attribute by
// attribute, relative to each lane's own frame. A lane scores as consistent
// only when every attribute matches the per-element majority of its siblings:
// the same block order alone is not enough. Measurement only: nothing here
// feeds candidate selection.
import { bounds } from './geometry.js'

export const ATTRIBUTES = [
  'node_offset',
  'node_size',
  'port_offset',
  'port_side',
  'port_order',
  'route_path',
  'route_bends',
  'feedback_shape',
  'boundary_route',
  'label_position',
  'frame_size',
]
const CHAIN_PADDING = 16
const q = (v) => Math.round(v * 2) / 2 // 0.5 px grid
const key = (v) => JSON.stringify(v)

function sideOf([x, y], r) {
  if (x === r.x) return 'left'
  if (x === r.x + r.w) return 'right'
  if (y === r.y) return 'top'
  if (y === r.y + r.h) return 'bottom'
  return 'inside'
}

const inside = ([x, y], f) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h

// The piece of an orthogonal polyline from its first point until it leaves
// frame f, ending on the frame edge.
function clip(points, f) {
  const out = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const p = points[i]
    if (inside(p, f)) {
      out.push(p)
      continue
    }
    const [x0, y0] = points[i - 1]
    const cx = Math.min(Math.max(p[0], f.x), f.x + f.w)
    const cy = Math.min(Math.max(p[1], f.y), f.y + f.h)
    out.push(x0 === p[0] ? [x0, cy] : [cx, y0])
    break
  }
  return out
}

// Members of each lane, by lane id.
function laneMembers(top, structure, set) {
  if (set.kind === 'group') {
    return set.lanes.map((gid) => top.groups.find((g) => g.id === gid)?.member_ids ?? [])
  }
  const chains = new Map((structure.serial_pipelines ?? []).map((c) => [c[0] + '..' + c.at(-1), c]))
  return set.lanes.map((id) => chains.get(id) ?? [])
}

// Attribute values of one lane, keyed by element. Element keys use member
// indices, so corresponding elements of different lanes share a key.
function describe(top, l, structure, set, laneId, ids) {
  const nets = new Map(top.nets.map((n) => [n.id, n]))
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const idx = new Map(ids.map((id, i) => [id, i]))
  // Port names may carry the lane number (qa0, qa1), so ports correspond by
  // their declaration index within the instance.
  const pi = (id, port) => {
    const j = (inst.get(id)?.ports ?? []).findIndex((p) => p.id === port)
    return j < 0 ? port : 'p' + j
  }
  const frame =
    set.kind === 'group' && l.group_rects[laneId]
      ? l.group_rects[laneId]
      : (() => {
          const b = bounds(ids.map((id) => l.node_rects[id]).filter(Boolean))
          return { x: b.x - CHAIN_PADDING, y: b.y - CHAIN_PADDING, w: b.w + 2 * CHAIN_PADDING, h: b.h + 2 * CHAIN_PADDING }
        })()
  const rel = ([x, y]) => [q(x - frame.x), q(y - frame.y)]
  const relRect = (r) => [q(r.x - frame.x), q(r.y - frame.y), q(r.w), q(r.h)]
  const a = Object.fromEntries(ATTRIBUTES.map((k) => [k, {}]))

  ids.forEach((id, i) => {
    const r = l.node_rects[id]
    if (!r) return
    a.node_offset['m' + i] = rel([r.x, r.y])
    a.node_size['m' + i] = [q(r.w), q(r.h)]
    const sides = {}
    for (const [j, p] of (inst.get(id)?.ports ?? []).entries()) {
      const pos = l.port_positions[id + '.' + p.id]
      if (!pos) continue
      const s = sideOf(pos, r)
      a.port_offset['m' + i + '.p' + j] = rel(pos)
      a.port_side['m' + i + '.p' + j] = s
      ;(sides[s] ??= []).push([s === 'left' || s === 'right' ? pos[1] : pos[0], 'p' + j])
    }
    for (const [s, list] of Object.entries(sides))
      a.port_order['m' + i + '.' + s] = list.sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1)).map((x) => x[1])
  })

  const fb = new Set(structure.feedback?.nets ?? [])
  const tapped = new Set()
  const seen = new Map()
  for (const r of l.routes) {
    const n = nets.get(r.net_id)
    if (!n) continue
    const sink = r.sink ?? n.sinks[0]
    const si = idx.get(n.source.instance_id)
    const di = idx.get(sink.instance_id)
    if (si == null && di == null) continue
    const role = (i, id, port) => (i == null ? 'ext' : 'm' + i + '.' + pi(id, port))
    let k = role(si, n.source.instance_id, n.source.port_id) + '>' + role(di, sink.instance_id, sink.port_id)
    const c = seen.get(k) ?? 0
    seen.set(k, c + 1)
    if (c) k += '#' + c
    const label = r.label && inside([r.label.x + r.label.w / 2, r.label.y + r.label.h / 2], frame) ? relRect(r.label) : null
    if (si != null && di != null) {
      const pts = r.points.map(rel)
      a.route_path[k] = pts
      a.route_bends[k] = pts.slice(1, -1)
      if (fb.has(n.id + '>' + sink.instance_id + '.' + sink.port_id)) a.feedback_shape[k] = pts
      a.label_position[k] = label
    } else {
      // Boundary route: only this lane's own route, from the lane endpoint
      // to where it leaves the frame.
      const pts = clip(si != null ? r.points : [...r.points].reverse(), frame).map(rel)
      a.boundary_route[k] = pts
      // A branch that starts at a junction of its net inside the frame: the
      // lane's own wiring ends at that junction.
      if (r.junction && inside(r.junction, frame)) tapped.add(k)
      if (label) a.label_position[k] = label
    }
  }
  a.frame_size.frame = [q(frame.w), q(frame.h)]
  const head = set.kind === 'group' ? l.heading_rects?.[laneId] : null
  if (head) a.frame_size.heading = relRect(head)

  // Structural correspondence: the intra-lane nets, by member index and port.
  const edges = new Set()
  for (const n of top.nets)
    for (const s of n.sinks) {
      const si = idx.get(n.source.instance_id)
      const di = idx.get(s.instance_id)
      if (si != null && di != null)
        edges.add('m' + si + '.' + pi(n.source.instance_id, n.source.port_id) + '>m' + di + '.' + pi(s.instance_id, s.port_id))
    }
  return { attrs: a, edges, tapped }
}

function majority(values) {
  const count = new Map()
  for (const v of values) {
    const k = key(v)
    count.set(k, (count.get(k) ?? 0) + 1)
  }
  return [...count].sort((x, y) => y[1] - x[1])[0][0]
}

export function laneConsistency(top, l, structure) {
  return (structure.parallel ?? []).map((set) => {
    const members = laneMembers(top, structure, set)
    const lanes = set.lanes.map((id, i) => ({ id, ...describe(top, l, structure, set, id, members[i]) }))
    const mismatches = []
    const allowed = []
    // Structural mismatch: an intra-lane net missing in some lane.
    const allEdges = new Set(lanes.flatMap((x) => [...x.edges]))
    const structural = []
    for (const e of allEdges) {
      const missing = lanes.filter((x) => !x.edges.has(e)).map((x) => x.id)
      if (missing.length) structural.push({ edge: e, missing })
    }
    const bad = Object.fromEntries(ATTRIBUTES.map((k) => [k, new Set()]))
    for (const attr of ATTRIBUTES) {
      const elements = new Set(lanes.flatMap((x) => Object.keys(x.attrs[attr])))
      for (const el of elements) {
        const values = lanes.map((x) => (el in x.attrs[attr] ? x.attrs[attr][el] : '(none)'))
        const ref = majority(values)
        const refValue = JSON.parse(ref)
        values.forEach((v, i) => {
          if (key(v) === ref) return
          // Broadcast trunk end: the reference lanes tap the net at a junction and
          // this lane's route runs the same path to that point, then carries
          // on as the trunk itself. The lane's own wiring is identical; the
          // difference belongs to the shared net, so it is listed, not scored.
          const withRef = lanes.filter((x) => key(x.attrs[attr][el]) === ref)
          if (
            attr === 'boundary_route' &&
            withRef.length >= 2 &&
            withRef.every((x) => x.tapped.has(el)) &&
            Array.isArray(v) &&
            v.length > refValue.length &&
            key(v.slice(0, refValue.length)) === ref
          ) {
            allowed.push({ lane: lanes[i].id, element: el, attribute: attr, reason: 'trunk_end', ref: refValue, actual: v })
            return
          }
          bad[attr].add(lanes[i].id)
          mismatches.push({ lane: lanes[i].id, element: el, attribute: attr, ref: refValue, actual: v })
        })
      }
    }
    const n = lanes.length
    const aspects = Object.fromEntries(ATTRIBUTES.map((k) => [k, Math.round(((n - bad[k].size) / n) * 100) / 100]))
    const anyBad = new Set(ATTRIBUTES.flatMap((k) => [...bad[k]]))
    for (const s of structural) for (const id of s.missing) anyBad.add(id)
    return {
      kind: set.kind,
      lanes: set.lanes,
      consistency: Math.round(((n - anyBad.size) / n) * 100) / 100,
      aspects,
      structural,
      mismatches,
      allowed,
    }
  })
}
