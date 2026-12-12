import { layout, width } from './layout.js'
import { evaluate, acceptGeometry } from './quality.js'
import { visible, check, json, hash } from './model.js'
import { structuredPlan } from './placer.js'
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
        Math.max(width(n.label), width(n.detail || '', 11)) +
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
      if (variant === 'radial' || variant === 'broadcast')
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
  const ranked = [...seen.values()].filter((r) => r.l).sort((a, b) => a.cost - b.cost)
  const distinct = []
  for (const r of ranked)
    if (!distinct.some((d) => hash(json(d.l)) === hash(json(r.l)))) distinct.push(r)
  return { best: ranked[0], top3: distinct.slice(0, 3), evals, ms: Date.now() - t0 }
}
export function choose(top, plan, attempts, comparison = {}) {
  const rows = chains(top),
    radial = star(top, rows),
    bus = broadcast(top, rows)
  const variants =
    Object.keys(plan.centers).length === top.instances.length
      ? ['fixed']
      : [
          bus ? 'broadcast' : radial ? 'radial' : 'center',
          'right',
          'fold',
          'grid',
          'columns',
        ]
  const solutions = []
  for (const variant of variants) {
    try {
      const candidate = place(top, plan, rows, variant, bus ?? radial)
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
  const trials = base.missingArrows
    ? [
        [1.1, 1.1],
        [1.25, 1.25],
        [1.25, 1],
        [1, 1.25],
      ]
    : [
        [0.9, 0.9],
        [0.8, 0.8],
        [0.86, 1],
        [1, 0.86],
      ]
  // Uniform rescaling only refines the legacy variants; structured plans
  // carry pins and frame reserves that a rescale would not preserve.
  if (variants[0] !== 'fixed' && base.variant !== 'structured')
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
        if (report.missing.some((id) => !initial.report.missing.includes(id)))
          rejected.push('arrow clearance')
        if (!base.missingArrows) {
          if (m.area > base.area) rejected.push('area')
          if (m.length > base.length) rejected.push('wire length')
          if (m.subtotal < base.subtotal) rejected.push('readability')
        }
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
    'closeGroups',
  ]
  for (const { entry } of solutions)
    entry.pareto = !solutions.some(
      ({ entry: other }) =>
        criteria.every((k) => other[k] <= entry[k]) &&
        criteria.some((k) => other[k] < entry[k]),
    )
  const best = solutions.sort(rank)[0]
  best.entry.selected = true
  comparison.selected = best.entry
  comparison.report = best.report
  comparison.baseline = initial.report
  return best.l
}
