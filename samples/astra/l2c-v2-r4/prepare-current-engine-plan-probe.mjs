import fs from 'node:fs'
import crypto from 'node:crypto'
import { visible } from '../../../harness/model.js'
const root='samples/astra/l2c-v2-r4'
const sourceBytes=fs.readFileSync(`${root}/circuit.json`)
const original=JSON.parse(sourceBytes)
const plan=JSON.parse(fs.readFileSync(`${root}/layout-plan-c1.json`,'utf8'))
const circuit=JSON.parse(JSON.stringify(original))
const details=[]
for(const module of circuit.modules)for(const item of module.instances)if(item.detail){details.push({module_id:module.id,instance_id:item.id,detail:item.detail});delete item.detail}
const top=circuit.modules.find(m=>m.id===circuit.top_module_id)
const group=top.groups.find(g=>g.id==='g_lower')
if(!group)throw new Error('Missing g_lower')
group.display=false
const centers=Object.fromEntries(Object.entries(plan.blocks).map(([id,b])=>{
 let y=b.y
 if(['reply','rp_reply','rs0','rsv0','rs1','rsv1','boundary_rsp0','boundary_rsp1'].includes(id))y+=700
 let x=b.x
 if(id==='fdemux')x=700
 return [id,[x,y]]
}))
const active=new Set(top.nets.filter(visible).flatMap(n=>[n.source,...n.sinks].map(e=>`${e.instance_id}.${e.port_id}`)))
const buckets=new Map()
for(const [key,pin] of Object.entries(plan.ports))if(active.has(key)){
 const slot=`${key.slice(0,key.lastIndexOf('.'))}.${pin.side}`
 const list=buckets.get(slot)??[];list.push({key,order:pin.order??0,side:pin.side});buckets.set(slot,list)
}
const pins={}
for(const list of buckets.values()){
 list.sort((a,b)=>a.order-b.order)
 list.forEach((item,i)=>pins[item.key]={side:item.side,offset:list.length===1?0:(i-(list.length-1)/2)*24})
}
const topologyKey=c=>JSON.stringify(c.modules.map(m=>({id:m.id,instances:m.instances.map(i=>({id:i.id,type:i.type,gate:i.gate,module_ref:i.module_ref,ports:i.ports})),nets:m.nets,ports:m.ports,groups:m.groups.map(g=>({id:g.id,parent_module_id:g.parent_module_id,label:g.label,member_ids:g.member_ids,reason:g.reason}))})))
const sourceTopology=crypto.createHash('sha256').update(topologyKey(original)).digest('hex')
const viewTopology=crypto.createHash('sha256').update(topologyKey(circuit)).digest('hex')
if(sourceTopology!==viewTopology)throw new Error('View transform changed topology')
const out=`${root}/artifacts/plan-engine-c1/repro-input`
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(`${out}/circuit.json`,JSON.stringify(circuit,null,2)+'\n')
fs.writeFileSync(`${out}/assumptions.json`,fs.readFileSync(`${root}/assumptions.json`))
const placement={schema_version:'0.1',id:'l2_r4_c1_view_adapter_probe',auto:true,circuit_revision:circuit.revision,centers,pins,via:{},bend_reasons:{}}
fs.writeFileSync(`${out}/placement.json`,JSON.stringify(placement,null,2)+'\n')
fs.writeFileSync(`${out}/metadata-sidecar.json`,JSON.stringify({canonical_source_sha256:crypto.createHash('sha256').update(sourceBytes).digest('hex'),canonical_topology_sha256:sourceTopology,derived_view_topology_sha256:viewTopology,display_only_transform:{removed_instance_details:details.length,hidden_group_frame:'g_lower; group membership retained'},details},null,2)+'\n')
fs.writeFileSync(`${out}/view-note.json`,JSON.stringify({diagram_plan:'layout-plan-c1.json',candidate:'concept-led vertical Bank array; north fill ingress, south response egress',revisions:['short display labels only; full details retained in sidecar','g_lower logical membership retained but its rectangular group frame is hidden','response egress shifted south by 700 px to keep its frame outside the memory-side span','fill demux shifted west to test Bank-index routing around the Bank column','port sides/orders mapped from C1; current Engine performs orthogonal auto routing'],pins:Object.keys(pins).length,centers:Object.keys(centers).length},null,2)+'\n')
console.log(JSON.stringify({input:out,instances:top.instances.length,boundaries:Object.keys(centers).length-top.instances.length,visible_pins:Object.keys(pins).length,details_preserved:details.length,topology_unchanged:sourceTopology===viewTopology,topology_sha256:sourceTopology},null,2))
