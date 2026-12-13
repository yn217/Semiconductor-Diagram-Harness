import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const root = process.cwd()
const sourcePath = 'samples/astra/complex-vector-mac/circuit.json'
const bytes = fs.readFileSync(sourcePath)
const circuit = JSON.parse(bytes)
const module = circuit.modules.find((m) => m.id === circuit.top_module_id)
if (!module || module.instances.length !== 67 || module.nets.length !== 70) throw new Error('Unexpected VMAC8 fixture shape')
const allIds = new Set(module.instances.map((i) => i.id))
const index = (stem, count) => Array.from({ length: count }, (_, i) => ({ instance_id: `${stem}${i}`, index: i }))
const arrays = [
  ['activation_array','act',8,'Place each lane-local SRAM beside its operand selector, preserving lane index.'],
  ['residual_array','resid',8,'Keep residual SRAMs parallel to activation SRAMs in matching lanes.'],
  ['operand_mux_array','opmux',8,'Align each 2:1 operand MUX with its matching multiplier.'],
  ['multiplier_array','mul',8,'Keep the eight multiply lanes parallel and ordered.'],
  ['product_register_array','prod',8,'Place product registers between multiplier and accumulator stages.'],
  ['accumulator_adder_array','accadd',8,'Keep accumulator adders adjacent to their feedback registers.'],
  ['accumulator_register_array','acc',8,'Preserve per-lane accumulator state and local feedback.'],
  ['reduction_pair_array','reduce_l0_',4,'Preserve adjacent pair membership (0+1, 2+3, 4+5, 6+7).'],
  ['reduction_group_array','reduce_l1_',2,'Keep each second-level sum aligned with its two pair sums.'],
].map(([id,stem,count,layout_intent])=>({id,members:index(stem,count),order:'ascending_index',layout_intent}))
const groups = (module.groups ?? []).map((g) => ({ id:g.id, purpose:g.reason, members:g.member_ids }))
groups.push({ id:'lane_array', purpose:'Eight parallel MAC lanes, with lane-local operands and accumulator state', members:module.groups.filter(g=>/^lane[0-7]$/.test(g.id)).flatMap(g=>g.member_ids) })
groups.push({ id:'shared_support', purpose:'Shared coefficient source and lane control state', members:['coeff','scheduler'] })
const arrayRefs = arrays.map(a=>a.id)
const family = (id,purpose,stem,count=8) => ({ id,purpose,display:'indexed_bundle',electrical_join:false,members:Array.from({length:count},(_,i)=>({net_id:`${stem}${i}`,index:i})) })
const interfaces = [
  family('activation_reads','Lane-indexed activation SRAM outputs into matching operand MUXes','act'),
  family('residual_reads','Lane-indexed residual SRAM outputs into matching operand MUXes','resid'),
  family('selected_operands','Each lane MUX output into its matching multiplier','operand'),
  family('lane_products','Each multiplier result into its product register','product'),
  family('product_pipeline','Each product register output into its matching accumulator adder','product_q'),
  family('accumulator_updates','Each accumulator adder writes its matching lane register','acc_next'),
]
interfaces.push({
  id:'accumulator_feedback',
  purpose:'Each accumulator Q fans out to same-lane adder feedback and its adjacent pair reducer input',
  display:'indexed_bundle',
  electrical_join:false,
  members:Array.from({length:8},(_,i)=>({
    net_id:`acc_feedback${i}`,
    index:i,
    member_index_endpoint:`acc${i}.q`,
    endpoint_array_index_map:[
      {endpoint:`acc${i}.q`,array_id:'accumulator_register_array',array_index:i,mapping_note:'Feedback member index equals the accumulator lane index.'},
      {endpoint:`accadd${i}.feedback`,array_id:'accumulator_adder_array',array_index:i,mapping_note:'Local adder feedback uses the same lane index.'},
      {endpoint:`reduce_l0_${Math.floor(i/2)}.${i%2?'b':'a'}`,array_id:'reduction_pair_array',array_index:Math.floor(i/2),mapping_note:'Pair index is floor(lane index / 2); even lanes use a, odd lanes use b.'}
    ]
  }))
})
const covered = new Set(interfaces.flatMap(f=>f.members.map(m=>m.net_id)))
const controls = ['lane_enable','bank_select','acc_clear']
const hidden = new Set(controls)
const singletons = module.nets.map(n=>n.id).filter(id=>!covered.has(id)&&!hidden.has(id))
const resourceRole = (instance) => {
  const m = /^(act|resid|opmux|mul|prod|accadd|acc)(\d+)$/.exec(instance.id)
  if(m){const n=m[2];const role={act:'lane-local activation SRAM',resid:'lane-local residual SRAM',opmux:'lane operand MUX',mul:'signed lane multiplier',prod:'lane product pipeline register',accadd:'lane accumulator adder',acc:'lane accumulator state register'}[m[1]];return `Lane ${n} ${role}`}
  const roles={coeff:'Shared coefficient register broadcast to eight multipliers',scheduler:'Shared lane enable, bank select, and accumulator clear controller',reduce_l0_0:'Reduction level 0 sum for lanes 0 and 1',reduce_l0_1:'Reduction level 0 sum for lanes 2 and 3',reduce_l0_2:'Reduction level 0 sum for lanes 4 and 5',reduce_l0_3:'Reduction level 0 sum for lanes 6 and 7',reduce_l1_0:'Reduction level 1 sum for pair groups 0 and 1',reduce_l1_1:'Reduction level 1 sum for pair groups 2 and 3',reduce_l2:'Final reduction sum',quant:'Round, scale, and saturate the 43-bit sum',outq:'16-entry result FIFO'}
  return roles[instance.id] ?? `${instance.label} as represented by the fixture IR`
}
const roles = module.instances.map(instance=>({instance_id:instance.id,role:resourceRole(instance),basis:'spec'}))
const source = {
  path:sourcePath,
  sha256:crypto.createHash('sha256').update(bytes).digest('hex'),
  revision:circuit.revision,
  module_id:module.id,
  origin:'fixture'
}
const plan = {
  schema_version:'diagram-planning-experiment/0.1',
  id:'vmac8-lane-array-reduction-overview',
  source,
  view:{
    purpose:'Show the eight parallel MAC lanes, shared coefficient/control resources, accumulator feedback, and balanced reduction tree.',
    audience:'Datapath designers and RTL reviewers',
    scope:'VMAC8 top module; each lane-local resource is visible as a repeated array member; SRAM internals and cycle-level protocol are outside this view.',
    abstraction:'Retain lane indices and feedback fanout while bundling same-width lane links. The feedback family uses endpoint-specific index mapping from lane i to pair floor(i/2), with even/odd reducer port identity explicit. Keep the coefficient broadcast as one shared multi-sink Net, control Nets hidden but semantically retained, and each width-changing reduction edge individually named.'
  },
  resource_roles:roles,
  functional_groups:groups,
  boundary_groups:[],
  arrays,
  relations:[
    {kind:'align_with',subject:'activation_array',object:'operand_mux_array',reason:'Activation data feeds the same-index MUX input.'},
    {kind:'align_with',subject:'residual_array',object:'operand_mux_array',reason:'Residual data feeds the same-index MUX input.'},
    {kind:'align_with',subject:'operand_mux_array',object:'multiplier_array',reason:'Each selected operand remains local to its same-index multiplier.'},
    {kind:'align_with',subject:'multiplier_array',object:'product_register_array',reason:'Keep the two-stage multiplier output close to its lane register.'},
    {kind:'align_with',subject:'accumulator_adder_array',object:'accumulator_register_array',reason:'Short local Q-to-feedback and adder-to-D connections.'},
    {kind:'near',subject:'coeff',object:'multiplier_array',reason:'One coefficient register drives all eight multiplier weight ports.'},
    {kind:'near',subject:'scheduler',object:'lane_array',reason:'Shared control fanout must remain represented for placement although hidden in the datapath view.'},
    {kind:'below',subject:'reduction_pair_array',object:'lane_array',reason:'Pair sums consume the matching adjacent accumulator registers.'},
    {kind:'below',subject:'reduction_group_array',object:'reduction_pair_array',reason:'Preserve the balanced tree’s 4-to-2 grouping.'},
    {kind:'below',subject:'retire',object:'reduction',reason:'Quantization and result buffering follow the final reduction.'}
  ],
  interfaces,
  singleton_nets:singletons,
  hidden_semantic_nets:[...hidden],
  route_zones:[
    {interface_id:'activation_reads',between:['activation_array','operand_mux_array'],intent:'Reserve eight same-index short input paths, separate from residual SRAM outputs.'},
    {interface_id:'residual_reads',between:['residual_array','operand_mux_array'],intent:'Keep the second operand source distinct until each local MUX.'},
    {interface_id:'selected_operands',between:['operand_mux_array','multiplier_array'],intent:'Preserve lane-local selected data paths.'},
    {interface_id:'lane_products',between:['multiplier_array','product_register_array'],intent:'Keep the pipelined product path local to each lane.'},
    {interface_id:'product_pipeline',between:['product_register_array','accumulator_adder_array'],intent:'Preserve per-lane product-to-accumulator relation.'},
    {interface_id:'accumulator_updates',between:['accumulator_adder_array','accumulator_register_array'],intent:'Keep accumulator state update paths local.'},
    {interface_id:'accumulator_feedback',between:['accumulator_register_array','reduction'],intent:'Map each local feedback branch and adjacent-pair reduction sink independently; do not electrically join the indexed members.'}
  ]
}
for(const role of roles) if(!allIds.has(role.instance_id)) throw new Error(`unknown role ${role.instance_id}`)
const out='samples/astra/diagram-planning-contract/vmac8-overview.json'
fs.writeFileSync(out,JSON.stringify(plan,null,2)+'\n')
console.log(JSON.stringify({out,source_sha256:source.sha256,instances:module.instances.length,nets:module.nets.length,arrays:arrays.length,interfaces:interfaces.length,bundled:interfaces.reduce((n,f)=>n+f.members.length,0),singletons:singletons.length,hidden:controls.length},null,2))
