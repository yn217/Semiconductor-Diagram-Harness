#!/usr/bin/env node
import fs from 'node:fs'
import crypto from 'node:crypto'

const [circuitPath, pathMapPath, requestedModule] = process.argv.slice(2)
if (!circuitPath || !pathMapPath) {
  console.error('Usage: node samples/astra/visual/audit-intent-path-map.mjs <circuit.json> <paths.json> [module-id]')
  process.exit(2)
}

const circuitBytes = fs.readFileSync(circuitPath)
const pathMapBytes = fs.readFileSync(pathMapPath)
const circuit = JSON.parse(circuitBytes)
const pathMap = JSON.parse(pathMapBytes)
const moduleId = requestedModule ?? circuit.top_module_id
const module = circuit.modules?.find((item) => item.id === moduleId)
if (!module) throw new Error(`Module not found: ${moduleId}`)

const endpointKey = (endpoint) => `${endpoint.instance_id ?? '@'}.${endpoint.port_id}`
const nets = new Map(module.nets.filter((net) => net.kind !== 'control').map((net) => [net.id, net]))
const routesByNet = new Map()
const unknownRoutes = []
const malformedRoutes = []
for (const [index, route] of (pathMap.routes ?? []).entries()) {
  if (!route.k || !route.src || !route.dst) {
    malformedRoutes.push({ index, route })
    continue
  }
  if (!nets.has(route.k)) unknownRoutes.push({ index, net_id: route.k })
  if (!routesByNet.has(route.k)) routesByNet.set(route.k, [])
  routesByNet.get(route.k).push({
    source: endpointKey(route.src),
    sink: endpointKey(route.dst),
  })
}

const missingNets = []
const unexpectedEndpoints = []
const missingEndpoints = []
const duplicateEndpoints = []
for (const [netId, net] of nets) {
  const expected = new Set(net.sinks.map((sink) => `${endpointKey(net.source)}>${endpointKey(sink)}`))
  const routes = routesByNet.get(netId) ?? []
  if (routes.length === 0) missingNets.push(netId)
  const actual = routes.map((route) => `${route.source}>${route.sink}`)
  for (const pair of expected) if (!actual.includes(pair)) missingEndpoints.push({ net_id: netId, pair })
  for (const pair of actual) if (!expected.has(pair)) unexpectedEndpoints.push({ net_id: netId, pair })
  for (const pair of new Set(actual)) {
    const count = actual.filter((item) => item === pair).length
    if (count > 1) duplicateEndpoints.push({ net_id: netId, pair, count })
  }
}

const result = {
  status: unknownRoutes.length || malformedRoutes.length || missingNets.length || unexpectedEndpoints.length || missingEndpoints.length || duplicateEndpoints.length
    ? 'FAIL'
    : 'PASS_ENDPOINT_PAIR_COVERAGE',
  circuit: circuitPath,
  circuit_sha256: crypto.createHash('sha256').update(circuitBytes).digest('hex'),
  path_map: pathMapPath,
  path_map_sha256: crypto.createHash('sha256').update(pathMapBytes).digest('hex'),
  module: moduleId,
  data_nets: nets.size,
  route_entries: pathMap.routes?.length ?? 0,
  exact_source_sink_pairs: [...nets.values()].reduce((count, net) => count + net.sinks.length, 0),
  unknown_routes: unknownRoutes,
  malformed_routes: malformedRoutes,
  missing_nets: missingNets,
  missing_endpoints: missingEndpoints,
  unexpected_endpoints: unexpectedEndpoints,
  duplicate_endpoints: duplicateEndpoints,
  scope: 'Checks directed source-to-sink endpoint pair coverage per data Net. Does not verify coordinates, SVG connectivity, shorts, widths, or protocol behavior.',
}
console.log(JSON.stringify(result, null, 2))
if (result.status !== 'PASS_ENDPOINT_PAIR_COVERAGE') process.exit(1)
