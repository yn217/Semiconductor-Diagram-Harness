import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve('samples/astra/multiclock-noc')
const out = path.join(root, 'artifacts', 'control-placement-audit-7db6dc7')
const circuitPath = path.join(root, 'circuit.json')
const layoutPath = path.join(root, 'artifacts', 'candidate-7db6dc7', 'modules', 'm-4e4f4333.layout.json')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const circuitBytes = fs.readFileSync(circuitPath)
const layoutBytes = fs.readFileSync(layoutPath)
const circuit = JSON.parse(circuitBytes)
const layout = JSON.parse(layoutBytes)
const module = circuit.modules.find((m) => m.id === 'NOC3')
if (!module) throw new Error('NOC3 module missing')
const visibleKinds = new Set(['data', 'address', 'bundle'])
const incident = (net, id) => net.source.instance_id === id || net.sinks.some((s) => s.instance_id === id)
const controlOnly = module.instances.filter((instance) =>
  !module.nets.some((net) => visibleKinds.has(net.kind) && incident(net, instance.id)),
)
const records = controlOnly.map((instance) => {
  const rect = layout.node_rects[instance.id]
  if (!rect) throw new Error(`layout omitted control-only resource ${instance.id}`)
  const connectedControlNets = module.nets.filter((net) => !visibleKinds.has(net.kind) && incident(net, instance.id))
  const controlRelations = connectedControlNets.filter((net) => net.kind === 'control').map((net) => ({
    net_id: net.id,
    fanout: net.sinks.length,
    relation_class: net.source.instance_id && net.sinks.length === 1 && net.sinks[0].instance_id
      ? 'point_to_point'
      : 'shared_or_external',
    endpoints: [net.source, ...net.sinks].map((endpoint) => ({
      instance_id: endpoint.instance_id,
      port_id: endpoint.port_id,
    })),
    peer_instance_ids: [...new Set([net.source, ...net.sinks]
      .filter((endpoint) => endpoint.instance_id && endpoint.instance_id !== instance.id)
      .map((endpoint) => endpoint.instance_id))],
  }))
  const globalRelations = connectedControlNets.filter((net) => ['clock', 'reset'].includes(net.kind)).map((net) => ({
    kind: net.kind,
    net_id: net.id,
    fanout: net.sinks.length,
  }))
  return {
    instance_id: instance.id,
    label: instance.label,
    rect,
    incident_control_nets: connectedControlNets.map((net) => net.id),
    incident_control_net_count: connectedControlNets.length,
    control_endpoint_relations: controlRelations,
    global_clock_reset_relations: globalRelations,
  }
})
const ys = [...new Set(records.map((r) => r.rect.y))]
const result = {
  schema: 'control-placement-audit/2',
  candidate_commit: '7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8',
  fixture_revision: circuit.revision,
  view_kind: layout.view_kind,
  inputs: {
    circuit_sha256: sha(circuitBytes),
    layout_sha256: sha(layoutBytes),
  },
  module_net_kinds: module.nets.reduce((a, n) => (a[n.kind] = (a[n.kind] ?? 0) + 1, a), {}),
  layout_route_entries: layout.routes.length,
  unique_routed_net_ids: new Set(layout.routes.map((r) => r.net_id)).size,
  control_only_resource_count: records.length,
  control_only_distinct_y_count: ys.length,
  control_only_common_y: ys.length === 1 ? ys[0] : null,
  control_only_resources: records,
  limitation: 'Saved placement evidence only; inferred from module IR and candidate layout. Does not establish RTL correctness or generalize to other fixtures.',
}
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'audit.json'), JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result, null, 2))
