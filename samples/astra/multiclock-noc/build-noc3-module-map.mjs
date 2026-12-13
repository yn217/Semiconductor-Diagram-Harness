#!/usr/bin/env node
// Structural NOC3 proposal map: N/E VC ingress, Local VC boundary, 3x3 switch,
// per-output arbitration/credits, and per-input/VC credit return.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validate } from '../../../harness/model.js'

const here=path.dirname(fileURLToPath(import.meta.url))
const parent=JSON.parse(fs.readFileSync(path.join(here,'hierarchy-boundary-map.json'),'utf8')).modules.find(m=>m.id==='NOC3')
const libraries=JSON.parse(fs.readFileSync(path.join(here,'fifo-module-maps.json'),'utf8')).modules
const syncFifo=libraries.find(m=>m.id==='sync_fifo4x64')
const pin=(id,w,k='data')=>({id,direction:'in',width_bits:w,kind:k})
const pout=(id,w,k='data')=>({id,direction:'out',width_bits:w,kind:k})
const ep=(instance_id,port_id)=>({instance_id,port_id})
const bp=(port_id)=>ep(null,port_id)
const logic=(id,label,ports,type='control')=>({id,type,label,ports})
const instances=[]
function leaf(id,label,ports,type='control'){const n=logic(id,label,ports,type);instances.push(n);return n}
function fifo(id){const n={id,type:'module',module_ref:'sync_fifo4x64',label:`${id} / 4 × 64`,ports:syncFifo.ports.map(p=>({...p}))};instances.push(n);return n}
function componentPorts(id,inputs,outputs){return [...inputs.map(([n,w,k])=>pin(n,w,k)),...outputs.map(([n,w,k])=>pout(n,w,k))]}

// The selector/arbiter/memory-control blocks are explicit functional abstractions,
// while their external data/control ports and all bindings are concrete.
for(const side of ['north','east']){
  const s=side==='north'?'n':'e'
  const q0=`${s}_vc0_fifo`,q1=`${s}_vc1_fifo`
  fifo(q0);fifo(q1)
  leaf(`${s}_ingress_vc_demux`,`${side} ingress VC decode and FIFO write qualification`,componentPorts(`${s}_ingress_vc_demux`,[
    ['flit',64,'data'],['valid',1,'control'],['vc0_ready',1,'control'],['vc0_busy',1,'control'],['vc1_ready',1,'control'],['vc1_busy',1,'control'],
  ],[['vc0_data',64,'data'],['vc0_valid',1,'control'],['vc1_data',64,'data'],['vc1_valid',1,'control']]))
  leaf(`${s}_ingress_credit_return`,`${side} per-VC one-cycle ingress credit return`,componentPorts(`${s}_ingress_credit_return`,[
    ['vc0_pop',1,'control'],['vc1_pop',1,'control'],['clk',1,'clock'],['reset_n',1,'reset'],['reset_busy',1,'control'],
  ],[['credit_by_vc',2,'control']]),'register')
}
for(const side of ['north','east','local']){
  const out=[['vc0_ready',1,'control'],['vc1_ready',1,'control'],['selected_data',64,'data'],['selected_valid',1,'control'],['selected_vc',1,'control']]
  if(side!=='local')out.push(['vc0_take',1,'control'],['vc1_take',1,'control'])
  leaf(`${side}_input_vc_rr`,`${side} input two-VC round-robin selector`,componentPorts(`${side}_input_vc_rr`,[
    ['vc0_data',64,'data'],['vc0_valid',1,'control'],['vc0_busy',1,'control'],
    ['vc1_data',64,'data'],['vc1_valid',1,'control'],['vc1_busy',1,'control'],
    ['selected_ready',1,'control'],['clk',1,'clock'],['reset_n',1,'reset'],['reset_busy',1,'control'],
  ],out))
  leaf(`${side}_route_decode`,`${side} destination route decode`,componentPorts(`${side}_route_decode`,[
    ['flit',64,'data'],['valid',1,'control'],['vc',1,'control'],
  ],[['req_north',1,'control'],['req_east',1,'control'],['req_local',1,'control'],['vc_out',1,'control']]))
}
for(const output of ['north','east','local']){
  leaf(`${output}_output_rr`,`${output} output round-robin arbiter`,componentPorts(`${output}_output_rr`,[
    ['req_north',1,'control'],['vc_north',1,'control'],['req_east',1,'control'],['vc_east',1,'control'],['req_local',1,'control'],['vc_local',1,'control'],
    ['available_by_vc',2,'control'],['clk',1,'clock'],['reset_n',1,'reset'],['reset_busy',1,'control'],
  ],[['grant_by_input',3,'control'],['valid',1,'control'],['selected_vc',1,'control']]))
}
leaf('north_output_credit_bank','North output independent VC credit counters',componentPorts('north_output_credit_bank',[
  ['credit_return_by_vc',2,'control'],['launch',1,'control'],['launch_vc',1,'control'],['clk',1,'clock'],['reset_n',1,'reset'],['reset_busy',1,'control'],
],[['available_by_vc',2,'control']]),'register')
leaf('east_output_credit_bank','East output independent VC credit counters',componentPorts('east_output_credit_bank',[
  ['credit_return_by_vc',2,'control'],['launch',1,'control'],['launch_vc',1,'control'],['clk',1,'clock'],['reset_n',1,'reset'],['reset_busy',1,'control'],
],[['available_by_vc',2,'control']]),'register')
leaf('local_ready_pack','Local output per-VC ready pack',componentPorts('local_ready_pack',[
  ['vc0_ready',1,'control'],['vc1_ready',1,'control'],
],[['ready_by_vc',2,'control']]))
leaf('grant_accept_merge','Per-input grant acceptance merge',componentPorts('grant_accept_merge',[
  ['north_grants',3,'control'],['east_grants',3,'control'],['local_grants',3,'control'],
],[['north_accept',1,'control'],['east_accept',1,'control'],['local_accept',1,'control']]))
leaf('crossbar_3x3','3 × 3 64-bit crossbar',componentPorts('crossbar_3x3',[
  ['north_data',64,'data'],['east_data',64,'data'],['local_data',64,'data'],
  ['north_grant',3,'control'],['east_grant',3,'control'],['local_grant',3,'control'],
],[['north_data_out',64,'data'],['east_data_out',64,'data'],['local_data_out',64,'data']]),'switch')
leaf('local_output_vc_demux','Local output VC demultiplexer',componentPorts('local_output_vc_demux',[
  ['data_in',64,'data'],['valid_in',1,'control'],['vc_in',1,'control'],
],[['vc0_data',64,'data'],['vc0_valid',1,'control'],['vc1_data',64,'data'],['vc1_valid',1,'control']]))
leaf('router_reset_qualifier','Common and router reset qualification',componentPorts('router_reset_qualifier',[
  ['common_reset_n',1,'reset'],['router_reset_n',1,'reset'],
],[['active_reset_n',1,'reset']]))

const endpoints=new Map(parent.ports.map(p=>[`@.${p.id}`,{...p,direction:p.direction==='in'?'out':'in'}]))
for(const i of instances)for(const p of i.ports){const k=`${i.id}.${p.id}`;assert(!endpoints.has(k),`duplicate ${k}`);endpoints.set(k,p)}
const used=new Set(),nets=[]
function wire(id,kind,width,source,...sinks){
  assert(sinks.length,`${id}: no sink`)
  for(const [index,end] of [source,...sinks].entries()){
    const k=`${end.instance_id??'@'}.${end.port_id}`,p=endpoints.get(k)
    assert(p,`${id}: missing ${k}`);assert.equal(p.kind,kind,`${id}: kind ${k}`);assert.equal(p.width_bits,width,`${id}: width ${k}`)
    assert.equal(p.direction,index===0?'out':'in',`${id}: direction ${k}`);assert(!used.has(k),`${id}: duplicate ${k}`);used.add(k)
  }
  nets.push({id,source,sinks,kind,payload_width_bits:width,physical_width_bits:width})
}
const i=(id,p)=>ep(id,p)

// North/East external ingress, VC demux, and synchronous per-VC queues.
for(const side of ['north','east']){
  const s=side==='north'?'n':'e',demux=`${s}_ingress_vc_demux`
  wire(`${s}_rx_flit`,'data',64,bp(`${side}_rx_flit`),i(demux,'flit'))
  wire(`${s}_rx_valid`,'control',1,bp(`${side}_rx_valid`),i(demux,'valid'))
  for(let vc=0;vc<2;vc++){
    const q=`${s}_vc${vc}_fifo`,arb=`${side}_input_vc_rr`
    wire(`${q}_w_data`,'data',64,i(demux,`vc${vc}_data`),i(q,'w_data'))
    wire(`${q}_w_valid`,'control',1,i(demux,`vc${vc}_valid`),i(q,'w_valid'))
    wire(`${q}_w_ready`,'control',1,i(q,'w_ready'),i(demux,`vc${vc}_ready`))
    wire(`${q}_busy`,'control',1,i(q,'reset_busy'),i(demux,`vc${vc}_busy`),i(arb,`vc${vc}_busy`))
    wire(`${q}_r_data`,'data',64,i(q,'r_data'),i(arb,`vc${vc}_data`))
    wire(`${q}_r_valid`,'control',1,i(q,'r_valid'),i(arb,`vc${vc}_valid`))
    wire(`${q}_r_ready`,'control',1,i(arb,`vc${vc}_ready`),i(q,'r_ready'))
    wire(`${q}_accepted_pop`,'control',1,i(arb,`vc${vc}_take`),i(`${s}_ingress_credit_return`,`vc${vc}_pop`))
  }
}

// Local input data/ready is already VC-indexed at the HostBridge boundary.
for(let vc=0;vc<2;vc++){
  wire(`local_in_vc${vc}_data`,'data',64,bp(`local_in_vc${vc}_data`),i('local_input_vc_rr',`vc${vc}_data`))
  wire(`local_in_vc${vc}_valid`,'control',1,bp(`local_in_vc${vc}_valid`),i('local_input_vc_rr',`vc${vc}_valid`))
  wire(`local_in_vc${vc}_ready`,'control',1,i('local_input_vc_rr',`vc${vc}_ready`),bp(`local_in_vc${vc}_ready`))
}

// Selected input flits feed both the shared crossbar inputs and route decoders.
for(const side of ['north','east','local']){
  const arb=`${side}_input_vc_rr`,route=`${side}_route_decode`
  wire(`${side}_input_selected_data`,'data',64,i(arb,'selected_data'),i(route,'flit'),i('crossbar_3x3',`${side}_data`))
  wire(`${side}_input_selected_valid`,'control',1,i(arb,'selected_valid'),i(route,'valid'))
  wire(`${side}_input_selected_vc`,'control',1,i(arb,'selected_vc'),i(route,'vc'))
}

// Route requests and VC identity are presented to each independent output arbiter.
for(const output of ['north','east','local'])for(const side of ['north','east','local'])
  wire(`${side}_request_to_${output}`,'control',1,i(`${side}_route_decode`,`req_${output}`),i(`${output}_output_rr`,`req_${side}`))
for(const side of ['north','east','local'])wire(`${side}_vc_fanout`,'control',1,i(`${side}_route_decode`,'vc_out'),
  ...['north','east','local'].map(output=>i(`${output}_output_rr`,`vc_${side}`)))

// Output arbitration, crossbar selection, and pop feedback to each physical input.
for(const output of ['north','east','local']){
  wire(`${output}_grant_to_crossbar`,'control',3,i(`${output}_output_rr`,'grant_by_input'),i('crossbar_3x3',`${output}_grant`),i('grant_accept_merge',`${output}_grants`))
  const sinks=output==='local'?[i('local_output_vc_demux','valid_in')]:[bp(`${output}_tx_valid`),i(`${output}_output_credit_bank`,'launch')]
  wire(`${output}_selected_valid`,'control',1,i(`${output}_output_rr`,'valid'),...sinks)
}
wire('north_transmit_flit','data',64,i('crossbar_3x3','north_data_out'),bp('north_tx_flit'))
wire('east_transmit_flit','data',64,i('crossbar_3x3','east_data_out'),bp('east_tx_flit'))
wire('local_crossbar_data','data',64,i('crossbar_3x3','local_data_out'),i('local_output_vc_demux','data_in'))
for(const side of ['north','east','local'])wire(`${side}_grant_accept`,'control',1,i('grant_accept_merge',`${side}_accept`),i(`${side}_input_vc_rr`,'selected_ready'))

// North/East output credits are independently tracked by VC; Local readiness is ready/valid.
for(const side of ['north','east']){
  wire(`${side}_egress_credit_return`,'control',2,bp(`${side}_egress_credit_return_by_vc`),i(`${side}_output_credit_bank`,'credit_return_by_vc'))
  wire(`${side}_egress_credit_available`,'control',2,i(`${side}_output_credit_bank`,'available_by_vc'),i(`${side}_output_rr`,'available_by_vc'))
  wire(`${side}_egress_launch_vc`,'control',1,i(`${side}_output_rr`,'selected_vc'),i(`${side}_output_credit_bank`,'launch_vc'))
}
wire('local_output_selected_vc','control',1,i('local_output_rr','selected_vc'),i('local_output_vc_demux','vc_in'))
wire('local_ready_by_vc','control',2,i('local_ready_pack','ready_by_vc'),i('local_output_rr','available_by_vc'))
for(let vc=0;vc<2;vc++)wire(`local_out_vc${vc}_ready`,'control',1,bp(`local_out_vc${vc}_ready`),i('local_ready_pack',`vc${vc}_ready`))
for(let vc=0;vc<2;vc++){
  wire(`local_out_vc${vc}_data`,'data',64,i('local_output_vc_demux',`vc${vc}_data`),bp(`local_out_vc${vc}_data`))
  wire(`local_out_vc${vc}_valid`,'control',1,i('local_output_vc_demux',`vc${vc}_valid`),bp(`local_out_vc${vc}_valid`))
}
for(const side of ['north','east']){
  const s=side==='north'?'n':'e'
  wire(`${s}_ingress_credit_return_by_vc`,'control',2,i(`${s}_ingress_credit_return`,'credit_by_vc'),bp(`${side}_ingress_credit_return_by_vc`))
}

// Shared router clock/reset distribution, including all synchronous resources.
const clockSinks=[]
for(const side of ['north','east']){
  const s=side==='north'?'n':'e'
  for(let vc=0;vc<2;vc++)clockSinks.push(i(`${s}_vc${vc}_fifo`,'clk'))
  clockSinks.push(i(`${s}_ingress_credit_return`,'clk'))
}
for(const side of ['north','east','local'])clockSinks.push(i(`${side}_input_vc_rr`,'clk'))
for(const output of ['north','east','local'])clockSinks.push(i(`${output}_output_rr`,'clk'))
clockSinks.push(i('north_output_credit_bank','clk'),i('east_output_credit_bank','clk'))
wire('router_clk_fanout','clock',1,bp('router_clk'),...clockSinks)
wire('common_reset_n','reset',1,bp('common_reset_n'),i('router_reset_qualifier','common_reset_n'))
wire('router_reset_n','reset',1,bp('router_reset_n'),i('router_reset_qualifier','router_reset_n'))
wire('active_router_reset_n','reset',1,i('router_reset_qualifier','active_reset_n'),
  ...instances.filter(x=>!['router_reset_qualifier'].includes(x.id)).flatMap(x=>x.ports.filter(p=>p.id==='reset_n').map(p=>i(x.id,p.id))))
const busySinks=[]
for(const side of ['north','east']){
  const s=side==='north'?'n':'e'
  busySinks.push(i(`${s}_ingress_credit_return`,'reset_busy'))
}
for(const side of ['north','east','local'])busySinks.push(i(`${side}_input_vc_rr`,'reset_busy'))
busySinks.push(i('local_input_vc_rr','vc0_busy'),i('local_input_vc_rr','vc1_busy'))
for(const output of ['north','east','local'])busySinks.push(i(`${output}_output_rr`,'reset_busy'))
busySinks.push(i('north_output_credit_bank','reset_busy'),i('east_output_credit_bank','reset_busy'))
wire('router_reset_busy_fanout','control',1,bp('router_reset_busy'),...busySinks)

const unconnected=[...endpoints.keys()].filter(k=>!used.has(k))
assert.deepEqual(unconnected,[],'all NOC3 parent and child endpoints must be connected exactly once')
const module={id:'NOC3',name:'3-port, 2-VC NoC router',ports:parent.ports,instances,nets,groups:[]}
const circuit={schema_version:'0.1',revision:'mcs1-noc3-proposal-0.1',source:'Synthetic MCS1 NOC3 map; contract-v0.2.md',assumptions:[],top_module_id:'NOC3',modules:[...libraries.map(({audit,...m})=>m),module]}
validate('circuit',circuit)
const result={schema_version:'proposal-0.1',status:'NOC3_STRUCTURAL_MAP_DRAFT',source_revision:'f898baba2794fb5aff498bb7ef9ce8213b02aae7',contract:'contract-v0.2.md',scope_note:'Structural draft only. Arbitration, route decode, credit-counter and crossbar components are behaviorally abstracted; protocol equivalence has not been independently reviewed.',module,audit:{instances:instances.length,nets:nets.length,endpoints_checked:used.size,unconnected_endpoints:unconnected,async_fifo_instances:0,sync_fifo_instances:4,circuit_schema:'PASS'}}
fs.writeFileSync(path.join(here,'noc3-internal-map.json'),`${JSON.stringify(result,null,2)}\n`)
process.stdout.write(`${JSON.stringify(result.audit)}\n`)
