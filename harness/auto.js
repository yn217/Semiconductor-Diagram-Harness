import { layout, width, boxDetail } from './layout.js'
import { evaluate, acceptGeometry } from './quality.js'
import { visible, check, json, hash, key } from './model.js'
import { structuredPlan } from './placer.js'
import { combPlan, arrayOf } from './comb.js'
import { treePlan } from './tree.js'
import { parallelPlan } from './parallel.js'
import { mirrorPlan } from './mirror.js'
import { laneGridPlan } from './lanegrid.js'
import { xbarPlan } from './xbar.js'
import { labelReport } from './labels.js'
import { layoutMetrics } from './metrics.js'
import { readFileSync } from 'node:fs'

// Objective weights and search budget (directive v0.10 §9, §12).
const CONFIG = JSON.parse(readFileSync(new URL('../config/placement.json', import.meta.url)))

// Functional groups are indivisible placement units. Follow the strongest
// links first, keeping feedback cycles and disconnected islands deterministic.
function chains(top) {
  const ids = top.instances.map((n) => n.id)
  const owner = new Map()
  const units = top.groups.map((g) => g.member_ids)
  for (const unit of units) for (const id of unit) owner.set(id, unit)
  for (const id of ids)
    if (!owner.has(id)) {
      const unit = [id]
      units.push(unit)
      owner.set(id, unit)
    }
  function order(items, unitOf) {
    const edges = top.nets
      .filter(visible)
      .flatMap((n) =>
        n.sinks.map((sink) => [
          unitOf(n.source.instance_id),
          unitOf(sink.instance_id),
          n.weight_bits ?? n.physical_width_bits,
        ]),
      )
      .filter(([a, b]) => a !== b && items.includes(a) && items.includes(b))
    const result = [],
      pending = new Set(items)
    while (pending.size) {
      const last = result.at(-1)
      const ranked = [...pending].map((item) => {
        let score = 0
        for (const [a, b, w] of edges) {
          if (item === b && pending.has(a)) score -= 1
          if (item === b && a === last) score += 10 + w
          if (item === a && b === last) score += 5
        }
        return { item, score }
      })
      const { item } = ranked.sort((a, b) => b.score - a.score)[0]
      result.push(item)
      pending.delete(item)
    }
    return result
  }
  return order(units, (id) => owner.get(id)).map((unit) =>
    order(unit, (id) => id),
  )
}
// A single hub with 3–4 independent branches can use all four sides.
// Branch order comes from the declared groups, not from display labels.
function star(top, rows) {
  if (rows.length < 4 || rows.length > 5) return
  const nets = top.nets.filter(visible)
  if (nets.some((n) => n.sinks.length > 1)) return
  for (const [hub, ...rest] of rows) {
    if (rest.length) continue
    const neighbors = nets.flatMap((n) => {
      const a = n.source.instance_id,
        b = n.sinks[0].instance_id
      return a === hub ? [b] : b === hub ? [a] : []
    })
    const arms = rows.filter((r) => !r.includes(hub))
    if (
      neighbors.length !== arms.length ||
      !arms.every(
        (r) => neighbors.includes(r[0]) || neighbors.includes(r.at(-1)),
      )
    )
      continue
    const positions = new Map([[hub, [0, 0]]])
    const declared = top.groups.map((g) => g.member_ids)
    const rank = (r) => declared.findIndex((group) => group.includes(r[0]))
    arms.sort((a, b) => rank(a) - rank(b))
    const directions = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ]
    for (const [i, row] of arms.entries()) {
      const [x, y] = directions[i]
      const ordered = neighbors.includes(row[0]) ? row : [...row].reverse()
      ordered.forEach((id, j) => positions.set(id, [x * (j + 1), y * (j + 1)]))
    }
    return positions
  }
}
// Bank Array 2D (v0.12 P2, docs/28): instances of one definition (same
// module_ref, 4 or more) that all have the same driver set and the same
// receiver set, with every other instance being one of those drivers or
// receivers. Members go into a ceil(sqrt n) column grid, row-major in
// generate_index (else declaration) order; drivers sit left of the grid at
// its vertical centre, receivers right. Columns are 1.6 pitches apart so the
// wires to the far column and from the near column have a channel. Returns
// grid positions in pitch units, like star().
export function bankArray(top) {
  const nets = top.nets.filter(visible)
  const byRef = new Map()
  for (const n of top.instances)
    if (n.module_ref) byRef.set(n.module_ref, [...(byRef.get(n.module_ref) ?? []), n])
  for (const members of byRef.values()) {
    if (members.length < 4) continue
    const ids = new Set(members.map((n) => n.id))
    const sets = members.map((m) => {
      const drv = new Set(), rcv = new Set()
      for (const n of nets) {
        if (n.sinks.some((s) => s.instance_id === m.id) && !ids.has(n.source.instance_id)) drv.add(n.source.instance_id)
        if (n.source.instance_id === m.id) for (const s of n.sinks) if (!ids.has(s.instance_id)) rcv.add(s.instance_id)
      }
      return [[...drv].sort().join(), [...rcv].sort().join()]
    })
    if (sets.some(([d, r]) => d !== sets[0][0] || r !== sets[0][1])) continue
    const drivers = sets[0][0] ? sets[0][0].split(',') : []
    const receivers = sets[0][1] ? sets[0][1].split(',') : []
    if (!drivers.length || !receivers.length || drivers.some((d) => receivers.includes(d))) continue
    if (top.instances.some((n) => !ids.has(n.id) && !drivers.includes(n.id) && !receivers.includes(n.id))) continue
    const order = [...members].sort((a, b) => (a.generate_index ?? 0) - (b.generate_index ?? 0) || members.indexOf(a) - members.indexOf(b))
    const cols = Math.ceil(Math.sqrt(order.length)), rows = Math.ceil(order.length / cols)
    const step = 1.6, mid = (rows - 1) / 2
    const map = new Map()
    order.forEach((n, i) => map.set(n.id, [1 + step * (i % cols), Math.floor(i / cols)]))
    drivers.forEach((id, k) => map.set(id, [0, mid + k - (drivers.length - 1) / 2]))
    const right = 1 + step * (cols - 1) + 1.3
    receivers.forEach((id, k) => map.set(id, [right, mid + k - (receivers.length - 1) / 2]))
    return map
  }
}
// Explicit candidate D for view comparison: the full Bank Array 2D plan, or
// null when the structure is not a bank array.
export function bankArrayPlan(top, plan) {
  const grid = bankArray(top)
  if (!grid) return null
  // Row pitch: the tallest member (pins spaced 32 px around mid-height) plus a
  // row gap with room for the wires routed through it (16 px each) and a
  // label row.
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const members = [...grid.keys()].filter((id) => grid.get(id)[0] > 0 && inst.get(id).module_ref)
  const pinsOf = (id) => Math.max(...['in', 'out'].map((d) => inst.get(id).ports.filter((p) => visible(top.nets.find((n) => [n.source, ...n.sinks].some((e) => e.instance_id === id && e.port_id === p.id)) ?? {}) && p.direction === d).length))
  const tall = Math.max(...members.map((id) => { const k = pinsOf(id); return 2 * ((k > 1 ? ((k - 1) / 2) * (k > 2 ? 32 : 16) : 0) + 8) }), 20)
  const k = pinsOf(members[0])
  const pitchY = tall + 40 + 16 * 2 * k
  const scaled = new Map([...grid].map(([id, [c, r]]) => [id, [c, (r * pitchY) / 104]]))
  const placed = place(top, plan, chains(top), 'array2d', scaled)
  // Wires from the drivers into members beyond the first grid column route
  // first: they need the row gap (see arrayPins).
  const cols = members.map((id) => grid.get(id)[0])
  const far = new Set(members.filter((id) => grid.get(id)[0] > Math.min(...cols)))
  const route_first = top.nets
    .filter(visible)
    .filter((n) => !grid.has(n.source.instance_id) || grid.get(n.source.instance_id)[0] === 0)
    .filter((n) => n.sinks.some((s) => far.has(s.instance_id)))
    .map((n) => n.id)
  return { ...placed, pins: { ...arrayPins(top, placed.centers), ...plan.pins }, route_first }
}
// Pins for the 2D array: inputs left, outputs right. Each pin takes the
// height of the box at the other end, so wires to the nearest column run
// straight. Ends at the same height are shifted 32 px per step of distance:
// on an output side toward this box's centre (the wire to a far column runs
// through the row gap past the near column), on an input side away from it
// (the wire from a near-column driver goes around the outside of the
// far column). The two families then never share a horizontal track.
// Pins stay at least 16 px apart, in order.
function arrayPins(top, centers) {
  const pins = {}
  const nets = top.nets.filter(visible)
  for (const n of top.instances) {
    if (n.gate) continue
    const [cx, cy] = centers[n.id]
    const sides = { left: new Map(), right: new Map() }
    for (const net of nets) {
      if (net.source.instance_id === n.id && !sides.right.has(key(net.source)))
        sides.right.set(key(net.source), centers[net.sinks[0].instance_id])
      for (const s of net.sinks) if (s.instance_id === n.id) sides.left.set(key(s), centers[net.source.instance_id])
    }
    for (const [side, ends] of Object.entries(sides)) {
      if (!ends.size) continue
      // Pins that all meet one box (e.g. a bank's inputs from the issue
      // stage) are spaced around mid-height; no box grows toward a hub.
      const others = new Set([...ends.values()].map((c) => c.join()))
      if (others.size < 2) {
        const ks = [...ends.keys()], p = ks.length > 2 ? 32 : 16
        ks.forEach((k, i) => (pins[k] = { side, offset: ks.length > 1 ? (i - (ks.length - 1) / 2) * p : 0 }))
        continue
      }
      const dir = side === 'right' ? 1 : -1
      const rows = new Map()
      for (const [k, [x, y]] of ends) rows.set(y, [...(rows.get(y) ?? []), [k, Math.abs(x - cx)]])
      const want = []
      for (const [y, list] of rows) {
        list.sort((a, b) => a[1] - b[1])
        const toward = Math.sign(cy - y) || 1
        list.forEach(([k], r) => want.push([k, y + dir * toward * 32 * r]))
      }
      want.sort((a, b) => a[1] - b[1])
      let last = -Infinity
      for (const w of want) last = w[1] = Math.max(w[1], last + 16)
      for (const [k, y] of want) pins[k] = { side, offset: Math.round(y - cy) }
    }
  }
  return pins
}
// When each destination belongs to a distinct lane, expose the receiving
// block to a common bus. Fold its local input chain underneath it.
function broadcast(top, rows) {
  for (const n of top.nets.filter(visible)) {
    if (n.sinks.length < 2 || n.sinks.length !== rows.length - 1) continue
    const driver = n.source.instance_id
    if (!rows.some((row) => row.length === 1 && row[0] === driver)) continue
    const receivers = new Set(n.sinks.map((s) => s.instance_id))
    const lanes = rows.filter((row) => !row.includes(driver))
    if (
      !lanes.every((row) => row.filter((id) => receivers.has(id)).length === 1)
    )
      continue
    const map = new Map([[driver, [0, 0]]])
    let x = 1
    for (const row of lanes) {
      const index = row.findIndex((id) => receivers.has(id))
      row.forEach((id, j) =>
        map.set(id, [x + Math.max(0, j - index), 1 + Math.max(0, index - j)]),
      )
      x += row.length - index
    }
    return map
  }
}
function place(top, plan, rows, variant, pattern) {
  const centers = Object.assign(Object.create(null), plan.centers)
  const independent =
    variant === 'columns' &&
    rows.every((row) =>
      top.nets
        .filter(visible)
        .every((n) =>
          n.sinks.every(
            (sink) =>
              row.includes(n.source.instance_id) ===
              row.includes(sink.instance_id),
          ),
        ),
    )
  const dx = Math.max(
    104,
    ...top.instances.map(
      (n) =>
        Math.max(width(n.label), width(boxDetail(n) || '', 11)) +
        (independent ? 52 : 80),
    ),
    ...top.groups.map((g) => width(g.label, 11) + 32),
  )
  const dy = independent ? 82 : 104
  const pitch = variant === 'broadcast' ? dx - 20 : dx
  const longest = Math.max(...rows.map((row) => row.length))
  const cols =
    variant === 'grid'
      ? Math.ceil(Math.sqrt((top.instances.length * dy * 1.45) / dx))
      : longest
  // Pack short chains on the same shelf, without splitting a group across
  // a fold. Long chains keep a dedicated band of rows.
  if (variant === 'grid') {
    const shelves = []
    for (const row of rows) {
      const last = shelves.at(-1)
      if (last && last.length + row.length <= cols) last.push(...row)
      else shelves.push([...row])
    }
    rows = shelves
  }
  const suggested = new Map()
  let y = 0
  for (const [i, row] of rows.entries()) {
    const offset =
      variant === 'right'
        ? longest - row.length
        : variant === 'center'
          ? (longest - row.length) / 2
          : 0
    for (const [j, id] of row.entries()) {
      let col = j + offset,
        line = i
      if (variant === 'grid') {
        line = y + Math.floor(j / cols)
        col = line % 2 ? cols - 1 - (j % cols) : j % cols
      } else if (variant === 'fold' && i % 2) col = longest - j - 1
      else if (variant === 'columns') [col, line] = [line, col]
      if (variant === 'radial' || variant === 'broadcast' || variant === 'array2d')
        [col, line] = pattern.get(id)
      suggested.set(id, [col * pitch, line * dy])
    }
    y += Math.ceil(row.length / cols)
  }
  const first = Object.keys(centers)[0]
  const [ox, oy] = first
    ? centers[first].map((v, k) => v - suggested.get(first)[k])
    : [0, 0]
  const occupied = Object.values(centers)
  for (const [id, [x, y]] of suggested) {
    if (Object.hasOwn(centers, id)) continue
    const a = x + ox
    let b = y + oy
    for (
      let n = 0;
      occupied.some(
        ([u, v]) =>
          Math.abs(u - a) < pitch * 0.82 && Math.abs(v - b) < dy * 0.8,
      );
      n++
    ) {
      check(n < occupied.length, 'coordinate range ' + id)
      b += dy
    }
    centers[id] = [a, b]
    occupied.push(centers[id])
  }
  return { ...plan, centers }
}
// Placement objective (directive §5). Lower is better. Overlay arrow room
// (OP-003) dominates, then wire length, bends, crossings and area.
export function placementCost(top, l, report) {
  const m = report.metrics
  const x = layoutMetrics(top, l, undefined, { repeated: false })
  const w = CONFIG.weights
  return (
    w.missing_arrow * m.missingArrows +
    (w.missing_operation_arrow ?? 0) * ((m.missingOpArrows ?? 0) + (m.ambiguousLabels ?? 0) + (m.stretched ?? 0)) +
    m.cost +
    x.area / w.area_divisor +
    w.excess_bend * Math.max(0, x.max_bends - 2) +
    // RT-005: crossings cost more than the 160 in quality.cost alone.
    w.crossing * m.crossings +
    x.weighted_length / w.weighted_length_divisor
  )
}
// Search space, most influential first. trunkGap follows trunkOffset.
const SPACE = {
  spread: [false, true],
  pitch: [32, 48],
  fold: [false, true],
  gapX: [44, 52, 60],
  multiGap: [90, 110],
  trunkOffset: [90, 100, 112],
  fbReserve: [34, 40, 46],
  gapY: [20, 24, 28],
  blockGap: [20, 26, 34],
}
const START = {
  spread: false,
  pitch: 32,
  capPitch: false,
  fold: false,
  gapX: 44,
  multiGap: 96,
  trunkOffset: 100,
  fbReserve: 40,
  gapY: 24,
  blockGap: 26,
}
// Program-only optimisation loop: structure-aware placement, routing and
// evaluation, coordinate descent over the placement parameters until no
// move improves the objective or the budget runs out. No AI in the loop.
function optimise(top, plan, attempts, budget = { evals: CONFIG.budget.evaluations, ms: CONFIG.budget.milliseconds }) {
  const t0 = Date.now()
  const seen = new Map()
  let evals = 0
  function run(params) {
    const k = json(params)
    if (seen.has(k)) return seen.get(k)
    evals++
    let result
    try {
      const candidate = structuredPlan(top, plan, { ...params, trunkGap: params.trunkOffset + 50 })
      const l = layout(top, candidate)
      const report = acceptGeometry(evaluate(top, l))
      const cost = placementCost(top, l, report)
      result = { l, report, cost, params }
      attempts.push({ variant: 'structured', params, cost: Math.round(cost), ...report.metrics })
    } catch (e) {
      result = { cost: Infinity, params }
      attempts.push({ variant: 'structured', params, error: e.message.slice(0, 120) })
    }
    seen.set(k, result)
    return result
  }
  let best = run(START)
  for (let round = 0; round < 4; round++) {
    let improved = false
    for (const [name, values] of Object.entries(SPACE))
      for (const v of values) {
        if (evals >= budget.evals || Date.now() - t0 > budget.ms) break
        if (best.params[name] === v) continue
        const r = run({ ...best.params, [name]: v })
        if (r.cost < best.cost - 1e-6) {
          best = r
          improved = true
        }
      }
    if (!improved) break
  }
  // OVL-002 rescue: when the best still lacks an arrow on a net an operation
  // references, try wider columns and pin pitch together (a single move of
  // the descent above cannot find both).
  if (best.report?.metrics.missingOpArrows || best.report?.metrics.ambiguousLabels)
    for (const gapX of [60, 76, 92])
      for (const pitch of [32, 48]) {
        if (Date.now() - t0 > budget.ms) break
        const r = run({ ...best.params, gapX, pitch })
        if (r.cost < best.cost - 1e-6) best = r
      }
  // VIEW-004 rescue: a box stretched beyond 4:1 by its pin column; retry
  // with the pin pitch capped per box (placer.js capPitch).
  if (best.report?.metrics.stretched && Date.now() - t0 <= budget.ms) {
    const r = run({ ...best.params, capPitch: true })
    if (r.cost < best.cost - 1e-6) best = r
  }
  const ranked = [...seen.values()].filter((r) => r.l).sort((a, b) => a.cost - b.cost)
  const distinct = []
  for (const r of ranked)
    if (!distinct.some((d) => hash(json(d.l)) === hash(json(r.l)))) distinct.push(r)
  return { best: ranked[0], top3: distinct.slice(0, 3), evals, ms: Date.now() - t0 }
}
export function choose(top, plan, attempts, comparison = {}) {
  const rows = chains(top),
    radial = star(top, rows),
    bus = broadcast(top, rows),
    grid2d = bankArray(top)
  const variants =
    Object.keys(plan.centers).length === top.instances.length
      ? ['fixed']
      : [
          bus ? 'broadcast' : radial ? 'radial' : 'center',
          'right',
          'fold',
          'grid',
          'columns',
          ...(grid2d ? ['array2d'] : []),
        ]
  const solutions = []
  for (const variant of variants) {
    try {
      const candidate =
        variant === 'array2d' ? bankArrayPlan(top, plan) : place(top, plan, rows, variant, bus ?? radial)
      const l = layout(top, candidate)
      const report = acceptGeometry(evaluate(top, l))
      const metrics = report.metrics
      const entry = { variant, ...metrics, centers: candidate.centers }
      attempts.push(entry)
      solutions.push({ l, entry, report })
    } catch (e) {
      attempts.push({ variant, error: e.message })
    }
  }
  // Bank Array comb candidates (comb.js): a small grid over channel sizes.
  if (variants[0] !== 'fixed' && arrayOf(top)) {
    for (const gap of [40, 56])
      for (const track of [10, 14])
        for (const rowGap of [36, 48])
          for (const flip of [{}, { top: true }, { bottom: true }, { top: true, bottom: true }]) {
          const params = { gap, track, rowGap, flip }
          try {
            const candidate = combPlan(top, plan, params)
            const l = layout(top, candidate)
            const report = acceptGeometry(evaluate(top, l))
            const entry = { variant: 'comb', params, ...report.metrics, centers: candidate.centers }
            attempts.push(entry)
            solutions.push({ l, entry, report })
          } catch (e) {
            attempts.push({ variant: 'comb', params, error: e.message.slice(0, 120) })
          }
        }
  }
  // Mirror candidates (mirror.js, #21): two groups of the same make-up
  // exchanging nets (e.g. clock domains of an async FIFO).
  if (variants[0] !== 'fixed')
    for (const colGap of [48, 64])
      for (const midGap of [80, 110]) {
        const params = { colGap, midGap }
        try {
          const candidate = mirrorPlan(top, plan, params)
          if (!candidate) break
          const l = layout(top, candidate)
          const report = acceptGeometry(evaluate(top, l))
          const entry = { variant: 'mirror', params, ...report.metrics, centers: candidate.centers }
          attempts.push(entry)
          solutions.push({ l, entry, report })
        } catch (e) {
          attempts.push({ variant: 'mirror', params, error: e.message.slice(0, 120) })
        }
      }
  // Lane grid candidates (lanegrid.js, #30): parallel lanes with shared
  // reduction resources that may broadcast back into the lanes.
  if (variants[0] !== 'fixed')
    for (const colGap of [72, 104])
      for (const split of [true, false]) {
        const params = { colGap, split }
        try {
          const candidate = laneGridPlan(top, plan, params)
          if (!candidate) break
          const l = layout(top, candidate)
          const report = acceptGeometry(evaluate(top, l))
          const entry = { variant: 'lanegrid', params, ...report.metrics, centers: candidate.centers }
          attempts.push(entry)
          solutions.push({ l, entry, report })
        } catch (e) {
          attempts.push({ variant: 'lanegrid', params, error: e.message.slice(0, 120) })
        }
      }
  // Parallel lane candidates (parallel.js): split -> lanes -> merge.
  if (variants[0] !== 'fixed')
    for (const laneGap of [26, 40])
      for (const colGap of [56, 72]) {
        const params = { laneGap, colGap }
        try {
          const candidate = parallelPlan(top, plan, params)
          if (!candidate) break
          const l = layout(top, candidate)
          const report = acceptGeometry(evaluate(top, l))
          const entry = { variant: 'lanes', params, ...report.metrics, centers: candidate.centers }
          attempts.push(entry)
          solutions.push({ l, entry, report })
        } catch (e) {
          attempts.push({ variant: 'lanes', params, error: e.message.slice(0, 120) })
        }
      }
  // Reduction tree candidates (tree.js): column gaps only.
  if (variants[0] !== 'fixed')
    for (const colGap of [56, 72])
      for (const rowGap of [18, 26]) {
        const params = { colGap, rowGap }
        let candidate
        try {
          candidate = treePlan(top, plan, params)
          if (!candidate) break
          const l = layout(top, candidate)
          const report = acceptGeometry(evaluate(top, l))
          const entry = { variant: 'tree', params, ...report.metrics, centers: candidate.centers }
          attempts.push(entry)
          solutions.push({ l, entry, report })
        } catch (e) {
          attempts.push({ variant: 'tree', params, error: e.message.slice(0, 120) })
        }
      }
  // Switch template candidates (xbar.js): two arrays sharing one hub set,
  // inputs left, outputs right, datapath hub on the centre line.
  if (variants[0] !== 'fixed' && xbarPlan(top, plan))
    for (const track of [24, 32])
      for (const rowGap of [24, 40])
        for (const hubRow of [false, true]) {
          const params = { track, rowGap, hubRow }
          try {
            const candidate = xbarPlan(top, plan, params)
            const l = layout(top, candidate)
            const report = acceptGeometry(evaluate(top, l))
            // The template also has to pass LBL-001 (labels.js), the same test
            // the validator applies: a label with no attributable position
            // would otherwise be drawn ambiguously.
            const bad = labelReport(l.routes).filter((r) => r.issues.length)
            check(!bad.length, 'LBL-001 ' + bad.map((r) => r.net + ' ' + r.issues.join('/')).join('; '))
            const entry = { variant: 'xbar', params, ...report.metrics, centers: candidate.centers }
            attempts.push(entry)
            solutions.push({ l, entry, report })
          } catch (e) {
            attempts.push({ variant: 'xbar', params, error: e.message.slice(0, 120) })
          }
        }
  // Structure-aware candidates from the optimisation loop.
  let structured = null
  if (variants[0] !== 'fixed') {
    structured = optimise(top, plan, attempts)
    comparison.search = {
      evaluations: structured.evals,
      ms: structured.ms,
      top3: structured.top3.map((r) => ({ params: r.params, cost: Math.round(r.cost), layout: r.l })),
    }
    if (structured.best) {
      const entry = { variant: 'structured', params: structured.best.params, ...structured.best.report.metrics, centers: Object.fromEntries(Object.entries(structured.best.l.node_rects).map(([id, r]) => [id, [r.x + r.w / 2, r.y + r.h / 2]])) }
      attempts.push(entry)
      solutions.push({ l: structured.best.l, entry, report: structured.best.report })
    }
  }
  check(solutions.length, 'no feasible placement ' + JSON.stringify(attempts))
  for (const s of solutions) s.entry.objective = placementCost(top, s.l, s.report)
  // Refinement uses the selected structural layout as the baseline. Hold
  // physical hints and explicit routes fixed; never resize labels or symbols.
  // LAY-001: a star whose arms follow the declared groups conveys direction
  // (e.g. N/S/W/E ports); keep it whenever it is clean.
  const clean = (e) => e.variant === 'radial' && !e.bends && !e.crossings && !e.missingArrows
  const rank = (a, b) => Number(clean(b.entry)) - Number(clean(a.entry)) || a.entry.objective - b.entry.objective
  const initial = solutions.sort(rank)[0]
  initial.entry.baseline = true
  comparison.before = initial.l
  const base = initial.entry
  const origin = Object.values(plan.centers)[0] ?? [0, 0]
  // The base drawing is never enlarged for operation arrows (OP-003, review
  // 2026-12-13): refinement only tries to compact. Overlays adapt instead
  // (offset arrow, else a highlight along the wire: arrows.wireHighlight).
  const trials = [
    [0.9, 0.9],
    [0.8, 0.8],
    [0.86, 1],
    [1, 0.86],
  ]
  // Uniform rescaling only refines the legacy variants; structured and xbar
  // plans carry pins and fixed wire points that a rescale would not preserve.
  if (variants[0] !== 'fixed' && base.variant !== 'structured' && base.variant !== 'xbar')
    for (const [sx, sy] of trials) {
      const variant = base.variant,
        scale = [sx, sy]
      const centers = Object.fromEntries(
        Object.entries(base.centers).map(([id, [x, y]]) => [
          id,
          Object.hasOwn(plan.centers, id)
            ? plan.centers[id]
            : [
                origin[0] + Math.round((x - origin[0]) * sx),
                origin[1] + Math.round((y - origin[1]) * sy),
              ],
        ]),
      )
      try {
        const l = layout(top, { ...plan, centers })
        const report = acceptGeometry(evaluate(top, l))
        check(
          report.topology === initial.report.topology,
          'CMP-007 topology changed',
        )
        const m = report.metrics
        const entry = { variant, scale, ...m, centers }
        attempts.push(entry)
        const rejected = []
        if (m.crossings > base.crossings) rejected.push('crossings')
        if (m.bends > base.bends) rejected.push('bends')
        if (
          report.closeGroups.some(
            (g) =>
              !initial.report.closeGroups.some(
                (prev) =>
                  prev.ids.join('/') === g.ids.join('/') && prev.gap <= g.gap,
              ),
          )
        )
          rejected.push('group spacing')
        if (m.area > base.area) rejected.push('area')
        if (m.length > base.length) rejected.push('wire length')
        if (m.subtotal < base.subtotal) rejected.push('readability')
        entry.objective = placementCost(top, l, report)
        if (rejected.length) entry.rejected = rejected
        else solutions.push({ l, entry, report })
      } catch (e) {
        attempts.push({ variant, scale, error: e.message })
      }
    }
  const criteria = [
    'length',
    'crossings',
    'bends',
    'area',
    'aspectPenalty',
    'missingArrows',
    'missingOpArrows',
    'closeGroups',
    'ambiguousLabels',
    'detours',
    'ink',
    'repeatMismatch',
    'stretched',
    'asymmetry',
  ]
  for (const { entry } of solutions)
    entry.pareto = !solutions.some(
      ({ entry: other }) =>
        criteria.every((k) => other[k] <= entry[k]) &&
        criteria.some((k) => other[k] < entry[k]),
    )
  // Pareto first (docs/33): a candidate dominated on every criterion (e.g.
  // smaller only because it adds crossings elsewhere) is never selected
  // over the one that dominates it; the weighted cost breaks ties on the
  // front. The clean radial star (LAY-001) keeps its priority.
  const front = (s) => (s.entry.pareto ? 0 : 1)
  // MUST-level drawing failures a candidate would cause (OVL-002 arrows on
  // operation nets, LBL-001 attribution) come before the Pareto front.
  const mustFails = (e) => (e.missingOpArrows ?? 0) + (e.ambiguousLabels ?? 0)
  const best = solutions.sort((a, b) => Number(clean(b.entry)) - Number(clean(a.entry)) || mustFails(a.entry) - mustFails(b.entry) || front(a) - front(b) || a.entry.detours - b.entry.detours || a.entry.repeatMismatch - b.entry.repeatMismatch || a.entry.objective - b.entry.objective)[0]
  best.entry.selected = true
  comparison.selected = best.entry
  comparison.report = best.report
  comparison.baseline = initial.report
  return best.l
}
