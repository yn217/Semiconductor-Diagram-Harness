import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const circuit = JSON.parse(fs.readFileSync(path.join(dir, 'circuit.json'), 'utf8'))
const modules = new Map(circuit.modules.map((m) => [m.id, m]))
assert.equal(modules.size, circuit.modules.length, 'duplicate module ID')
assert.equal(circuit.top_module_id, 'hbm4pc')

function endpointPort(m, e) {
  const owner = e.instance_id == null ? null : m.instances.find((i) => i.id === e.instance_id)
  const ports = owner ? owner.ports : m.ports
  const port = ports.find((p) => p.id === e.port_id)
  assert.ok(port, `${m.id}: missing ${e.instance_id ?? '@'}.${e.port_id}`)
  return { port, owner }
}

function endpointKey(e) { return `${e.instance_id ?? '@'}.${e.port_id}` }

function checkModule(m) {
  const ids = new Set(m.instances.map((i) => i.id))
  assert.equal(ids.size, m.instances.length, `${m.id}: duplicate instance`)
  const sourceNets = new Map()
  const sinkNets = new Map()
  const netIds = new Set()
  for (const n of m.nets) {
    assert.ok(!netIds.has(n.id), `${m.id}: duplicate Net ${n.id}`)
    netIds.add(n.id)
    assert.ok(n.sinks.length > 0, `${m.id}.${n.id}: no sinks`)
    const { port: sp, owner: so } = endpointPort(m, n.source)
    assert.equal(sp.direction, so ? 'out' : 'in', `${m.id}.${n.id}: source direction`)
    assert.equal(sp.kind, n.kind, `${m.id}.${n.id}: source kind`)
    assert.equal(sp.width_bits, n.physical_width_bits, `${m.id}.${n.id}: source width`)
    assert.equal(n.payload_width_bits, n.physical_width_bits, `${m.id}.${n.id}: unexpected width padding`)
    const sk = endpointKey(n.source)
    assert.ok(!sourceNets.has(sk), `${m.id}: output ${sk} drives multiple Nets`)
    sourceNets.set(sk, n.id)
    for (const e of n.sinks) {
      const { port: dp, owner: do_ } = endpointPort(m, e)
      assert.equal(dp.direction, do_ ? 'in' : 'out', `${m.id}.${n.id}: sink direction at ${endpointKey(e)}`)
      assert.equal(dp.kind, n.kind, `${m.id}.${n.id}: kind at ${endpointKey(e)}`)
      assert.equal(dp.width_bits, n.physical_width_bits, `${m.id}.${n.id}: width at ${endpointKey(e)}`)
      const dk = endpointKey(e)
      assert.ok(!sinkNets.has(dk), `${m.id}: input ${dk} has multiple drivers`)
      sinkNets.set(dk, n.id)
    }
  }
  const ports = [
    ...m.ports.map((p) => ({ ...p, owner: null })),
    ...m.instances.flatMap((i) => i.ports.map((p) => ({ ...p, owner: i }))),
  ]
  for (const p of ports) {
    const ref = `${p.owner?.id ?? '@'}.${p.id}`
    const isSource = p.owner ? p.direction === 'out' : p.direction === 'in'
    assert.ok(isSource ? sourceNets.has(ref) : sinkNets.has(ref), `${m.id}: unconnected ${ref}`)
  }
  for (const i of m.instances.filter((x) => x.type === 'module')) {
    const child = modules.get(i.module_ref)
    assert.ok(child, `${m.id}.${i.id}: missing module_ref ${i.module_ref}`)
    assert.deepEqual(i.ports, child.ports, `${m.id}.${i.id}: module interface drift`)
  }
}

for (const m of circuit.modules) checkModule(m)

const top = modules.get(circuit.top_module_id)
const topInstances = new Map(top.instances.map((i) => [i.id, i]))
const topNet = (id, source, ...sinks) => {
  const n = top.nets.find((x) => x.id === id)
  assert.ok(n, `hbm4pc: missing Net ${id}`)
  assert.deepEqual(n.source, source, `${id}: unexpected source`)
  for (const sink of sinks) assert.ok(n.sinks.some((x) => endpointKey(x) === endpointKey(sink)), `${id}: missing sink ${endpointKey(sink)}`)
  return n
}
assert.ok(topInstances.has('request_tag_key'))
assert.ok(topInstances.has('outstanding_tag_table'))
assert.ok(topInstances.has('request_accept_handshake'))
assert.ok(topInstances.has('client0_response_tag_key') && topInstances.has('client1_response_tag_key'))
assert.ok(topInstances.get('issue_accept').ports.some((p) => p.id === 'tag_available' && p.direction === 'in'))
topNet('request_tag_key_to_table', { instance_id: 'request_tag_key', port_id: 'key' }, { instance_id: 'outstanding_tag_table', port_id: 'lookup_key' }, { instance_id: 'outstanding_tag_table', port_id: 'allocate_key' })
topNet('tag_available_for_issue', { instance_id: 'outstanding_tag_table', port_id: 'can_allocate' }, { instance_id: 'issue_accept', port_id: 'tag_available' })
topNet('request_accept_pulse', { instance_id: 'request_accept_handshake', port_id: 'accepted' }, { instance_id: 'outstanding_tag_table', port_id: 'allocate' })
for (const c of [0, 1]) {
  topNet(`client${c}_response_tag_for_retire`, { instance_id: `client${c}_response_tag_key`, port_id: 'key' }, { instance_id: 'outstanding_tag_table', port_id: `retire${c}_key` })
  topNet(`client${c}_response_valid`, { instance_id: `client${c}_response_q`, port_id: 'valid' }, { instance_id: 'outstanding_tag_table', port_id: `retire${c}_valid` })
  topNet(`client${c}_response_ready`, { instance_id: null, port_id: `client${c}_response_ready` }, { instance_id: 'outstanding_tag_table', port_id: `retire${c}_ready` })
}
const pairs = top.instances.filter((i) => i.module_ref === 'controller_pair')
assert.equal(pairs.length, 2, 'expected two 2-PC controller pairs')
for (const [pairNo, pairInst] of pairs.entries()) {
  const child = modules.get(pairInst.module_ref)
  const pcs = child.instances.filter((i) => i.module_ref === 'pseudo_channel')
  assert.equal(pcs.length, 2, `${pairInst.id}: expected two pseudo-channels`)
  const arb = child.instances.find((i) => i.id === 'cac_arbiter')
  assert.ok(arb, `${pairInst.id}: missing shared CAC arbiter`)
  for (const n of [0, 1]) {
    assert.ok(child.nets.some((x) => x.id === `pc${n}_command`), `${pairInst.id}: PC${n} command to CAC missing`)
    assert.ok(child.nets.some((x) => x.id === `cac_grant${n}`), `${pairInst.id}: PC${n} grant feedback missing`)
    assert.ok(child.nets.some((x) => x.id === `pc${n}_boundary_9`), `${pairInst.id}: PC${n} independent DQ read path missing`)
    assert.ok(child.nets.some((x) => x.id === `pc${n}_boundary_12`), `${pairInst.id}: PC${n} independent DQ write path missing`)
  }
  assert.ok(child.nets.some((x) => x.id === 'cac_output'), `${pairInst.id}: shared CAC output missing`)
  assert.ok(child.nets.some((x) => x.id === 'cac_output_valid'), `${pairInst.id}: CAC valid missing`)
  assert.ok(pairNo >= 0)
}

const pc = modules.get('pseudo_channel')
assert.equal(pc.instances.length, 23, 'unexpected per-PC resource count')
assert.ok(pc.nets.some((n) => n.id === 'mapped_bank' && n.sinks.some((e) => e.instance_id === 'bank_state' && e.port_id === 'lookup_bank')))
assert.ok(pc.nets.some((n) => n.id === 'bank_update_enable' && n.source.instance_id === 'scheduler' && n.sinks.some((e) => e.instance_id === 'bank_state' && e.port_id === 'update')))
assert.ok(pc.nets.some((n) => n.id === 'write_data_line' && n.source.instance_id === 'write_q' && n.sinks.some((e) => e.instance_id === 'write_serializer')))
assert.ok(pc.nets.some((n) => n.id === 'write_dq' && n.physical_width_bits === 64))
assert.ok(pc.nets.some((n) => n.id === 'read_line' && n.physical_width_bits === 256))
assert.ok(pc.nets.some((n) => n.id === 'read_tag' && n.sinks.some((e) => e.instance_id === 'response_pack')))
assert.ok(pc.nets.some((n) => n.id === 'write_tag' && n.sinks.some((e) => e.instance_id === 'response_pack')))
assert.ok(pc.nets.some((n) => n.id === 'refresh_due_signal' && n.sinks.some((e) => e.instance_id === 'scheduler')))

const leaves = top.instances.filter((i) => i.type !== 'module').length +
  pairs.length * (modules.get('controller_pair').instances.filter((i) => i.type !== 'module').length + 2 * pc.instances.length)
assert.equal(leaves, 113, `elaborated leaf count ${leaves}, expected 113`)
assert.ok(leaves >= 80 && leaves <= 150, 'resource inventory outside target range')
assert.equal(pairs.length * 2, 4, 'expected four pseudo-channels')

console.log(`HBM4PC structural check PASS: ${leaves} elaborated leaf resources; 2 shared-CAC pairs; 4 independent 64-bit DQ interfaces; 256-bit BL4 lines; 3 module definitions / 4 hierarchy levels.`)
