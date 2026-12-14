import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const c = JSON.parse(fs.readFileSync(path.join(dir, 'circuit.json'), 'utf8'))
const m = c.modules.find(x => x.id === c.top_module_id)
const byId = new Map(m.instances.map(x => [x.id, x]))
assert.equal(m.instances.length, 67)
assert.equal(m.nets.length, 70)
assert.equal(m.nets.filter(n => n.kind === 'control').length, 3)
const endpointUse = new Set()
const portFor = (id, pid) => id === null ? m.ports.find(p => p.id === pid) : byId.get(id)?.ports.find(p => p.id === pid)
for (const n of m.nets) {
  const sp = portFor(n.source.instance_id, n.source.port_id)
  assert.ok(sp, `missing source ${n.id}`)
  assert.equal(sp.direction, n.source.instance_id === null ? 'in' : 'out', `source direction ${n.id}`)
  assert.equal(sp.width_bits, n.physical_width_bits, `source width ${n.id}`)
  endpointUse.add(`${n.source.instance_id}:${n.source.port_id}`)
  for (const s of n.sinks) {
    const p = portFor(s.instance_id, s.port_id)
    assert.ok(p, `missing sink ${n.id}`)
    assert.equal(p.direction, s.instance_id === null ? 'out' : 'in', `sink direction ${n.id}`)
    assert.equal(p.width_bits, n.physical_width_bits, `sink width ${n.id}`)
    endpointUse.add(`${s.instance_id}:${s.port_id}`)
  }
}
for (const i of m.instances) for (const p of i.ports) assert.ok(endpointUse.has(`${i.id}:${p.id}`), `unconnected ${i.id}.${p.id}`)
for (const p of m.ports) assert.ok(endpointUse.has(`null:${p.id}`), `unconnected module port ${p.id}`)

const netById = new Map(m.nets.map(n => [n.id, n]))
assert.deepEqual(netById.get('weight_broadcast').sinks.map(s => s.instance_id).sort(), Array.from({ length: 8 }, (_, i) => `mul${i}`).sort())
for (let i = 0; i < 8; i++) {
  const fb = netById.get(`acc_feedback${i}`)
  assert.deepEqual(fb.sinks.map(s => `${s.instance_id}.${s.port_id}`).sort(), [`accadd${i}.feedback`, `reduce_l0_${i >> 1}.${i % 2 ? 'b' : 'a'}`].sort())
  assert.equal(netById.get(`acc_next${i}`).source.instance_id, `accadd${i}`)
}
for (let i = 0; i < 4; i++) assert.equal(netById.get(`partial_l0_${i}`).source.instance_id, `reduce_l0_${i}`)
for (let i = 0; i < 2; i++) assert.equal(netById.get(`partial_l1_${i}`).source.instance_id, `reduce_l1_${i}`)
assert.equal(netById.get('reduced_sum').physical_width_bits, 43)
assert.equal(netById.get('quantized').physical_width_bits, 16)
console.log('VMAC8 topology check PASS: 67 instances, 70 nets, endpoints/widths/lane feedback/reduction verified')
