import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const circuitFile = path.join(root, 'circuit.json')
const logFile = path.join(root, 'model-logs', 'mcs-op08-local-stall-with-composed-n-e-credit-controlled-forwarding.jsonl')
const outDir = path.join(root, 'artifacts', 'op08-event-binding-audit')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const circuitBytes = fs.readFileSync(circuitFile)
const logBytes = fs.readFileSync(logFile)
const circuit = JSON.parse(circuitBytes)
const modules = new Map(circuit.modules.map((module) => [module.id, module]))
const events = logBytes.toString('utf8').trim().split(/\r?\n/).map((line) => JSON.parse(line))

function event(predicate, description) {
  const found = events.find(predicate)
  assert(found, `missing event: ${description}`)
  return found
}

function netRef(moduleId, netId) {
  const module = modules.get(moduleId)
  assert(module, `missing module ${moduleId}`)
  const net = module.nets.find((candidate) => candidate.id === netId)
  assert(net, `missing ${moduleId}.${netId}`)
  return {
    module_id: moduleId,
    net_id: netId,
    kind: net.kind,
    width_bits: net.payload_width_bits,
    source: net.source,
    sinks: net.sinks,
  }
}

function instanceRef(moduleId, instanceId, ports = []) {
  const module = modules.get(moduleId)
  assert(module, `missing module ${moduleId}`)
  const instance = module.instances.find((candidate) => candidate.id === instanceId)
  assert(instance, `missing ${moduleId}.${instanceId}`)
  for (const portId of ports) assert(instance.ports.some((port) => port.id === portId), `missing ${moduleId}.${instanceId}.${portId}`)
  return { module_id: moduleId, instance_id: instanceId, port_ids: ports }
}

const noCreditHold = event((e) => e.timePs === 30_000 && e.event === 'no_credit_hold' && e.fifo === 'h2r_vc1' && e.route === 'E' && e.vc === 1 && e.headId === 'RT-4-vc1', '30 ns E/VC1 hold of RT-4-vc1')
const creditReturn = event((e) => e.timePs === 30_000 && e.event === 'downstream_credit_return' && e.port === 'E' && e.vc === 1 && e.flitId === 'RT-0-vc1', '30 ns E/VC1 credit return')
const creditUpdate = event((e) => e.timePs === 31_000 && e.event === 'credit_count_update' && e.port === 'E' && e.vc === 1 && e.available === 1, '31 ns E/VC1 credit update')
const resumedHead = event((e) => e.timePs === 31_000 && e.event === 'read_take' && e.fifo === 'h2r_vc1' && e.value?.id === 'RT-4-vc1' && e.route === 'E' && e.vc === 1, '31 ns resumption of the same E/VC1 head')
const localFull = event((e) => e.timePs < 85_000 && e.event === 'fifo_state' && e.fifo === 'r2h_vc0' && e.full === true, 'Local VC0 egress FIFO full before 85 ns')
const vc1Progress = event((e) => e.timePs > localFull.timePs && e.timePs < 85_000 && e.event === 'read_take' && e.fifo === 'h2r_vc1' && ['E', 'N'].includes(e.route) && e.vc === 1, 'VC1 read while Local VC0 egress FIFO is full')
const localDequeue = event((e) => e.timePs > 85_000 && e.event === 'read_take' && e.fifo === 'r2h_vc0' && e.route === 'Local' && e.vc === 0, 'Local VC0 FIFO dequeue after 85 ns')

const bindings = [
  {
    id: 'op08-credit-hold', event: noCreditHold,
    instance_refs: [instanceRef('HostBridge', 'h2r_vc1', ['r_data', 'r_valid', 'r_ready']), instanceRef('NOC3', 'east_output_credit_bank', ['available_by_vc']), instanceRef('NOC3', 'east_output_rr', ['available_by_vc', 'grant_by_input'])],
    net_refs: [netRef('HostBridge', 'h2r_vc1_r_data'), netRef('HostBridge', 'h2r_vc1_r_valid'), netRef('HostBridge', 'h2r_vc1_r_ready'), netRef('MCS1', 'local_in_vc1_data'), netRef('MCS1', 'local_in_vc1_valid'), netRef('NOC3', 'local_input_selected_data'), netRef('NOC3', 'local_request_to_east'), netRef('NOC3', 'east_egress_credit_available')],
    binding_limit: 'The model event names the held FIFO/head/route/VC. The cross-module resources and Nets are a candidate architectural path; the event model itself emits no Circuit IR IDs.',
  },
  {
    id: 'op08-credit-return', event: creditReturn,
    instance_refs: [instanceRef('NOC3', 'east_output_credit_bank', ['credit_return_by_vc', 'available_by_vc'])],
    net_refs: [netRef('MCS1', 'east_egress_credit_return_by_vc'), netRef('NOC3', 'east_egress_credit_return'), netRef('NOC3', 'east_egress_credit_available')],
    binding_limit: 'The return port/VC/flit are explicit in the synthetic log; exact RTL sampling latency is not established.',
  },
  {
    id: 'op08-credit-count-update', event: creditUpdate,
    instance_refs: [instanceRef('NOC3', 'east_output_credit_bank', ['available_by_vc']), instanceRef('NOC3', 'east_output_rr', ['available_by_vc'])],
    net_refs: [netRef('NOC3', 'east_egress_credit_available')],
    state_refs: [{ module_id: 'NOC3', instance_id: 'east_output_credit_bank', state_id: 'available_by_vc[1]', value: creditUpdate.available, value_source: 'synthetic-model event; not RTL state capture' }],
    binding_limit: 'The Circuit IR exposes a vector interface, not a declared per-VC state register ID. The array subscript is a semantic interpretation of the model field and requires an explicit state-point schema before production binding.',
  },
  {
    id: 'op08-same-head-resumes', event: resumedHead,
    instance_refs: [instanceRef('HostBridge', 'h2r_vc1', ['r_data', 'r_valid', 'r_ready']), instanceRef('NOC3', 'east_output_rr', ['grant_by_input']), instanceRef('NOC3', 'crossbar_3x3', ['local_data', 'east_grant', 'east_data_out'])],
    net_refs: [netRef('HostBridge', 'h2r_vc1_r_data'), netRef('HostBridge', 'h2r_vc1_r_valid'), netRef('HostBridge', 'h2r_vc1_r_ready'), netRef('MCS1', 'local_in_vc1_data'), netRef('MCS1', 'local_in_vc1_valid'), netRef('NOC3', 'local_input_selected_data'), netRef('NOC3', 'local_request_to_east'), netRef('NOC3', 'east_grant_to_crossbar'), netRef('NOC3', 'east_transmit_flit')],
    binding_limit: 'The event identifies FIFO dequeue of the same head and a textual grant label. The associated route is cross-checked against the Circuit IR path candidate, not a simulator-emitted Net reference.',
  },
  {
    id: 'op08-local-vc0-egress-full', event: localFull,
    instance_refs: [instanceRef('HostBridge', 'r2h_vc0', ['w_data', 'w_valid', 'w_ready', 'r_data', 'r_valid', 'r_ready']), instanceRef('HostBridge', 'host_rx_vc_rr', ['vc0_data', 'vc0_valid', 'vc0_ready', 'host_ready_by_vc'])],
    net_refs: [netRef('MCS1', 'local_out_vc0_data'), netRef('MCS1', 'local_out_vc0_valid'), netRef('MCS1', 'local_out_vc0_ready'), netRef('HostBridge', 'local_out_vc0_data'), netRef('HostBridge', 'local_out_vc0_valid'), netRef('HostBridge', 'local_out_vc0_ready'), netRef('MCS1', 'host_rx_ready_by_vc'), netRef('HostBridge', 'host_rx_ready_by_vc')],
    state_refs: [{ module_id: 'HostBridge', instance_id: 'r2h_vc0', state_id: 'fifo.full', value: localFull.full, value_source: 'synthetic-model fifo_state event' }],
    binding_limit: 'The full flag is an event-model sample on this FIFO. The log has no explicit host-ready-change event proving the cause or exact release time.',
  },
  {
    id: 'op08-vc1-progress-while-local-full', event: vc1Progress,
    instance_refs: [instanceRef('HostBridge', 'h2r_vc1', ['r_data', 'r_valid', 'r_ready']), instanceRef('NOC3', 'local_input_vc_rr', ['vc1_data', 'vc1_valid', 'vc1_ready', 'selected_data']), instanceRef('NOC3', vc1Progress.route === 'E' ? 'east_output_rr' : 'north_output_rr', ['grant_by_input']), instanceRef('NOC3', 'crossbar_3x3', ['local_data', vc1Progress.route === 'E' ? 'east_grant' : 'north_grant', vc1Progress.route === 'E' ? 'east_data_out' : 'north_data_out'])],
    net_refs: [netRef('HostBridge', 'h2r_vc1_r_data'), netRef('HostBridge', 'h2r_vc1_r_valid'), netRef('HostBridge', 'h2r_vc1_r_ready'), netRef('NOC3', 'local_input_selected_data'), netRef('NOC3', 'local_input_selected_valid'), netRef('NOC3', 'local_input_selected_vc'), netRef('NOC3', 'local_request_to_north'), netRef('NOC3', 'north_egress_credit_available'), netRef('NOC3', 'north_grant_to_crossbar'), netRef('NOC3', 'north_transmit_flit'), netRef('HostBridge', 'r2h_vc0_w_ready')],
    binding_limit: 'This event shows HostBridge VC1 FIFO dequeue while r2h_vc0 is full in the model. The N/E route resources and wires are a candidate path crosswalk; the log contains no IR identifiers or separate output arbitration trace event.',
  },
  {
    id: 'op08-local-vc0-dequeue-after-85ns', event: localDequeue,
    instance_refs: [instanceRef('HostBridge', 'r2h_vc0', ['r_data', 'r_valid', 'r_ready']), instanceRef('HostBridge', 'host_rx_vc_rr', ['vc0_data', 'vc0_valid', 'vc0_ready'])],
    net_refs: [netRef('HostBridge', 'r2h_vc0_r_data'), netRef('HostBridge', 'r2h_vc0_r_valid'), netRef('HostBridge', 'r2h_vc0_r_ready'), netRef('MCS1', 'host_rx_ready_by_vc')],
    binding_limit: 'The log establishes a dequeue at 86 ns. It has no explicit host-ready-return event, so readiness restoration is not claimed.',
  },
]

const knownEventTypes = new Set(events.map((e) => e.event))
const unobserved = ['host_ready_change', 'arbiter_grant_state', 'output_valid_ready_handshake'].filter((name) => !knownEventTypes.has(name))
const report = {
  schema: 'synthetic-operation-event-to-circuit-crosswalk/0.1',
  status: 'AUDITED_CANDIDATE_BINDING; NOT_PRODUCTION_OPERATION_IR',
  provenance: {
    circuit_revision: circuit.revision,
    circuit_sha256: sha256(circuitBytes),
    model_log_sha256: sha256(logBytes),
    model: 'hand-authored synthetic MCS-OP08 reference model; not RTL or simulator execution',
    operation_ir_status: 'production candidate operations.json remains empty',
  },
  events: bindings,
  coverage: {
    expected_event_kinds_found: ['no_credit_hold', 'downstream_credit_return', 'credit_count_update', 'read_take', 'fifo_state'],
    unobserved_event_contracts: unobserved,
    unsupported_claim: 'Do not label the post-85 ns dequeue as host-ready restoration; the log has no ready-change event.',
  },
  disposition: {
    trace_facts: 'timestamps, FIFO occupancy/full/head, credit return/update and dequeue IDs are exact synthetic-model records',
    IR_bindings: 'instance/port/net identifiers and widths are verified to exist in Circuit IR; cross-scope causal mapping remains proposed, not simulator-emitted provenance',
    rendering: 'No overlay rendered: production renderer rejects hidden control relations and the current base diagram has not passed visual acceptance',
  },
}

fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'binding-audit.json'), `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify({ status: report.status, circuit_sha256: report.provenance.circuit_sha256, model_log_sha256: report.provenance.model_log_sha256, events: bindings.map(({ id, event: e }) => ({ id, timePs: e.timePs, event: e.event, fifo: e.fifo, route: e.route, vc: e.vc })), unobserved }, null, 2))
