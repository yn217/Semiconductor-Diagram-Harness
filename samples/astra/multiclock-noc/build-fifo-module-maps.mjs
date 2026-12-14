#!/usr/bin/env node
// Define and audit reusable FIFO module internals before full MCS1 elaboration.
// These maps use the Circuit IR endpoint convention but are not a complete circuit.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validate } from '../../../harness/model.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const inP = (id, width_bits, kind = 'data') => ({ id, direction: 'in', width_bits, kind })
const outP = (id, width_bits, kind = 'data') => ({ id, direction: 'out', width_bits, kind })
const ep = (instance_id, port_id) => ({ instance_id, port_id })

function makeModule(id, name, ports, instances, connections) {
  const endpointPorts = new Map()
  const used = new Set()
  const modulePortMap = new Map(ports.map((port) => [port.id, port]))
  assert.equal(modulePortMap.size, ports.length, `${id}: duplicate module boundary port`)
  for (const port of ports) {
    assert(!endpointPorts.has(`@.${port.id}`), `${id}: duplicate boundary endpoint`)
    endpointPorts.set(`@.${port.id}`, {
      ...port,
      direction: port.direction === 'in' ? 'out' : 'in',
    })
  }
  for (const instance of instances) {
    assert(!endpointPorts.has(`${instance.id}.`), `${id}: duplicate instance ${instance.id}`)
    for (const port of instance.ports) {
      const key = `${instance.id}.${port.id}`
      assert(!endpointPorts.has(key), `${id}: duplicate port ${key}`)
      endpointPorts.set(key, port)
    }
  }
  const nets = connections.map(({ id: netId, kind, width_bits, source, sinks }) => {
    assert(sinks.length > 0, `${id}.${netId}: no sink`)
    for (const [index, endpoint] of [source, ...sinks].entries()) {
      const key = `${endpoint.instance_id ?? '@'}.${endpoint.port_id}`
      const port = endpointPorts.get(key)
      assert(port, `${id}.${netId}: missing endpoint ${key}`)
      assert.equal(port.kind, kind, `${id}.${netId}: kind mismatch at ${key}`)
      assert.equal(port.width_bits, width_bits, `${id}.${netId}: width mismatch at ${key}`)
      assert.equal(port.direction, index === 0 ? 'out' : 'in', `${id}.${netId}: direction mismatch at ${key}`)
      assert(!used.has(key), `${id}.${netId}: endpoint reused ${key}`)
      used.add(key)
    }
    return {
      id: netId,
      source,
      sinks,
      kind,
      payload_width_bits: width_bits,
      physical_width_bits: width_bits,
    }
  })
  const unconnected = [...endpointPorts.keys()].filter((key) => !used.has(key))
  assert.deepEqual(unconnected, [], `${id}: unconnected endpoints`)
  return {
    id,
    name,
    ports,
    instances,
    nets,
    groups: [],
    audit: { ports: ports.length, instances: instances.length, nets: nets.length,
      endpoints: used.size, unconnected },
  }
}

const asyncPorts = [
  inP('w_data', 64), inP('w_valid', 1, 'control'), outP('w_ready', 1, 'control'),
  inP('w_clk', 1, 'clock'), inP('w_reset_n', 1, 'reset'), outP('w_reset_busy', 1, 'control'),
  outP('r_data', 64), outP('r_valid', 1, 'control'), inP('r_ready', 1, 'control'),
  inP('r_clk', 1, 'clock'), inP('r_reset_n', 1, 'reset'), outP('r_reset_busy', 1, 'control'),
]
const asyncModule = makeModule('async_fifo16x64', 'Dual-clock FIFO / depth 16 × 64', asyncPorts, [
  { id: 'write_side', type: 'control', label: 'Write pointer / full / accepted write', detail: '5-bit binary and registered Gray pointers; w_take = w_valid && w_ready; full compare against synchronized read pointer', ports: [
    inP('data', 64), inP('valid', 1, 'control'), inP('clk', 1, 'clock'), inP('reset_n', 1, 'reset'),
    inP('remote_rgray', 5, 'control'), outP('ready', 1, 'control'), outP('busy', 1, 'control'),
    outP('addr', 4, 'address'), outP('take', 1, 'control'), outP('wgray', 5, 'control'),
  ] },
  { id: 'read_side', type: 'control', label: 'Read pointer / empty / accepted read', detail: '5-bit binary and registered Gray pointers; r_take = r_valid && r_ready; fall-through head remains stable while blocked', ports: [
    inP('ready', 1, 'control'), inP('clk', 1, 'clock'), inP('reset_n', 1, 'reset'),
    inP('remote_wgray', 5, 'control'), outP('valid', 1, 'control'), outP('busy', 1, 'control'),
    outP('addr', 4, 'address'), outP('rgray', 5, 'control'),
  ] },
  { id: 'data_store', type: 'memory', label: 'Dual-clock data storage', detail: 'Logical 16 × 64 dual-port storage; physical SRAM implementation unspecified', ports: [
    inP('w_data', 64), inP('w_addr', 4, 'address'), inP('w_en', 1, 'control'), inP('w_clk', 1, 'clock'),
    inP('r_addr', 4, 'address'), outP('r_data', 64), inP('r_clk', 1, 'clock'),
  ] },
  { id: 'wgray_to_rsync', type: 'register', label: 'Write Gray → read domain', detail: 'Two destination-clock stages; 5 bits', clock_domain: 'router', ports: [
    inP('gray', 5, 'control'), inP('dst_clk', 1, 'clock'), inP('dst_reset_n', 1, 'reset'), outP('synced_gray', 5, 'control'),
  ] },
  { id: 'rgray_to_wsync', type: 'register', label: 'Read Gray → write domain', detail: 'Two destination-clock stages; 5 bits', clock_domain: 'host', ports: [
    inP('gray', 5, 'control'), inP('dst_clk', 1, 'clock'), inP('dst_reset_n', 1, 'reset'), outP('synced_gray', 5, 'control'),
  ] },
], [
  { id: 'w_data_fanout', kind: 'data', width_bits: 64, source: ep(null, 'w_data'), sinks: [ep('write_side', 'data'), ep('data_store', 'w_data')] },
  { id: 'w_valid', kind: 'control', width_bits: 1, source: ep(null, 'w_valid'), sinks: [ep('write_side', 'valid')] },
  { id: 'w_ready', kind: 'control', width_bits: 1, source: ep('write_side', 'ready'), sinks: [ep(null, 'w_ready')] },
  { id: 'w_clk_fanout', kind: 'clock', width_bits: 1, source: ep(null, 'w_clk'), sinks: [ep('write_side', 'clk'), ep('data_store', 'w_clk'), ep('rgray_to_wsync', 'dst_clk')] },
  { id: 'w_reset_fanout', kind: 'reset', width_bits: 1, source: ep(null, 'w_reset_n'), sinks: [ep('write_side', 'reset_n'), ep('rgray_to_wsync', 'dst_reset_n')] },
  { id: 'w_reset_busy', kind: 'control', width_bits: 1, source: ep('write_side', 'busy'), sinks: [ep(null, 'w_reset_busy')] },
  { id: 'r_data', kind: 'data', width_bits: 64, source: ep('data_store', 'r_data'), sinks: [ep(null, 'r_data')] },
  { id: 'r_valid', kind: 'control', width_bits: 1, source: ep('read_side', 'valid'), sinks: [ep(null, 'r_valid')] },
  { id: 'r_ready', kind: 'control', width_bits: 1, source: ep(null, 'r_ready'), sinks: [ep('read_side', 'ready')] },
  { id: 'r_clk_fanout', kind: 'clock', width_bits: 1, source: ep(null, 'r_clk'), sinks: [ep('read_side', 'clk'), ep('data_store', 'r_clk'), ep('wgray_to_rsync', 'dst_clk')] },
  { id: 'r_reset_fanout', kind: 'reset', width_bits: 1, source: ep(null, 'r_reset_n'), sinks: [ep('read_side', 'reset_n'), ep('wgray_to_rsync', 'dst_reset_n')] },
  { id: 'r_reset_busy', kind: 'control', width_bits: 1, source: ep('read_side', 'busy'), sinks: [ep(null, 'r_reset_busy')] },
  { id: 'w_addr', kind: 'address', width_bits: 4, source: ep('write_side', 'addr'), sinks: [ep('data_store', 'w_addr')] },
  { id: 'w_take', kind: 'control', width_bits: 1, source: ep('write_side', 'take'), sinks: [ep('data_store', 'w_en')] },
  { id: 'r_addr', kind: 'address', width_bits: 4, source: ep('read_side', 'addr'), sinks: [ep('data_store', 'r_addr')] },
  { id: 'wgray_crossing', kind: 'control', width_bits: 5, source: ep('write_side', 'wgray'), sinks: [ep('wgray_to_rsync', 'gray')] },
  { id: 'wgray_synced', kind: 'control', width_bits: 5, source: ep('wgray_to_rsync', 'synced_gray'), sinks: [ep('read_side', 'remote_wgray')] },
  { id: 'rgray_crossing', kind: 'control', width_bits: 5, source: ep('read_side', 'rgray'), sinks: [ep('rgray_to_wsync', 'gray')] },
  { id: 'rgray_synced', kind: 'control', width_bits: 5, source: ep('rgray_to_wsync', 'synced_gray'), sinks: [ep('write_side', 'remote_rgray')] },
])

const syncPorts = [
  inP('w_data', 64), inP('w_valid', 1, 'control'), outP('w_ready', 1, 'control'),
  outP('r_data', 64), outP('r_valid', 1, 'control'), inP('r_ready', 1, 'control'),
  inP('clk', 1, 'clock'), inP('reset_n', 1, 'reset'), outP('reset_busy', 1, 'control'),
]
const syncModule = makeModule('sync_fifo4x64', 'Router ingress FIFO / depth 4 × 64', syncPorts, [
  { id: 'queue_control', type: 'control', label: 'Write/read pointers and full/empty', detail: '4-entry synchronous FIFO; accepted operations update pointers only on valid/ready', clock_domain: 'router', ports: [
    inP('w_valid', 1, 'control'), inP('r_ready', 1, 'control'), inP('clk', 1, 'clock'), inP('reset_n', 1, 'reset'),
    outP('w_ready', 1, 'control'), outP('r_valid', 1, 'control'), outP('w_addr', 2, 'address'),
    outP('w_en', 1, 'control'), outP('r_addr', 2, 'address'), outP('busy', 1, 'control'),
  ] },
  { id: 'data_store', type: 'memory', label: 'Ingress storage', detail: '4 × 64 synchronous queue storage', ports: [
    inP('w_data', 64), inP('w_addr', 2, 'address'), inP('w_en', 1, 'control'), inP('clk', 1, 'clock'),
    inP('r_addr', 2, 'address'), outP('r_data', 64),
  ] },
], [
  { id: 'w_data', kind: 'data', width_bits: 64, source: ep(null, 'w_data'), sinks: [ep('data_store', 'w_data')] },
  { id: 'w_valid', kind: 'control', width_bits: 1, source: ep(null, 'w_valid'), sinks: [ep('queue_control', 'w_valid')] },
  { id: 'w_ready', kind: 'control', width_bits: 1, source: ep('queue_control', 'w_ready'), sinks: [ep(null, 'w_ready')] },
  { id: 'r_data', kind: 'data', width_bits: 64, source: ep('data_store', 'r_data'), sinks: [ep(null, 'r_data')] },
  { id: 'r_valid', kind: 'control', width_bits: 1, source: ep('queue_control', 'r_valid'), sinks: [ep(null, 'r_valid')] },
  { id: 'r_ready', kind: 'control', width_bits: 1, source: ep(null, 'r_ready'), sinks: [ep('queue_control', 'r_ready')] },
  { id: 'clk_fanout', kind: 'clock', width_bits: 1, source: ep(null, 'clk'), sinks: [ep('queue_control', 'clk'), ep('data_store', 'clk')] },
  { id: 'reset_fanout', kind: 'reset', width_bits: 1, source: ep(null, 'reset_n'), sinks: [ep('queue_control', 'reset_n')] },
  { id: 'reset_busy', kind: 'control', width_bits: 1, source: ep('queue_control', 'busy'), sinks: [ep(null, 'reset_busy')] },
  { id: 'w_addr', kind: 'address', width_bits: 2, source: ep('queue_control', 'w_addr'), sinks: [ep('data_store', 'w_addr')] },
  { id: 'w_en', kind: 'control', width_bits: 1, source: ep('queue_control', 'w_en'), sinks: [ep('data_store', 'w_en')] },
  { id: 'r_addr', kind: 'address', width_bits: 2, source: ep('queue_control', 'r_addr'), sinks: [ep('data_store', 'r_addr')] },
])

const generated = {
  schema_version: 'proposal-0.1',
  status: 'FIFO_MODULE_AND_HOSTBRIDGE_BINDINGS_AUDITED_SUBSYSTEM_IR_PENDING',
  source_revision: 'f898baba2794fb5aff498bb7ef9ce8213b02aae7',
  contract: 'contract-v0.2.md',
  scope_note: 'Reusable FIFO module definitions are separately audited and instantiated four times in the audited HostBridge child map. Neither artifact is yet elaborated into a complete MCS1 Circuit IR; NOC3 and ResetController child internals remain undefined.',
  modules: [asyncModule, syncModule],
  audit: {
    fifo_module_definitions: 2,
    total_boundary_ports: asyncModule.ports.length + syncModule.ports.length,
    total_instances: asyncModule.instances.length + syncModule.instances.length,
    total_internal_nets: asyncModule.nets.length + syncModule.nets.length,
    endpoints_checked: asyncModule.audit.endpoints + syncModule.audit.endpoints,
    unconnected_endpoints: [],
  },
}
const circuitShape = {
  schema_version: '0.1',
  revision: 'mcs1-fifo-proposal-0.1',
  source: 'Synthetic MCS1 FIFO module maps; see contract-v0.2.md',
  assumptions: [],
  top_module_id: asyncModule.id,
  modules: generated.modules.map(({ audit, ...module }) => module),
}
validate('circuit', circuitShape)
generated.audit.circuit_schema = 'PASS'
fs.writeFileSync(path.join(here, 'fifo-module-maps.json'), `${JSON.stringify(generated, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(generated.audit)}\n`)
