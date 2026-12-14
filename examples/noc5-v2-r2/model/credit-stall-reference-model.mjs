// Small deterministic reference model for the documented SA/credit rules.
// This is deliberately not presented as RTL or a cycle-accurate simulator.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeOperationTraceJsonl } from '../../../harness/operation-ir.js'

const circuit = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const top = circuit.modules.find((m) => m.id === circuit.top_module_id)
const instanceIds = new Set(top.instances.map((x) => x.id))
const netIds = new Set(top.nets.map((x) => x.id))
const portIds = new Set([
  ...top.instances.flatMap((x) => x.ports.map((p) => `${x.id}.${p.id}`)),
  ...top.ports.map((p) => `@.${p.id}`),
])

// Model facts from understanding.md: counters decrement on SA grant, increment
// on credit return, and an unavailable output VC cannot be granted. The
// starting credits and queue occupancy below are scenario assumptions.
const credits = { vc0: 0, vc1: 1 }
const occupancy = { vc0: 1, vc1: 1 }
const events = []
const add = (event) => {
  for (const id of event.instances) if (!instanceIds.has(id)) throw Error(`unknown instance ${id}`)
  for (const id of event.signals) if (!netIds.has(id)) throw Error(`unknown net ${id}`)
  for (const id of event.ports) if (!portIds.has(id)) throw Error(`unknown port ${id}`)
  if (event.kind === 'switch_traversal') {
    event.path_groups = [{
      id: 'w-to-e-flit', label: 'W to E flit traversal',
      transaction_id: event.id.startsWith('vc0-') ? 'vc0-flit' : 'vc1-flit',
      signals: [...event.signals],
    }]
  }
  events.push(event)
}

// Cycle 0: both W VCs have work, but only VC1 has E credit. The input arbiter
// grants VC1; VC0 remains stalled. This is a modeled outcome under the stated
// availability mask, not an RTL simulator observation.
if (credits.vc0 !== 0 || credits.vc1 < 1) throw Error('scenario precondition failed')
credits.vc1 -= 1
occupancy.vc1 -= 1
add({
  id: 'vc0-stall-vc1-grant', time: 0, kind: 'sa_grant',
  instances: ['iuW', 'sa', 'ouE'],
  signals: ['sareqW_0', 'sareqW_1', 'crokE', 'sagntW', 'sadecE'],
  ports: ['iuW.sa_gnt', 'sa.gnt3', 'ouE.dec_vc', 'ouE.cred_ok'],
  states: { 'W/VC0': 'stall:no-credit', 'W/VC1': 'grant:E' },
  resource_states: [
    { instance: 'ouE', values: { credits: `VC0:${credits.vc0},VC1:${credits.vc1}` }, status: 'credit-wait', status_detail: 'VC0 has no downstream credit' },
    { instance: 'iuW', values: { fifo: `VC0:${occupancy.vc0},VC1:${occupancy.vc1}` }, status: 'stall', status_detail: 'VC0' },
    { instance: 'sa', values: { winner: 'W/VC1', blocked: 'W/VC0' }, status: 'selected', status_detail: 'W/VC1 → E' },
  ], label: 'E credit mask; VC1 granted',
})

add({
  id: 'vc1-flit-through-east', time: 1, kind: 'switch_traversal',
  instances: ['iuW', 'sxrW', 'xbar', 'gvrE', 'ouE'],
  signals: ['xinW', 'xselrW', 'xoE', 'gvrE', 'txE'],
  ports: ['iuW.xin', 'xbar.in3', 'xbar.out1', 'ouE.flit', 'ouE.tx'],
  states: { 'payload': 'W/VC1 to E', 'W/VC0': 'still-stalled' },
  resource_states: [
    { instance: 'ouE', values: { credits: `VC0:${credits.vc0},VC1:${credits.vc1}` }, status: 'credit-wait', status_detail: 'VC0 remains ineligible' },
    { instance: 'iuW', values: { fifo: `VC0:${occupancy.vc0},VC1:${occupancy.vc1}` }, status: 'stall', status_detail: 'VC0' },
  ], predecessors: ['vc0-stall-vc1-grant'], label: 'VC1 traverses switch and link',
})

// Cycle 2: an external downstream credit for VC0 returns on E. The model
// increments only VC0 and never infers values from the picture.
credits.vc0 += 1
if (credits.vc0 > 4) throw Error('credit overflow')
add({
  id: 'east-vc0-credit-return', time: 2, kind: 'credit_return',
  instances: ['ouE', 'sa'], signals: ['cinE', 'crokE'],
  ports: ['@.cinE', 'ouE.credit_in', 'ouE.cred_ok', 'sa.cr1'],
  states: { credit: 'E/VC0 +1', 'W/VC0': 'eligible-next-SA-cycle' },
  resource_states: [{ instance: 'ouE', values: { credits: `VC0:${credits.vc0},VC1:${credits.vc1}` }, status: 'credit-return', status_detail: 'VC0 +1' }],
  predecessors: ['vc1-flit-through-east'], label: 'Downstream returns E/VC0 credit',
})

// Next modeled SA cycle: VC0 is now eligible and resumes.
if (credits.vc0 < 1 || occupancy.vc0 < 1) throw Error('resume precondition failed')
credits.vc0 -= 1
occupancy.vc0 -= 1
add({
  id: 'vc0-resumes', time: 3, kind: 'sa_grant',
  instances: ['iuW', 'sa', 'ouE'],
  signals: ['sareqW_0', 'crokE', 'sagntW', 'sadecE'],
  ports: ['iuW.sa_gnt', 'sa.gnt3', 'ouE.dec_vc', 'ouE.cred_ok'],
  states: { 'W/VC0': 'grant:E; resumed' },
  resource_states: [
    { instance: 'ouE', values: { credits: `VC0:${credits.vc0},VC1:${credits.vc1}` } },
    { instance: 'iuW', values: { fifo: `VC0:${occupancy.vc0},VC1:${occupancy.vc1}` }, status: 'resumed', status_detail: 'VC0' },
    { instance: 'sa', values: { winner: 'W/VC0' }, status: 'selected', status_detail: 'W/VC0 → E' },
  ], predecessors: ['east-vc0-credit-return'], label: 'VC0 resumes after credit',
})

add({
  id: 'vc0-flit-through-east', time: 4, kind: 'switch_traversal',
  instances: ['iuW', 'sxrW', 'xbar', 'gvrE', 'ouE'],
  signals: ['xinW', 'xselrW', 'xoE', 'gvrE', 'txE', 'txvE'],
  ports: ['iuW.xin', 'xbar.in3', 'xbar.out1', 'ouE.flit', 'ouE.tx'],
  states: { payload: 'W/VC0 to E', 'credit-use': 'one E/VC0 token' },
  resource_states: [{ instance: 'ouE', values: { credits: `VC0:${credits.vc0},VC1:${credits.vc1}` }, status: 'selected', status_detail: 'VC0 transfer' }],
  predecessors: ['vc0-resumes'], label: 'VC0 traverses switch and link',
})

const trace = {
  id: 'noc5-v2-r2-credit-stall', timebase: 'model-cycle',
  provenance: {
    kind: 'reference_model', tool: 'noc5-v2-r2-credit-stall-reference-model', version: '1.0.0',
    scenario: 'understanding.md §§1,2a T3-T4; assumptions: E/VC0 credit=0, E/VC1=1, W VC0/VC1 occupancy=1 each; downstream E/VC0 credit arrives at model cycle 2; modeled stages, not measured RTL cycles',
    tool_sha256: createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex'),
  },
  events,
}
const bindings = {
  module_id: top.id,
  instances: Object.fromEntries([...instanceIds].map((id) => [id, id])),
  nets: Object.fromEntries([...netIds].map((id) => [id, id])),
  ports: Object.fromEntries([...portIds].map((id) => [id, id])),
}
const out = resolve(process.argv[2] ?? dirname(fileURLToPath(import.meta.url)))
mkdirSync(out, { recursive: true })
writeFileSync(resolve(out, 'credit-stall-trace.json'), JSON.stringify(trace, null, 2) + '\n')
writeOperationTraceJsonl(trace, resolve(out, 'credit-stall-trace.jsonl'))
writeFileSync(resolve(out, 'credit-stall-bindings.json'), JSON.stringify(bindings, null, 2) + '\n')
console.log(`wrote ${events.length} modeled events for ${top.id}`)
