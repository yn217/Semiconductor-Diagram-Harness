import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const root='samples/astra/noc5-7db6dc7/artifacts/top'
const circuitBytes=fs.readFileSync(`${root}/circuit.json`)
const opsBytes=fs.readFileSync(`${root}/operations.json`)
const layoutBytes=fs.readFileSync(`${root}/layout.json`)
const circuit=JSON.parse(circuitBytes), operations=JSON.parse(opsBytes), layout=JSON.parse(layoutBytes)
const top=circuit.modules.find(m=>m.id===circuit.top_module_id)
const netMap=new Map(top.nets.map(n=>[n.id,n]))
const routeIds=new Set(layout.routes.map(r=>r.net_id))
const opRows=Object.entries(operations).map(([name,steps])=>{
 const refs=steps.flatMap(s=>String(s[0]).split(' ').filter(Boolean))
 const unique=[...new Set(refs)]
 const resolved=unique.map(id=>{
  const net=netMap.get(id)
  if(!net)throw new Error(`${name}: unresolved top-level Net ${id}`)
  return {net_id:id,kind:net.kind,width_bits:net.physical_width_bits,source:`${net.source.instance_id??'@'}.${net.source.port_id}`,sinks:net.sinks.map(x=>`${x.instance_id??'@'}.${x.port_id}`),visible_in_base:routeIds.has(id)}
 })
 return {operation:name,step_count:steps.length,net_ref_occurrences:refs.length,unique_net_count:unique.length,control_net_count:resolved.filter(n=>n.kind==='control').length,visible_ref_count:resolved.filter(n=>n.visible_in_base).length,net_map:resolved}
})
const controls=top.nets.filter(n=>n.kind==='control')
const credit=controls.filter(n=>/credit|cred|vfree|valloc|cr(ok)?/i.test(n.id))
const output={source:{path:`${root}/circuit.json`,sha256:crypto.createHash('sha256').update(circuitBytes).digest('hex'),revision:circuit.revision,module:top.id,instances:top.instances.length,nets:top.nets.length,data_nets:top.nets.filter(n=>n.kind==='data').length,control_nets:controls.length},operations_sha256:crypto.createHash('sha256').update(opsBytes).digest('hex'),layout_sha256:crypto.createHash('sha256').update(layoutBytes).digest('hex'),rendered_route_net_count:routeIds.size,operations:opRows,credit_related_control_nets:credit.map(n=>({net_id:n.id,source:`${n.source.instance_id??'@'}.${n.source.port_id}`,sinks:n.sinks.map(x=>`${x.instance_id??'@'}.${x.port_id}`)})),credit_control_refs_in_operations:opRows.flatMap(o=>o.net_map.filter(n=>n.kind==='control').map(n=>({operation:o.operation,net_id:n.net_id}))),credit_return_scenario_present:Object.keys(operations).some(n=>/credit.*(return|resume)|return.*credit/i.test(n))}
const out='samples/astra/noc5-7db6dc7/artifacts/operation-view-audit'
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(`${out}/coverage.json`,JSON.stringify(output,null,2)+'\n')
console.log(JSON.stringify({out,source:output.source,rendered_route_net_count:routeIds.size,operations:opRows.map(({operation,step_count,net_ref_occurrences,unique_net_count,control_net_count,visible_ref_count})=>({operation,step_count,net_ref_occurrences,unique_net_count,control_net_count,visible_ref_count})),credit_related_control_net_count:credit.length,credit_control_refs_in_operations:output.credit_control_refs_in_operations.length,credit_return_scenario_present:output.credit_return_scenario_present},null,2))
