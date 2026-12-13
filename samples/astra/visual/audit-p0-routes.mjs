#!/usr/bin/env node
import fs from 'node:fs'

const [circuitPath, layoutPath] = process.argv.slice(2)
if (!circuitPath || !layoutPath) {
  console.error('Usage: node samples/astra/visual/audit-p0-routes.mjs <circuit.json> <layout.json>')
  process.exit(2)
}

const circuit = JSON.parse(fs.readFileSync(circuitPath, 'utf8'))
const layout = JSON.parse(fs.readFileSync(layoutPath, 'utf8'))
const module = circuit.modules?.find((m) => m.id === circuit.top_module_id)
if (!module) throw new Error(`Top module not found: ${circuit.top_module_id}`)

const nets = module.nets.filter((net) => net.kind !== 'control')
const routesByNet = new Map()
for (const route of layout.routes ?? []) {
  if (!routesByNet.has(route.net_id)) routesByNet.set(route.net_id, [])
  routesByNet.get(route.net_id).push(route)
}
const netIds = new Set(module.nets.map((net) => net.id))
const unknownRoutes = [...routesByNet.keys()].filter((id) => !netIds.has(id))
const expectedIds = new Set(nets.map((net) => net.id))
const missingRoutes = [...expectedIds].filter((id) => !routesByNet.has(id))
const missingEndpoints = []
const samePoint = (a, b) => a && b && Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01

for (const net of nets) {
  const routes = routesByNet.get(net.id) ?? []
  const routeEnds = routes.flatMap((route) => {
    const points = route.points ?? []
    return points.length ? [points[0], points.at(-1)] : []
  })
  for (const endpoint of [net.source, ...net.sinks]) {
    const key = `${endpoint.instance_id}.${endpoint.port_id}`
    const expected = layout.port_positions?.[key]
    if (!expected || !routeEnds.some((point) => samePoint(point, expected))) {
      missingEndpoints.push({ net: net.id, endpoint: key, expected: expected ?? null })
    }
  }
}

const result = {
  circuit: circuitPath,
  layout: layoutPath,
  module: module.id,
  dataNets: nets.length,
  routeEntries: layout.routes?.length ?? 0,
  distinctDataRoutes: [...expectedIds].filter((id) => routesByNet.has(id)).length,
  omittedControlNets: module.nets.filter((net) => net.kind === 'control').map((net) => net.id),
  unknownRoutes,
  missingRoutes,
  missingEndpoints,
  scope: 'IR-to-layout endpoint coordinate coverage only; does not inspect rendered SVG, width labels, unintended shorts, or behavior.',
}
console.log(JSON.stringify(result, null, 2))
if (unknownRoutes.length || missingRoutes.length || missingEndpoints.length) process.exit(1)
