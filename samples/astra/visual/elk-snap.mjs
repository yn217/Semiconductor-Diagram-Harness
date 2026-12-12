import fs from 'node:fs'
import { project } from '../../../harness/model.js'
import { drawingGate } from '../../../harness/hardgate.js'
import { render, svg, png } from '../../../harness/render.js'
import { save } from './draw.mjs'

const root = 'samples/results/L2C/'
const circuit = JSON.parse(fs.readFileSync(root + 'circuit.json'))
const key = (p) => p.instance_id + '.' + p.port_id
for (const id of ['L2C', 'Bank', 'Arrays']) {
  const target = project(circuit.modules.find((m) => m.id === id))
  const source = root + 'diagnostics/' + id + '/elk/layout.json'
  const original = JSON.parse(fs.readFileSync(source))
  const candidate = structuredClone(original)
  const index = new Map(target.nets.map((n) => [n.id, n]))
  const changes = []
  for (const route of candidate.routes) {
    const net = index.get(route.net_id)
    const ports = [
      [net.source, 0, 1],
      [
        route.sink ?? net.sinks[0],
        route.points.length - 1,
        route.points.length - 2,
      ],
    ]
    for (const [endpoint, i, j] of ports) {
      const portKey = key(endpoint)
      const originalPort = candidate.port_positions[portKey]
      if (
        !originalPort ||
        route.points[i].some((v, axis) => v !== originalPort[axis])
      )
        continue
      const [x, y] = route.points[i]
      const [u, v] = route.points[j]
      const box = candidate.node_rects[endpoint.instance_id]
      let p
      if (
        Math.abs(y - v) === 0.5 &&
        Math.abs(x - u) >= 8 &&
        (x === box.x || x === box.x + box.w) &&
        v > box.y &&
        v < box.y + box.h
      )
        p = [x, v]
      if (
        Math.abs(x - u) === 0.5 &&
        Math.abs(y - v) >= 8 &&
        (y === box.y || y === box.y + box.h) &&
        u > box.x &&
        u < box.x + box.w
      )
        p = [u, y]
      if (!p) continue
      changes.push({
        net: route.net_id,
        port: portKey,
        from: originalPort,
        to: p,
      })
      candidate.port_positions[portKey] = p
      route.points[i] = p
    }
  }
  const before = drawingGate(target, original)
  const portsOnly = drawingGate(target, candidate)
  const bends = []
  for (const route of candidate.routes) {
    const points = route.points
    for (let i = 0; i < points.length - 1; i++) {
      const [x, y] = points[i],
        [u, v] = points[i + 1]
      const axis =
        Math.abs(y - v) === 0.5 && Math.abs(x - u) >= 8
          ? 1
          : Math.abs(x - u) === 0.5 && Math.abs(y - v) >= 8
            ? 0
            : -1
      if (axis < 0) continue
      // Shift a bend along its orthogonal neighbor, leaving its pin fixed.
      const j =
        points[i - 1]?.[1 - axis] === points[i][1 - axis]
          ? i
          : points[i + 2]?.[1 - axis] === points[i + 1][1 - axis]
            ? i + 1
            : -1
      if (j < 0) continue
      const prev = points[j]
      if (
        Object.values(candidate.port_positions).some(
          (p) => p[0] === prev[0] && p[1] === prev[1],
        )
      )
        continue
      if (
        candidate.routes.some(
          (r) => r.junction?.[0] === prev[0] && r.junction?.[1] === prev[1],
        )
      )
        continue
      const next = [...prev]
      next[axis] = points[j === i ? i + 1 : i][axis]
      points[j] = next
      bends.push({ net: route.net_id, from: prev, to: next })
    }
  }
  const after = drawingGate(target, candidate)
  const laneTrials = []
  let selected = candidate
  // Move the Bank update lane away from the query arrow, preserving both pins.
  if (id === 'Bank' && after.counts['HG-005']) {
    const commit = candidate.routes.find((r) => r.net_id === 'commit')
    const query = candidate.routes.find((r) => r.net_id === 'query')
    const [qx, qy] = query.points.at(-1)
    const laneIndex = commit.points.findIndex(([x, y], i) => {
      const next = commit.points[i + 1]
      return (
        next &&
        x < qx &&
        qx - x < 20 &&
        next[0] === x &&
        Math.min(y, next[1]) < qy &&
        qy < Math.max(y, next[1])
      )
    })
    if (laneIndex >= 0) {
      for (const retreat of [4, 8, 12, 16, 24]) {
        const layout = structuredClone(candidate)
        const route = layout.routes.find((r) => r.net_id === 'commit')
        route.points[laneIndex][0] -= retreat
        route.points[laneIndex + 1][0] -= retreat
        const gate = drawingGate(target, layout)
        laneTrials.push({ retreat, gate })
        if (gate.legal) {
          selected = layout
          break
        }
      }
    }
  }
  const selectedGate = drawingGate(target, selected)
  const dir = root + 'visual/elk-snap/' + id + '/'
  fs.mkdirSync(dir, { recursive: true })
  save(dir + 'report.json', {
    before,
    portsOnly,
    after,
    changes,
    bends,
    laneTrials,
    selectedGate,
  })
  save(dir + 'layout.json', selected)
  const image = svg(render(target, selected))
  save(dir + 'base.svg', image)
  save(dir + 'base.png', png(image))
  console.log(
    id,
    JSON.stringify(before.counts),
    '→',
    JSON.stringify(selectedGate.counts),
    changes.length,
    'ports,',
    bends.length,
    'bends',
  )
}
