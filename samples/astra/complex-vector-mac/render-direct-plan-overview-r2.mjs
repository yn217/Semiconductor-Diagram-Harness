import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const planPath = 'samples/astra/diagram-planning-contract/vmac8-overview.json'
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'))
const circuitBytes = fs.readFileSync(plan.source.path)
const circuit = JSON.parse(circuitBytes)
const module = circuit.modules.find((item) => item.id === plan.source.module_id)
const nets = new Map(module.nets.map((net) => [net.id, net]))
const output = 'samples/astra/complex-vector-mac/artifacts/direct-plan-overview-r2'
fs.mkdirSync(output, { recursive: true })
const terminal = (item) => `${item.instance_id ?? '@'}.${item.port_id}`

const families = plan.interfaces.map((family) => ({
  id: family.id,
  purpose: family.purpose,
  display: family.display,
  electrical_join: family.electrical_join,
  members: family.members.map((member) => {
    const net = nets.get(member.net_id)
    if (!net) throw new Error(`missing Net ${member.net_id}`)
    return {
      index: member.index,
      net_id: net.id,
      width_bits: net.physical_width_bits ?? net.width_bits,
      source: terminal(net.source),
      sinks: net.sinks.map(terminal),
      ...(member.endpoint_array_index_map ? { endpoint_array_index_map: member.endpoint_array_index_map } : {}),
    }
  }),
}))
const singletonNets = plan.singleton_nets.map((id) => {
  const net = nets.get(id)
  if (!net) throw new Error(`missing singleton Net ${id}`)
  return { net_id: id, kind: net.kind, width_bits: net.physical_width_bits ?? net.width_bits, source: terminal(net.source), sinks: net.sinks.map(terminal) }
})
const hiddenNets = plan.hidden_semantic_nets.map((id) => {
  const net = nets.get(id)
  if (!net) throw new Error(`missing hidden Net ${id}`)
  return { net_id: id, kind: net.kind, source: terminal(net.source), sinks: net.sinks.map(terminal) }
})
const represented = [...families.flatMap((family) => family.members.map((member) => member.net_id)), ...singletonNets.map((net) => net.net_id), ...hiddenNets.map((net) => net.net_id)]
if (new Set(represented).size !== represented.length || represented.length !== module.nets.length || module.nets.some((net) => !represented.includes(net.id))) {
  throw new Error(`Plan Net coverage failed: ${represented.length}/${module.nets.length}`)
}
const assertTopology = (id, source, sinks, width, kind='data') => {
  const net = nets.get(id)
  const got = { source: terminal(net.source), sinks: net.sinks.map(terminal).sort() }
  if (!net || net.kind !== kind || (net.physical_width_bits ?? net.width_bits) !== width || got.source !== source || JSON.stringify(got.sinks) !== JSON.stringify([...sinks].sort())) throw new Error(`${id}: source topology mismatch ${JSON.stringify(got)}`)
  return net
}
const weightNet = assertTopology('weight_input','@.weight_in',['coeff.d'],16)
const weightPort = (instanceId,portId) => { const instance=module.instances.find((item)=>item.id===instanceId); return instance?.ports.find((port)=>port.id===portId) }
const boundaryPort = module.ports?.find((port)=>port.id==='weight_in')
if (!boundaryPort || boundaryPort.direction !== 'in' || boundaryPort.width_bits !== 16 || weightPort('coeff','d')?.direction !== 'in') throw new Error('weight_input boundary/pin contract mismatch')
const weightGlyph = { net_id: 'weight_input', route: [[28,188],[70,188]], box: { x:70,y:150,w:180,h:76 } }
if (weightGlyph.route[1][0] !== weightGlyph.box.x || weightGlyph.route[1][1] !== weightGlyph.box.y + weightGlyph.box.h/2) throw new Error('weight_input arrow misses Weight FF boundary')
const feedbackRelations = []
for(let i=0;i<8;i++){
  const id=`acc_feedback${i}`; const sinks=[`accadd${i}.feedback`,`reduce_l0_${Math.floor(i/2)}.${i%2?'b':'a'}`]
  const net=assertTopology(id,`acc${i}.q`,sinks,40)
  if(weightPort(`acc${i}`,'q')?.direction!=='out' || weightPort(`accadd${i}`,'feedback')?.direction!=='in') throw new Error(`${id}: feedback endpoint direction mismatch`)
  feedbackRelations.push({net_id:id,source:`acc${i}.q`,sink:`accadd${i}.feedback`,width_bits:40,glyph_type:'lane_local_feedback_symbol_not_pin_route',reduction_sink:`reduce_l0_${Math.floor(i/2)}.${i%2?'b':'a'}`})
}

const mapping = {
  diagram_id: 'vmac8-array-overview-direct',
  plan_id: plan.id,
  plan_sha256: crypto.createHash('sha256').update(fs.readFileSync(planPath)).digest('hex'),
  circuit_revision: circuit.revision,
  circuit_sha256: crypto.createHash('sha256').update(circuitBytes).digest('hex'),
  view_purpose: plan.view.purpose,
  view_scope: plan.view.scope,
  net_count: module.nets.length,
  represented_net_ids: represented,
  visible_indexed_families: families,
  visible_singletons: singletonNets,
  visible_weight_boundary: { net_id: weightNet.id, source: '@.weight_in', sink: 'coeff.d', width_bits: 16, glyph_type: 'boundary_arrow_to_resource', geometry: weightGlyph },
  visible_feedback_relations: feedbackRelations,
  hidden_semantic_nets: hiddenNets,
  abstracted_resources: {
    lane_template: ['act{i}', 'resid{i}', 'opmux{i}', 'mul{i}', 'prod{i}', 'accadd{i}', 'acc{i}'],
    lane_array: plan.arrays.find((array) => array.id === 'lane_array')?.members ?? [],
    reduction_arrays: plan.arrays.filter((array) => array.id.startsWith('reduction_')).map((array) => ({ id: array.id, members: array.members })),
    group_drawables: ['operand_sram_arrays', 'lane_template_x8', 'balanced_reduction_tree', 'retire_path'],
  },
  drawing_contract: {
    indexed_bundle_is_not_electrical_join: true,
    exact_endpoint_map_is_in_this_sidecar: true,
    image_shows_architecture_level_grouping_not_every_instance_pin: true,
    feedback_loop_glyphs_are_semantic_summaries_not_pin_level_routes: true,
    weight_input_arrow_terminates_at_weight_ff_boundary: true,
    detail_diagram: '../candidate-245352e-r3/preview.png',
  },
  limitations: [
    'Synthetic fixture, not RTL verified.',
    'The image is an architecture overview; exact Net IDs and endpoints are preserved in this sidecar, not individually legible in the image.',
  'Lane feedback loop glyphs summarize the checked ACC FF to ACC ADD relation and are not pin-level routed wires.',
    'This direct-authored SVG does not prove production Diagram Plan execution or detailed schematic quality.',
  ],
}

const C = { ink: '#18334f', muted: '#526b84', paper: '#ffffff', band: '#edf3f8', frame: '#90a6ba', blue: '#3971a5', teal: '#27867d', purple: '#77619a', orange: '#d28a3d', pale: '#f7fafc', lane: '#e4f1ef', compute: '#fff0d9', memory: '#ebe8f6', green: '#41835f' }
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const E = []
const rect = (x, y, w, h, fill = C.paper, stroke = C.ink, radius = 8, sw = 2, dash = '') => E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`)
const text = (x, y, value, size = 17, weight = 500, fill = C.ink, anchor = 'middle') => E.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(value)}</text>`)
const line = (points, color = C.ink, width = 2.4, arrow = false, dash = '') => E.push(`<polyline points="${points.map(([x, y]) => `${x},${y}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ''} ${arrow ? `marker-end="url(#arrow-${color.slice(1)})"` : ''}/>`)
const circle = (x, y, r = 4, fill = C.ink) => E.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`)
const block = (x, y, w, h, title, sub, fill, opts = {}) => {
  rect(x, y, w, h, fill, opts.stroke ?? C.ink, 7, opts.sw ?? 2, opts.dash ?? '')
  text(x + w / 2, y + 30, title, opts.titleSize ?? 17, 700)
  if (sub) text(x + w / 2, y + 54, sub, opts.subSize ?? 13, 500, C.muted)
}
const markerColors = [C.ink, C.blue, C.teal, C.purple, C.orange, C.green]
const defs = markerColors.map((color) => `<marker id="arrow-${color.slice(1)}" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="${color}"/></marker>`).join('')
E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1180" viewBox="0 0 1800 1180"><defs>${defs}</defs><rect width="1800" height="1180" fill="${C.paper}"/>`)

rect(0, 0, 1800, 100, C.band, 'none', 0, 0)
text(38, 43, '8-lane Vector MAC · architecture overview', 30, 700, C.ink, 'start')
text(38, 75, '8 parallel signed 16 × 16 lanes · 40-bit accumulators · balanced 43-bit reduction', 16, 500, C.muted, 'start')
text(1765, 40, 'OVERVIEW', 16, 700, C.muted, 'end')
text(1765, 70, '67 instances · 70 independent Nets', 14, 500, C.muted, 'end')

// Shared coefficient and control resources are shown above the replicated datapath.
block(70, 150, 180, 76, 'Weight FF', '16-bit shared source', C.memory)
text(34, 165, 'weight_in · 16 bit', 11, 700, C.blue, 'start')
line(weightGlyph.route, C.blue, 2.4, true)
line([[250, 188], [285, 188], [285, 245], [855, 245], [855, 264]], C.blue, 2.4, true)
text(600, 237, 'one 16-bit Net · eight multiplier sinks', 13, 700, C.blue)
block(1420, 150, 300, 76, 'Scheduler / state control', 'enable · clear · bank select', '#e8f4ed', { titleSize: 16, subSize: 13 })
text(1570, 248, 'control wires hidden in this view', 12, 500, C.green)

// Operand arrays and the replicated lane template are explicit design resources, not process steps.
rect(35, 290, 250, 310, '#f8fafc', C.frame, 12, 1.7, '7 5')
text(160, 320, 'PER-LANE OPERAND SRAM', 14, 700, C.muted)
block(65, 350, 190, 72, 'Activation SRAM', '8 × 16-bit read ports', C.memory, { titleSize: 15 })
block(65, 452, 190, 72, 'Residual SRAM', '8 × 16-bit read ports', C.memory, { titleSize: 15 })
text(160, 567, '8 independent indexed Nets; index i → lane i', 12, 600, C.muted)
line([[285, 388], [348, 388]], C.teal, 2.4, true)
line([[285, 488], [348, 488]], C.purple, 2.4, true)
text(306, 374, '8 × 16 bit', 10, 700, C.teal)
text(306, 474, '8 × 16 bit', 10, 700, C.purple)

rect(350, 264, 1010, 390, '#f6faf9', '#76a69f', 14, 2, '8 5')
text(855, 294, 'MAC LANE ARRAY · 8 identical lane-local datapaths', 18, 700, '#39746f')
const laneXs = [375, 615, 855, 1095]
const laneYs = [330, 490]
const feedbackGlyphs = []
for (let lane = 0; lane < 8; lane++) {
  const col = Math.floor(lane / 2)
  const row = lane % 2
  const x = laneXs[col]
  const y = laneYs[row]
  rect(x, y, 220, 132, C.lane, '#367c76', 8, 1.8)
  text(x + 110, y + 24, `LANE ${lane}`, 16, 700, '#285e59')
  text(x + 110, y + 50, '2 × 16-bit operands → MUX', 12, 500)
  text(x + 110, y + 73, 'signed MUL · 2 pipeline stages', 12, 500)
  text(x + 110, y + 96, 'Product FF → 40-bit ACC ADD', 12, 500)
  text(x + 91, y + 118, 'ACC FF ↺ ADD feedback', 10, 600, '#39746f')
  const glyph=[[x+188,y+122],[x+207,y+122],[x+207,y+103],[x+190,y+103]]
  if (glyph.some(([gx,gy]) => gx < x || gx > x+220 || gy < y || gy > y+132)) throw new Error(`lane ${lane}: feedback glyph escapes its card`)
  feedbackGlyphs.push({ net_id:`acc_feedback${lane}`, lane, glyph, glyph_type:'semantic_loop_not_pin_route' })
  line(glyph,C.green,1.5,true,'4 3')
}

mapping.feedback_glyph_geometry = feedbackGlyphs

// The reduction tree is arranged by actual pair membership and width growth.
const pairXs = [380, 620, 860, 1100]
for (let pair = 0; pair < 4; pair++) {
  const x = pairXs[pair]
  const laneX = laneXs[pair]
  line([[laneX + 65, 462], [laneX + 65, 476], [laneX + 225, 476], [laneX + 225, 680], [x + 56, 680], [x + 56, 713]], C.orange, 1.8, true)
  line([[laneX + 155, 622], [laneX + 155, 700], [x + 142, 700], [x + 142, 713]], C.orange, 1.8, true)
  block(x, 713, 198, 75, `Pair sum ${pair}`, `acc[${pair * 2}] + acc[${pair * 2 + 1}] · 40 → 41`, C.compute, { titleSize: 15, subSize: 11 })
}
// Pair buses feed two grouped adders, then the final sum.
line([[479, 788], [479, 818], [640, 818], [640, 854]], C.ink, 2.1, true)
line([[719, 788], [719, 833], [740, 833], [740, 854]], C.ink, 2.1, true)
line([[959, 788], [959, 818], [1110, 818], [1110, 854]], C.ink, 2.1, true)
line([[1199, 788], [1199, 833], [1210, 833], [1210, 854]], C.ink, 2.1, true)
block(600, 854, 180, 74, 'Group sum 0', 'pair 0 + pair 1 · 41 → 42', C.compute, { titleSize: 15, subSize: 11 })
block(1070, 854, 180, 74, 'Group sum 1', 'pair 2 + pair 3 · 41 → 42', C.compute, { titleSize: 15, subSize: 11 })
line([[690, 928], [690, 950], [855, 950], [855, 970]], C.ink, 2.1, true)
line([[1160, 928], [1160, 960], [955, 960], [955, 970]], C.ink, 2.1, true)
block(815, 970, 180, 72, 'Final sum', '42 + 42 → 43 bit', C.compute, { titleSize: 15, subSize: 11 })
line([[995, 1006], [1040, 1006]], C.ink, 2.4, true)
block(1045, 970, 230, 72, 'Scale / round / saturate', '43-bit input → 16-bit result', C.compute, { titleSize: 14, subSize: 11 })
line([[1275, 1006], [1320, 1006]], C.ink, 2.4, true)
block(1325, 970, 190, 72, 'Result FIFO', '16 entries × 16 bit', C.memory, { titleSize: 15, subSize: 12 })
line([[1515, 1006], [1555, 1006]], C.ink, 2.4, true)
block(1560, 970, 190, 72, 'result_out', '16-bit output', '#eef4f8', { titleSize: 15, subSize: 12 })

rect(35, 700, 300, 255, '#f8fafc', C.frame, 10, 1.5)
text(58, 732, 'VIEW CONTRACT', 14, 700, C.muted, 'start')
text(58, 765, 'Lane template is repeated ×8.', 13, 500, C.ink, 'start')
text(58, 790, 'Indexed families remain separate Nets.', 13, 500, C.ink, 'start')
text(58, 815, 'Sidecar lists every Net ID and endpoint.', 13, 500, C.ink, 'start')
text(58, 840, 'This overview groups instance pins.', 13, 500, C.ink, 'start')
text(58, 865, 'Use detailed view for pin-level tracing.', 13, 500, C.ink, 'start')
text(58, 916, 'Not RTL-verified; synthetic fixture.', 12, 600, C.muted, 'start')
text(900, 1138, 'Direct-authored overview from coordinate-free Plan · indexed bundles are not electrical joins · exact 70-Net map in companion JSON', 13, 500, C.muted)
E.push('</svg>')

const svg = E.join('\n')
fs.writeFileSync(path.join(output, 'direct-plan-overview.svg'), svg)
const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1800 } }).render().asPng()
fs.writeFileSync(path.join(output, 'direct-plan-overview.png'), png)
mapping.diagram_artifacts = {
  svg_sha256: crypto.createHash('sha256').update(svg).digest('hex'),
  png_sha256: crypto.createHash('sha256').update(png).digest('hex'),
}
fs.writeFileSync(path.join(output, 'net-mapping.json'), JSON.stringify(mapping, null, 2) + '\n')
console.log(JSON.stringify({ output, plan: plan.id, nets: module.nets.length, indexedFamilyNets: families.reduce((sum, family) => sum + family.members.length, 0), singletonNets: singletonNets.length, hiddenControlNets: hiddenNets.length, coverage: `${represented.length}/${module.nets.length}` }, null, 2))
