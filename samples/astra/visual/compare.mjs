import fs from 'node:fs'
import { AvoidLib } from 'libavoid-js'
import { metrics, render, save } from './draw.mjs'
const root = 'samples/results/L2C/',
  dir = root + 'visual/L2C/'
const target = JSON.parse(fs.readFileSync(dir + 'pins.json'))
const old = JSON.parse(
  fs.readFileSync(root + 'diagnostics/L2C/elk/layout.json'),
)
await AvoidLib.load()
const A = AvoidLib.getInstance()
const {
  ConnDirLeft: L,
  ConnDirRight: R,
  ConnDirUp: U,
  ConnDirDown: D,
} = A.ConnDirFlag
const choices = [
  [
    'vertical',
    [
      [500, 210],
      [500, 318],
      [500, 426],
      [500, 534],
    ],
    false,
    [0, 1, 2, 3],
    14,
  ],
  [
    'horizontal',
    [
      [226, 390],
      [414, 390],
      [602, 390],
      [790, 390],
    ],
    true,
    [0, 1, 2, 3],
    14,
  ],
  [
    'grid',
    [
      [432, 252],
      [626, 252],
      [432, 468],
      [626, 468],
    ],
    false,
    [0, 1, 2, 3],
    14,
  ],
  [
    'peripheral',
    [
      [432, 252],
      [626, 252],
      [432, 468],
      [626, 468],
    ],
    true,
    [1, 0, 3, 2],
    14,
  ],
  ...[
    [0, 1, 2, 3],
    [3, 2, 1, 0],
    [0, 2, 1, 3],
  ].flatMap((order, i) =>
    [10, 18, 26].map((space) => [
      'refine-' + i + '-' + space,
      [
        [500, 210],
        [500, 318],
        [500, 426],
        [500, 534],
      ],
      false,
      order,
      space,
    ]),
  ),
]
const scores = {}
for (const [name, bank, peripheral, order, space] of choices) {
  const layout = structuredClone(target)
  layout.groups = []
  layout.scope = 'L2C-candidate'
  layout.title = 'L2 cache   /   automatic routing'
  layout.caption = name + ' placement   ·   libavoid with fixed ports'
  const { nodes, routes } = layout
  if (peripheral) {
    Object.assign(nodes.issue, { x: 51, y: 264, w: 92, h: 300 })
    Object.assign(nodes.reply, { x: 1007, y: 264, w: 92, h: 300 })
    Object.assign(nodes.req0, { x: 172, y: 174 })
    Object.assign(nodes.req1, { x: 172, y: 640 })
    Object.assign(nodes.out0, { x: 858, y: 174 })
    Object.assign(nodes.out1, { x: 858, y: 640 })
  }
  for (const [i, [x, y]] of bank.entries())
    Object.assign(nodes['b' + i], { x, y })
  const router = new A.Router(A.RouterFlag.OrthogonalRouting)
  router.setRoutingParameter(A.RoutingParameter.shapeBufferDistance, space)
  router.setRoutingParameter(A.RoutingParameter.crossingPenalty, 120)
  router.setRoutingParameter(A.RoutingParameter.idealNudgingDistance, 10)
  router.setRoutingParameter(A.RoutingParameter.segmentPenalty, 40)
  const shapes = Object.fromEntries(
    Object.entries(nodes).map(([k, r]) => [
      k,
      router.addShape({ x: r.x, y: r.y, width: r.w, height: r.h }),
    ]),
  )
  let cls = 1
  function pin(k, x, y, d) {
    const id = cls++
    shapes[k].addPin({ classId: id, x, y, directions: d })
    return { shape: shapes[k], pin: id }
  }
  const conns = routes.map((route) => {
    const { k, src, dst } = route
    const a = src.instance_id,
      b = dst.instance_id
    const match = /^(req|fill|rsp|cmd)(\d)$/.exec(k)
    let pa = [1, 0.5, R],
      pb = [0, 0.5, L]
    if (match) {
      const [, kind, i] = match,
        j = order.indexOf(+i)
      const offset = (j + 1) / 5
      if (kind === 'req') {
        pa = [1, offset, R]
        pb = peripheral ? [0.25, 0, U] : [0, 0.72, L]
      }
      if (kind === 'fill') {
        pa = [offset, 1, D]
        pb = peripheral ? [0.75, 0, U] : [0, 0.28, L]
      }
      if (kind === 'rsp') {
        pa = peripheral ? [0.75, 1, D] : [1, 0.28, R]
        pb = [0, offset, L]
      }
      if (kind === 'cmd') {
        pa = peripheral ? [0.25, 1, D] : [1, 0.72, R]
        pb = [offset, 0, U]
      }
    } else if (k.startsWith('in')) pb = [0, k.endsWith('0') ? 0.2 : 0.8, L]
    else if (k.startsWith('out')) pa = [1, k.endsWith('0') ? 0.2 : 0.8, R]
    return router.addConnector(pin(a, ...pa), pin(b, ...pb))
  })
  router.processTransaction()
  for (const [i, c] of conns.entries())
    routes[i].pts = c
      .displayRoute()
      .map(({ x, y }) => [+x.toFixed(3), +y.toFixed(3)])
  try {
    const score = metrics(layout)
    scores[name] = {
      ...score,
      usable:
        !score.through &&
        !score.overlap &&
        !score.diagonals &&
        routes.every((r) => r.pts.length >= 2),
      pinOrder: order,
      clearance: space,
    }
    if (!name.startsWith('refine')) render(layout, dir + 'candidate-' + name)
  } catch (e) {
    scores[name] = { usable: false, error: e.message }
  }
}
const elks = old.routes.map((r) => ({ k: r.net_id, pts: r.points }))
const rects = Object.values(old.node_rects)
const w =
  Math.max(...rects.map((r) => r.x + r.w)) - Math.min(...rects.map((r) => r.x))
const h =
  Math.max(...rects.map((r) => r.y + r.h)) - Math.min(...rects.map((r) => r.y))
try {
  scores.elk = metrics({ routes: elks, nodes: old.node_rects, W: w, H: h })
} catch (e) {
  scores.elk = { error: e.message }
}
scores.direct = metrics(target)
save(dir + 'comparison.json', scores)
console.log(scores)
