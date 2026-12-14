import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const planPath = 'samples/astra/diagram-planning-contract/noc5-overview.json'
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'))
const circuitBytes = fs.readFileSync(plan.source.path)
const circuit = JSON.parse(circuitBytes)
const module = circuit.modules.find((item) => item.id === plan.source.module_id)
const netById = new Map(module.nets.map((net) => [net.id, net]))
const output = 'samples/astra/noc5-7db6dc7/artifacts/direct-plan-overview'
fs.mkdirSync(output, { recursive: true })
const directions = plan.arrays.find((array) => array.id === 'input_array').members.map(({ instance_id, index }) => ({
  index,
  input: instance_id,
  output: plan.arrays.find((array) => array.id === 'output_array').members.find((member) => member.index === index)?.instance_id,
  label: ['N', 'E', 'S', 'W', 'L'][index],
}))
if (directions.some((item) => !item.output) || directions.length !== 5) throw new Error('NoC directional array mapping is incomplete')
const terminal = (item) => `${item.instance_id ?? '@'}.${item.port_id}`
const indexedFamilies = plan.interfaces.map((family) => {
  if (family.display !== 'indexed_bundle' || family.electrical_join !== false) throw new Error(`${family.id} must remain an independent indexed bundle`)
  return {
    id: family.id,
    purpose: family.purpose,
    electrical_join: false,
    members: family.members.map(({ net_id, index }) => {
      const net = netById.get(net_id)
      const direction = directions.find((item) => item.index === index)
      if (!net || !direction) throw new Error(`${family.id}/${net_id}: missing source or direction mapping`)
      return { index, direction: direction.label, net_id, width_bits: net.physical_width_bits, source: terminal(net.source), sinks: net.sinks.map(terminal) }
    }),
  }
})
const controlNets = module.nets.filter((net) => net.kind === 'control').map((net) => ({
  net_id: net.id,
  width_bits: net.physical_width_bits,
  source: terminal(net.source),
  sinks: net.sinks.map(terminal),
}))
const assigned = [...indexedFamilies.flatMap((family) => family.members.map((member) => member.net_id)), ...controlNets.map((net) => net.net_id)]
if (new Set(assigned).size !== assigned.length || assigned.length !== module.nets.length || module.nets.some((net) => !assigned.includes(net.id))) throw new Error(`source Net coverage failed: ${assigned.length}/${module.nets.length}`)
const checkDirectionalNet = (familyId, direction, source, sink) => {
  const member = indexedFamilies.find((family) => family.id === familyId)?.members.find((item) => item.index === direction.index)
  if (!member || member.direction !== direction.label || member.source !== source || member.sinks.length !== 1 || member.sinks[0] !== sink) {
    throw new Error(`${familyId}[${direction.index}] endpoint mapping mismatch: expected ${source} -> ${sink}; got ${JSON.stringify(member)}`)
  }
}
for (const direction of directions) {
  checkDirectionalNet('flit_ingress', direction, `@.rx${direction.label}`, `${direction.input}.rx`)
  checkDirectionalNet('crossbar_inputs', direction, `${direction.input}.xin`, `xbar.in${direction.index}`)
  checkDirectionalNet('crossbar_outputs', direction, `xbar.out${direction.index}`, `${direction.output}.flit`)
  checkDirectionalNet('flit_egress', direction, `${direction.output}.tx`, `@.tx${direction.label}`)
}

const mapping = {
  diagram_id: 'noc5-shared-crossbar-overview-direct',
  plan_id: plan.id,
  plan_sha256: crypto.createHash('sha256').update(fs.readFileSync(planPath)).digest('hex'),
  source_revision: circuit.revision,
  source_sha256: crypto.createHash('sha256').update(circuitBytes).digest('hex'),
  source_origin: plan.source.origin,
  source_assumptions: circuit.assumptions,
  view_purpose: plan.view.purpose,
  view_scope: plan.view.scope,
  instance_count: module.instances.length,
  net_count: module.nets.length,
  data_net_count: indexedFamilies.reduce((sum, family) => sum + family.members.length, 0),
  control_net_count: controlNets.length,
  direction_order: directions,
  visible_indexed_families: indexedFamilies,
  summarized_control_nets: controlNets,
  drawing_semantics: {
    indexed_bundles_are_independent_nets: true,
    '5x5_crossbar_crosspoints_are_switch_elements_not_permanent_wire_joins': true,
    allocator_links_in_image_are_relation_summaries_not_individual_control_net_routes: true,
    exact_control_endpoints_are_listed_in_this_sidecar: true,
    detail_image: 'engine-detail-preview.png',
  },
  limits: [
    'The circuit is an AI-authored synthetic proposal, not an RTL-verified or protocol-approved router.',
    'This is an architecture view; allocator internals, per-VC arbitration matrix, queue internals, and each individual control route are not expanded in the image.',
    'The image preserves the direction/index relation and data endpoint IDs in this sidecar; image-only review cannot prove electrical or protocol correctness.',
  ],
}

const C = { ink: '#173450', muted: '#536e88', paper: '#ffffff', band: '#edf3f9', frame: '#8ea6bd', data: '#3971a6', xbar: '#e8eff8', input: '#e5f2ef', output: '#f2ecdf', control: '#7a6595', accent: '#248780', credit: '#43835e' }
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const E = []
const rect = (x, y, w, h, fill = C.paper, stroke = C.ink, radius = 7, sw = 2, dash = '') => E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`)
const text = (x, y, value, size = 16, weight = 500, fill = C.ink, anchor = 'middle') => E.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${esc(fill)}">${esc(value)}</text>`)
const line = (points, color = C.ink, width = 2.2, arrow = false, dash = '') => E.push(`<polyline points="${points.map(([x, y]) => `${x},${y}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ''} ${arrow ? `marker-end="url(#arrow-${color.slice(1)})"` : ''}/>`)
const block = (x, y, w, h, title, sub, fill, opts = {}) => {
  rect(x, y, w, h, fill, opts.stroke ?? C.ink, opts.radius ?? 7, opts.sw ?? 1.8, opts.dash ?? '')
  text(x + w / 2, y + (sub ? 24 : h / 2 + 6), title, opts.titleSize ?? 15, 700)
  if (sub) String(sub).split('\n').forEach((row, index) => text(x + w / 2, y + 44 + index * 15, row, opts.subSize ?? 11, 500, C.muted))
}
const defsColors = [C.ink, C.data, C.accent, C.credit, C.control]
const defs = defsColors.map((color) => `<marker id="arrow-${color.slice(1)}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${color}"/></marker>`).join('')
E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1220" viewBox="0 0 1800 1220"><defs>${defs}</defs><rect width="1800" height="1220" fill="${C.paper}"/>`)

// Title band
rect(0, 0, 1800, 94, C.band, 'none', 0, 0)
text(36, 40, '5-port VC mesh router · shared crossbar architecture', 29, 700, C.ink, 'start')
text(36, 72, 'N / E / S / W / Local · 64-bit flits · assumed: 2 VCs per port · 4 flits per input VC', 15, 500, C.muted, 'start')
text(1765, 37, 'OVERVIEW', 15, 700, C.muted, 'end')
text(1765, 66, '14 instances · 92 Nets', 13, 500, C.muted, 'end')

// Shared control resources. The dashed arrows below summarize relations, not literal merged wires.
rect(455, 112, 805, 140, '#f8f6fb', '#9c8caf', 11, 1.5, '7 5')
text(475, 133, 'SHARED ALLOCATION / ROUTING CONTROL', 13, 700, C.muted, 'start')
block(530, 154, 275, 68, 'VC allocator · input-first', 'head-flit VC allocation', '#eee9f6', { titleSize: 15, subSize: 11 })
block(900, 154, 275, 68, 'Switch allocator · per flit', 'grant + crossbar select', '#eee9f6', { titleSize: 15, subSize: 11 })
block(80, 140, 270, 92, 'Router coordinate register', 'coord_in · 8-bit x/y strap', '#e7f3ec', { titleSize: 15, subSize: 12 })
text(860, 262, 'Control links below are role summaries; exact Net endpoints are in the sidecar.', 11, 500, C.muted)

// Data plane arrays retain the declared compass/local order and map each row to its own Net IDs.
const centers = directions.map((direction) => 380 + direction.index * 75)
rect(35, 280, 200, 468, '#f8fafc', C.frame, 11, 1.5, '7 5')
text(52, 305, 'FLIT IN', 13, 700, C.muted, 'start')
rect(260, 280, 300, 468, '#f8fafc', C.frame, 11, 1.5, '7 5')
text(277, 305, 'INPUT UNIT ARRAY · N / E / S / W / L', 12, 700, C.muted, 'start')
rect(625, 280, 550, 468, '#f8fafc', C.frame, 11, 1.5, '7 5')
text(650, 305, 'SWITCH TRAVERSAL', 13, 700, C.muted, 'start')
rect(1215, 280, 300, 468, '#f8fafc', C.frame, 11, 1.5, '7 5')
text(1232, 305, 'OUTPUT UNIT ARRAY · N / E / S / W / L', 12, 700, C.muted, 'start')
rect(1545, 280, 220, 468, '#f8fafc', C.frame, 11, 1.5, '7 5')
text(1562, 305, 'FLIT OUT', 13, 700, C.muted, 'start')
rect(670, 326, 460, 370, C.xbar, '#456482', 9, 2)

// Draw the independent 64-bit lanes first; the Crossbar symbol mediates arbitrary input-to-output selection.
for (const direction of directions) {
  const cy = centers[direction.index]
  line([[175, cy], [280, cy]], C.data, 2.2, true)
  line([[540, cy], [620, cy]], C.accent, 2.2, true)
  line([[1180, cy], [1230, cy]], C.credit, 2.2, true)
  line([[1500, cy], [1565, cy]], C.data, 2.2, true)
}

for (const direction of directions) {
  const cy = centers[direction.index]
  block(55, cy - 24, 120, 48, `rx${direction.label}`, '64-bit flit', '#e4eff8', { titleSize: 14, subSize: 10 })
  block(280, cy - 27, 260, 54, `${direction.label} InputUnit`, '2 VC × 4-flit input buffers', C.input, { titleSize: 14, subSize: 10 })
  block(1235, cy - 27, 265, 54, `${direction.label} OutputUnit`, 'VC state · credit counters · LT reg', C.output, { titleSize: 13, subSize: 10 })
  block(1570, cy - 24, 155, 48, `tx${direction.label}`, '64-bit flit', '#e4eff8', { titleSize: 14, subSize: 10 })
}

// A crossbar is drawn as a selectable 5×5 crosspoint matrix, not an arbiter or a generic compute box.
rect(670, 326, 460, 370, C.xbar, '#456482', 9, 2)
text(900, 356, '5 × 5 CROSSBAR', 20, 700)
text(900, 379, 'input port → selected output port · 64-bit flit', 12, 500, C.muted)
const matrixX = 795
const matrixY = 380
const dx = 46
const dy = 75
const dirLabels = directions.map((direction) => direction.label)
for (let index = 0; index < 5; index++) {
  text(765, matrixY + index * dy + 5, `I${dirLabels[index]}`, 11, 700, C.data, 'end')
  text(1035, matrixY + index * dy + 5, `O${dirLabels[index]}`, 11, 700, C.credit, 'start')
}
for (let row = 0; row < 5; row++) {
  for (let col = 0; col < 5; col++) {
    const x = matrixX + col * dx
    const y = matrixY + row * dy
    rect(x - 8, y - 8, 16, 16, '#ffffff', '#566f8b', 3, 1.4)
    text(x, y + 4, '×', 12, 700, '#566f8b')
  }
}
text(900, 715, 'Crosspoints are selectable switch elements, not permanent wire joins.', 11, 500, C.muted)
// Family labels appear once per indexed family, rather than once per lane.
text(205, 335, 'rx[ N E S W L ] · 5 × 64 bit', 10, 700, C.data, 'end')
text(615, 335, 'xin[0..4] · 5 × 64 bit', 10, 700, C.accent, 'end')
text(1185, 335, 'xo[0..4] · 5 × 64 bit', 10, 700, C.credit, 'start')
text(1535, 335, 'tx[ N E S W L ] · 5 × 64 bit', 10, 700, C.data, 'start')

// Control relation summaries are deliberately separate from the 20 data paths.
rect(35, 790, 1730, 345, '#fbf9fd', '#9c8caf', 13, 1.5, '7 5')
text(58, 820, 'CONTROL / CREDIT RELATION VIEW', 14, 700, C.muted, 'start')
text(58, 845, 'Role-level relationship summaries; they do not replace or electrically join the 72 individual control Nets listed in net-mapping.json.', 12, 500, C.muted, 'start')
block(65, 884, 390, 160, 'ROUTE COORDINATE', 'coord_in → coordinate register\ncoordinate register → all five InputUnits', '#e7f3ec', { titleSize: 13, subSize: 10 })
block(485, 884, 390, 160, 'VC ALLOCATION', 'InputUnit va_req[10] + OutputUnit vfree[5]\n→ VA → InputUnit vagnt[10] / OutputUnit valloc[5]', '#eee9f6', { titleSize: 13, subSize: 10 })
block(905, 884, 405, 160, 'SWITCH ALLOCATION', 'InputUnit sa_req[10] + OutputUnit crok[5]\n→ SA → sagnt[5], gv[5], Crossbar xsel[5]', '#eee9f6', { titleSize: 13, subSize: 10 })
block(1340, 884, 385, 160, 'CREDIT FLOW · 2 bit × 5', 'cin[5] → OutputUnit credit_in\nInputUnit credit_out → cout[5]', '#eef5f0', { titleSize: 13, subSize: 10 })
text(900, 1085, 'Synthetic AI-authored router proposal · no RTL / protocol sign-off · child module internals are separate detail views', 12, 500, C.muted)
text(900, 1110, 'Base data plane: four independent 5-Net flit families · control endpoints retained in the sidecar · no operation overlay in this image', 12, 500, C.muted)

E.push('</svg>')
const svg = E.join('\n')
const svgBytes = Buffer.from(svg)
const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1800 } }).render().asPng()
fs.writeFileSync(path.join(output, 'direct-plan-overview.svg'), svgBytes)
fs.writeFileSync(path.join(output, 'direct-plan-overview.png'), png)
mapping.diagram_artifacts = {
  svg_sha256: crypto.createHash('sha256').update(svgBytes).digest('hex'),
  png_sha256: crypto.createHash('sha256').update(png).digest('hex'),
}
fs.writeFileSync(path.join(output, 'net-mapping.json'), JSON.stringify(mapping, null, 2) + '\n')
console.log(JSON.stringify({ output, plan: plan.id, instances: module.instances.length, nets: module.nets.length, dataNets: module.nets.length - controlNets.length, controlNets: controlNets.length, coverage: `${assigned.length}/${module.nets.length}` }, null, 2))
