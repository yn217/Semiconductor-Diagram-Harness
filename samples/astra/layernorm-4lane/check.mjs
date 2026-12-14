import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { layerNorm } from './reference.mjs'

const dir = path.dirname(fileURLToPath(import.meta.url))
const c = JSON.parse(fs.readFileSync(path.join(dir, 'circuit.json'), 'utf8'))
const operations = JSON.parse(fs.readFileSync(path.join(dir, 'operations.json'), 'utf8'))
const [top] = c.modules.filter((m) => m.id === c.top_module_id)
const ids = new Set(top.instances.map((x) => x.id)), netIds = new Set(top.nets.map((x) => x.id))
assert.equal(ids.size, top.instances.length, 'instance IDs unique')
assert.equal(netIds.size, top.nets.length, 'Net IDs unique')
assert.equal(top.instances.length, 59)
assert.equal(top.ports.length, 25)
const ports = new Map()
for (const x of top.instances) for (const p of x.ports) ports.set(`${x.id}.${p.id}`, { ...p, owner: x.id })
for (const p of top.ports) ports.set(`@.${p.id}`, { ...p, owner: null })
const driven = new Set(), loaded = new Set()
const key = (e) => `${e.instance_id ?? '@'}.${e.port_id}`
for (const n of top.nets) {
  assert.ok(n.sinks.length, `${n.id} has sink`)
  assert.ok(n.payload_width_bits <= n.physical_width_bits, `${n.id} width bounds`)
  const srcKey = key(n.source), src = ports.get(srcKey)
  assert.ok(src, `${n.id} source exists`); assert.ok(!driven.has(srcKey), `${srcKey} one driver`); driven.add(srcKey)
  assert.equal(src.direction, src.owner ? 'out' : 'in', `${n.id} source direction`)
  assert.equal(src.width_bits, n.physical_width_bits, `${n.id} source width`); assert.equal(src.kind, n.kind)
  for (const e of n.sinks) {
    const dstKey = key(e), dst = ports.get(dstKey)
    assert.ok(dst, `${n.id} sink exists`); assert.ok(!loaded.has(dstKey), `${dstKey} one load`); loaded.add(dstKey)
    assert.equal(dst.direction, dst.owner ? 'in' : 'out', `${n.id} sink direction`)
    assert.equal(dst.width_bits, n.physical_width_bits, `${n.id} sink width`); assert.equal(dst.kind, n.kind)
  }
}
for (const [k,p] of ports) assert.ok((p.direction === (p.owner ? 'out' : 'in') ? driven : loaded).has(k), `${k} connected`)
const has = (id, source, sinks, width, kind='data') => {
  const n = top.nets.find((x) => x.id === id); assert.ok(n, `Net ${id}`)
  assert.equal(key(n.source), source); assert.equal(n.physical_width_bits, width); assert.equal(n.kind, kind)
  assert.deepEqual(n.sinks.map(key).sort(), [...sinks].sort())
}
assert.equal(top.instances.filter((x) => x.type === 'memory').length, 4)
assert.equal(top.instances.filter((x) => x.id.startsWith('vcenter')).length, 4)
assert.equal(top.instances.filter((x) => x.id.startsWith('vsquare')).length, 4)
assert.equal(top.instances.filter((x) => x.id.startsWith('affine_mac')).length, 4)
assert.equal(top.instances.filter((x) => x.id === 'invsqrt').length, 1)
for (let i=0;i<4;i++) {
  has(`x${i}_fanout`, `@.x${i}`, [`xbuf${i}.d`,`mean_pair${i<2?0:1}.${i%2?'b':'a'}`],16)
  has(`xbuf${i}_read`, `xbuf${i}.q`, [`vcenter${i}.a`,`ncenter${i}.a`],16)
  has(`invstd_q`, 'invstd_ff.q', Array.from({length:4},(_,j)=>`scale_mul${j}.invstd`),16)
}
for (const [op,steps] of Object.entries(operations)) for (const [i,[refs,description]] of steps.entries()) {
  assert.ok(description.length > 0, `${op}[${i}] description`)
  for (const ref of refs.split(' ')) assert.ok(netIds.has(ref), `${op}[${i}] has ${ref}`)
}
assert.equal(top.groups.flatMap((g)=>g.member_ids).length, ids.size, 'group membership covers each resource')
const vectors = JSON.parse(fs.readFileSync(path.join(dir,'golden-vectors.json'),'utf8'))
for (const v of vectors.cases) assert.deepEqual(v.expected, layerNorm(v.x,v.gamma,v.beta), `${v.id} reference result`)
assert.equal(vectors.cases.length,4)
console.log(JSON.stringify({status:'PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY',instances:ids.size,nets:netIds.size,ports:ports.size,groups:top.groups.length,operations:Object.keys(operations),vectors:vectors.cases.map(v=>v.id),limits:['reference vectors do not validate RTL or inverse-square-root approximation','abstract phase controller is not RTL verified','this does not validate the rendered diagram']},null,2))
