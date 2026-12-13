import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { decodeAddress, extendId, stripId, routeW } from './reference.mjs'
const dir=path.dirname(fileURLToPath(import.meta.url)),c=JSON.parse(fs.readFileSync(path.join(dir,'circuit.json'),'utf8')),ops=JSON.parse(fs.readFileSync(path.join(dir,'operations.json'),'utf8')),gold=JSON.parse(fs.readFileSync(path.join(dir,'golden-vectors.json'),'utf8'))
const [top]=c.modules.filter(m=>m.id===c.top_module_id), inst=new Map(top.instances.map(x=>[x.id,x])), net=new Map(top.nets.map(x=>[x.id,x])), pins=new Map()
for(const x of top.instances)for(const p of x.ports)pins.set(`${x.id}.${p.id}`,{...p,owner:x.id})
for(const p of top.ports)pins.set(`@.${p.id}`,{...p,owner:null})
assert.equal(top.instances.length,78);assert.equal(top.nets.length,181);assert.equal(top.ports.length,40)
assert.equal(inst.size,top.instances.length);assert.equal(net.size,top.nets.length)
const srcs=new Set(),sinks=new Set(),key=e=>`${e.instance_id??'@'}.${e.port_id}`
for(const n of top.nets){assert.ok(n.sinks.length,`${n.id} has sinks`);assert.ok(n.payload_width_bits<=n.physical_width_bits,`${n.id} payload width`);const s=key(n.source),sp=pins.get(s);assert.ok(sp,`${n.id} source exists`);assert.ok(!srcs.has(s),`${s} one source`);srcs.add(s);assert.equal(sp.owner?sp.direction:'in',sp.direction);assert.equal(sp.direction,sp.owner?'out':'in');assert.equal(sp.width_bits,n.physical_width_bits);assert.equal(sp.kind,n.kind);for(const e of n.sinks){const k=key(e),p=pins.get(k);assert.ok(p,`${n.id} sink exists`);assert.ok(!sinks.has(k),`${k} one sink`);sinks.add(k);assert.equal(p.direction,p.owner?'in':'out');assert.equal(p.width_bits,n.physical_width_bits);assert.equal(p.kind,n.kind)}}
for(const [k,p]of pins){const source=p.direction===(p.owner?'out':'in');assert.ok((source?srcs:sinks).has(k),`${k} connected`)}
const groups=top.groups.flatMap(g=>g.member_ids);assert.equal(groups.length,inst.size);assert.equal(new Set(groups).size,groups.length);for(const id of groups)assert.ok(inst.has(id),`group member ${id}`)
for(let m=0;m<4;m++)for(let s=0;s<4;s++){assert.ok(net.has(`m${m}_aw_to_s${s}`));assert.ok(net.has(`m${m}_ar_to_s${s}`));assert.ok(net.has(`m${m}_w_to_s${s}`));assert.ok(net.has(`m${m}_aw_to_error`));assert.ok(net.has(`m${m}_ar_to_error`));assert.ok(net.has(`m${m}_w_to_error`))}
for(const s of [0,1]){assert.equal(pins.get(`@.s${s}_w`).width_bits,145);assert.equal(pins.get(`@.s${s}_r`).width_bits,137)}
for(const s of [2,3]){assert.equal(pins.get(`@.s${s}_w`).width_bits,73);assert.equal(pins.get(`@.s${s}_r`).width_bits,73)}
const errorB=net.get('error_b_to_m2');assert.ok(errorB&&key(errorB.source)==='error_b_demux.m2'&&key(errorB.sinks[0])==='m2_b_arb.i_4')
for(const [name,steps]of Object.entries(ops))for(const [i,[refs,desc]]of steps.entries()){assert.ok(desc);for(const id of refs.split(' '))assert.ok(net.has(id),`${name}[${i}] unknown Net ${id}`)}
for(const x of gold.cases.decode){const n=Number(BigInt(x.address));assert.deepEqual(decodeAddress(n),{target:x.target,error:x.error})}
for(const v of gold.cases.ids){assert.equal(extendId(v.input.manager,v.input.id),v.extended);assert.deepEqual(stripId(v.extended),v.returned)}
assert.deepEqual(routeW(gold.cases.w_order.accepted_aw,gold.cases.w_order.wlast),gold.cases.w_order.expected_targets)
assert.deepEqual(gold.cases.w_order.expected_targets,[2,2,0])
console.log(JSON.stringify({status:'PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY',instances:inst.size,nets:net.size,ports:pins.size,groups:top.groups.length,operation_views:Object.keys(ops),limits:['payload-only IR omits explicit VALID/READY connectivity','not RTL or AXI assertion proof','64-bit width conversion edge cases are unspecified','no rendered-image quality claim']},null,2))
