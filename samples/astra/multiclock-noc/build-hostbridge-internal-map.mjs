#!/usr/bin/env node
// Elaborate and structurally audit the four FIFO bindings in the proposed HostBridge.
// This is a child-module map, not a complete MCS1 Circuit IR or an approved protocol.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validate } from '../../../harness/model.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const defs = JSON.parse(fs.readFileSync(path.join(here, 'hierarchy-boundary-map.json'), 'utf8'))
const fifoMaps = JSON.parse(fs.readFileSync(path.join(here, 'fifo-module-maps.json'), 'utf8'))
const parent = defs.modules.find((m) => m.id === 'HostBridge')
const asyncFifo = fifoMaps.modules.find((m) => m.id === 'async_fifo16x64')
assert(parent && asyncFifo)
const fifoPorts = asyncFifo.ports
const mkPort = (id, direction, width_bits, kind = 'data') => ({ id, direction, width_bits, kind })
const pin = (id, width, kind = 'data') => mkPort(id, 'in', width, kind)
const pout = (id, width, kind = 'data') => mkPort(id, 'out', width, kind)
const ep = (instance_id, port_id) => ({ instance_id, port_id })
const boundary = (port_id) => ep(null, port_id)

function logic(id, label, ports) { return { id, type: 'control', label, ports } }
function fifo(id) {
  return { id, type: 'module', module_ref: 'async_fifo16x64', label: `${id} / 16 × 64`, ports: fifoPorts.map((p) => ({ ...p })) }
}
const instances = [
  fifo('h2r_vc0'), fifo('h2r_vc1'), fifo('r2h_vc0'), fifo('r2h_vc1'),
  logic('host_tx_vc_decode', 'Host TX VC decode and queue write select', [
    pin('flit',64),pin('valid',1,'control'),pin('vc0_ready',1,'control'),pin('vc1_ready',1,'control'),
    pin('vc0_busy',1,'control'),pin('vc1_busy',1,'control'),pin('host_reset_busy',1,'control'),pout('host_ready',1,'control'),
    pout('vc0_data',64),pout('vc1_data',64),pout('vc0_valid',1,'control'),pout('vc1_valid',1,'control'),
  ]),
  logic('local_ingress_vc_rr', 'Router-domain Local ingress VC round robin', [
    pin('vc0_data',64),pin('vc0_valid',1,'control'),pin('vc0_busy',1,'control'),pout('vc0_ready',1,'control'),
    pin('vc1_data',64),pin('vc1_valid',1,'control'),pin('vc1_busy',1,'control'),pout('vc1_ready',1,'control'),
    pin('local_vc0_ready',1,'control'),pin('local_vc1_ready',1,'control'),
    pout('local_vc0_data',64),pout('local_vc0_valid',1,'control'),
    pout('local_vc1_data',64),pout('local_vc1_valid',1,'control'),pin('router_clk',1,'clock'),pin('router_reset_busy',1,'control'),
  ]),
  logic('local_egress_ready_gate', 'Per-VC Local egress ready / reset-busy gate', [
    pin('vc0_fifo_ready',1,'control'),pin('vc0_busy',1,'control'),pin('router_reset_busy',1,'control'),pout('vc0_ready',1,'control'),
    pin('vc1_fifo_ready',1,'control'),pin('vc1_busy',1,'control'),pout('vc1_ready',1,'control'),
  ]),
  logic('host_rx_vc_rr', 'Host-domain VC-select egress round robin', [
    pin('vc0_data',64),pin('vc0_valid',1,'control'),pin('vc0_busy',1,'control'),pout('vc0_ready',1,'control'),
    pin('vc1_data',64),pin('vc1_valid',1,'control'),pin('vc1_busy',1,'control'),pout('vc1_ready',1,'control'),
    pin('host_ready_by_vc',2,'control'),pin('host_reset_busy',1,'control'),pin('host_clk',1,'clock'),
    pout('host_data',64),pout('host_valid',1,'control'),pout('host_vc',1,'control'),
  ]),
  logic('reset_qualifier', 'Common async assertion and per-domain reset release', [
    pin('common_reset_n',1,'reset'),pin('host_reset_n',1,'reset'),pin('router_reset_n',1,'reset'),
    pout('host_domain_reset_n',1,'reset'),pout('router_domain_reset_n',1,'reset'),
  ]),
]
const endpointPorts = new Map()
for (const p of parent.ports) endpointPorts.set(`@.${p.id}`, { ...p, direction: p.direction === 'in' ? 'out' : 'in' })
for (const i of instances) for (const p of i.ports) endpointPorts.set(`${i.id}.${p.id}`, p)
const used = new Set()
const nets = []
function wire(id, kind, width, source, ...sinks) {
  assert(sinks.length, `${id}: no sink`)
  for (const [index, end] of [source, ...sinks].entries()) {
    const key = `${end.instance_id ?? '@'}.${end.port_id}`
    const p = endpointPorts.get(key)
    assert(p, `${id}: missing endpoint ${key}`)
    assert.equal(p.kind, kind, `${id}: kind mismatch ${key}`)
    assert.equal(p.width_bits, width, `${id}: width mismatch ${key}`)
    assert.equal(p.direction, index === 0 ? 'out' : 'in', `${id}: direction mismatch ${key}`)
    assert(!used.has(key), `${id}: endpoint already assigned ${key}`)
    used.add(key)
  }
  nets.push({ id, kind, payload_width_bits: width, physical_width_bits: width, source, sinks })
}
const port = (instance, id) => ep(instance, id)

// Host transmit path: the VC bit chooses exactly one asynchronous FIFO.
wire('host_tx_flit','data',64,boundary('host_tx_flit'),port('host_tx_vc_decode','flit'))
wire('host_tx_valid','control',1,boundary('host_tx_valid'),port('host_tx_vc_decode','valid'))
wire('host_tx_ready','control',1,port('host_tx_vc_decode','host_ready'),boundary('host_tx_ready'))
for (let vc=0; vc<2; vc++) {
  const q=`h2r_vc${vc}`
  wire(`${q}_w_data`,'data',64,port('host_tx_vc_decode',`vc${vc}_data`),port(q,'w_data'))
  wire(`${q}_w_valid`,'control',1,port('host_tx_vc_decode',`vc${vc}_valid`),port(q,'w_valid'))
  wire(`${q}_w_ready`,'control',1,port(q,'w_ready'),port('host_tx_vc_decode',`vc${vc}_ready`))
  wire(`${q}_w_busy`,'control',1,port(q,'w_reset_busy'),port('host_tx_vc_decode',`vc${vc}_busy`))
  wire(`${q}_r_data`,'data',64,port(q,'r_data'),port('local_ingress_vc_rr',`vc${vc}_data`))
  wire(`${q}_r_valid`,'control',1,port(q,'r_valid'),port('local_ingress_vc_rr',`vc${vc}_valid`))
  wire(`${q}_r_busy`,'control',1,port(q,'r_reset_busy'),port('local_ingress_vc_rr',`vc${vc}_busy`))
  wire(`${q}_r_ready`,'control',1,port('local_ingress_vc_rr',`vc${vc}_ready`),port(q,'r_ready'))
  wire(`local_in_vc${vc}_data`,'data',64,port('local_ingress_vc_rr',`local_vc${vc}_data`),boundary(`local_in_vc${vc}_data`))
  wire(`local_in_vc${vc}_valid`,'control',1,port('local_ingress_vc_rr',`local_vc${vc}_valid`),boundary(`local_in_vc${vc}_valid`))
  wire(`local_in_vc${vc}_ready`,'control',1,boundary(`local_in_vc${vc}_ready`),port('local_ingress_vc_rr',`local_vc${vc}_ready`))
}

// Local NOC egress path writes one independently retained queue per VC.
for (let vc=0; vc<2; vc++) {
  const q=`r2h_vc${vc}`
  wire(`local_out_vc${vc}_data`,'data',64,boundary(`local_out_vc${vc}_data`),port(q,'w_data'))
  wire(`local_out_vc${vc}_valid`,'control',1,boundary(`local_out_vc${vc}_valid`),port(q,'w_valid'))
  wire(`${q}_w_ready`,'control',1,port(q,'w_ready'),port('local_egress_ready_gate',`vc${vc}_fifo_ready`))
  wire(`${q}_w_busy`,'control',1,port(q,'w_reset_busy'),port('local_egress_ready_gate',`vc${vc}_busy`))
  wire(`local_out_vc${vc}_ready`,'control',1,port('local_egress_ready_gate',`vc${vc}_ready`),boundary(`local_out_vc${vc}_ready`))
  wire(`${q}_r_data`,'data',64,port(q,'r_data'),port('host_rx_vc_rr',`vc${vc}_data`))
  wire(`${q}_r_valid`,'control',1,port(q,'r_valid'),port('host_rx_vc_rr',`vc${vc}_valid`))
  wire(`${q}_r_busy`,'control',1,port(q,'r_reset_busy'),port('host_rx_vc_rr',`vc${vc}_busy`))
  wire(`${q}_r_ready`,'control',1,port('host_rx_vc_rr',`vc${vc}_ready`),port(q,'r_ready'))
}
wire('host_rx_ready_by_vc','control',2,boundary('host_rx_ready_by_vc'),port('host_rx_vc_rr','host_ready_by_vc'))
wire('host_reset_busy','control',1,boundary('host_reset_busy'),port('host_tx_vc_decode','host_reset_busy'),port('host_rx_vc_rr','host_reset_busy'))
wire('router_reset_busy','control',1,boundary('router_reset_busy'),port('local_ingress_vc_rr','router_reset_busy'),port('local_egress_ready_gate','router_reset_busy'))
wire('host_rx_data','data',64,port('host_rx_vc_rr','host_data'),boundary('host_rx_data'))
wire('host_rx_valid','control',1,port('host_rx_vc_rr','host_valid'),boundary('host_rx_valid'))
wire('host_rx_vc','control',1,port('host_rx_vc_rr','host_vc'),boundary('host_rx_vc'))

// Clock/reset distribution and reset-busy qualification are explicit at each queue.
for (const q of ['h2r_vc0','h2r_vc1','r2h_vc0','r2h_vc1']) {
}
wire('host_clk_fanout','clock',1,boundary('host_clk'),port('h2r_vc0','w_clk'),port('h2r_vc1','w_clk'),port('r2h_vc0','r_clk'),port('r2h_vc1','r_clk'),port('host_rx_vc_rr','host_clk'))
wire('router_clk_fanout','clock',1,boundary('router_clk'),port('h2r_vc0','r_clk'),port('h2r_vc1','r_clk'),port('r2h_vc0','w_clk'),port('r2h_vc1','w_clk'),port('local_ingress_vc_rr','router_clk'))
wire('host_domain_reset_fanout','reset',1,port('reset_qualifier','host_domain_reset_n'),port('h2r_vc0','w_reset_n'),port('h2r_vc1','w_reset_n'),port('r2h_vc0','r_reset_n'),port('r2h_vc1','r_reset_n'))
wire('router_domain_reset_fanout','reset',1,port('reset_qualifier','router_domain_reset_n'),port('h2r_vc0','r_reset_n'),port('h2r_vc1','r_reset_n'),port('r2h_vc0','w_reset_n'),port('r2h_vc1','w_reset_n'))
wire('common_reset_n','reset',1,boundary('common_reset_n'),port('reset_qualifier','common_reset_n'))
wire('host_reset_n','reset',1,boundary('host_reset_n'),port('reset_qualifier','host_reset_n'))
wire('router_reset_n','reset',1,boundary('router_reset_n'),port('reset_qualifier','router_reset_n'))
const unconnected = [...endpointPorts.keys()].filter((key) => !used.has(key))
assert.deepEqual(unconnected, [], 'every HostBridge boundary and FIFO/adapter endpoint must map exactly once')

const module = { id:'HostBridge', name:'HostBridge with four dual-clock per-VC FIFOs', ports:parent.ports, instances, nets, groups:[] }
const circuit = {
  schema_version:'0.1', revision:'mcs1-hostbridge-proposal-0.1', source:'Synthetic MCS1 HostBridge; contract-v0.2.md; parent ports from hierarchy-boundary-map.json',
  assumptions:[], top_module_id:'HostBridge', modules:[...fifoMaps.modules.map(({audit,...m})=>m),module],
}
validate('circuit',circuit)
const result = {
  schema_version:'proposal-0.1', status:'HOSTBRIDGE_FIFO_BINDINGS_AUDITED_NOC3_RESETCONTROLLER_PENDING',
  source_revision:'f898baba2794fb5aff498bb7ef9ce8213b02aae7', contract:'contract-v0.2.md',
  scope_note:'HostBridge FIFO bindings and adapter boundary map only. Adapter blocks are behavioral abstractions of the proposed contract; this is not RTL, independent protocol approval, or a complete MCS1 circuit.',
  module, audit:{instances:instances.length,async_fifo_instances:4,nets:nets.length,endpoints_checked:used.size,unconnected_endpoints:unconnected,circuit_schema:'PASS'},
}
fs.writeFileSync(path.join(here,'hostbridge-internal-map.json'),`${JSON.stringify(result,null,2)}\n`)
process.stdout.write(`${JSON.stringify(result.audit)}\n`)
