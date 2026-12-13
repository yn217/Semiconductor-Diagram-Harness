import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const root = process.cwd()
const sourcePath = 'samples/astra/gate-simd8/circuit.json'
const bytes = fs.readFileSync(path.join(root, sourcePath))
const circuit = JSON.parse(bytes)
const module = circuit.modules.find((item) => item.id === circuit.top_module_id)
if (!module || module.instances.length !== 114 || module.nets.length !== 130) throw new Error('Unexpected Gate-SIMD8 source shape')
const ix = (stem, count = 8) => Array.from({ length: count }, (_, index) => ({ instance_id: `${stem}${index}`, index }))
const arraySpecs = [
  ['input_a_ff', 'a_ff', 'Capture each bit of operand A.'],
  ['input_b_ff', 'b_ff', 'Capture each bit of operand B.'],
  ['and_gate', 'and', 'Keep one AND gate per bit position.'],
  ['or_gate', 'or', 'Keep one OR gate per bit position.'],
  ['xor_gate', 'xor', 'Keep one XOR gate per bit position.'],
  ['not_gate', 'not', 'Keep one inverter per bit position.'],
  ['and_candidate_ff', 'and_ff', 'Register the AND candidate per bit.'],
  ['or_candidate_ff', 'or_ff', 'Register the OR candidate per bit.'],
  ['xor_candidate_ff', 'xor_ff', 'Register the XOR candidate per bit.'],
  ['not_candidate_ff', 'not_ff', 'Register the NOT candidate per bit.'],
  ['low_select_mux', 'muxlo', 'Select AND/OR candidates per bit.'],
  ['high_select_mux', 'muxhi', 'Select XOR/NOT candidates per bit.'],
  ['final_select_mux', 'muxfinal', 'Select between the two candidate groups per bit.'],
  ['output_ff', 'y_ff', 'Capture each selected result bit.'],
]
const arrays = arraySpecs.map(([id, stem, layout_intent]) => ({ id, members: ix(stem), order: 'ascending_index', layout_intent }))
// The array resource types are checked by the contract validator; this intentionally keeps each unlike stage separate.
const interfaces = [
  ['operand_a_inputs', 'Boundary A inputs to matching input registers', 'a_in'],
  ['operand_b_inputs', 'Boundary B inputs to matching input registers', 'b_in'],
  ['operand_a_q', 'Input A register outputs to matching bit-slice logic', 'a_q'],
  ['operand_b_q', 'Input B register outputs to matching bit-slice logic', 'b_q'],
  ['and_candidates_d', 'AND gate outputs to candidate registers', 'and_d'],
  ['or_candidates_d', 'OR gate outputs to candidate registers', 'or_d'],
  ['xor_candidates_d', 'XOR gate outputs to candidate registers', 'xor_d'],
  ['not_candidates_d', 'NOT gate outputs to candidate registers', 'not_d'],
  ['and_candidates_q', 'Registered AND candidates to low-level MUXes', 'and_q'],
  ['or_candidates_q', 'Registered OR candidates to low-level MUXes', 'or_q'],
  ['xor_candidates_q', 'Registered XOR candidates to high-level MUXes', 'xor_q'],
  ['not_candidates_q', 'Registered NOT candidates to high-level MUXes', 'not_q'],
  ['low_mux_outputs', 'Low-level MUX outputs to final MUXes', 'lo_q'],
  ['high_mux_outputs', 'High-level MUX outputs to final MUXes', 'hi_q'],
  ['selected_result_d', 'Final MUX outputs to output registers', 'y_d'],
  ['result_outputs', 'Output register bits to boundary result', 'y_out'],
].map(([id, purpose, stem]) => ({
  id, purpose, display: 'indexed_bundle', electrical_join: false,
  members: Array.from({ length: 8 }, (_, index) => ({ net_id: `${stem}${index}`, index })),
}))
const hidden = ['op0_control', 'op1_control']
const assigned = new Set([...interfaces.flatMap((family) => family.members.map((member) => member.net_id)), ...hidden])
const singleton_nets = module.nets.map((net) => net.id).filter((id) => !assigned.has(id))
const roles = module.instances.map((instance) => {
  if (instance.id === 'Launch' || instance.id === 'Sink') return { instance_id: instance.id, role: instance.label, basis: 'IR' }
  const match = /^(a_ff|b_ff|and|or|xor|not|and_ff|or_ff|xor_ff|not_ff|muxlo|muxhi|muxfinal|y_ff)(\d+)$/.exec(instance.id)
  if (!match) throw new Error(`Unclassified Gate-SIMD8 instance ${instance.id}`)
  const meanings = { a_ff: 'operand A input register', b_ff: 'operand B input register', and: 'bitwise AND gate', or: 'bitwise OR gate', xor: 'bitwise XOR gate', not: 'operand A inverter', and_ff: 'AND candidate register', or_ff: 'OR candidate register', xor_ff: 'XOR candidate register', not_ff: 'NOT candidate register', muxlo: 'AND/OR candidate MUX', muxhi: 'XOR/NOT candidate MUX', muxfinal: 'operation-group select MUX', y_ff: 'result output register' }
  return { instance_id: instance.id, role: `Bit ${match[2]} ${meanings[match[1]]}`, basis: 'spec' }
})
const functional_groups = module.groups.map((group) => ({ id: group.id, purpose: group.reason, members: group.member_ids }))
const relations = [
  ['align_with', 'input_a_ff', 'input_b_ff', 'Keep A/B input state parallel by bit index.'],
  ['align_with', 'and_gate', 'or_gate', 'Keep Boolean candidate gates parallel within each repeated slice.'],
  ['align_with', 'or_gate', 'xor_gate', 'Preserve same-index gate rows.'],
  ['align_with', 'xor_gate', 'not_gate', 'Preserve same-index gate rows.'],
  ['align_with', 'and_candidate_ff', 'or_candidate_ff', 'Keep registered candidate banks ordered by bit.'],
  ['align_with', 'or_candidate_ff', 'xor_candidate_ff', 'Keep registered candidate banks ordered by bit.'],
  ['align_with', 'xor_candidate_ff', 'not_candidate_ff', 'Keep registered candidate banks ordered by bit.'],
  ['near', 'low_select_mux', 'and_candidate_ff', 'Localize candidate selection to its source registers.'],
  ['near', 'high_select_mux', 'xor_candidate_ff', 'Localize candidate selection to its source registers.'],
  ['near', 'final_select_mux', 'low_select_mux', 'Keep the second selection level near both first-level groups.'],
  ['near', 'output_ff', 'final_select_mux', 'Keep output capture adjacent to final selection.'],
  ['inside', 'slice0', 'input_a_ff', 'The first repeated function group includes heterogeneous per-bit resources.'],
]
const plan = {
  schema_version: 'diagram-planning-experiment/0.1',
  id: 'gate-simd8-bit-slice-overview',
  source: { path: sourcePath, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), revision: circuit.revision, module_id: module.id, origin: 'fixture' },
  view: {
    purpose: 'Show eight parallel one-bit Boolean datapaths, three register boundaries, four candidate operations, and shared select controls.',
    audience: 'Datapath designers and RTL reviewers',
    scope: 'All eight bit slices and all source Nets; no arithmetic carry path is implied.',
    abstraction: 'Represent each homogeneous resource stage as an indexed array and each heterogeneous bit slice as a functional group. Bundle only index-corresponding independent Nets; retain exact member identity. Keep shared op0/op1 controls semantically present even when omitted from the base datapath view.',
  },
  resource_roles: roles,
  functional_groups,
  boundary_groups: [],
  arrays,
  relations: relations.map(([kind, subject, object, reason]) => ({ kind, subject, object, reason })),
  interfaces,
  singleton_nets,
  hidden_semantic_nets: hidden,
  hidden_semantic_kinds: [],
  route_zones: interfaces.map((family) => ({ interface_id: family.id, between: ['slice0', 'slice7'], intent: `Keep the ${family.id} indexed family in a dedicated, bit-order-preserving channel across the repeated bit slices.` })),
}
fs.writeFileSync(path.join(root, 'samples/astra/diagram-planning-contract/gate-simd8-overview.json'), `${JSON.stringify(plan, null, 2)}\n`)
console.log(`Wrote coordinate-free Gate-SIMD8 Plan: ${roles.length} resources, ${arrays.length} homogeneous arrays, ${functional_groups.length} heterogeneous slice groups, ${interfaces.length} indexed families, ${singleton_nets.length} singletons`)
