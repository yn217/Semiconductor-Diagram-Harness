import fs from 'node:fs'
import crypto from 'node:crypto'
import path from 'node:path'
import assert from 'node:assert/strict'

const [
  circuitFile,
  detailLayoutFile,
  indexedLayoutFile,
  viewFile,
  referenceCircuitFile,
] = process.argv.slice(2)
assert(
  circuitFile && detailLayoutFile && indexedLayoutFile && viewFile,
  'usage: node audit-indexed-view.mjs <circuit.json> <detail.layout.json> <indexed.layout.json> <indexed.view.json> [reference.circuit.json]',
)
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const circuit = read(circuitFile)
const detail = read(detailLayoutFile)
const indexed = read(indexedLayoutFile)
const view = read(viewFile)
const module = circuit.modules.find((item) => item.id === view.circuit_module)
assert(module, `missing Circuit IR module ${view.circuit_module}`)
const moduleHash = (item) =>
  crypto.createHash('sha256').update(JSON.stringify(item)).digest('hex')
if (referenceCircuitFile) {
  const reference = read(referenceCircuitFile)
  const referenceModule = reference.modules.find((item) => item.id === module.id)
  assert(referenceModule, `missing reference module ${module.id}`)
  assert.equal(moduleHash(module), moduleHash(referenceModule), 'module differs from reference Circuit IR')
}
const nets = module.nets.filter((net) => net.kind !== 'control')
const netById = new Map(nets.map((net) => [net.id, net]))
const portKey = (port) => `${port.instance_id}.${port.port_id}`
const samePoint = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const endpointsMatch = (points, a, b) =>
  points?.length >= 2 &&
  ((samePoint(points[0], a) && samePoint(points.at(-1), b)) ||
    (samePoint(points[0], b) && samePoint(points.at(-1), a)))

assert.equal(view.mode, 'indexed', 'expected indexed view')
assert.equal(detail.circuit_revision, circuit.revision, 'detail revision differs')
assert.equal(indexed.circuit_revision, circuit.revision, 'indexed revision differs')
assert.equal(nets.length, 22, 'unexpected L2C data-net count')

// Confirm the unbundled drawing has one route per original Circuit IR net and
// each route physically terminates at the original source and sink pins.
const detailIds = detail.routes.map((route) => route.net_id)
assert.equal(detailIds.length, nets.length, 'detail route count differs from IR')
assert.equal(new Set(detailIds).size, nets.length, 'duplicate detail route ID')
assert.deepEqual([...detailIds].sort(), nets.map((net) => net.id).sort())
for (const net of nets) {
  const route = detail.routes.find((item) => item.net_id === net.id)
  const source = detail.port_positions[portKey(net.source)]
  const sink = detail.port_positions[portKey(net.sinks[0])]
  assert(source && sink, `${net.id}: detail endpoint position missing`)
  assert(endpointsMatch(route.points, source, sink), `${net.id}: detail endpoint mismatch`)
}

// Expand View IR net_map back to Circuit IR and prove a bijection: every
// original Net is represented once, either individually or as one bundle
// member, without merging or omitting a Circuit IR Net.
const mappedNetIds = Object.values(view.net_map).flat()
assert.equal(mappedNetIds.length, nets.length, 'View IR mapped-net count differs')
assert.equal(new Set(mappedNetIds).size, nets.length, 'View IR duplicates a Net')
assert.deepEqual([...mappedNetIds].sort(), nets.map((net) => net.id).sort())
const bundles = new Map(view.bundles.map((bundle) => [bundle.id, bundle]))
const bundleMemberIds = new Set()
const checks = []

for (const bundle of bundles.values()) {
  assert(bundle.indexed, `${bundle.id}: expected indexed bundle`)
  assert.equal(bundle.channels, bundle.members.length, `${bundle.id}: channel count`)
  assert.equal(bundle.members.length, 4, `${bundle.id}: unexpected bank count`)
  assert.deepEqual(
    view.net_map[bundle.id],
    bundle.members.map((member) => member.net_id),
    `${bundle.id}: net_map/member order differs`,
  )
  const routeGroup = indexed.routes.filter((route) => route.net_id === bundle.id)
  assert.equal(routeGroup.length, bundle.channels, `${bundle.id}: route/tap count`)
  assert.equal(
    routeGroup.filter((route) => route.bundle_label).length,
    1,
    `${bundle.id}: expected one trunk width label`,
  )

  const sharedPort = `${bundle.source}.${bundle.source_port}`
  const sharedPosition = indexed.port_positions[sharedPort]
  assert(sharedPosition, `${bundle.id}: shared hub port position missing`)
  assert(
    routeGroup.some((route) => samePoint(route.points[0], sharedPosition)),
    `${bundle.id}: no route starts at shared hub port`,
  )
  const observedMembers = new Set()
  for (const member of bundle.members) {
    assert(!bundleMemberIds.has(member.net_id), `${member.net_id}: bundled twice`)
    bundleMemberIds.add(member.net_id)
    const net = netById.get(member.net_id)
    assert(net, `${member.net_id}: member absent from Circuit IR`)
    assert.equal(member.width_bits, net.physical_width_bits, `${net.id}: width`)
    assert.equal(member.width_bits, bundle.channel_width_bits, `${net.id}: channel width`)
    const hubEnd = bundle.flow === 'forward' ? net.source : net.sinks[0]
    const memberEnd = bundle.flow === 'forward' ? net.sinks[0] : net.source
    assert.equal(hubEnd.instance_id, bundle.source, `${net.id}: hub instance`)
    assert.equal(hubEnd.port_id, member.hub_port, `${net.id}: hub port`)
    assert.equal(memberEnd.instance_id, member.member, `${net.id}: array member`)
    assert.equal(memberEnd.port_id, member.member_port, `${net.id}: member port`)
    assert.equal(view.port_map[portKey(hubEnd)], sharedPort, `${net.id}: shared port map`)
    assert.equal(view.port_map[portKey(memberEnd)], portKey(memberEnd), `${net.id}: member port map`)
    const generatedIndex = module.instances.find((item) => item.id === member.member)?.generate_index
    assert.equal(member.index, generatedIndex, `${net.id}: array index`)

    const route = routeGroup.find(
      (item) =>
        item.sink?.instance_id === member.member &&
        item.sink?.port_id === member.member_port,
    )
    assert(route, `${net.id}: member route missing`)
    const memberPosition = indexed.port_positions[portKey(memberEnd)]
    assert(memberPosition, `${net.id}: member pin position missing`)
    assert(samePoint(route.points.at(-1), memberPosition), `${net.id}: tap endpoint`)
    observedMembers.add(member.net_id)
  }
  assert.equal(observedMembers.size, bundle.channels, `${bundle.id}: duplicate tap`)
  checks.push({
    bundle: bundle.id,
    flow: bundle.flow,
    members: bundle.members.length,
    widthBitsPerChannel: bundle.channel_width_bits,
    routes: routeGroup.length,
    mappedPorts: 'PASS',
  })
}

const singletonNetIds = mappedNetIds.filter((id) => !bundleMemberIds.has(id))
for (const id of singletonNetIds) {
  assert.deepEqual(view.net_map[id], [id], `${id}: should remain a singleton`)
  const net = netById.get(id)
  const route = indexed.routes.find((item) => item.net_id === id)
  assert(net && route, `${id}: singleton route missing`)
  assert.equal(view.port_map[portKey(net.source)], portKey(net.source), `${id}: source port map`)
  assert.equal(view.port_map[portKey(net.sinks[0])], portKey(net.sinks[0]), `${id}: sink port map`)
  const source = indexed.port_positions[portKey(net.source)]
  const sink = indexed.port_positions[portKey(net.sinks[0])]
  assert(source && sink && endpointsMatch(route.points, source, sink), `${id}: singleton route endpoints`)
}

const expectedViewRouteIds = Object.keys(view.net_map).sort()
const actualViewRouteIds = [...new Set(indexed.routes.map((route) => route.net_id))].sort()
assert.deepEqual(actualViewRouteIds, expectedViewRouteIds, 'layout/View IR route IDs differ')
console.log(
  JSON.stringify(
    {
      circuit: path.resolve(circuitFile),
      revision: circuit.revision,
      module: module.id,
      moduleObjectSha256: moduleHash(module),
      ...(referenceCircuitFile
        ? {
            referenceCircuit: path.resolve(referenceCircuitFile),
            referenceModuleMatch: true,
          }
        : {}),
      originalDataNets: nets.length,
      detailRoutesWithOriginalEndpoints: detail.routes.length,
      indexedBundles: checks,
      singletonNets: singletonNetIds,
      indexedRouteEntriesIncludingTaps: indexed.routes.length,
      indexedViewRouteIds: actualViewRouteIds.length,
      bijection: 'PASS',
      visualAcceptance: 'NOT DETERMINED BY THIS AUDIT',
    },
    null,
    2,
  ),
)
