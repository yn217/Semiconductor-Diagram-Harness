import fs from 'node:fs'
import assert from 'node:assert/strict'
import { metrics, render, save } from './draw.mjs'
import { routeWithFixedPins } from './hybrid.mjs'

const root = 'samples/results/L2C/'
const dir = root + 'visual/floorplan/'
fs.mkdirSync(dir, { recursive: true })
const { nodes: templates, routes: reference } = JSON.parse(
  fs.readFileSync(root + 'visual/L2C/pins.json'),
)
const circuit = JSON.parse(fs.readFileSync(root + 'circuit.json')).modules.find(
  (m) => m.id === 'L2C',
)
const operations = JSON.parse(fs.readFileSync(root + 'operations.json'))
const families = [
  { prefix: 'req', width: 200, hub: 'issue', bankSide: 'W', hubSide: 'E' },
  { prefix: 'fill', width: 520, hub: 'fill', bankSide: 'N', hubSide: 'S' },
  { prefix: 'cmd', width: 560, hub: 'mem', bankSide: 'E', hubSide: 'W' },
  { prefix: 'rsp', width: 144, hub: 'reply', bankSide: 'S', hubSide: 'N' },
]
const bankIDs = ['b0', 'b1', 'b2', 'b3']
const sidePoint = (r, side, offset) =>
  ({
    N: [r.x + offset, r.y],
    S: [r.x + offset, r.y + r.h],
    W: [r.x, r.y + offset],
    E: [r.x + r.w, r.y + offset],
  })[side]
const spec = {
  scope: 'L2C',
  focus: {
    members: bankIDs,
    order: 'row-major',
    equalSize: true,
    equalSpacing: true,
  },
  shapes: [
    { rows: 4, columns: 1 },
    { rows: 1, columns: 4 },
    { rows: 2, columns: 2 },
  ],
  families,
  priorities: [
    'floorplan',
    'pin assignment',
    'global channels',
    'placement refinement',
    'detailed routing',
  ],
  adjacentQueues: {
    issue: ['req0', 'req1'],
    fill: ['ret'],
    mem: ['cmd'],
    reply: ['out0', 'out1'],
  },
  weights: {
    crossings: 20,
    bends: 20,
    outer: 15,
    proximity: 10,
    alignment: 10,
    regularity: 10,
    length: 5,
    area: 5,
    congestion: 5,
  },
}
save(dir + 'intent.json', spec)

function propose(columns, gap, stagger, phase) {
  const nodes = structuredClone(templates),
    pins = new Map(),
    bw = 135,
    bh = 72
  const rows = bankIDs.length / columns,
    x0 = 430,
    y0 = 238,
    w = columns * bw + (columns - 1) * gap,
    h = rows * bh + (rows - 1) * gap
  const set = (key, x, y, w, h) => Object.assign(nodes[key], { x, y, w, h })
  bankIDs.forEach((id, i) =>
    set(
      id,
      x0 + (i % columns) * (bw + gap),
      y0 + Math.floor(i / columns) * (bh + gap),
      bw,
      bh,
    ),
  )
  const issueH = Math.max(h, 144),
    issueY = y0 + (h - issueH) / 2
  set('issue', x0 - 218, issueY, 106, issueH)
  const eastGap = columns === 2 ? 116 : 85
  const replyW = Math.max(w, 252),
    replyX = x0 + (w - replyW) / 2
  set('mem', x0 + w + eastGap, y0, 106, h)
  set('fill', x0, y0 - 137, w, 54)
  set('reply', replyX, y0 + h + 103, replyW, 54)
  set('ret', x0 - 185, y0 - 137, 94, 54)
  set('cmd', x0 + w + eastGap + 186, y0 + Math.round(h / 2) - 27, 99, 54)
  for (let i = 0; i < 2; i++) {
    const yy = Math.round(issueY + (issueH * (i + 1)) / 3)
    set('req' + i, 20, yy - 22, 85, 44)
    const xx = Math.round(replyX + replyW * (0.27 + 0.46 * i))
    set('out' + i, xx - 41, y0 + h + 223, 82, 44)
  }
  for (const { prefix, hub, bankSide, hubSide } of families) {
    const horizontal = ['N', 'S'].includes(bankSide)
    const population = horizontal ? rows : columns
    for (const [i, bank] of bankIDs.entries()) {
      const lane = horizontal ? Math.floor(i / columns) : i % columns
      const box = nodes[bank],
        axis = horizontal ? 'x' : 'y',
        size = horizontal ? box.w : box.h
      const ordered = stagger < 0 ? population - 1 - lane : lane
      const offset = Math.round(
        size / 2 +
          (ordered - (population - 1) / 2) * Math.abs(stagger) +
          { req: -1, fill: -1, cmd: 1, rsp: 1 }[prefix] * phase,
      )
      const point = sidePoint(box, bankSide, offset)
      const at = point[horizontal ? 0 : 1] - nodes[hub][axis]
      const other = sidePoint(nodes[hub], hubSide, at)
      pins.set(
        prefix + i,
        ['req', 'fill'].includes(prefix) ? [other, point] : [point, other],
      )
    }
  }
  pins.set('response', [
    [nodes.ret.x + nodes.ret.w, nodes.ret.y + 27],
    [nodes.fill.x, nodes.fill.y + 27],
  ])
  pins.set('memory', [
    [nodes.mem.x + nodes.mem.w, nodes.cmd.y + 27],
    [nodes.cmd.x, nodes.cmd.y + 27],
  ])
  for (let i = 0; i < 2; i++) {
    const q = nodes['req' + i],
      o = nodes['out' + i]
    pins.set('in' + i, [
      [q.x + q.w, q.y + 22],
      [nodes.issue.x, q.y + 22],
    ])
    pins.set('out' + i, [
      [o.x + 41, nodes.reply.y + nodes.reply.h],
      [o.x + 41, o.y],
    ])
  }
  const groups = [
    {
      label: 'BANK ARRAY',
      x: x0 - 18,
      y: y0 - 40,
      w: w + 36,
      h: h + 64,
    },
    { label: 'ADMISSION', x: 10, y: issueY - 31, w: x0 - 75, h: issueH + 55 },
    {
      label: 'MEMORY COMMAND',
      x: x0 + w + eastGap - 15,
      y: y0 - 41,
      w: 313,
      h: h + 70,
    },
    { label: 'MEMORY REFILL', x: x0 - 197, y: y0 - 170, w: w + 207, h: 97 },
    {
      label: 'COMPLETION',
      x: replyX - 22,
      y: y0 + h + 66,
      w: replyW + 44,
      h: 218,
    },
  ]
  return {
    scope: 'L2C-floorplan',
    title: 'L2 cache controller   /   4 banks',
    caption:
      '4 × 32 KiB    |    2 client ports × 16 GB/s    |    memory line port 64 GB/s peak',
    W: x0 + w + eastGap + 319,
    H: y0 + h + 299,
    nodes,
    groups,
    dots: [],
    monochrome: true,
    busCap: 2.55,
    routes: reference.map((r) => ({ ...r, pts: pins.get(r.k) })),
  }
}
const segs = (r) => r.pts.slice(1).map(([x, y], i) => [...r.pts[i], x, y])
const rect = (x, y, w, h) => [x, y, x + w, y + h]
const hit = ([a, b, c, d], [x, y, u, v]) => a < u && x < c && b < v && y < d
const segmentBox = ([a, b, c, d], pad) => [
  Math.min(a, c) - pad,
  Math.min(b, d) - pad,
  Math.max(a, c) + pad,
  Math.max(b, d) + pad,
]
function addLabels(layout) {
  const occupied = Object.values(layout.nodes).map((r) =>
    rect(r.x - 2, r.y - 2, r.w + 4, r.h + 4),
  )

  const pathBoxes = layout.routes.flatMap((r) =>
    segs(r).map((s) => ({ id: r.k, box: segmentBox(s, 5) })),
  )
  let failures = 0
  for (const g of layout.groups) {
    const width = g.label.length * 8
    for (let x = g.x + 12; x + width <= g.x + g.w - 3; x += 12) {
      const label = rect(x - 2, g.y + 4, width + 4, 19)
      if (
        occupied.some((r) => hit(label, r)) ||
        pathBoxes.some((r) => hit(label, r.box))
      )
        continue
      g.heading = [x, g.y + 19]
      occupied.push(label)
      break
    }
    if (!g.heading) failures++
  }
  for (const route of layout.routes) {
    const options = segs(route).sort((a, b) => span(b) - span(a))
    find: for (const [a, b, c, d] of options) {
      if (span([a, b, c, d]) < 30) continue
      const offsets =
        a === c
          ? [
              [-40, 0],
              [40, 0],
              [-54, 0],
              [54, 0],
            ]
          : [
              [0, -16],
              [0, 16],
              [0, -22],
              [0, 22],
            ]
      for (const [dx, dy] of offsets)
        for (const t of [0.5, 0.35, 0.65, 0.23, 0.77, 0.14, 0.86]) {
          const x = a + (c - a) * t + dx,
            y = b + (d - b) * t + dy
          const label = rect(x - 32, y - 9, 64, 18)
          if (
            label[0] < 4 ||
            label[1] < 68 ||
            label[2] > layout.W - 4 ||
            label[3] > layout.H - 4
          )
            continue
          if (
            occupied.some((r) => hit(label, r)) ||
            pathBoxes.some((r) => hit(r.box, label))
          )
            continue
          route.badge = [x, y]
          occupied.push(label)
          break find
        }
    }
    if (!route.badge) failures++
  }
  return failures
}
function span([a, b, c, d]) {
  return Math.abs(a - c) + Math.abs(b - d)
}

function geometryGate(layout, initial) {
  const nets = new Map(circuit.nets.map((n) => [n.id, n]))
  assert.equal(layout.routes.length, 22)
  assert.equal(new Set(layout.routes.map((r) => r.k)).size, 22)
  assert.equal(nets.size, 22)
  const segments = layout.routes.flatMap((r) =>
    segs(r).map((s) => ({ key: r.k, s })),
  )
  let wrongEdges = 0,
    arrowTouches = 0
  const arrowPairs = []
  for (const r of layout.routes) {
    const n = nets.get(r.k)
    assert.equal(r.bits, n.physical_width_bits)
    assert.deepEqual(r.src, n.source)
    assert.deepEqual([r.dst], n.sinks)
    const sideList = [
      ['W', -1, 0],
      ['E', 1, 0],
      ['N', 0, -1],
      ['S', 0, 1],
    ]
    for (const [p, q, id] of [
      [r.pts[0], r.pts[1], r.src.instance_id],
      [r.pts.at(-1), r.pts.at(-2), r.dst.instance_id],
    ]) {
      const box = layout.nodes[id]
      const side =
        p[0] === box.x
          ? 'W'
          : p[0] === box.x + box.w
            ? 'E'
            : p[1] === box.y
              ? 'N'
              : p[1] === box.y + box.h
                ? 'S'
                : null
      const dir = sideList.find(([s]) => s === side)
      if (!dir || !q || (q[0] - p[0]) * dir[1] + (q[1] - p[1]) * dir[2] <= 0)
        wrongEdges++
      if (
        id.startsWith('b') &&
        side !== families.find((f) => r.k.startsWith(f.prefix)).bankSide
      )
        wrongEdges++
    }
    const [x, y] = r.pts.at(-1),
      [u, v] = r.pts.at(-2),
      dx = Math.sign(x - u),
      dy = Math.sign(y - v)
    const arrow = segmentBox([x, y, x - 10 * dx, y - 10 * dy], 5)
    for (const t of segments)
      if (t.key !== r.k && hit(arrow, segmentBox(t.s, 2))) {
        arrowTouches++
        arrowPairs.push([r.k, t.key])
      }
  }
  const boxRects = Object.values(layout.nodes).map((r) =>
    rect(r.x, r.y, r.w, r.h),
  )
  const boxOverlaps = boxRects.reduce(
    (count, r, i) =>
      count + boxRects.slice(i + 1).filter((p) => hit(r, p)).length,
    0,
  )
  let unintendedContacts = 0
  for (const [i, { key, s }] of segments.entries())
    for (const { key: other, s: t } of segments.slice(i + 1)) {
      if (key === other) continue
      const [x, y, u, v] = s,
        [a, b, c, d] = t
      const on = (px, py, [x, y, u, v]) =>
        x === u
          ? px === x && py >= Math.min(y, v) && py <= Math.max(y, v)
          : y === v && py === y && px >= Math.min(x, u) && px <= Math.max(x, u)
      if (on(x, y, t) || on(u, v, t) || on(a, b, s) || on(c, d, s))
        unintendedContacts++
    }
  const result = metrics(layout)
  const labelFailures = addLabels(layout)
  const familiesPaths = layout.routes.filter((r) =>
    families.some((f) => r.k.startsWith(f.prefix) && /\d$/.test(r.k)),
  )
  const proximity = familiesPaths.reduce(
    (sum, r) => sum + span([...r.pts[0], ...r.pts.at(-1)]),
    0,
  )
  const alignment = familiesPaths.filter((r) => r.pts.length > 2).length
  const buckets = new Map()
  for (const { s } of segments)
    for (const [x, y] of [
      [s[0], s[1]],
      [s[2], s[3]],
      [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2],
    ]) {
      const key = Math.floor(x / 48) + ',' + Math.floor(y / 48)
      buckets.set(key, (buckets.get(key) || 0) + 1)
    }
  const congestion = Math.max(...buckets.values())
  return {
    ...result,
    boxOverlaps,
    unintendedContacts,
    wrongEdges,
    arrowTouches,
    arrowPairs,
    labelFailures,
    missingLabels: [
      ...layout.groups.filter((g) => !g.heading).map((g) => g.label),
      ...layout.routes.filter((r) => !r.badge).map((r) => r.k),
    ],
    endpointErrors: initial,
    proximity,
    alignment,
    congestion,
    regularity: 0,
    legal:
      !initial &&
      !boxOverlaps &&
      !unintendedContacts &&
      !wrongEdges &&
      !arrowTouches &&
      !labelFailures &&
      !result.diagonals &&
      !result.overlap &&
      !result.through,
  }
}
const attempts = []
for (const columns of [1, 4, 2])
  for (const gap of [100, 142, 180])
    for (const stagger of [15, 23, -19])
      for (const clearance of [6, 12, 18, 24])
        for (const phase of [-10, 0, 10]) {
          const layout = propose(columns, gap, stagger, phase)
          const endpointErrors = routeWithFixedPins(layout, clearance)
          const score = geometryGate(layout, endpointErrors)
          attempts.push({
            columns,
            gap,
            stagger,
            clearance,
            phase,
            ...score,
            layout,
          })
        }
const failure = (a) =>
  a.endpointErrors +
  a.wrongEdges +
  a.arrowTouches +
  a.labelFailures +
  a.through +
  a.overlap +
  a.diagonals +
  a.boxOverlaps +
  a.unintendedContacts
const withoutLayout = ({ layout, ...v }) => v
const valid = attempts.filter((a) => a.legal)
const ranges = Object.fromEntries(
  Object.keys(spec.weights).map((key) => [
    key,
    [
      Math.min(...valid.map((a) => a[key])),
      Math.max(...valid.map((a) => a[key])),
    ],
  ]),
)
const penalty = (a) =>
  Object.entries(spec.weights).reduce((s, [k, w]) => {
    const [lo, hi] = ranges[k]
    return s + (hi > lo ? (w * (a[k] - lo)) / (hi - lo) : 0)
  }, 0)
for (const a of valid) a.penalty = +penalty(a).toFixed(3)
const order = (a, b) => a.penalty - b.penalty || a.length - b.length
for (const columns of [1, 4, 2]) {
  const best = valid.filter((a) => a.columns === columns).sort(order)[0]
  if (best) {
    const tag = { 1: 'vertical', 4: 'horizontal', 2: 'grid' }[columns]
    render(best.layout, dir + tag)
    if (columns === 2) save(dir + 'grid-placement.json', best.layout)
  } else {
    const near = attempts
      .filter((a) => a.columns === columns)
      .sort((a, b) => failure(a) - failure(b))[0]
    const tag = { 1: 'vertical', 4: 'horizontal', 2: 'grid' }[columns]
    near.layout.title += '   /   rejected ' + tag
    render(near.layout, dir + tag + '-review')
    save(dir + tag + '-rejected.json', withoutLayout(near))
  }
}
const best = valid.sort(order)[0]
if (best) {
  render(best.layout, dir + 'base')
  for (const [op, steps] of Object.entries(operations))
    if (!op.includes('/')) render(best.layout, dir + op, op, steps)
  save(dir + 'placement.json', best.layout)
}

save(dir + 'comparison.json', {
  selected: best && withoutLayout(best),
  weights: spec.weights,
  normalization: ranges,
  attempts: attempts.map(withoutLayout),
})
console.log(valid.length, '/', attempts.length, best && withoutLayout(best))
for (const columns of [1, 4, 2])
  console.log(
    columns,
    valid.filter((a) => a.columns === columns).length,
    attempts
      .filter((a) => a.columns === columns)
      .map((a) => [
        a.endpointErrors,
        a.wrongEdges,
        a.arrowTouches,
        a.labelFailures,
        a.through,
        a.overlap,
      ])
      .sort(
        (a, b) => a.reduce((s, n) => s + n, 0) - b.reduce((s, n) => s + n, 0),
      )[0],
  )
