import fs from 'node:fs'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const base = 'samples/astra/l2c-v2-r4'
const bytes = fs.readFileSync(`${base}/circuit.json`)
const circuit = JSON.parse(bytes)
const planPath = `${base}/overview-plan.json`
const planBytes = fs.readFileSync(planPath)
const plan = JSON.parse(planBytes)
const module = circuit.modules.find(m => m.id === 'L2C2')
const instances = new Map(module.instances.map(i => [i.id, i]))
const nets = new Map(module.nets.map(n => [n.id, n]))
const sourceHash = crypto.createHash('sha256').update(bytes).digest('hex')
if (plan.source.sha256 !== sourceHash || plan.source.revision !== circuit.revision || plan.source.module_id !== module.id) throw new Error('Diagram Plan provenance does not match the rendered Circuit IR')
const C = { controlInk: '#64788d', ink: '#18324d', muted: '#536f8b', line: '#426582', request: '#2b6b9d', fill: '#278477', ack: '#9a754e', read: '#725a9a', write: '#b06c36', response: '#a1446d', bg: '#f5f8fb', bank: '#e1f0ed', control: '#eff2f6' }

const interfaceById = new Map(plan.interfaces.map(family => [family.id, family]))
const bankArray = plan.arrays.find(array => array.id === 'bank_array')
if (!bankArray) throw new Error('Diagram Plan has no bank_array')
const bankIndex = new Map(bankArray.members.map(member => [member.instance_id, member.index]))
const presentations = [
  { plan_id: 'bank_requests', id: 'request', color: C.request, label: 'Bank request', detail: 'D1', source: i => `issue.req${i}`, sink: i => `b${i}.req` },
  { plan_id: 'bank_refill_data', id: 'refill', color: C.fill, label: 'Refill data', detail: 'D2', source: i => `fdemux.o${i}`, sink: i => `b${i}.fill` },
  { plan_id: 'bank_writeback_ack', id: 'ack', color: C.ack, label: 'Writeback ack', detail: 'D3', source: i => `akdemux.o${i}`, sink: i => `b${i}.ack` },
  { plan_id: 'bank_read_requests', id: 'read', color: C.read, label: 'Memory read', detail: 'D4', source: i => `b${i}.mrq`, sink: i => `mrd.i${i}` },
  { plan_id: 'bank_writebacks', id: 'write', color: C.write, label: 'Writeback data', detail: 'D5', source: i => `b${i}.mwb`, sink: i => `mwr.i${i}` },
  { plan_id: 'bank_responses', id: 'response', color: C.response, label: 'Bank response', detail: 'D6', source: i => `b${i}.rsp`, sink: i => `reply.rsp${i}` },
]
const families = presentations.map(presentation => {
  const declared = interfaceById.get(presentation.plan_id)
  if (!declared || declared.display !== 'indexed_bundle' || declared.electrical_join !== false || declared.members.length !== 4) throw new Error(`Plan interface ${presentation.plan_id} is missing or not a four-member independent bundle`)
  const members = [...declared.members].sort((a, b) => a.index - b.index)
  if (members.some((member, index) => member.index !== index)) throw new Error(`Plan interface ${presentation.plan_id} has non-contiguous Bank indices`)
  const widths = new Set(members.map(member => {
    const net = nets.get(member.net_id)
    if (!net || net.kind !== 'data' || net.sinks.length !== 1) throw new Error(`Invalid Plan member ${presentation.plan_id}/${member.net_id}`)
    const bankEndpoint = [net.source, ...net.sinks].find(endpoint => bankIndex.has(endpoint.instance_id))
    if (!bankEndpoint || bankIndex.get(bankEndpoint.instance_id) !== member.index) throw new Error(`Plan member ${member.net_id} does not map to Bank ${member.index}`)
    return net.physical_width_bits ?? net.payload_width_bits
  }))
  if (widths.size !== 1) throw new Error(`Plan family ${presentation.plan_id} has mixed bus widths`)
  return { ...presentation, plan_members: members, ids: members.map(member => member.net_id), width: [...widths][0] }
})
const classifiedIds = [...plan.interfaces.flatMap(family => family.members.map(member => member.net_id)), ...plan.singleton_nets, ...plan.hidden_semantic_nets]
if (new Set(classifiedIds).size !== module.nets.length || classifiedIds.length !== module.nets.length || module.nets.some(net => !classifiedIds.includes(net.id))) throw new Error('Diagram Plan does not classify every source Net exactly once')
const ref = ep => `${ep.instance_id ?? '@'}.${ep.port_id}`
const checkNet = (id, source, sinks, width) => {
  const net = nets.get(id)
  if (!net || ref(net.source) !== source || JSON.stringify(net.sinks.map(ref).sort()) !== JSON.stringify([...sinks].sort())) throw new Error(`Source topology mismatch for ${id}`)
  const actualWidth = net.physical_width_bits ?? net.payload_width_bits
  if (actualWidth !== width) throw new Error(`Width mismatch for ${id}: ${actualWidth}/${width}`)
  const port = endpoint => {
    const [instanceId, portId] = endpoint.split('.')
    return instanceId === '@' ? module.ports.find(p => p.id === portId) : instances.get(instanceId)?.ports.find(p => p.id === portId)
  }
  const sourcePort = port(source)
  if (!sourcePort || sourcePort.kind !== 'data' || sourcePort.width_bits !== width || sourcePort.direction !== (source.startsWith('@.') ? 'in' : 'out')) throw new Error(`Source port contract mismatch ${id}`)
  for (const sink of sinks) {
    const sinkPort = port(sink)
    if (!sinkPort || sinkPort.kind !== 'data' || sinkPort.width_bits !== width || sinkPort.direction !== (sink.startsWith('@.') ? 'out' : 'in')) throw new Error(`Sink port contract mismatch ${id}/${sink}`)
  }
}
for (const [id, source, sinks, width] of [
  ['t_q0', 'rq0.out', ['issue.in0', 'bs0.req'], 200], ['t_q1', 'rq1.out', ['issue.in1', 'bs1.req'], 200],
  ['t_o0', 'reply.out0', ['rs0.in'], 144], ['t_o1', 'reply.out1', ['rs1.in'], 144],
  ['t_rsp0', 'rs0.out', ['@.rsp0'], 144], ['t_rsp1', 'rs1.out', ['@.rsp1'], 144],
  ['t_memfill', '@.mem_fill', ['fdemux.in'], 520], ['t_memack', '@.mem_ack', ['akdemux.in'], 8],
  ['t_memrd', 'mrd.o', ['@.mem_rd'], 48], ['t_memwr', 'mwr.o', ['@.mem_wr'], 560],
]) {
  if (![...plan.interfaces.flatMap(family => family.members.map(member => member.net_id)), ...plan.singleton_nets].includes(id)) throw new Error(`Displayed edge ${id} is omitted from the Diagram Plan`)
  checkNet(id, source, sinks, width)
}
const checkControlNet = (id, source, sink, width) => {
  const net = nets.get(id)
  if (!net || net.kind !== 'control' || ref(net.source) !== source || JSON.stringify(net.sinks.map(ref).sort()) !== JSON.stringify([sink])) throw new Error('Control endpoint mismatch ' + id)
  if ((net.physical_width_bits ?? net.payload_width_bits) !== width) throw new Error('Control width mismatch ' + id)
  if (!plan.hidden_semantic_nets.includes(id)) throw new Error('Visible control Net missing from hidden semantic inventory: ' + id)
  const [si, sp] = source.split('.'), [di, dp] = sink.split('.')
  const sourcePort = instances.get(si)?.ports.find(p => p.id === sp), sinkPort = instances.get(di)?.ports.find(p => p.id === dp)
  if (!sourcePort || !sinkPort || sourcePort.kind !== 'control' || sinkPort.kind !== 'control' || sourcePort.direction !== 'out' || sinkPort.direction !== 'in' || sourcePort.width_bits !== width || sinkPort.width_bits !== width) throw new Error('Control port contract mismatch ' + id)
}
const controlRoutes = [
  { id: 't_sel0', source_instance: 'bs0', sink_instance: 'issue', points: [[420,269],[445,269],[445,475],[344,475],[344,500]], label: 'SEL0 · 2b', label_at: [451,328] },
  { id: 't_sel1', source_instance: 'bs1', sink_instance: 'issue', points: [[420,389],[465,389],[465,460],[385,460],[385,500]], label: 'SEL1 · 2b', label_at: [471,435] },
]
const routeRect = id => id === 'bs0' ? { x:265, y:230, w:155, h:78 } : id === 'bs1' ? { x:265, y:350, w:155, h:78 } : { x:270, y:500, w:185, h:90 }
const onBoxEdge = (point, r) => { const [x,y]=point; return ((x===r.x || x===r.x+r.w) && y>=r.y && y<=r.y+r.h) || ((y===r.y || y===r.y+r.h) && x>=r.x && x<=r.x+r.w) }
for (const route of controlRoutes) {
  const [source, end] = [route.points[0], route.points.at(-1)]
  if (!onBoxEdge(source, routeRect(route.source_instance)) || !onBoxEdge(end, routeRect(route.sink_instance))) throw new Error('Control route endpoint is not on its visible resource boundary: ' + route.id)
  if (route.points.slice(1).some((p,i) => p[0] !== route.points[i][0] && p[1] !== route.points[i][1])) throw new Error('Control route is not orthogonal: ' + route.id)
  checkControlNet(route.id, route.source_instance + '.sel', 'issue.' + (route.id === 't_sel0' ? 'sel0' : 'sel1'), 2)
}

const map = []
for (const f of families) for (let i = 0; i < 4; i++) {
  const n = nets.get(f.ids[i])
  if (!n || n.kind !== 'data' || n.sinks.length !== 1) throw new Error(`Invalid family member ${f.ids[i]}`)
  const source = ref(n.source), sink = ref(n.sinks[0]), width = n.physical_width_bits ?? n.payload_width_bits
  if (source !== f.source(i) || sink !== f.sink(i) || width !== f.width || f.plan_members[i].net_id !== n.id) throw new Error(`Endpoint/index/width mismatch ${f.ids[i]}: ${source} -> ${sink}, ${width}`)
  const [si, sp] = source.split('.'), [di, dp] = sink.split('.')
  const sourcePort = instances.get(si)?.ports.find(p => p.id === sp)
  const sinkPort = instances.get(di)?.ports.find(p => p.id === dp)
  if (!sourcePort || !sinkPort || sourcePort.direction !== 'out' || sinkPort.direction !== 'in' || sourcePort.width_bits !== width || sinkPort.width_bits !== width) throw new Error(`Port contract mismatch ${f.ids[i]}`)
  map.push({ family: f.id, index: i, detail_view: f.detail, net_id: n.id, width_bits: width, source, sink })
}

const W = 1800, H = 1300, e = []
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const text = (x, y, s, size = 18, color = C.ink, weight = 500, anchor = 'middle') => e.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(s)}</text>`)
const rect = (x, y, w, h, fill = 'white', stroke = C.ink, rx = 10, sw = 2) => e.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`)
const box = (x, y, w, h, title, detail, fill = 'white', stroke = C.ink) => { rect(x, y, w, h, fill, stroke, 10, 2); text(x + w / 2, y + h / 2 - 3, title, 20, C.ink, 700); text(x + w / 2, y + h / 2 + 24, detail, 15, C.muted) }
const arrow = (d, color, width = 4) => e.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" marker-end="url(#a-${color.slice(1)})"/>`)
const defs = [...new Set(families.map(f => f.color))].map(c => `<marker id="a-${c.slice(1)}" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="${c}"/></marker>`).join('')
e.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}<marker id="a-control" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0 0 L9 4.5 L0 9 Z" fill="${C.controlInk}"/></marker></defs><rect width="100%" height="100%" fill="white"/><rect width="1800" height="100" fill="#edf3f9"/>`)
text(40, 42, 'L2 Cache Controller · Architecture overview', 30, C.ink, 700, 'start')
text(40, 74, 'Accepted r4 top-level Circuit IR · data-path overview · each indexed bus represents four independent Net members', 16, C.muted, 500, 'start')
text(1750, 44, 'VIEW 00', 18, C.ink, 700, 'end'); text(1750, 74, 'Detail sheets D1–D6', 14, C.muted, 500, 'end')

// Request/admission resources: the two FIFO outputs are shared with bank-select logic in the source IR.
rect(45, 165, 420, 315, C.bg, '#91a9be', 14, 2); text(68, 198, 'REQUEST ADMISSION', 15, C.muted, 700, 'start')
box(75, 230, 130, 78, 'Req FIFO 0', '4 × 200b', '#e7e4f1')
box(75, 350, 130, 78, 'Req FIFO 1', '4 × 200b', '#e7e4f1')
box(265, 230, 155, 78, 'Bank select 0', 'PA[7:6]', C.bg)
box(265, 350, 155, 78, 'Bank select 1', 'PA[7:6]', C.bg)
box(270, 500, 185, 90, 'Bank dispatch', '2 requesters × 4 banks · RR', '#fff0d4')
arrow('M205 268 H265', C.request, 3); arrow('M205 388 H265', C.request, 3)
arrow('M220 268 V530 H270', C.request, 3); arrow('M240 388 V560 H270', C.request, 3)
for (const route of controlRoutes) {
  const d = route.points.slice(1).reduce((path, p, i) => path + (p[1] === route.points[i][1] ? ' H' + p[0] : ' V' + p[1]), 'M' + route.points[0][0] + ' ' + route.points[0][1])
  e.push('<path d="'+d+'" fill="none" stroke="'+C.controlInk+'" stroke-width="2.5" stroke-dasharray="8 6" marker-end="url(#a-control)"/>')
  text(route.label_at[0], route.label_at[1], route.label, 11, C.controlInk, 600, 'start')
}
e.push('<circle cx="220" cy="268" r="5" fill="'+C.request+'" stroke="'+C.request+'" stroke-width="3"/><circle cx="240" cy="388" r="5" fill="'+C.request+'" stroke="'+C.request+'" stroke-width="3"/>')

// Memory-side resources.
rect(1400, 155, 380, 440, C.bg, '#91a9be', 14, 2); text(1420, 188, 'MEMORY INTERFACE', 15, C.muted, 700, 'start')
box(1435, 220, 150, 68, 'Fill DEMUX', '1 → 4 by bank ID', '#fff0d4')
box(1435, 325, 150, 68, 'Ack DEMUX', '1 → 4 by bank ID', '#fff0d4')
box(1435, 440, 150, 68, 'Read arbiter', '4 → 1 · RR', '#fff0d4')
box(1635, 440, 145, 68, 'Memory port', '48b read', '#e7e4f1')
box(1435, 530, 150, 60, 'Write arbiter', '4 → 1 · RR', '#fff0d4')
box(1635, 530, 145, 60, 'Memory port', '560b write', '#e7e4f1')
box(1635, 220, 145, 68, 'Memory fill', '520b input', '#e7e4f1')
box(1635, 325, 145, 68, 'Memory ack', '8b input', '#e7e4f1')
arrow('M1635 254 H1585', C.fill, 3); arrow('M1635 359 H1585', C.ack, 3)
arrow('M1585 474 H1635', C.read, 3); arrow('M1585 560 H1635', C.write, 3)

// The repeated resource is intentionally a macro in this overview; member endpoints are expanded on D1–D6.
rect(675, 265, 510, 425, C.bank, '#6fa69d', 14, 3); text(930, 305, 'L2 BANK ARRAY', 23, C.ink, 700)
text(897, 333, '4 ordered instances · 32 KiB / bank · 8 MSHR / bank', 15, C.muted)
for (let i = 0; i < 4; i++) { rect(720 + i * 94, 355, 82, 72, 'white', '#6fa69d', 7, 2); text(761 + i * 94, 385, `Bank ${i}`, 15, C.ink, 700); text(761 + i * 94, 409, '32 KiB', 12, C.muted) }
text(897, 455, 'Each interface bus has four independent members', 14, C.ink, 600)
text(897, 480, 'Member i connects only to Bank i (expanded on D1–D6)', 13, C.muted)
for (const [y, label, color] of [[520, 'FILL [0:3]', C.fill], [570, 'ACK [0:3]', C.ack], [620, 'MRQ [0:3]', C.read], [660, 'MWB [0:3]', C.write]]) {
  e.push(`<path d="M1118 ${y} h14" stroke="${color}" stroke-width="6"/>`)
  text(1110, y + 5, label, 12, color, 700, 'end')
}
e.push(`<path d="M675 600 h-14" stroke="${C.request}" stroke-width="6"/>`); text(650, 578, 'REQ [0:3]', 12, C.request, 700, 'end')
e.push(`<path d="M897 688 v14" stroke="${C.response}" stroke-width="6"/>`)

// Six abstract bundle connections. Each is source-checked above; the references identify the endpoint-expanded sheet.
const bus = (d, color) => arrow(d, color, 4)
bus('M455 545 H610 V600 H675', C.request)
bus('M1435 254 H1240 V520 H1185', C.fill)
bus('M1435 359 H1280 V570 H1185', C.ack)
bus('M1185 620 H1320 V474 H1435', C.read)
bus('M1185 660 H1360 V560 H1435', C.write)

// Response egress in the source topology.
rect(440, 745, 920, 355, C.bg, '#91a9be', 14, 2); text(464, 778, 'RESPONSE EGRESS', 15, C.muted, 700, 'start')
box(790, 810, 230, 68, 'Response arbiter', '4 Banks → 2 requesters · RR', '#fff0d4')
box(555, 895, 160, 62, 'Rsp FIFO 0', '4 × 144b', '#e7e4f1')
box(1095, 895, 160, 62, 'Rsp FIFO 1', '4 × 144b', '#e7e4f1')
box(555, 1025, 120, 58, 'Rsp 0', '144b', '#e7e4f1'); box(1095, 1025, 120, 58, 'Rsp 1', '144b', '#e7e4f1')
bus('M897 690 V735 H905 V810', C.response)
rect(1085, 754, 235, 34, 'white', C.response, 6, 1.5); text(1202, 777, '4 × 144b Bank response · D6', 12, C.ink, 600)
arrow('M790 845 H715 V895', C.response, 3); arrow('M1020 845 H1095 V895', C.response, 3)
arrow('M635 957 V1025', C.response, 2); arrow('M1175 957 V1025', C.response, 2)
text(905, 980, 'Each FIFO output maps to its matching requester port', 13, C.muted)

// Explicit view-set contract rather than pretending this macro sheet expands every endpoint.
rect(45, 1110, 1710, 170, '#f7f9fb', '#91a9be', 12, 2)
text(70, 1145, 'VIEW CONTRACT', 15, C.ink, 700, 'start')
text(70, 1176, 'Data-path overview plus the two bank-select control paths; remaining control/state paths are not shown.', 15, C.ink, 500, 'start')
text(70, 1204, 'D1 Request 4 Nets × 200 bits · D2 Refill 4 × 520 · D3 Ack 4 × 8 · D4 Read 4 × 48 · D5 Writeback 4 × 560 · D6 Response 4 × 144 bits.', 14, C.muted, 500, 'start')
text(70, 1232, 'Each detail sheet names all four Net IDs and exact source/sink ports; width and Net ID are not encoded by the colored trunk.', 14, C.muted, 500, 'start')
text(70, 1260, 'Control/state topology: 66 source Nets are inventoried in control-topology.json; a readable control view is still pending.', 14, C.muted, 500, 'start')
e.push('</svg>')

const svg = e.join('\n')
const out = `${base}/artifacts/direct-overview-r7`
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(`${out}/diagram.svg`, svg)
const png = new Resvg(svg).render().asPng()
fs.writeFileSync(`${out}/diagram.png`, png)
const imageHash = crypto.createHash('sha256').update(png).digest('hex')
const netMap = { control_routes: controlRoutes, source_revision: circuit.revision, source_sha256: sourceHash, plan_path: planPath, plan_sha256: crypto.createHash('sha256').update(planBytes).digest('hex'), image_sha256: imageHash, abstraction: 'four-Bank macro; six indexed interface families expanded by D1-D6', bundles: families.map(f => ({ family: f.id, label: f.label, detail_view: f.detail, width_bits_per_member: f.width, member_count: 4, members: map.filter(n => n.family === f.id) })) }
fs.writeFileSync(`${out}/net-map.json`, JSON.stringify(netMap, null, 2) + '\n')
const reviewPath = `${out}/independent-review-20261214.json`
const review = fs.existsSync(reviewPath) ? JSON.parse(fs.readFileSync(reviewPath, 'utf8')) : null
const checks = { status: 'PASS_PLAN_DRIVEN_BUNDLE_SELECTION_AND_SOURCE_ENDPOINT_WIDTH_PORT_CHECKS', plan_path: planPath, plan_sha256: crypto.createHash('sha256').update(planBytes).digest('hex'), source_sha256: sourceHash, image_sha256: imageHash, indexed_member_mappings: map.length, additional_displayed_edges_checked: 10, source_net_plan_coverage: classifiedIds.length, family_count: families.length, resource_geometry_overlap_check: 'NOT_RUN', control_net_count: module.nets.filter(n => n.kind === 'control').length, control_route_geometry: 'PASS_2_ORTHOGONAL_ROUTES_ANCHORED_TO_RESOURCE_BOX_EDGES', control_view: 'T_SEL0_T_SEL1_DISPLAYED_AND_SOURCE_CHECKED; OTHER_CONTROL_NETS_NOT_RENDERED', visual_review: review?.image_sha256 === imageHash ? review.result : 'PENDING' }
fs.writeFileSync(`${out}/validation.json`, JSON.stringify(checks, null, 2) + '\n')
const reviewStatus = review?.image_sha256 === imageHash ? `Independent blind review: ${review.result}.` : 'Independent blind image review pending.'
fs.writeFileSync(`${out}/README.md`, `# L2C r4 architecture overview R7\n\nReproduce with \`node samples/astra/l2c-v2-r4/render-overview-r7.mjs\`. Source SHA-256: ${sourceHash}; Plan SHA-256: ${crypto.createHash('sha256').update(planBytes).digest('hex')}; PNG SHA-256: ${imageHash}.\n\nThe renderer consumes overview-plan.json: it derives the six indexed family memberships, checks the 110-Net partition and resolves every family member against the declared Bank array and Circuit IR endpoints/widths. Ten additional displayed data edges are checked against source port contracts. D1–D6 expand the indexed members. The R7 renderer is an AI-authored, fixture-specific direct-SVG experiment, not the production placer/router or a generic Plan executor. It checks Plan-to-Circuit IR endpoints and verifies both drawn select routes are orthogonal and touch their declared source/destination box edges.\n\n${reviewStatus}\n\nLimitations: the overview abstracts four Bank instances and six data families; only the two bank-select control Nets are drawn (64 other control Nets remain inventoried, not visualized); external requester boundary arrows and Bank-internal details are omitted. Automated geometry-overlap checking is not implemented. See validation.json, net-map.json, and independent-review-20261214.json.\n`)
console.log(JSON.stringify({ ...checks, output: out }, null, 2))
