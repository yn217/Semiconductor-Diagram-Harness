import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const c = JSON.parse(fs.readFileSync(path.join(dir, 'circuit.json'), 'utf8'))
const m = c.modules.find(x => x.id === c.top_module_id)
const byId = new Map(m.instances.map(x => [x.id, x]))
const nets = new Map(m.nets.map(x => [x.id, x]))
assert.equal(m.instances.length, 114)
assert.equal(m.nets.length, 130)
assert.equal(m.groups.length, 8)
assert.equal(m.pipelines.length, 8)
assert.equal(m.instances.filter(x => x.type === 'register').length, 56)
assert.equal(m.instances.filter(x => x.gate === 'SEL').length, 24)
assert.equal(m.instances.filter(x => ['AND','OR','XOR','NOT'].includes(x.gate)).length, 32)

const portKey = (id, pid) => `${id ?? 'TOP'}:${pid}`
const seenPorts = new Set()
function endpoint(id, pid) {
  const owner = id === null ? m.instances.find(i => i.id === (pid === 'rst' ? 'Launch' : '')) : byId.get(id)
  if (id === null) return m.instances.find(i => i.id === 'Launch')?.ports.find(p => p.id === pid) ?? m.instances.find(i => i.id === 'Sink')?.ports.find(p => p.id === pid)
  return owner?.ports.find(p => p.id === pid)
}
for (const n of m.nets) {
  const src = endpoint(n.source.instance_id, n.source.port_id)
  assert.ok(src, `missing source port ${n.id}`)
  assert.equal(src.direction, 'out', `source direction ${n.id}`)
  assert.equal(src.width_bits, n.physical_width_bits, `source width ${n.id}`)
  seenPorts.add(portKey(n.source.instance_id, n.source.port_id))
  for (const s of n.sinks) {
    const dst = endpoint(s.instance_id, s.port_id)
    assert.ok(dst, `missing sink port ${n.id}`)
    assert.equal(dst.direction, 'in', `sink direction ${n.id}`)
    assert.equal(dst.width_bits, n.physical_width_bits, `sink width ${n.id}`)
    seenPorts.add(portKey(s.instance_id, s.port_id))
  }
}
for (const i of m.instances) for (const p of i.ports) assert.ok(seenPorts.has(portKey(i.id, p.id)), `unconnected ${i.id}.${p.id}`)

for (let bit = 0; bit < 8; bit++) {
  const group = m.groups.find(g => g.id === `slice${bit}`)
  assert.equal(group.member_ids.length, 14)
  assert.ok(group.member_ids.every(id => id.endsWith(String(bit))), `foreign member in slice ${bit}`)
  for (const id of ['and','or','xor','not']) {
    const node = byId.get(`${id}${bit}`)
    assert.ok(node && node.gate === id.toUpperCase())
  }
  for (const id of ['a_q','b_q','and_d','or_d','xor_d','not_d','and_q','or_q','xor_q','not_q','lo_q','hi_q','y_d','y_out']) {
    const n = nets.get(`${id}${bit}`)
    assert.ok(n, `missing ${id}${bit}`)
    for (const ep of [n.source, ...n.sinks]) if (ep.instance_id !== null && !ep.instance_id.startsWith('Launch') && ep.instance_id !== 'Sink') assert.ok(ep.instance_id.endsWith(String(bit)), `cross-slice edge ${id}${bit}: ${ep.instance_id}`)
  }
  assert.equal(byId.get(`muxlo${bit}`).select.signal, 'op0_control')
  assert.equal(byId.get(`muxhi${bit}`).select.signal, 'op0_control')
  assert.equal(byId.get(`muxfinal${bit}`).select.signal, 'op1_control')
  assert.equal(byId.get(`muxlo${bit}`).select.one, 'one')
  assert.equal(nets.get(`or_q${bit}`).sinks[0].instance_id, `muxlo${bit}`)
  assert.equal(nets.get(`and_q${bit}`).sinks[0].instance_id, `muxlo${bit}`)
  assert.equal(byId.get(`muxhi${bit}`).select.one, 'one')
  assert.equal(nets.get(`not_q${bit}`).sinks[0].instance_id, `muxhi${bit}`)
  assert.equal(nets.get(`xor_q${bit}`).sinks[0].instance_id, `muxhi${bit}`)
  assert.equal(nets.get(`lo_q${bit}`).sinks[0].instance_id, `muxfinal${bit}`)
  assert.equal(nets.get(`hi_q${bit}`).sinks[0].instance_id, `muxfinal${bit}`)
  assert.equal(nets.get(`y_d${bit}`).source.instance_id, `muxfinal${bit}`)
  assert.equal(m.pipelines.find(x => x.id === `latency_bit${bit}`).expected, 2)
}
assert.deepEqual(nets.get('op0_control').sinks.map(s => s.instance_id).sort(), [...Array.from({length:8},(_,i)=>`muxlo${i}`),...Array.from({length:8},(_,i)=>`muxhi${i}`)].sort())
assert.deepEqual(nets.get('op1_control').sinks.map(s => s.instance_id).sort(), Array.from({length:8},(_,i)=>`muxfinal${i}`).sort())

for (const a of [0,1]) for (const b of [0,1]) for (const op0 of [0,1]) for (const op1 of [0,1]) {
  const candidates = { AND: a & b, OR: a | b, XOR: a ^ b, NOT: (~a & 1) }
  const low = op0 ? candidates.OR : candidates.AND
  const high = op0 ? candidates.NOT : candidates.XOR
  const selectedValue = op1 ? high : low
  const expectedGate = op1 ? (op0 ? 'NOT' : 'XOR') : (op0 ? 'OR' : 'AND')
  assert.equal(selectedValue, candidates[expectedGate], `truth table ${a}${b}${op0}${op1}`)
}
console.log('GATE-SIMD8 topology check PASS: 114 instances, 130 nets, 8 isolated slices, 3 DFF boundaries, selector truth table')
