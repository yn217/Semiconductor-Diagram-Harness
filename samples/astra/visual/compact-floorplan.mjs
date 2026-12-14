import fs from 'node:fs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { width, inkRect } from '../../../harness/layout.js'
import { layoutGate } from '../../../harness/hardgate.js'
import { project } from '../../../harness/model.js'
import { routeWithFixedPins } from './hybrid.mjs'
import { metrics, render, save } from './draw.mjs'

const [
  input = 'samples/results/L2C',
  intentFile = join(input, 'compact-intent.json'),
  output = join(input, 'visual/compact'),
] = process.argv.slice(2)
const read = (p) => JSON.parse(fs.readFileSync(p))
const circuit = read(join(input, 'circuit.json'))
const intent = read(intentFile)
const top = project(circuit.modules.find((m) => m.id === intent.scope))
const cells = intent.array
const families = Object.entries(intent.transfers)
const endpoint = (p) => p.instance_id
const portKey = (p) => endpoint(p) + '.' + p.port_id
const nets = top.nets.filter((n) => n.kind !== 'control')
assert(
  nets.every((n) => n.sinks.length === 1),
  'This prototype evaluates point-to-point transfers',
)
assert.deepEqual(
  nets.map((n) => n.id).sort(),
  families.flatMap(([, f]) => f.nets).sort(),
  'transfer classification must cover every net exactly once',
)
assert(
  !top.instances.some((n) => n.gate),
  'Use the gate renderer for gate-level diagrams',
)
const cardinal = ['W', 'N', 'E', 'S']
const opposite = (s) => cardinal[(cardinal.indexOf(s) + 2) % 4]
const isHorizontal = (s) => s === 'N' || s === 'S'
const mirror = (s) => (s === 'W' ? 'E' : s === 'E' ? 'W' : s)
const byId = new Map(top.instances.map((n) => [n.id, n]))
const familyOf = new Map(
  families.flatMap(([k, f], i) =>
    f.nets.map((n) => [n, { ...f, key: k, color: i }]),
  ),
)
const nodeDefinition = (id) => ({
  label: byId.get(id).label,
  sub: byId.get(id).detail ?? '',
  type: byId.get(id).type,
  symbolType: intent.symbols?.[id],
})
const pinSides = (id, sideMap) => {
  const pins = []
  for (const net of nets)
    for (const p of [net.source, net.sinks[0]])
      if (endpoint(p) === id) {
        const f = familyOf.get(net.id),
          s = sideMap[f.key]
        const partner =
          endpoint(net.source) === id
            ? endpoint(net.sinks[0])
            : endpoint(net.source)
        const side = cells.includes(id)
          ? s
          : id === f.hub
            ? cells.includes(partner)
              ? opposite(s)
              : s
            : opposite(s)
        pins.push({ key: portKey(p), side, partner })
      }
  return pins
}

// Match CMP-001: font advance plus compact padding, then enlarge only when
// the selected pin pitch requires more room on a particular edge.
function symbolSize(node, pins, pitch) {
  const count = (s) => pins.filter((p) => p.side === s).length
  const extent = (...s) =>
    2 * (Math.max(0, ...s.map(count).map((n) => ((n - 1) / 2) * pitch)) + 8)
  const padding = 10 + (node.type === 'fifo' ? 8 : 0)
  const textWidth = Math.max(width(node.label), width(node.sub, 11)) + padding
  const lineHeight = node.sub ? 34 : 20
  return {
    w: Math.ceil(Math.max(textWidth, extent('N', 'S'))),
    h: Math.ceil(Math.max(lineHeight, extent('W', 'E'))),
  }
}
function pinLocation(node, side, offset) {
  return side === 'W'
    ? [node.x, node.y + offset]
    : side === 'E'
      ? [node.x + node.w, node.y + offset]
      : side === 'N'
        ? [node.x + offset, node.y]
        : [node.x + offset, node.y + node.h]
}
function build(plan, gap, pitch, reverseOrder) {
  const sideMap =
    plan.sides ?? Object.fromEntries(families.map(([k, f]) => [k, f.side]))
  const pins = new Map(
    top.instances.map((n) => [n.id, pinSides(n.id, sideMap)]),
  )
  const nodes = Object.fromEntries(
    top.instances.map(({ id }) => {
      const node = nodeDefinition(id)
      return [id, { ...node, ...symbolSize(node, pins.get(id), pitch) }]
    }),
  )
  const size = {
    w: Math.max(...cells.map((id) => nodes[id].w)),
    h: Math.max(...cells.map((id) => nodes[id].h)),
  }
  const columns = plan.columns,
    rows = Math.ceil(cells.length / columns)
  const dx = plan.channelX ?? gap,
    dy = plan.channelY ?? gap
  const center = { x: plan.centerX ?? 640, y: plan.centerY ?? 390 }
  const inside = plan.inside ?? []
  const arrayWidth = size.w * columns + (columns - 1) * dx,
    arrayHeight = size.h * rows + (rows - 1) * dy
  const place = (id, x, y) =>
    Object.assign(nodes[id], {
      x: Math.round(x - nodes[id].w / 2),
      y: Math.round(y - nodes[id].h / 2),
    })
  cells.forEach((id, i) => {
    Object.assign(nodes[id], size)
    const row = Math.floor(i / columns),
      col = i % columns
    place(
      id,
      center.x - arrayWidth / 2 + size.w / 2 + col * (size.w + dx),
      center.y - arrayHeight / 2 + size.h / 2 + row * (size.h + dy),
    )
  })
  for (const [key, f] of families) {
    const side = sideMap[key],
      ns = isHorizontal(side),
      dir = ['N', 'W'].includes(side) ? -1 : 1
    const hub = nodes[f.hub]
    const corridor = (plan.corridor ?? 1) * gap
    const shift = (plan.shift?.[key] ?? 0) * gap
    const cx = ns
      ? center.x + shift
      : center.x + dir * (arrayWidth / 2 + corridor + hub.w / 2)
    const cy = ns
      ? center.y + dir * (arrayHeight / 2 + corridor + hub.h / 2)
      : center.y + shift
    place(
      f.hub,
      inside.includes(key) ? center.x : cx,
      inside.includes(key) ? center.y : cy,
    )
    f.queues.forEach((q, i) => {
      const { w, h } = nodes[q]
      const tangent = plan.adjacentQueues && f.queues.length === 1
      const queueGap = plan.queueGap?.[key] ?? 53
      const step = (i - (f.queues.length - 1) / 2) * ((ns ? w : h) + 22)
      const originX = tangent
        ? cx +
          (side === 'N' || side === 'E' ? -1 : 1) * (hub.w / 2 + w / 2 + 45)
        : ns
          ? cx + step
          : cx + dir * (hub.w / 2 + w / 2 + queueGap)
      const originY = tangent
        ? cy
        : ns
          ? cy + dir * (hub.h / 2 + h / 2 + queueGap)
          : cy + step
      place(q, originX, originY)
    })
  }
  const offsetX = 36 - Math.min(...Object.values(nodes).map((n) => n.x)),
    offsetY = 115 - Math.min(...Object.values(nodes).map((n) => n.y))
  for (const node of Object.values(nodes)) {
    node.x += offsetX
    node.y += offsetY
  }
  if (plan.localSides) {
    for (const id of cells) {
      const node = nodes[id]
      for (const pin of pins.get(id)) {
        const hub = nodes[pin.partner]
        const dx = hub.x + hub.w / 2 - (node.x + node.w / 2),
          dy = hub.y + hub.h / 2 - (node.y + node.h / 2)
        const factor = plan.localSides
        pin.side =
          Math.abs(dx) > Math.abs(dy) * factor
            ? dx < 0
              ? 'W'
              : 'E'
            : dy < 0
              ? 'N'
              : 'S'
      }
    }
  }
  if (plan.fan) {
    for (const [key, f] of families) {
      const hub = nodes[f.hub]
      const side = sideMap[key]
      const horizontal = isHorizontal(side)
      const hubCenter = horizontal ? hub.x + hub.w / 2 : hub.y + hub.h / 2
      const pinGroup = pins.get(f.hub).filter(pin=>cells.includes(pin.partner))
      for(const pin of pinGroup) {
        const cell = nodes[pin.partner]
        const cellCenter=horizontal ? cell.x + cell.w / 2 : cell.y + cell.h / 2
        if(plan.fan==='all' || Math.abs(cellCenter-hubCenter)>gap*.36) {
          pin.side=horizontal ? (cellCenter<hubCenter?'W':'E') : (cellCenter<hubCenter?'N':'S')
        }
      }
    }
  }
  const portPositions = {}
  for (const [, f] of families) {
    const counts=Object.fromEntries(cardinal.map(side=>[side,0]))
    for(const p of pins.get(f.hub))counts[p.side]++
    nodes[f.hub].longSide = [opposite(sideMap[f.key]),...cardinal].sort((a,b)=>counts[b]-counts[a])[0]
  }
  for (const [id, entries] of pins) {
    for (const side of cardinal) {
      const axis = isHorizontal(side) ? 'x' : 'y',
        dim = axis === 'x' ? 'w' : 'h'
      const sidePins = entries
        .filter((p) => p.side === side)
        .sort((a, b) => {
          const A = nodes[a.partner],
            B = nodes[b.partner]
          const diff = A[axis] + A[dim] / 2 - B[axis] - B[dim] / 2
          return diff || (reverseOrder ? -1 : 1) * a.key.localeCompare(b.key)
        })
      sidePins.forEach((p, i) => {
        const offset = Math.round(
          nodes[id][dim] / 2 + (i - (sidePins.length - 1) / 2) * pitch,
        )
        portPositions[p.key] = pinLocation(nodes[id], side, offset)
      })
    }
  }
  const routes = nets.map((n) => {
    const f = familyOf.get(n.id)
    return {
      k: n.id,
      color: f.color,
      bits: n.physical_width_bits,
      stroke: f.stroke,
      src: n.source,
      dst: n.sinks[0],
      pts: [
        portPositions[portKey(n.source)],
        portPositions[portKey(n.sinks[0])],
      ],
    }
  })
  const W = Math.max(700, ...Object.values(nodes).map((n) => n.x + n.w + 36))
  const H = Math.max(445, ...Object.values(nodes).map((n) => n.y + n.h + 32))
  const members = cells.map((id) => nodes[id])
  const groupX = Math.min(...members.map((r) => r.x)) - 12
  const groupY = Math.min(...members.map((r) => r.y)) - 28
  const groups = [
    {
      label: intent.arrayLabel,
      x: groupX,
      y: groupY,
      w: Math.max(...members.map((r) => r.x + r.w)) - groupX + 12,
      h: Math.max(...members.map((r) => r.y + r.h)) - groupY + 12,
    },
  ]
  return {
    scope: 'compact-floorplan',
    title: intent.title,
    caption: intent.caption,
    W,
    H,
    nodes,
    groups,
    routes,
    dots: [],
    palette: families.map(([, f]) => f.color),
    legend: families.map(([name, f]) => ({
      name: f.label ?? name,
      width: f.width,
      color: f.color,
      stroke: f.stroke,
    })),
    operationNumberOnly: true,
    portPositions,
  }
}
const edges = (r) => r.pts.slice(1).map((p, i) => [r.pts[i], p])
const distance = (p, [a, b]) =>
  Math.hypot(
    p[0] - Math.max(Math.min(a[0], b[0]), Math.min(p[0], Math.max(a[0], b[0]))),
    p[1] - Math.max(Math.min(a[1], b[1]), Math.min(p[1], Math.max(a[1], b[1]))),
  )
const overlaps = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
function strokeBox([a, b], pad) {
  return {
    x: Math.min(a[0], b[0]) - pad,
    y: Math.min(a[1], b[1]) - pad,
    w: Math.abs(a[0] - b[0]) + 2 * pad,
    h: Math.abs(a[1] - b[1]) + 2 * pad,
  }
}
function labelRoutes(layout) {
  const rects = Object.values(layout.nodes)
  const boxes = [...rects]
  const wires = layout.routes.flatMap((r) =>
    edges(r).map((e) => ({ route: r, e, box: strokeBox(e, 2 + r.stroke / 2) })),
  )
  const missing = []
  for (const g of layout.groups) {
    const { x, y, w, h } = g
    const rightEdge = { x: x + w, y, w: 1, h }
    boxes.push(
      { x, y, w, h: 1 },
      { x, y: y + h, w, h: 1 },
      { x, y, w: 1, h },
      rightEdge,
    )
    if (!g.label) continue
    let headingPlaced = false
    for (
      let start = x + 8;
      start + width(g.label, 13) + 4 < x + w;
      start += 7
    ) {
      const heading = inkRect(g.label, start, y + 15, 13, 'left')
      if (wires.some((q) => overlaps(q.box, heading))) continue
      g.heading = [start, y + 19]
      boxes.push(heading)
      headingPlaced = true
      break
    }
    if (!headingPlaced) {
      // Reserve a dedicated title lane when all array-edge pins occupy the
      // normal header strip. Extend only as far as the measured title needs.
      const oldW = g.w
      const start = x + oldW + 8
      const heading = inkRect(g.label, start, y + 15, 13, 'left')
      if (
        !rects.some((r) => overlaps(r, heading)) &&
        !wires.some((q) => overlaps(q.box, heading))
      ) {
        g.w = oldW + heading.w + 20
        rightEdge.x = x + g.w
        g.heading = [start, y + 19]
        boxes.push(heading)
        layout.W = Math.max(layout.W, x + g.w + 36)
        headingPlaced = true
      }
    }
    if (!headingPlaced) missing.push(g.label)
  }
  for (const route of layout.routes) {
    const segs = edges(route),
      options = []
    for (const [[x, y], [u, v]] of segs) {
      const horizontal = y === v
      if (Math.abs(x - u) + Math.abs(y - v) < 20) continue
      for (const t of [0.5, 0.33, 0.67, 0.2, 0.8, 0.12, 0.88])
        for (const d of [
          10, -10, 12, -12, 14, -14, 16, -16, 18, -18, 20, -20, 22, -22, 24,
          -24, 28, -28, 32, -32,
        ]) {
          const pt = [
            Math.round(x + (u - x) * t + (horizontal ? 0 : d)),
            Math.round(y + (v - y) * t + (horizontal ? d : 0)),
          ]
          if (
            pt[0] < 35 ||
            pt[0] > layout.W - 35 ||
            pt[1] < 84 ||
            pt[1] > layout.H - 14
          )
            continue
          // Reserve the wider operation label, including its number.
          const labelWidth = Math.max(
            width(String(route.bits), 13) + 10,
            route.k === 'in1' ? 40 : 30,
          )
          const box = {
            x: pt[0] - labelWidth / 2,
            y: pt[1] - 9,
            w: labelWidth,
            h: 18,
          }
          if (
            boxes.some((b) => overlaps(b, box)) ||
            wires.some((w) => overlaps(w.box, box))
          )
            continue
          const own = Math.min(...segs.map((s) => distance(pt, s)))
          if (
            wires.some(
              (w) => w.route !== route && distance(pt, w.e) + 0.5 < own,
            )
          )
            continue
          options.push({ pt, box, own })
        }
    }
    options.sort((a, b) => a.own - b.own)
    const pick = options[0]
    if (!pick) {
      missing.push(route.k)
      continue
    }
    route.badge = pick.pt
    boxes.push(pick.box)
  }
  return missing
}
function check(layout, endpointErrors) {
  const { nodes, routes, portPositions } = layout
  const labelsMissing = labelRoutes(layout)
  const scores = metrics(layout)
  const fit = {
    node_rects: Object.fromEntries(
      Object.entries(nodes).map(([id, { x, y, w, h }]) => [id, { x, y, w, h }]),
    ),
    port_positions: portPositions,
    routes: routes.map((r) => ({
      net_id: r.k,
      points: r.pts,
      stroke: r.stroke,
    })),
  }
  const violations = layoutGate(top, fit)
  const counts = {}
  for (const v of violations) counts[v.rule] = (counts[v.rule] ?? 0) + 1
  const nodeValues = Object.values(nodes)
  const boxOverlap = nodeValues.some((a, i) =>
    nodeValues.slice(i + 1).some((b) => overlaps(a, b)),
  )
  const local = {}
  for (const route of routes)
    for (const [a, b] of edges(route)) {
      const horizontal = a[1] === b[1],
        axis = horizontal ? 0 : 1,
        start = Math.min(a[axis], b[axis]),
        end = Math.max(a[axis], b[axis])
      for (let t = Math.floor(start / 48); t <= Math.floor(end / 48); t++) {
        const key = horizontal
          ? t + ',' + Math.floor(a[1] / 48)
          : Math.floor(a[0] / 48) + ',' + t
        ;(local[key] ??= new Set()).add(route.k)
      }
    }
  const hubAspect = Math.max(
    ...families.map(([, f]) => nodes[f.hub].w / nodes[f.hub].h),
  )
  const hubArea = +Math.max(
    ...families.map(
      ([, f]) =>
        (nodes[f.hub].w * nodes[f.hub].h) /
        (nodes[cells[0]].w * nodes[cells[0]].h),
    ),
  ).toFixed(2)
  const shapeVariation = families.reduce(
    (n, [, f]) =>
      n +
      new Set(
        routes.filter((r) => f.nets.includes(r.k)).map((r) => r.pts.length),
      ).size -
      1,
    0,
  )
  const legal =
    violations.length === 0 &&
    !boxOverlap &&
    !labelsMissing.length &&
    !endpointErrors
  return {
    scores,
    legal,
    nodeOverlap: boxOverlap,
    endpointErrors,
    layoutViolations: counts,
    labelsMissing,
    hubAspect: +hubAspect.toFixed(2),
    hubArea,
    shapeVariation,
    aspect: +(layout.W / layout.H).toFixed(2),
    peakDensity: Math.max(...Object.values(local).map((s) => s.size)),
    crowdedTiles:Object.values(local).filter(s=>s.size>=4).length,
  }
}

fs.mkdirSync(output, { recursive: true })
const evaluation = {}
for (const plan of intent.plans) {
  const candidates = []
  for (const gap of plan.gaps ?? [88, 112, 138])
    for (const pitch of plan.pitches ?? [15, 18])
      for (const clearance of [9, 15])
        for (const reversed of [false, true]) {
          const layout = build(plan, gap, pitch, reversed)
          const endpointErrors = routeWithFixedPins(layout, clearance)
          candidates.push({
            layout,
            gap,
            pitch,
            clearance,
            reversed,
            ...check(layout, endpointErrors),
          })
        }
  const failures = (x) =>
    x.labelsMissing.length +
    x.endpointErrors +
    Number(x.nodeOverlap) +
    Object.values(x.layoutViolations).reduce((a, b) => a + b, 0)
  const score = (x) =>
    Object.entries(intent.machineWeights).reduce(
      (s, [key, weight]) => s + weight * (x[key] ?? x.scores[key]),
      0,
    )
  candidates.sort((a, b) => failures(a) - failures(b) || score(a) - score(b))
  const [best] = candidates
  const { layout, ...result } = best
  evaluation[plan.id] = {
    ...result,
    machineScore: +score(best).toFixed(2),
    legalCount: candidates.filter((x) => x.legal).length,
    total: candidates.length,
  }
  layout.title += '   /   ' + plan.label
  if (!best.legal) layout.caption += '    |    diagnostics'
  save(join(output, plan.id + '.json'), layout)
  render(layout, join(output, plan.id))
  console.log(
    plan.id,
    best.legal,
    'missing:',
    best.labelsMissing.join(','),
    'other:',
    best.layoutViolations,
    'crossings:',
    best.scores.crossings,
    'aspect:',
    best.aspect,
  )
}
const selected = intent.reviewSelection
assert(evaluation[selected], 'review selection must name a candidate')
save(join(output, 'comparison.json'), {
  weights: intent.machineWeights,
  reviewRubric: intent.reviewRubric,
  reviewSelection: selected,
  candidates: evaluation,
})
if (evaluation[selected].legal) {
  const layout = read(join(output, selected + '.json'))
  layout.monochrome = true
  render(layout, join(output, selected + '-mono'))
  layout.monochrome = false
  const ops = read(join(input, 'operations.json'))
  for (const [op, steps] of Object.entries(ops))
    if (!op.includes('/')) render(layout, join(output, op), op, steps)
}
