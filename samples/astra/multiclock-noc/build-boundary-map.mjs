#!/usr/bin/env node
// Build and audit MCS1's module-boundary map before elaborating internal Nets.
// This is a staging artifact, not Circuit IR and not evidence of full connectivity.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const p = (id, direction, width_bits, kind = 'data') => ({ id, direction, kind, width_bits })
const inP = (id, width, kind) => p(id, 'in', width, kind)
const outP = (id, width, kind) => p(id, 'out', width, kind)
const moduleDefs = [
  {
    id: 'MCS1', name: 'MCS1 dual-clock NoC subsystem', ports: [],
    instances: [
      { id: 'host_if', type: 'interface', module_ref: null, ports: [
        outP('tx_flit', 64), outP('tx_valid', 1, 'control'), inP('tx_ready', 1, 'control'),
        inP('rx_data', 64), inP('rx_valid', 1, 'control'), inP('rx_vc', 1, 'control'),
        outP('rx_ready_by_vc', 2, 'control'), outP('host_reset_req', 1, 'reset'), outP('host_clk', 1, 'clock'),
      ] },
      { id: 'north_if', type: 'interface', module_ref: null, ports: [
        outP('tx_flit', 64), outP('tx_valid', 1, 'control'), inP('ingress_credit_return_by_vc', 2, 'control'),
        inP('rx_flit', 64), inP('rx_valid', 1, 'control'), outP('tx_credit_return_by_vc', 2, 'control'),
      ] },
      { id: 'east_if', type: 'interface', module_ref: null, ports: [
        outP('tx_flit', 64), outP('tx_valid', 1, 'control'), inP('ingress_credit_return_by_vc', 2, 'control'),
        inP('rx_flit', 64), inP('rx_valid', 1, 'control'), outP('tx_credit_return_by_vc', 2, 'control'),
      ] },
      { id: 'clock_reset_if', type: 'interface', module_ref: null, ports: [
        outP('router_clk', 1, 'clock'), outP('router_reset_req', 1, 'reset'),
      ] },
      { id: 'HostBridge', type: 'module', module_ref: 'HostBridge', ports: [] },
      { id: 'NOC3', type: 'module', module_ref: 'NOC3', ports: [] },
      { id: 'ResetController', type: 'module', module_ref: 'ResetController', ports: [] },
    ],
  },
  {
    id: 'HostBridge', name: 'HostBridge / independent VC queues and CDC',
    ports: [
      inP('host_tx_flit', 64), inP('host_tx_valid', 1, 'control'), outP('host_tx_ready', 1, 'control'),
      outP('host_rx_data', 64), outP('host_rx_valid', 1, 'control'), outP('host_rx_vc', 1, 'control'),
      inP('host_rx_ready_by_vc', 2, 'control'),
      inP('host_clk', 1, 'clock'), inP('router_clk', 1, 'clock'),
      inP('common_reset_n', 1, 'reset'), inP('host_reset_n', 1, 'reset'), inP('router_reset_n', 1, 'reset'),
      inP('host_reset_busy', 1, 'control'), inP('router_reset_busy', 1, 'control'),
      outP('local_in_vc0_data', 64), outP('local_in_vc0_valid', 1, 'control'), inP('local_in_vc0_ready', 1, 'control'),
      outP('local_in_vc1_data', 64), outP('local_in_vc1_valid', 1, 'control'), inP('local_in_vc1_ready', 1, 'control'),
      inP('local_out_vc0_data', 64), inP('local_out_vc0_valid', 1, 'control'), outP('local_out_vc0_ready', 1, 'control'),
      inP('local_out_vc1_data', 64), inP('local_out_vc1_valid', 1, 'control'), outP('local_out_vc1_ready', 1, 'control'),
    ], instances: [],
  },
  {
    id: 'NOC3', name: 'NOC3 / N, E and Local corner router',
    ports: [
      inP('north_rx_flit', 64), inP('north_rx_valid', 1, 'control'), outP('north_ingress_credit_return_by_vc', 2, 'control'),
      outP('north_tx_flit', 64), outP('north_tx_valid', 1, 'control'), inP('north_egress_credit_return_by_vc', 2, 'control'),
      inP('east_rx_flit', 64), inP('east_rx_valid', 1, 'control'), outP('east_ingress_credit_return_by_vc', 2, 'control'),
      outP('east_tx_flit', 64), outP('east_tx_valid', 1, 'control'), inP('east_egress_credit_return_by_vc', 2, 'control'),
      inP('local_in_vc0_data', 64), inP('local_in_vc0_valid', 1, 'control'), outP('local_in_vc0_ready', 1, 'control'),
      inP('local_in_vc1_data', 64), inP('local_in_vc1_valid', 1, 'control'), outP('local_in_vc1_ready', 1, 'control'),
      outP('local_out_vc0_data', 64), outP('local_out_vc0_valid', 1, 'control'), inP('local_out_vc0_ready', 1, 'control'),
      outP('local_out_vc1_data', 64), outP('local_out_vc1_valid', 1, 'control'), inP('local_out_vc1_ready', 1, 'control'),
      inP('router_clk', 1, 'clock'), inP('common_reset_n', 1, 'reset'), inP('router_reset_n', 1, 'reset'),
      inP('router_reset_busy', 1, 'control'),
    ], instances: [],
  },
  {
    id: 'ResetController', name: 'Common assertion / domain-synchronous reset release',
    ports: [
      inP('host_reset_req', 1, 'reset'), inP('router_reset_req', 1, 'reset'),
      inP('host_clk', 1, 'clock'), inP('router_clk', 1, 'clock'),
      outP('common_reset_n', 1, 'reset'), outP('host_reset_n', 1, 'reset'), outP('router_reset_n', 1, 'reset'),
      outP('host_reset_busy', 1, 'control'), outP('router_reset_busy', 1, 'control'),
    ], instances: [],
  },
]

const modules = new Map(moduleDefs.map((module) => [module.id, module]))
const top = modules.get('MCS1')
for (const instance of top.instances.filter((node) => node.module_ref)) {
  const boundary = modules.get(instance.module_ref)
  assert(boundary, `missing module ${instance.module_ref}`)
  instance.ports = structuredClone(boundary.ports)
}

const nets = []
const used = new Set()
const endpoint = (instance_id, port_id) => ({ instance_id, port_id })
const wire = (id, kind, width, source, ...sinks) => {
  const modulePorts = new Map(top.instances.map((instance) => [instance.id, new Map(instance.ports.map((port) => [port.id, port]))]))
  const resolve = (end) => {
    const port = modulePorts.get(end.instance_id)?.get(end.port_id)
    assert(port, `${id}: unknown endpoint ${end.instance_id}.${end.port_id}`)
    assert.equal(port.kind, kind, `${id}: kind mismatch at ${end.instance_id}.${end.port_id}`)
    assert.equal(port.width_bits, width, `${id}: width mismatch at ${end.instance_id}.${end.port_id}`)
    const key = `${end.instance_id}.${end.port_id}`
    assert(!used.has(key), `${id}: reused endpoint ${key}`)
    used.add(key)
    return port
  }
  assert.equal(resolve(source).direction, 'out', `${id}: source is not output`)
  for (const sink of sinks) assert.equal(resolve(sink).direction, 'in', `${id}: sink is not input`)
  nets.push({ id, kind, width_bits: width, source, sinks })
}

const e = endpoint
const h = 'HostBridge', n = 'NOC3', r = 'ResetController'
wire('host_tx_flit', 'data', 64, e('host_if', 'tx_flit'), e(h, 'host_tx_flit'))
wire('host_tx_valid', 'control', 1, e('host_if', 'tx_valid'), e(h, 'host_tx_valid'))
wire('host_tx_ready', 'control', 1, e(h, 'host_tx_ready'), e('host_if', 'tx_ready'))
wire('host_rx_data', 'data', 64, e(h, 'host_rx_data'), e('host_if', 'rx_data'))
wire('host_rx_valid', 'control', 1, e(h, 'host_rx_valid'), e('host_if', 'rx_valid'))
wire('host_rx_vc', 'control', 1, e(h, 'host_rx_vc'), e('host_if', 'rx_vc'))
wire('host_rx_ready_by_vc', 'control', 2, e('host_if', 'rx_ready_by_vc'), e(h, 'host_rx_ready_by_vc'))
wire('host_clk', 'clock', 1, e('host_if', 'host_clk'), e(h, 'host_clk'), e(r, 'host_clk'))
wire('host_reset_req', 'reset', 1, e('host_if', 'host_reset_req'), e(r, 'host_reset_req'))
wire('router_clk', 'clock', 1, e('clock_reset_if', 'router_clk'), e(h, 'router_clk'), e(n, 'router_clk'), e(r, 'router_clk'))
wire('router_reset_req', 'reset', 1, e('clock_reset_if', 'router_reset_req'), e(r, 'router_reset_req'))
wire('common_reset_n', 'reset', 1, e(r, 'common_reset_n'), e(h, 'common_reset_n'), e(n, 'common_reset_n'))
wire('host_reset_n', 'reset', 1, e(r, 'host_reset_n'), e(h, 'host_reset_n'))
wire('router_reset_n', 'reset', 1, e(r, 'router_reset_n'), e(h, 'router_reset_n'), e(n, 'router_reset_n'))
wire('host_reset_busy', 'control', 1, e(r, 'host_reset_busy'), e(h, 'host_reset_busy'))
wire('router_reset_busy', 'control', 1, e(r, 'router_reset_busy'), e(h, 'router_reset_busy'), e(n, 'router_reset_busy'))

for (const vc of [0, 1]) {
  wire(`local_in_vc${vc}_data`, 'data', 64, e(h, `local_in_vc${vc}_data`), e(n, `local_in_vc${vc}_data`))
  wire(`local_in_vc${vc}_valid`, 'control', 1, e(h, `local_in_vc${vc}_valid`), e(n, `local_in_vc${vc}_valid`))
  wire(`local_in_vc${vc}_ready`, 'control', 1, e(n, `local_in_vc${vc}_ready`), e(h, `local_in_vc${vc}_ready`))
  wire(`local_out_vc${vc}_data`, 'data', 64, e(n, `local_out_vc${vc}_data`), e(h, `local_out_vc${vc}_data`))
  wire(`local_out_vc${vc}_valid`, 'control', 1, e(n, `local_out_vc${vc}_valid`), e(h, `local_out_vc${vc}_valid`))
  wire(`local_out_vc${vc}_ready`, 'control', 1, e(h, `local_out_vc${vc}_ready`), e(n, `local_out_vc${vc}_ready`))
}

for (const direction of ['north', 'east']) {
  const neighbor = direction === 'north' ? 'north_if' : 'east_if'
  wire(`${direction}_rx_flit`, 'data', 64, e(neighbor, 'tx_flit'), e(n, `${direction}_rx_flit`))
  wire(`${direction}_rx_valid`, 'control', 1, e(neighbor, 'tx_valid'), e(n, `${direction}_rx_valid`))
  wire(`${direction}_ingress_credit_return_by_vc`, 'control', 2,
    e(n, `${direction}_ingress_credit_return_by_vc`), e(neighbor, 'ingress_credit_return_by_vc'))
  wire(`${direction}_tx_flit`, 'data', 64, e(n, `${direction}_tx_flit`), e(neighbor, 'rx_flit'))
  wire(`${direction}_tx_valid`, 'control', 1, e(n, `${direction}_tx_valid`), e(neighbor, 'rx_valid'))
  wire(`${direction}_egress_credit_return_by_vc`, 'control', 2,
    e(neighbor, 'tx_credit_return_by_vc'), e(n, `${direction}_egress_credit_return_by_vc`))
}

const unused = []
for (const instance of top.instances) for (const port of instance.ports) {
  const key = `${instance.id}.${port.id}`
  if (!used.has(key)) unused.push(key)
}
assert.deepEqual(unused, [], 'all parent-boundary ports must map exactly once')

const output = {
  schema_version: 'proposal-0.1',
  status: 'PARENT_BOUNDARIES_AUDITED_CHILD_INTERNAL_NETS_PENDING',
  contract: 'contract-v0.2.md',
  source_revision: 'f898baba2794fb5aff498bb7ef9ce8213b02aae7',
  scope_note: 'This map proves only the MCS1 parent-to-child and external interface boundaries. Partial FIFO, HostBridge, ResetController and NOC3 child maps are maintained as separate artifacts; complete subsystem elaboration remains pending.',
  modules: moduleDefs,
  top_connections: nets,
  audit: {
    module_definitions: moduleDefs.length,
    parent_instances: top.instances.length,
    parent_nets: nets.length,
    mapped_parent_ports: used.size,
    unmapped_parent_ports: unused,
    internal_net_inventory: 'NOT_IN_THIS_ARTIFACT',
  },
}
const outPath = path.join(here, 'hierarchy-boundary-map.json')
fs.writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`)

// Reconcile the earlier string-based interface list against the typed parent
// map. Keep only parent-boundary nets there; classify pointer synchronizers as
// internal candidates and host_tx_vc as a bit slice rather than a physical net.
const connectivityPath = path.join(here, 'connectivity.json')
const connectivity = JSON.parse(fs.readFileSync(connectivityPath, 'utf8'))
const priorInterfaces = [
  ...(connectivity.interfaces ?? []),
  ...(connectivity.internal_pointer_net_candidates ?? []),
  ...(connectivity.derived_fields ?? []),
]
const parentIds = new Set(nets.map((net) => net.id))
const internalPointerNets = priorInterfaces.filter((net) => /_(wgray|rgray)$/.test(net.id))
const derivedFields = priorInterfaces.filter((net) => net.id === 'host_tx_vc')
const parentAliases = new Map([
  ['host_rx_ready', 'host_rx_ready_by_vc'],
  ['h2r_vc0_data', 'local_in_vc0_data'], ['h2r_vc0_valid', 'local_in_vc0_valid'], ['h2r_vc0_ready', 'local_in_vc0_ready'],
  ['h2r_vc1_data', 'local_in_vc1_data'], ['h2r_vc1_valid', 'local_in_vc1_valid'], ['h2r_vc1_ready', 'local_in_vc1_ready'],
  ['local_out_vc0', 'local_out_vc0_data'], ['local_out_vc1', 'local_out_vc1_data'],
  ['r2h_vc0_ready', 'local_out_vc0_ready'], ['r2h_vc1_ready', 'local_out_vc1_ready'],
  ['north_ingress_credit_return', 'north_ingress_credit_return_by_vc'],
  ['north_egress_credit_return', 'north_egress_credit_return_by_vc'],
  ['east_ingress_credit_return', 'east_ingress_credit_return_by_vc'],
  ['east_egress_credit_return', 'east_egress_credit_return_by_vc'],
])
const unclassified = priorInterfaces.filter((net) => !parentIds.has(net.id) &&
  !internalPointerNets.includes(net) && !derivedFields.includes(net) && !parentAliases.has(net.id))
assert.deepEqual(unclassified.map((net) => net.id), [], 'every earlier interface must map to parent, internal pointer, or derived field')
const parentInterfaces = nets.map((net) => ({
  id: net.id,
  kind: net.kind,
  width_bits: net.width_bits,
  source: `${net.source.instance_id}.${net.source.port_id}`,
  sink: net.sinks.length === 1 ? `${net.sinks[0].instance_id}.${net.sinks[0].port_id}` : undefined,
  sinks: net.sinks.map((sink) => `${sink.instance_id}.${sink.port_id}`),
  domain: net.id.startsWith('host_') ? 'host' : net.id.includes('reset') || net.id.endsWith('_clk') ? 'reset/clock' : 'router',
  scope: 'MCS1 parent boundary',
}))
connectivity.schema_version = 'proposal-0.4'
connectivity.status = 'PARENT_BOUNDARIES_AUDITED_CHILD_INTERNAL_NETS_PENDING'
connectivity.hierarchy_boundary_map = 'hierarchy-boundary-map.json'
connectivity.interfaces = parentInterfaces
connectivity.internal_pointer_net_candidates = internalPointerNets.map((net) => ({ ...net, scope: 'candidate mapping inside reusable async_fifo16x64 definition; module-level endpoints audited in fifo-module-maps.json, repeated parent-instance bindings remain pending' }))
connectivity.derived_fields = derivedFields.map((net) => ({ ...net, status: 'derived from packed flit bit; not a separate parent net' }))
connectivity.parent_boundary_audit = {
  source_revision: output.source_revision,
  nets: nets.length,
  endpoints: used.size,
  unmapped_endpoints: unused,
  prior_interface_reconciliation: {
    parent_boundary_nets: parentIds.size,
    internal_pointer_candidates: internalPointerNets.length,
    derived_fields: derivedFields.length,
    renamed_interfaces: [...parentAliases].map(([old_id, new_id]) => ({ old_id, new_id })),
    unclassified: unclassified.map((net) => net.id),
  },
  child_internal_net_inventory: 'PARTIAL_FIFO_HOSTBRIDGE_RESETCONTROLLER_AND_NOC3_MAPS',
}
fs.writeFileSync(connectivityPath, `${JSON.stringify(connectivity, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(output.audit)}\n`)
