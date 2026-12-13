#!/usr/bin/env node
// Structural proposal map for reset request aggregation and per-domain reset release.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validate } from '../../../harness/model.js'

const here=path.dirname(fileURLToPath(import.meta.url))
const parentMap=JSON.parse(fs.readFileSync(path.join(here,'hierarchy-boundary-map.json'),'utf8'))
const parent=parentMap.modules.find((m)=>m.id==='ResetController')
const pin=(id,width,kind='data')=>({id,direction:'in',width_bits:width,kind})
const pout=(id,width,kind='data')=>({id,direction:'out',width_bits:width,kind})
const ep=(instance_id,port_id)=>({instance_id,port_id})
const boundary=(port_id)=>ep(null,port_id)
function makeModule(id,name,ports,instances,connections){
  const endpoints=new Map(ports.map((p)=>[`@.${p.id}`,{...p,direction:p.direction==='in'?'out':'in'}]))
  for(const i of instances) for(const p of i.ports){const k=`${i.id}.${p.id}`;assert(!endpoints.has(k),`${id}: duplicate ${k}`);endpoints.set(k,p)}
  const used=new Set()
  const nets=connections.map(({id:netId,kind,width,source,sinks})=>{
    assert(sinks.length,`${netId}: no sinks`)
    for(const [index,end] of [source,...sinks].entries()){
      const k=`${end.instance_id??'@'}.${end.port_id}`,p=endpoints.get(k)
      assert(p,`${netId}: missing ${k}`);assert.equal(p.kind,kind,`${netId}: kind ${k}`)
      assert.equal(p.width_bits,width,`${netId}: width ${k}`)
      assert.equal(p.direction,index===0?'out':'in',`${netId}: direction ${k}`)
      assert(!used.has(k),`${netId}: duplicate endpoint ${k}`);used.add(k)
    }
    return {id:netId,source,sinks,kind,payload_width_bits:width,physical_width_bits:width}
  })
  const unconnected=[...endpoints.keys()].filter((k)=>!used.has(k))
  assert.deepEqual(unconnected,[],`${id}: unconnected endpoints`)
  return {id,name,ports,instances,nets,groups:[],audit:{ports:ports.length,instances:instances.length,nets:nets.length,endpoints:used.size,unconnected}}
}
const syncPorts=[pin('clk',1,'clock'),pin('common_reset_n',1,'reset'),pout('reset_n',1,'reset'),pout('reset_busy',1,'control')]
const syncModule=makeModule('reset_release_sync2','Two-stage reset release synchronizer',syncPorts,[
  {id:'release_value',type:'control',label:'Release token from common reset',ports:[pin('common_reset_n',1,'reset'),pout('release',1,'control')]},
  {id:'stage0',type:'register',label:'Release synchronizer stage 0',ports:[pin('d',1,'control'),pin('clk',1,'clock'),pin('reset_n',1,'reset'),pout('q',1,'control')]},
  {id:'stage1',type:'register',label:'Release synchronizer stage 1',ports:[pin('d',1,'control'),pin('clk',1,'clock'),pin('reset_n',1,'reset'),pout('q',1,'control')]},
  {id:'busy_decode',type:'control',label:'Reset release / busy decode',ports:[pin('common_reset_n',1,'reset'),pin('release_done',1,'control'),pout('reset_n',1,'reset'),pout('reset_busy',1,'control')]},
],[
  {id:'clk_fanout',kind:'clock',width:1,source:boundary('clk'),sinks:[ep('stage0','clk'),ep('stage1','clk')]},
  {id:'async_assert',kind:'reset',width:1,source:boundary('common_reset_n'),sinks:[ep('stage0','reset_n'),ep('stage1','reset_n'),ep('busy_decode','common_reset_n'),ep('release_value','common_reset_n')]},
  {id:'release_stage0',kind:'control',width:1,source:ep('release_value','release'),sinks:[ep('stage0','d')]},
  {id:'release_stage1',kind:'control',width:1,source:ep('stage0','q'),sinks:[ep('stage1','d')]},
  {id:'release_done',kind:'control',width:1,source:ep('stage1','q'),sinks:[ep('busy_decode','release_done')]},
  {id:'domain_reset_n',kind:'reset',width:1,source:ep('busy_decode','reset_n'),sinks:[boundary('reset_n')]},
  {id:'domain_reset_busy',kind:'control',width:1,source:ep('busy_decode','reset_busy'),sinks:[boundary('reset_busy')]},
])
const topPorts=parent.ports
const controller=makeModule('ResetController','Reset request merge and dual-domain release',[...topPorts],[
  {id:'request_merge',type:'control',label:'Host/router reset request merge',ports:[pin('host_reset_req',1,'reset'),pin('router_reset_req',1,'reset'),pout('common_reset_n',1,'reset')]},
  {id:'host_release',type:'module',module_ref:'reset_release_sync2',label:'Host reset release synchronizer',ports:syncPorts.map((p)=>({...p}))},
  {id:'router_release',type:'module',module_ref:'reset_release_sync2',label:'Router reset release synchronizer',ports:syncPorts.map((p)=>({...p}))},
],[
  {id:'host_request',kind:'reset',width:1,source:boundary('host_reset_req'),sinks:[ep('request_merge','host_reset_req')]},
  {id:'router_request',kind:'reset',width:1,source:boundary('router_reset_req'),sinks:[ep('request_merge','router_reset_req')]},
  {id:'common_reset_n',kind:'reset',width:1,source:ep('request_merge','common_reset_n'),sinks:[boundary('common_reset_n'),ep('host_release','common_reset_n'),ep('router_release','common_reset_n')]},
  {id:'host_clk',kind:'clock',width:1,source:boundary('host_clk'),sinks:[ep('host_release','clk')]},
  {id:'router_clk',kind:'clock',width:1,source:boundary('router_clk'),sinks:[ep('router_release','clk')]},
  {id:'host_reset_n',kind:'reset',width:1,source:ep('host_release','reset_n'),sinks:[boundary('host_reset_n')]},
  {id:'router_reset_n',kind:'reset',width:1,source:ep('router_release','reset_n'),sinks:[boundary('router_reset_n')]},
  {id:'host_reset_busy',kind:'control',width:1,source:ep('host_release','reset_busy'),sinks:[boundary('host_reset_busy')]},
  {id:'router_reset_busy',kind:'control',width:1,source:ep('router_release','reset_busy'),sinks:[boundary('router_reset_busy')]},
])
const circuit={schema_version:'0.1',revision:'mcs1-reset-controller-proposal-0.1',source:'Synthetic MCS1 reset map; contract-v0.2.md',assumptions:[],top_module_id:'ResetController',modules:[syncModule,controller].map(({audit,...m})=>m)}
validate('circuit',circuit)
const result={schema_version:'proposal-0.1',status:'RESET_CONTROLLER_MAP_AUDITED_SUBSYSTEM_ELABORATION_PENDING',source_revision:'f898baba2794fb5aff498bb7ef9ce8213b02aae7',contract:'contract-v0.2.md',scope_note:'Structural proposal only: one shared active-low reset request and two per-domain release synchronizers. Reset protocol behavior has not received independent review.',modules:[syncModule,controller],audit:{module_definitions:2,controller_instances:3,synchronizer_instances:syncModule.instances.length,controller_nets:controller.nets.length,synchronizer_nets:syncModule.nets.length,endpoints_checked:controller.audit.endpoints+syncModule.audit.endpoints,unconnected_endpoints:[],circuit_schema:'PASS'}}
fs.writeFileSync(path.join(here,'reset-controller-map.json'),`${JSON.stringify(result,null,2)}\n`)
process.stdout.write(`${JSON.stringify(result.audit)}\n`)
