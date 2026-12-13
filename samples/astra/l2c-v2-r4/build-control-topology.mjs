import fs from 'node:fs'
import crypto from 'node:crypto'

const base = 'samples/astra/l2c-v2-r4'
const bytes = fs.readFileSync(`${base}/circuit.json`)
const circuit = JSON.parse(bytes)
const module = circuit.modules.find(m => m.id === 'L2C2')
if (!module) throw new Error('L2C2 module missing')
const instances = new Map(module.instances.map(i => [i.id, i]))

function port(ref) {
  const [instanceId, portId] = ref.split('.')
  return instanceId === '@'
    ? module.ports.find(p => p.id === portId)
    : instances.get(instanceId)?.ports.find(p => p.id === portId)
}

function family(net) {
  const id = net.id
  if (/^t_(reqv|full|rdy|qe|sel|pop|push|rsf|rse|rspv|rrdy)[01]$/.test(id)) {
    return { group: 'requester_queue_and_response_flow', index: Number(id.at(-1)), role: id.replace(/[01]$/, '') }
  }
  const bank = id.match(/^t_b([0-3])/)
  if (bank) return { group: 'bank_admission_and_service', index: Number(bank[1]), role: id.slice(4) }
  if (id === 't_ise') return { group: 'round_robin_state_enable', index: null, role: 'dispatch_pointer_enable' }
  if (id === 't_rpe') return { group: 'round_robin_state_enable', index: null, role: 'response_pointer_enable' }
  if (id === 't_mre') return { group: 'round_robin_state_enable', index: null, role: 'memory_read_pointer_enable' }
  if (id === 't_mwe') return { group: 'round_robin_state_enable', index: null, role: 'memory_write_pointer_enable' }
  if (/^t_mem(rd|wr)v$/.test(id)) return { group: 'memory_interface_flow_control', index: null, role: id.slice(2) }
  if (id === 't_memfillv' || id === 't_memfillrdy') return { group: 'memory_interface_flow_control', index: null, role: id.slice(2) }
  return null
}

const controls = module.nets.filter(n => n.kind === 'control')
const mapped = controls.map(net => {
  const classification = family(net)
  if (!classification) throw new Error(`Unclassified control Net ${net.id}`)
  if (net.sinks.length !== 1) throw new Error(`Expected single sink ${net.id}`)
  const endpoint = ref => `${ref.instance_id ?? '@'}.${ref.port_id}`
  const source = endpoint(net.source)
  const sink = endpoint(net.sinks[0])
  const sp = port(source), dp = port(sink)
  if (!sp || !dp) throw new Error(`Missing endpoint port ${net.id}: ${source} -> ${sink}`)
  const expectedSourceDirection = net.source.instance_id == null ? 'in' : 'out'
  const expectedSinkDirection = net.sinks[0].instance_id == null ? 'out' : 'in'
  if (sp.direction !== expectedSourceDirection || dp.direction !== expectedSinkDirection) throw new Error(`Bad directions ${net.id}: ${sp.direction} -> ${dp.direction}`)
  if (sp.kind !== 'control' || dp.kind !== 'control') throw new Error(`Bad port kinds ${net.id}`)
  const width = net.physical_width_bits ?? net.payload_width_bits
  if (width !== sp.width_bits || width !== dp.width_bits) throw new Error(`Width mismatch ${net.id}`)
  return { net_id: net.id, ...classification, width_bits: width, source, sink }
})

const counts = Object.fromEntries([...new Set(mapped.map(n => n.group))].map(group => [group, mapped.filter(n => n.group === group).length]))
const expectedCounts = {
  requester_queue_and_response_flow: 22,
  bank_admission_and_service: 36,
  round_robin_state_enable: 4,
  memory_interface_flow_control: 4,
}
if (controls.length !== 66 || mapped.length !== 66) throw new Error(`Expected 66 control Nets, got ${controls.length}/${mapped.length}`)
if (JSON.stringify(counts) !== JSON.stringify(expectedCounts)) throw new Error(`Unexpected category counts: ${JSON.stringify(counts)}`)
const unique = new Set(mapped.map(n => n.net_id))
if (unique.size !== controls.length) throw new Error('A source control Net was mapped more than once')

const result = {
  schema_version: 'l2c-control-topology/1',
  source: { path: `${base}/circuit.json`, revision: circuit.revision, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), module_id: module.id },
  summary: { source_control_net_count: controls.length, mapped_once_count: unique.size, groups: counts, visual_routes_authored: false },
  groups: [
    { id: 'requester_queue_and_response_flow', purpose: 'Requester request FIFO push/full/ready/empty, bank-select and pop feedback; response FIFO push/full/empty/valid and requester pop.', members: mapped.filter(n => n.group === 'requester_queue_and_response_flow') },
    { id: 'bank_admission_and_service', purpose: 'Per-bank full/admission, response eligibility/grant, memory-read eligibility/grant, writeback valid/grant and fill queue valid/full handshake.', members: mapped.filter(n => n.group === 'bank_admission_and_service') },
    { id: 'round_robin_state_enable', purpose: 'State updates only on the corresponding successful arbitration fire event.', members: mapped.filter(n => n.group === 'round_robin_state_enable') },
    { id: 'memory_interface_flow_control', purpose: 'External read/write valid and fill valid/ready handshake.', members: mapped.filter(n => n.group === 'memory_interface_flow_control') },
  ],
  limitations: [
    'This is a source-topology classification and endpoint/port contract check, not a visual diagram or behavioral simulation.',
    'Index grouping records matching source endpoints; it does not imply that independent Nets are electrically joined.',
    'Control relations omitted from the six data-detail sheets remain hidden there; this manifest does not claim the overview is readable.',
  ],
}
const out = `${base}/control-topology.json`
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify({ status: 'PASS_ALL_CONTROL_NETS_CLASSIFIED_ONCE_WITH_ENDPOINT_PORT_CONTRACTS', output: out, source_sha256: result.source.sha256, ...result.summary }, null, 2))
