import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(dir, '../../..')
const sourcePath = 'samples/astra/axi4-crossbar-4x4/circuit.json'
const bytes = fs.readFileSync(path.join(root, sourcePath))
const circuit = JSON.parse(bytes)
const module = circuit.modules.find((item) => item.id === circuit.top_module_id)
const netById = new Map(module.nets.map((net) => [net.id, net]))
const arrays = []

function addArray(id, ids, order = 'ascending_index', intent) {
  arrays.push({ id, members: ids.map((instance_id, index) => ({ instance_id, index })), order, layout_intent: intent })
}

for (const spec of [
  ['aw_queue', (m) => `m${m}_awq`, 'Keep each manager AW ingress queue adjacent to its decoder.'],
  ['w_queue', (m) => `m${m}_wq`, 'Preserve manager W stream identity and order.'],
  ['ar_queue', (m) => `m${m}_arq`, 'Keep each manager AR ingress queue adjacent to its decoder.'],
  ['aw_decode', (m) => `m${m}_aw_decode`, 'Align manager AW decode and ID extension resources.'],
  ['ar_decode', (m) => `m${m}_ar_decode`, 'Align manager AR decode and ID extension resources.'],
  ['aw_route_queue', (m) => `m${m}_aw_routeq`, 'Keep AW-order target/length tokens with each manager W router.'],
  ['w_router', (m) => `m${m}_w_router`, 'Keep each manager ordered W route index-consistent.'],
  ['b_merge', (m) => `m${m}_b_arb`, 'Align per-manager B response merge resources.'],
  ['r_merge', (m) => `m${m}_r_arb`, 'Align per-manager R response merge resources.'],
  ['b_response_queue', (m) => `m${m}_bq`, 'Keep B response holding queues at the manager boundary.'],
  ['r_response_queue', (m) => `m${m}_rq`, 'Keep R response holding queues at the manager boundary.'],
]) addArray(`manager_${spec[0]}`, [0, 1, 2, 3].map(spec[1]), 'ascending_index', spec[2])

for (const spec of [
  ['aw_arb', (s) => `s${s}_aw_arb`, 'Per-target AW arbitration; allow independent targets to progress in parallel.'],
  ['ar_arb', (s) => `s${s}_ar_arb`, 'Keep AR arbitration independent per target and from AW arbitration.'],
  ['w_arb', (s) => `s${s}_w_arb`, 'Select W streams using the per-manager AW-order route token.'],
  ['w_width', (s) => `s${s}_w_width`, 'Place width conversion at the target boundary; preserve 128/64-bit distinction.'],
  ['b_demux', (s) => `s${s}_b_demux`, 'Route B responses by extended manager ID.'],
  ['r_width', (s) => `s${s}_r_width`, 'Place read assembly/conversion at the target boundary.'],
  ['r_demux', (s) => `s${s}_r_demux`, 'Route R responses by extended manager ID.'],
]) addArray(`subordinate_${spec[0]}`, [0, 1, 2, 3].map(spec[1]), 'ascending_index', spec[2])

const groups = module.groups.map((group) => ({ id: group.id, purpose: group.label, members: group.member_ids }))
const families = []
const familyDefs = [
  { channel: 'aw', width: 54, direction: 'manager_to_subordinate', sourceArray: 'manager_aw_decode', sourcePort: (target) => `s${target}`, sinkArray: 'subordinate_aw_arb', sinkPort: (manager) => `i_${manager}`, id: (manager) => `aw_m${manager}_targets`, purpose: (manager) => `Manager ${manager} decoded AW candidates to all target AW arbiters` },
  { channel: 'ar', width: 54, direction: 'manager_to_subordinate', sourceArray: 'manager_ar_decode', sourcePort: (target) => `s${target}`, sinkArray: 'subordinate_ar_arb', sinkPort: (manager) => `i_${manager}`, id: (manager) => `ar_m${manager}_targets`, purpose: (manager) => `Manager ${manager} decoded AR candidates to all target AR arbiters` },
  { channel: 'w', width: 145, direction: 'manager_to_subordinate', sourceArray: 'manager_w_router', sourcePort: (target) => `s${target}`, sinkArray: 'subordinate_w_arb', sinkPort: (manager) => `i_${manager}`, id: (manager) => `w_m${manager}_targets`, purpose: (manager) => `Manager ${manager} ordered W stream candidates to all target W arbiters` },
  { channel: 'b', width: 6, direction: 'subordinate_to_manager', sourceArray: 'subordinate_b_demux', sourcePort: (manager) => `m${manager}`, sinkArray: 'manager_b_merge', sinkPort: (target) => `i_${target}`, id: (target) => `b_s${target}_managers`, purpose: (target) => `Target ${target} B response ID routes to manager response merges` },
  { channel: 'r', width: 135, direction: 'subordinate_to_manager', sourceArray: 'subordinate_r_demux', sourcePort: (manager) => `m${manager}`, sinkArray: 'manager_r_merge', sinkPort: (target) => `i_${target}`, id: (target) => `r_s${target}_managers`, purpose: (target) => `Target ${target} R response ID routes to manager response merges` },
]

for (const def of familyDefs) for (let owner = 0; owner < 4; owner++) {
  const members = []
  for (let peer = 0; peer < 4; peer++) {
    const netId = def.channel === 'b' || def.channel === 'r' ? `s${owner}_${def.channel}_to_m${peer}` : `m${owner}_${def.channel}_to_s${peer}`
    const net = netById.get(netId)
    if (!net || net.physical_width_bits !== def.width) throw new Error(`${netId}: missing or width mismatch`)
    const end = (terminal) => `${terminal.instance_id ?? '@'}.${terminal.port_id}`
    const src = end(net.source)
    const sink = end(net.sinks[0])
    const sourceInstance = arrays.find((array) => array.id === def.sourceArray).members.find((member) => member.index === (def.direction === 'manager_to_subordinate' ? owner : owner))?.instance_id
    const sinkInstance = arrays.find((array) => array.id === def.sinkArray).members.find((member) => member.index === peer)?.instance_id
    const expectedSource = `${sourceInstance}.${def.sourcePort(peer)}`
    const expectedSink = `${sinkInstance}.${def.sinkPort(owner)}`
    if (src !== expectedSource || sink !== expectedSink) throw new Error(`${netId}: expected ${expectedSource} -> ${expectedSink}, got ${src} -> ${sink}`)
    const sourceIndex = def.direction === 'manager_to_subordinate' ? owner : owner
    const sinkIndex = peer
    const sourceMember = arrays.find((array) => array.id === def.sourceArray).members.find((member) => member.index === sourceIndex && src.startsWith(`${member.instance_id}.`))
    const sinkMember = arrays.find((array) => array.id === def.sinkArray).members.find((member) => member.index === sinkIndex && sink.startsWith(`${member.instance_id}.`))
    if (!sourceMember || !sinkMember) throw new Error(`${netId}: endpoints do not match intended array indexes`)
    const map = [
      { endpoint: src, array_id: def.sourceArray, array_index: sourceIndex, mapping_note: `Source-side array index ${sourceIndex}.` },
      { endpoint: sink, array_id: def.sinkArray, array_index: sinkIndex, mapping_note: `Sink-side array index ${sinkIndex}.` },
    ]
    members.push({ net_id: netId, index: sinkIndex, member_index_endpoint: sink, endpoint_array_index_map: map })
  }
  families.push({ id: def.id(owner), purpose: def.purpose(owner), display: 'indexed_bundle', electrical_join: false, members })
}

const assigned = new Set(families.flatMap((family) => family.members.map((member) => member.net_id)))
const singletonNets = module.nets.map((net) => net.id).filter((id) => !assigned.has(id))
if (assigned.size !== 80) throw new Error(`expected 80 crossbar channel Nets, found ${assigned.size}`)
if (singletonNets.length + assigned.size !== module.nets.length) throw new Error(`source Net partition mismatch: ${singletonNets.length}+${assigned.size}/${module.nets.length}`)

const uniqueBoundaryGroups = []
for (const channel of ['aw', 'w', 'ar', 'b', 'r']) {
  uniqueBoundaryGroups.push({ id: `manager_${channel}`, purpose: `Manager ${channel.toUpperCase()} boundary`, port_ids: [0, 1, 2, 3].map((index) => `m${index}_${channel}`) })
  uniqueBoundaryGroups.push({ id: `subordinate_${channel}`, purpose: `Subordinate ${channel.toUpperCase()} boundary`, port_ids: [0, 1, 2, 3].map((index) => `s${index}_${channel}`) })
}

const plan = {
  schema_version: 'diagram-planning-experiment/0.1',
  id: 'axi4-4x4-manager-target-fabric-overview',
  source: { path: sourcePath, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), revision: circuit.revision, module_id: module.id, origin: 'spec-derived' },
  view: {
    purpose: 'Distinguish five independent AXI4 channel fabrics across four managers and four targets while showing repeated endpoint-side resources and the separate DECERR path.',
    audience: 'AXI/interconnect architects and RTL reviewers',
    scope: 'Top-level 4×4 proposal; 78 internal resources collapse into manager/target array roles for this overview; operation and channel-detail views remain separate.',
    abstraction: 'Represent AW/AR/W as four indexed manager-origin row families and B/R as four indexed target-origin column families. Preserve all 80 manager-target channel Nets, widths, both endpoint-array indexes, and every remaining Net ID in the contract; visual matrix cells are path candidates, not electrical joins or proof of a central physical crossbar.'
  },
  resource_roles: module.instances.map((instance) => ({ instance_id: instance.id, role: `${instance.label}${instance.detail ? ` — ${instance.detail}` : ''}`, basis: 'IR' })),
  functional_groups: groups,
  boundary_groups: uniqueBoundaryGroups,
  arrays,
  relations: [
    { kind: 'parallel_to', subject: 'manager_0', object: 'manager_1', reason: 'Manager-side paths are repeated and independently indexed.' },
    { kind: 'parallel_to', subject: 'manager_1', object: 'manager_2', reason: 'Manager-side paths are repeated and independently indexed.' },
    { kind: 'parallel_to', subject: 'manager_2', object: 'manager_3', reason: 'Manager-side paths are repeated and independently indexed.' },
    { kind: 'parallel_to', subject: 'subordinate_0', object: 'subordinate_1', reason: 'Target-side resources are repeated; independent targets may progress in parallel.' },
    { kind: 'parallel_to', subject: 'subordinate_1', object: 'subordinate_2', reason: 'Target-side resources are repeated; independent targets may progress in parallel.' },
    { kind: 'parallel_to', subject: 'subordinate_2', object: 'subordinate_3', reason: 'Target-side resources are repeated; independent targets may progress in parallel.' },
    { kind: 'separate_corridor', subject: 'manager_aw_decode', object: 'manager_ar_decode', reason: 'AXI4 AW and AR are independent address channels.' },
    { kind: 'separate_corridor', subject: 'manager_w_router', object: 'subordinate_aw_arb', reason: 'W data routing is distinct from AW arbitration; accepted AW-order token controls the W route.' },
    { kind: 'near', subject: 'decerr_path', object: 'manager_0', reason: 'Unmapped request and response paths connect all manager rows to one DECERR responder.' },
  ],
  interfaces: families,
  singleton_nets: singletonNets,
  hidden_semantic_nets: [],
  route_zones: families.map((family) => {
    const def = familyDefs.find((item) => family.id.startsWith(`${item.channel}_`))
    return { interface_id: family.id, between: [def.sourceArray, def.sinkArray], intent: `${family.purpose}; keep channel identity, width, and both endpoint-array indexes distinct.` }
  }),
}

const outPath = path.join(root, 'samples/astra/diagram-planning-contract/axi4-overview.json')
fs.writeFileSync(outPath, JSON.stringify(plan, null, 2) + '\n')
console.log(JSON.stringify({ output: path.relative(root, outPath), revision: circuit.revision, instances: module.instances.length, nets: module.nets.length, indexedNets: assigned.size, singletonNets: singletonNets.length, arrays: arrays.length, families: families.length, boundaries: uniqueBoundaryGroups.length }, null, 2))
