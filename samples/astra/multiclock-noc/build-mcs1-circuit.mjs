#!/usr/bin/env node
// Assemble separately audited MCS1 parent/child maps into one hierarchical Circuit IR.
// Protocol equivalence and visual quality remain separate review gates.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspect } from '../../../harness/model.js'

const here=path.dirname(fileURLToPath(import.meta.url))
const read=(name)=>JSON.parse(fs.readFileSync(path.join(here,name),'utf8'))
const boundary=read('hierarchy-boundary-map.json')
const fifo=read('fifo-module-maps.json')
const host=read('hostbridge-internal-map.json')
const reset=read('reset-controller-map.json')
const noc=read('noc3-internal-map.json')
const topDef=boundary.modules.find((m)=>m.id==='MCS1')
const top={...topDef,instances:topDef.instances.map(({module_ref,...x})=>({...x,label:x.label??x.id,...(module_ref?{module_ref}:{})})),nets:boundary.top_connections.map(({width_bits,...n})=>({...n,payload_width_bits:width_bits,physical_width_bits:width_bits})),groups:[]}
const modules=[
  top,
  host.module,
  noc.module,
  ...reset.modules.map(({audit,...m})=>m),
  ...fifo.modules.map(({audit,...m})=>m),
]
const circuit={
  schema_version:'0.1',
  revision:'mcs1-hierarchical-proposal-0.1',
  source:'Synthetic MCS1 proposal assembled from audited parent and child maps; see contract-v0.2.md',
  assumptions:[
    'HostBridge adapters, NOC3 arbitration/route/credit/crossbar and reset logic are functional abstractions, not RTL.',
    'The Circuit IR structure is not independent protocol approval or implementation signoff.',
    'Physical dimensions, area, timing closure and metastability behavior are unspecified.',
  ],
  top_module_id:'MCS1',modules,
}
// inspect() validates schema, hierarchy references, module-port equivalence,
// and exactly-one endpoint use for every module in the reachable hierarchy.
const placement={schema_version:'0.1',id:'mcs1-structural-only',circuit_revision:circuit.revision,auto:true,centers:{},via:{}}
const projected=inspect(circuit,placement)
const output=path.join(here,'circuit.json')
fs.writeFileSync(output,`${JSON.stringify(circuit,null,2)}\n`)
process.stdout.write(JSON.stringify({
  output:path.relative(process.cwd(),output),modules:circuit.modules.length,
  top_instances:top.instances.length,parent_nets:top.nets.length,
  nested_modules:projected.instances.filter((x)=>x.type==='module').length,
  structure:'PASS',protocol_review:'PENDING',visual_review:'PENDING',
})+'\n')
