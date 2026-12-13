#!/usr/bin/env node
// Build a trace-backed OP08 operation record. Event-to-IR associations are
// explicitly marked as analyst-proposed because event-model.mjs does not emit
// Circuit IR IDs. No RTL or protocol equivalence is implied.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (p) => fs.readFileSync(path.join(here, p))
const parse = (p) => JSON.parse(read(p))
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const logFile = 'model-logs/mcs-op08-local-stall-with-composed-n-e-credit-controlled-forwarding.jsonl'
const circuitFile = 'circuit.json'
const candidateDir = 'artifacts/candidate-35fe122-noc3-recheck'
const operationInputFile = 'op08-native-operations.json'
const overlayAttemptDir = 'artifacts/op08-native-overlay-on-noc3-recheck'
const events = read(logFile).toString('utf8').trim().split(/\r?\n/).map((line) => JSON.parse(line))
const circuit = parse(circuitFile)
const modules = new Map(circuit.modules.map((m) => [m.id, m]))
const net = (moduleId, netId) => {
  const found = modules.get(moduleId)?.nets.find((n) => n.id === netId)
  assert(found, `missing IR Net ${moduleId}.${netId}`)
  return found
}
const resource = (moduleId, id) => {
  const found = modules.get(moduleId)?.instances.find((i) => i.id === id)
  assert(found, `missing IR resource ${moduleId}.${id}`)
  return found
}
const first = (predicate) => {
  const found = events.find(predicate)
  assert(found, 'expected OP08 event not found')
  return found
}

// Ground all states in exact saved-log observations. These are synthetic
// reference-model events, not RTL simulation events.
const hold = first((e) => e.event === 'no_credit_hold' && e.timePs === 30_000 && e.fifo === 'h2r_vc1' && e.vc === 1 && e.route === 'E' && e.headId === 'RT-4-vc1')
const returned = first((e) => e.event === 'downstream_credit_return' && e.timePs === 30_000 && e.port === 'E' && e.vc === 1 && e.flitId === 'RT-0-vc1')
const updated = first((e) => e.event === 'credit_count_update' && e.timePs === 31_000 && e.port === 'E' && e.vc === 1 && e.available === 1)
const resumed = first((e) => e.event === 'read_take' && e.timePs === 31_000 && e.fifo === 'h2r_vc1' && e.value?.id === 'RT-4-vc1' && e.route === 'E' && e.vc === 1)
const localFull = first((e) => e.event === 'fifo_state' && e.timePs === 72_000 && e.fifo === 'r2h_vc0' && e.full === true && e.occupancy === 16)
const forwarded = first((e) => e.event === 'read_take' && e.timePs === 74_000 && e.fifo === 'h2r_vc1' && e.value?.id === 'RT-15-vc1' && e.route === 'N' && e.vc === 1)

const bindings = {
  hold: [
    { module_id: 'NOC3', resource_id: 'east_output_credit_bank', relation: 'credit state resource; exact event-to-port binding not emitted by model' },
    { module_id: 'NOC3', net_id: 'east_egress_credit_available', relation: 'proposed credit-availability observation' },
  ],
  credit_return: [
    { module_id: 'MCS1', net_id: 'east_egress_credit_return_by_vc', relation: 'boundary credit-return signal' },
    { module_id: 'NOC3', net_id: 'east_egress_credit_return', relation: 'router input to credit state' },
  ],
  resumed_data: [
    { module_id: 'NOC3', net_id: 'local_input_selected_data', sink: 'crossbar_3x3.local_data', relation: 'selected Local input data into crossbar' },
    { module_id: 'NOC3', net_id: 'east_transmit_flit', relation: 'crossbar E output data' },
  ],
  local_backpressure: [
    { module_id: 'HostBridge', resource_id: 'r2h_vc0', relation: 'model FIFO whose occupancy/full state is logged' },
    { module_id: 'HostBridge', net_id: 'host_rx_ready_by_vc', relation: 'proposed host-side readiness relation' },
    { module_id: 'NOC3', net_id: 'local_out_vc0_data', relation: 'Local VC0 data boundary' },
  ],
  vc1_forward_while_full: [
    { module_id: 'NOC3', net_id: 'local_input_selected_data', sink: 'crossbar_3x3.local_data', relation: 'selected Local input data into crossbar' },
    { module_id: 'NOC3', net_id: 'north_transmit_flit', relation: 'crossbar N output data' },
  ],
}

for (const [eventName, refs] of Object.entries(bindings)) {
  for (const ref of refs) {
    if (ref.net_id) net(ref.module_id, ref.net_id)
    if (ref.resource_id) resource(ref.module_id, ref.resource_id)
    if (ref.sink) {
      const [instanceId, portId] = ref.sink.split('.')
      const n = net(ref.module_id, ref.net_id)
      assert(n.sinks.some((s) => s.instance_id === instanceId && s.port_id === portId), `${eventName}: invalid selected sink ${ref.sink}`)
    }
  }
}

const layoutFile = `${candidateDir}/modules/m-4e4f4333.layout.json`
const layout = JSON.parse(fs.readFileSync(path.join(here, layoutFile)))
const routed = new Set(layout.routes.map((r) => r.net_id))
for (const id of ['local_input_selected_data', 'east_transmit_flit', 'north_transmit_flit'])
  assert(routed.has(id), `candidate base does not route required data Net ${id}`)
const nativeOperations = parse(operationInputFile)
for (const [scopeId, rows] of Object.entries(nativeOperations)) {
  const [scope, operationId] = scopeId.split('/')
  assert.equal(scope, 'NOC3', `unexpected operation scope ${scopeId}`)
  assert(operationId, `missing operation ID ${scopeId}`)
  for (const [refs] of rows) for (const ref of refs.split(' ')) {
    const [netId, sink] = ref.split('@')
    const n = net(scope, netId)
    assert.equal(n.kind, 'data', `native overlay only supports rendered data paths: ${scope}.${netId}`)
    assert(routed.has(netId), `native overlay references unrouted Net ${scope}.${netId}`)
    if (sink) {
      const [instanceId, portId] = sink.split('.')
      assert(n.sinks.some((s) => s.instance_id === instanceId && s.port_id === portId), `invalid overlay sink ${scopeId}:${sink}`)
    }
  }
}
const hiddenControl = ['east_egress_credit_return', 'east_egress_credit_available'].filter((id) => !routed.has(id))

const operationIr = {
  schema: 'semiconductor-operation-ir/0.1-proposal',
  id: 'MCS-OP08',
  status: 'TRACE_VERIFIED_CROSSWALK_PROPOSED_LAYOUT_CANDIDATE_REJECTED',
  behavior_source: 'synthetic event-model log; not RTL simulation or protocol sign-off',
  provenance: {
    circuit_revision: circuit.revision,
    circuit_sha256: sha256(read(circuitFile)),
    event_model_sha256: sha256(read('event-model.mjs')),
    event_log_path: logFile,
    event_log_sha256: sha256(read(logFile)),
    base_layout_path: layoutFile,
    base_layout_sha256: sha256(fs.readFileSync(path.join(here, layoutFile))),
    operation_input_path: operationInputFile,
    operation_input_sha256: sha256(read(operationInputFile)),
    base_candidate_validation: parse(`${candidateDir}/validation.json`).status,
    harness_commit: 'NOT_RECORDED_IN_BASE_MANIFEST',
  },
  geometry_policy: 'All operation states reference the same candidate base layout. Operation state data must not change resource coordinates or dimensions.',
  binding_policy: 'manual_review_proposed; simulator events have no native Circuit IR identifiers; bindings are not asserted as directly emitted by the model',
  states: [
    {
      id: 'credit_wait_30ns',
      time_ps: 30_000,
      observed: [hold, returned],
      assertions: ['RT-4-vc1 is held for E/VC1 because available credit is zero', 'an E/VC1 credit return for RT-0-vc1 is observed at the same timestamp'],
      bindings: { hold: bindings.hold, credit_return: bindings.credit_return },
      displayable_routes: [],
      omitted_hidden_control_nets: hiddenControl,
      status: 'STATE_OBSERVED_BUT_CONTROL_OVERLAY_UNSUPPORTED',
    },
    {
      id: 'credit_update_and_resume_31ns',
      time_ps: 31_000,
      observed: [updated, resumed],
      assertions: ['E/VC1 available credit becomes 1', 'the same RT-4-vc1 head is taken toward E at 31 ns'],
      bindings: { resumed_data: bindings.resumed_data, credit_return: bindings.credit_return },
      displayable_routes: ['NOC3.local_input_selected_data@crossbar_3x3.local_data', 'NOC3.east_transmit_flit'],
      omitted_hidden_control_nets: hiddenControl,
      status: 'DATA_PATH_CROSSWALK_AVAILABLE_CONTROL_OVERLAY_UNSUPPORTED',
    },
    {
      id: 'local_vc0_full_north_vc1_forward_72_74ns',
      time_range_ps: [72_000, 74_000],
      observed: [localFull, forwarded],
      assertions: ['HostBridge r2h_vc0 occupancy reaches 16 and full=true at 72 ns', 'RT-15-vc1 is taken toward N at 74 ns while r2h_vc0 is full'],
      bindings: { local_backpressure: bindings.local_backpressure, vc1_forward_while_full: bindings.vc1_forward_while_full },
      displayable_routes: ['NOC3.local_input_selected_data@crossbar_3x3.local_data', 'NOC3.north_transmit_flit'],
      omitted_hidden_control_nets: ['NOC3.local_input_selected_valid', 'NOC3.north_grant_accept', 'NOC3.local_out_vc0_ready'],
      status: 'DATA_PATH_CROSSWALK_AVAILABLE_CROSS_MODULE_BACKPRESSURE_RELATION_NOT_ROUTED',
    },
  ],
  limitations: [
    'The candidate layout validation is FAIL; it is not accepted for design use.',
    'The trace log is produced by a hand-authored reference model which does not load Circuit IR.',
    'Event-to-resource/Net correspondences are analyst-proposed; only that the referenced IDs exist and have compatible endpoints is mechanically checked.',
    'The standard overlay command was attempted against this candidate and reran automatic layout; it failed with no feasible placement before writing overlay images.',
    'The current overlay schema highlights routed data Net paths only. It cannot draw a stalled/no-transfer state or expose hidden control Nets and observed state values.',
  ],
  native_overlay_attempt: {
    command: `node harness/cli.js overlay ${candidateDir} ${overlayAttemptDir} ${operationInputFile}`,
    result: parse(`${overlayAttemptDir}/validation.json`).status,
    reason: parse(`${overlayAttemptDir}/validation.json`).unresolved[0],
    emitted_overlay_svgs: fs.existsSync(path.join(here, overlayAttemptDir, 'overlays'))
      ? fs.readdirSync(path.join(here, overlayAttemptDir, 'overlays')).filter((name) => name.endsWith('.svg'))
      : [],
  },
}

const out = path.join(here, 'op08-operation-ir.json')
fs.writeFileSync(out, `${JSON.stringify(operationIr, null, 2)}\n`)
console.log(JSON.stringify({ output: path.relative(process.cwd(), out), states: operationIr.states.map((s) => ({ id: s.id, status: s.status })), circuit_sha256: operationIr.provenance.circuit_sha256, event_log_sha256: operationIr.provenance.event_log_sha256, routed_data_nets: [...routed].length, hidden_control_nets: hiddenControl, base_status: operationIr.provenance.base_candidate_validation }, null, 2))
