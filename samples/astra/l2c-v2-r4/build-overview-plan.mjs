import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const root = process.cwd()
const sourcePath = 'samples/astra/l2c-v2-r4/circuit.json'
const bytes = fs.readFileSync(path.join(root, sourcePath))
const circuit = JSON.parse(bytes)
const module = circuit.modules.find((item) => item.id === circuit.top_module_id)
if (!module || module.id !== 'L2C2' || module.instances.length !== 24 || module.nets.length !== 110) throw new Error('Unexpected accepted L2C r4 top-module shape')
const idSet = new Set(module.instances.map((instance) => instance.id))
const array = (id, memberIds, intent) => ({
  id,
  members: memberIds.map((instance_id, index) => ({ instance_id, index })),
  order: 'ascending_index',
  layout_intent: intent,
})
const arrays = [
  array('request_fifo_array', ['rq0', 'rq1'], 'Keep the two requester ingress queues in stable requester order.'),
  array('response_fifo_array', ['rs0', 'rs1'], 'Keep each response queue aligned with its requester index.'),
  array('bank_array', ['b0', 'b1', 'b2', 'b3'], 'Represent four identical Bank2 instances as one ordered resource array; compare row, column, 2x2 and staggered representations.'),
  array('bank_select_array', ['bs0', 'bs1'], 'Keep each requester address selector associated with the same-index request queue.'),
]
for (const item of arrays) for (const member of item.members) if (!idSet.has(member.instance_id)) throw new Error(`Unknown array member ${member.instance_id}`)
const indexed = (id, purpose, stems) => ({
  id,
  purpose,
  display: 'indexed_bundle',
  electrical_join: false,
  members: stems.map((net_id, index) => ({ net_id, index })),
})
const families = [
  indexed('request_ingress', 'Two independent 200-bit requester inputs enter the matching request FIFOs.', ['t_req0', 't_req1']),
  indexed('request_heads', 'Each request FIFO output fans out to its bank selector and the matching dispatch input.', ['t_q0', 't_q1']),
  indexed('bank_requests', 'Dispatch sends one independent 200-bit request to each Bank index.', ['t_b0req', 't_b1req', 't_b2req', 't_b3req']),
  indexed('bank_responses', 'Each Bank returns an independent 144-bit response to the shared response arbiter.', ['t_b0rsp', 't_b1rsp', 't_b2rsp', 't_b3rsp']),
  indexed('response_egress', 'The shared response arbiter routes output index 0/1 to the matching response FIFO.', ['t_o0', 't_o1']),
  indexed('bank_read_requests', 'Each Bank provides a 48-bit read request to the shared memory-read arbiter.', ['t_b0mrq', 't_b1mrq', 't_b2mrq', 't_b3mrq']),
  indexed('bank_writebacks', 'Each Bank provides an independent 560-bit writeback payload to the shared write arbiter.', ['t_b0mwb', 't_b1mwb', 't_b2mwb', 't_b3mwb']),
  indexed('bank_refill_data', 'The fill demultiplexer routes the 520-bit returned line to one indexed Bank.', ['t_b0fill', 't_b1fill', 't_b2fill', 't_b3fill']),
  indexed('bank_writeback_ack', 'The acknowledgement demultiplexer routes the 8-bit token to one indexed Bank.', ['t_b0ack', 't_b1ack', 't_b2ack', 't_b3ack']),
]
const interfaceIds = new Set(families.flatMap((family) => family.members.map((member) => member.net_id)))
const hidden = module.nets.filter((net) => net.kind === 'control').map((net) => net.id)
const hiddenSet = new Set(hidden)
const singleton_nets = module.nets.map((net) => net.id).filter((id) => !interfaceIds.has(id) && !hiddenSet.has(id))
const functional_groups = [...(module.groups ?? []).map((group) => ({ id: group.id, purpose: group.reason, members: group.member_ids }))]
const resource_roles = module.instances.map((instance) => ({
  instance_id: instance.id,
  role: `${instance.label}${instance.detail ? ` — ${instance.detail}` : ''}`,
  basis: 'IR',
}))
const routeBetween = {
  request_ingress: ['g_front', 'request_fifo_array'],
  request_heads: ['request_fifo_array', 'issue'],
  bank_requests: ['issue', 'bank_array'],
  bank_responses: ['bank_array', 'reply'],
  response_egress: ['reply', 'response_fifo_array'],
  bank_read_requests: ['bank_array', 'mrd'],
  bank_writebacks: ['bank_array', 'mwr'],
  bank_refill_data: ['fdemux', 'bank_array'],
  bank_writeback_ack: ['akdemux', 'bank_array'],
}
const relations = [
  { kind: 'left_of', subject: 'g_front', object: 'bank_array', reason: 'Request admission and bank selection precede Bank entry but should remain compact.' },
  { kind: 'right_of', subject: 'g_lower', object: 'bank_array', reason: 'Keep shared memory resources on the memory-facing side of the Bank array; individual read/write arbiters remain separately placed within the group.' },
  { kind: 'below', subject: 'g_egress', object: 'bank_array', reason: 'Completion and requester response queues should stay near Bank response sources.' },
  { kind: 'above', subject: 'g_lower', object: 'bank_array', reason: 'Memory-side transfers should use a dedicated region adjacent to the Bank array.' },
  { kind: 'near', subject: 'rp_issue', object: 'issue', reason: 'Keep dispatch round-robin state adjacent to its owning dispatcher.' },
  { kind: 'near', subject: 'rp_reply', object: 'reply', reason: 'Keep response round-robin state adjacent to its owning arbiter.' },
  { kind: 'near', subject: 'rp_mrd', object: 'mrd', reason: 'Keep read-arbiter round-robin state adjacent to its owner.' },
  { kind: 'near', subject: 'rp_mwr', object: 'mwr', reason: 'Keep write-arbiter round-robin state adjacent to its owner.' },
]
const plan = {
  schema_version: 'diagram-planning-experiment/0.1',
  id: 'l2c-v2-r4-architecture-overview',
  source: {
    path: sourcePath,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    revision: circuit.revision,
    module_id: module.id,
    origin: 'fixture',
  },
  view: {
    purpose: 'Explain the L2C top-level resource topology: two requester ports, four repeated banks, shared memory/read/write arbitration, fill/ack return paths, and response egress.',
    audience: 'Cache microarchitecture designers and RTL reviewers',
    scope: 'Accepted l2c-v2-r4 top module only (24 instances, 110 Nets); Bank2 internals are represented by the four Bank2 instances and are expanded in a separate detail view.',
    abstraction: 'Keep the four Banks as an indexed repeated resource; bundle only corresponding independent Net members and keep their exact Net IDs and endpoint indexes in the manifest. Retain hidden control Nets semantically for placement and topology checks; do not show them in this data-path overview. Preserve four independent round-robin state registers as real resources.',
  },
  resource_roles,
  functional_groups,
  boundary_groups: [],
  arrays,
  relations,
  interfaces: families,
  singleton_nets,
  hidden_semantic_nets: hidden,
  hidden_semantic_kinds: [],
  route_zones: families.map((family) => ({ interface_id: family.id, between: routeBetween[family.id], intent: `Reserve a dedicated conceptual channel for ${family.id}; expand the indexed members near their endpoints and keep Net identity/electrical independence.` })),
}
fs.writeFileSync(path.join(root, 'samples/astra/l2c-v2-r4/overview-plan.json'), `${JSON.stringify(plan, null, 2)}\n`)
console.log(`Wrote L2C r4 overview Plan: ${resource_roles.length} resources, ${module.nets.length} nets, ${families.length} indexed families, ${hidden.length} hidden controls, ${singleton_nets.length} singleton data nets`)
