import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { AvoidLib } from 'libavoid-js'
import { metrics, render, save } from './draw.mjs'

await AvoidLib.load()
const A = AvoidLib.getInstance()
const { ConnDirLeft, ConnDirRight, ConnDirUp, ConnDirDown } = A.ConnDirFlag
const endpointKey = (endpoint) => endpoint.instance_id ?? '@' + endpoint.port_id
const same = (a, b) =>
  a?.length === 2 &&
  b?.length === 2 &&
  a.every((v, i) => Math.abs(v - b[i]) < 0.002)
const round = (v) => Number(v.toFixed(3))

function transform(layout, scaleX, scaleY) {
  const center = [layout.W / 2, layout.H / 2]
  const point = ([x, y]) => [
    center[0] + (x - center[0]) * scaleX,
    center[1] + (y - center[1]) * scaleY,
  ]
  for (const rect of [...Object.values(layout.nodes), ...layout.groups]) {
    const [x, y] = point([rect.x, rect.y])
    Object.assign(rect, { x, y, w: rect.w * scaleX, h: rect.h * scaleY })
  }
  layout.dots = layout.dots.map(point)
  for (const route of layout.routes) route.pts = route.pts.map(point)
}

export function routeWithFixedPins(layout, clearance) {
  const router = new A.Router(A.RouterFlag.OrthogonalRouting)
  router.setRoutingParameter(A.RoutingParameter.shapeBufferDistance, clearance)
  router.setRoutingParameter(A.RoutingParameter.idealNudgingDistance, 10)
  router.setRoutingParameter(A.RoutingParameter.segmentPenalty, 40)
  router.setRoutingParameter(A.RoutingParameter.crossingPenalty, 120)
  const shapes = Object.fromEntries(
    Object.entries(layout.nodes).map(([key, box]) => [
      key,
      router.addShape({ x: box.x, y: box.y, width: box.w, height: box.h }),
    ]),
  )
  let classId = 0
  function pin(endpoint, [x, y]) {
    const key = endpointKey(endpoint),
      box = layout.nodes[key]
    const rx = (x - box.x) / box.w,
      ry = (y - box.y) / box.h
    const dir =
      Math.abs(rx) < 1e-6
        ? ConnDirLeft
        : Math.abs(rx - 1) < 1e-6
          ? ConnDirRight
          : Math.abs(ry) < 1e-6
            ? ConnDirUp
            : ConnDirDown
    shapes[key].addPin({
      classId: ++classId,
      x: Math.min(1, Math.max(0, rx)),
      y: Math.min(1, Math.max(0, ry)),
      directions: dir,
    })
    return { shape: shapes[key], pin: classId }
  }
  const groups = Map.groupBy(layout.routes, ({ k }) => k),
    jobs = []
  let endpointErrors = 0
  try {
    for (const group of groups.values()) {
      const first = group[0],
        start = first.pts[0]
      const source = pin(first.src, start)
      let branch = source,
        trunk
      if (group.length > 1) {
        const split = layout.dots.find((dot) =>
          group.every(
            (r) =>
              r.pts.some((p) => same(p, dot)) ||
              r.pts.slice(1).some(([x, y], i) => {
                const [u, v] = r.pts[i]
                return (
                  (x === u &&
                    same([x, dot[1]], dot) &&
                    dot[1] >= Math.min(y, v) &&
                    dot[1] <= Math.max(y, v)) ||
                  (y === v &&
                    same([dot[0], y], dot) &&
                    dot[0] >= Math.min(x, u) &&
                    dot[0] <= Math.max(x, u))
                )
              }),
          ),
        )
        if (!split) throw Error('Missing junction for ' + first.k)
        const junction = router.addJunction({ x: split[0], y: split[1] })
        junction.setPositionFixed(true)
        branch = { junction }
        trunk = router.addConnector(source, branch)
      }
      for (const route of group) {
        const end = route.pts.at(-1)
        jobs.push({
          route,
          connector: router.addConnector(branch, pin(route.dst, end)),
          trunk,
          start,
          end,
        })
      }
    }
    router.processTransaction()
    const points = (connector) =>
      connector.displayRoute().map(({ x, y }) => [round(x), round(y)])
    for (const { route, connector, trunk, start, end } of jobs) {
      const tail = points(connector),
        head = trunk ? points(trunk) : []
      if (trunk && !same(head.at(-1), tail[0])) endpointErrors++
      route.pts = [...head, ...tail].filter(
        (p, i, all) => i === 0 || !same(p, all[i - 1]),
      )
      if (!same(route.pts[0], start) || !same(route.pts.at(-1), end))
        endpointErrors++
    }
  } finally {
    router.delete()
  }
  return endpointErrors
}

function occupancy(layout) {
  const boxes = Object.values(layout.nodes)
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y))
  return Math.round(
    (Math.max(...boxes.map((b) => b.x + b.w)) - x) *
      (Math.max(...boxes.map((b) => b.y + b.h)) - y),
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const id of ['DMA2', 'NOC5']) {
    const dir = 'samples/results/' + id + '/visual/' + id + '/'
    const base = JSON.parse(fs.readFileSync(dir + 'pins.json'))
    const operations = JSON.parse(
      fs.readFileSync('samples/results/' + id + '/operations.json'),
    )
    const candidates = {}
    const scores = {
      target: { ...metrics(base), nodeEnvelope: occupancy(base) },
    }
    for (const [name, sx, sy] of [
      ['original', 1, 1],
      ['short-wide', 1, 0.87],
      ['narrow', 0.85, 1],
      ['compact', 0.85, 0.87],
    ]) {
      for (const clearance of [8, 14, 20]) {
        const tag = name + '-' + clearance
        const layout = structuredClone(base)
        transform(layout, sx, sy)
        const endpointErrors = routeWithFixedPins(layout, clearance)
        const result = metrics(layout)
        const valid =
          !endpointErrors &&
          !result.through &&
          !result.overlap &&
          !result.diagonals
        scores[tag] = {
          ...result,
          endpointErrors,
          valid,
          nodeEnvelope: occupancy(layout),
        }
        candidates[tag] = layout
      }
    }
    // Reject invalid paths first. Then favor fewer crossings and shorter paths.
    const legal = Object.keys(candidates).filter((key) => scores[key].valid)
    const score = (key) =>
      scores[key].length +
      80 * scores[key].crossings +
      20 * scores[key].bends +
      3 * scores[key].outer
    const ranking = legal.sort(
      (a, b) =>
        score(a) - score(b) || scores[a].nodeEnvelope - scores[b].nodeEnvelope,
    )
    const selected = ranking[0] ?? 'original-14'
    const layout = candidates[selected]
    layout.scope = id === 'NOC5' ? id : id + '-hybrid'
    layout.title += '   /   libavoid'
    layout.caption =
      selected +
      '  ·  ' +
      (scores[selected].valid
        ? 'geometry check passed'
        : 'rejected by geometry check')
    render(layout, dir + 'hybrid')
    for (const op of id === 'DMA2'
      ? ['Copy', 'Contest']
      : ['Contest', 'Resume']) {
      render(layout, dir + 'hybrid-' + op, op, operations[op])
    }
    save(dir + 'hybrid-paths.json', layout)
    save(dir + 'hybrid-comparison.json', { selected, ranking, scores })
    console.log(id, selected, legal.length, '/ 12', scores[selected])
  }
