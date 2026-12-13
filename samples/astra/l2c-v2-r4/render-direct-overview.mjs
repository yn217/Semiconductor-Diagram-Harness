import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const root = process.cwd()
const base = 'samples/astra/l2c-v2-r4'
const circuitBytes = fs.readFileSync(path.join(root, base, 'circuit.json'))
const planBytes = fs.readFileSync(path.join(root, base, 'overview-plan.json'))
const circuit = JSON.parse(circuitBytes)
const plan = JSON.parse(planBytes)
const module = circuit.modules.find((item) => item.id === plan.source.module_id)
const netById = new Map(module.nets.map((net) => [net.id, net]))
const instanceById = new Map(module.instances.map((instance) => [instance.id, instance]))
const terminalId = (terminal) => `${terminal.instance_id ?? '@'}.${terminal.port_id}`
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

const colors = {
  ink: '#17324d', muted: '#54708c', border: '#8ca4ba', paper: '#ffffff', header: '#edf3f9',
  admission: '#eaf1f8', memory: '#f1eef8', completion: '#eef5ec', bank: '#deefec',
  requester: '#e7e4f1', arbiter: '#fff0d4', request: '#356da2', response: '#a56636',
  read: '#795f9b', write: '#b06c36', refill: '#218378', ack: '#8a7052', state: '#536777',
}
const bundleStyle = {
  request_ingress: colors.request,
  request_heads: colors.request,
  bank_requests: colors.request,
  bank_responses: colors.response,
  response_egress: colors.response,
  bank_read_requests: colors.read,
  bank_writebacks: colors.write,
  bank_refill_data: colors.refill,
  bank_writeback_ack: colors.ack,
}

const dimensions = { width: 2240, height: 1460 }
const elements = []
const resourceGeometry = new Map()
const block = (id, x, y, w, h, fill, title, subtitle = '', kind = 'resource', font = 17) => {
  const inst = instanceById.get(id)
  if (!inst) throw new Error(`Diagram block has no source instance: ${id}`)
  if (resourceGeometry.has(id)) throw new Error(`Duplicate rendered resource ${id}`)
  resourceGeometry.set(id, { x, y, w, h })
  const detail = subtitle ? `<text x="${x + w / 2}" y="${y + h / 2 + 23}" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" fill="${colors.muted}">${esc(subtitle)}</text>` : ''
  const titleSize = Math.min(font, Math.max(12, Math.floor((w - 18) / Math.max(1, title.length * 0.57))))
  const shape = kind === 'demux'
    ? `<path d="M${x},${y} H${x + w - 13} L${x + w},${y + h / 2} L${x + w - 13},${y + h} H${x} Z" fill="${fill}" stroke="${colors.ink}" stroke-width="2"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${kind === 'fifo' ? 4 : 7}" fill="${fill}" stroke="${colors.ink}" stroke-width="2"/>`
  const rails = kind === 'fifo'
    ? `<path d="M${x + 8},${y + 5} V${y + h - 5} M${x + 14},${y + 5} V${y + h - 5}" stroke="${colors.ink}" stroke-width="1.4"/>`
    : ''
  elements.push(`<g data-instance-id="${esc(id)}" data-type="${esc(inst.type)}" aria-label="${esc(id)} ${esc(title)}">${shape}${rails}<text x="${x + w / 2}" y="${y + h / 2 - (subtitle ? 2 : -5)}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${titleSize}" font-weight="700" fill="${colors.ink}">${esc(title)}</text>${detail}</g>`)
}
const boundary = (id, x, y, w, h, title, subtitle, direction) => {
  const arrow = direction === 'in' ? `<path d="M${x + 12},${y + h / 2} H${x + 29}" stroke="${colors.ink}" stroke-width="2" marker-end="url(#arrow-ink)"/>` : `<path d="M${x + w - 29},${y + h / 2} H${x + w - 12}" stroke="${colors.ink}" stroke-width="2" marker-end="url(#arrow-ink)"/>`
  elements.push(`<g data-boundary-port="${esc(id)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="#fff" stroke="${colors.ink}" stroke-width="2"/>${arrow}<text x="${x + w / 2}" y="${y + 25}" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="${colors.ink}">${esc(title)}</text><text x="${x + w / 2}" y="${y + 45}" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">${esc(subtitle)}</text></g>`)
}
const text = (x, y, label, size = 14, color = colors.ink, weight = 500, anchor = 'middle') => elements.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(label)}</text>`)
const drawPath = (id, d, color = colors.ink, width = 2.5, arrow = true, dash = '') => elements.push(`<path data-net-id="${esc(id)}" d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''} ${arrow ? 'marker-end="url(#arrow-' + color.slice(1) + ')"' : ''}/>`)
const frame = (id, x, y, w, h, label, fill) => elements.push(`<g data-function-group="${esc(id)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" fill-opacity="0.38" stroke="${colors.border}" stroke-width="2" stroke-dasharray="8 6"/><rect x="${x + 16}" y="${y - 12}" width="${label.length * 9 + 28}" height="26" rx="4" fill="${colors.paper}"/><text x="${x + 28}" y="${y + 7}" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="${colors.muted}">${esc(label.toUpperCase())}</text></g>`)
const busGlyph = (family, d, xLabel, yLabel, label, side = 'middle') => {
  const data = plan.interfaces.find((item) => item.id === family)
  if (!data) throw new Error(`Unknown interface family ${family}`)
  const ids = data.members.map((member) => member.net_id)
  const color = bundleStyle[family]
  elements.push(`<g data-interface-family="${esc(family)}" data-net-ids="${ids.join(' ')}" data-electrical-join="false"><path d="${d}" fill="none" stroke="${color}" stroke-width="3.4" stroke-linecap="round" marker-end="url(#arrow-${color.slice(1)})"/><path d="M${xLabel - 8},${yLabel + 6} l8,-13 M${xLabel + 2},${yLabel + 6} l8,-13" stroke="${color}" stroke-width="1.7"/><rect x="${side === 'start' ? xLabel - 4 : xLabel - label.length * 3.6 - 10}" y="${yLabel - 16}" width="${label.length * 7.2 + 20}" height="22" rx="4" fill="#fff"/><text x="${xLabel}" y="${yLabel}" text-anchor="${side === 'start' ? 'start' : 'middle'}" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${color}">${esc(label)}</text></g>`)
}
const reg = (id, x, y, owner) => {
  block(id, x, y, 110, 48, '#f1f4f6', 'RR pointer', '4-bit state', 'resource', 12)
  const netOut = owner === 'mrd' ? 't_mrn' : owner === 'mwr' ? 't_mwn' : owner === 'reply' ? 't_rpn' : 't_isn'
  const netBack = owner === 'mrd' ? 't_mrp' : owner === 'mwr' ? 't_mwp' : owner === 'reply' ? 't_rpp' : 't_isp'
  drawPath(netOut, `M${x},${y + 17} H${x - 20} V${y - 14} H${x - 1}`, colors.state, 1.7, true, '4 3')
  drawPath(netBack, `M${x + 110},${y + 33} H${x + 130} V${y + 64} H${x + 1}`, colors.state, 1.7, true, '4 3')
}
function esc(value) { return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;') }

elements.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${dimensions.width}" height="${dimensions.height}" viewBox="0 0 ${dimensions.width} ${dimensions.height}"><defs>${Object.entries(colors).map(([key, color]) => `<marker id="arrow-${color.slice(1)}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="${color}"/></marker>`).join('')}</defs><rect width="${dimensions.width}" height="${dimensions.height}" fill="${colors.paper}"/>`)
elements.push(`<metadata data-circuit-revision="${esc(circuit.revision)}" data-circuit-sha256="${sha256(circuitBytes)}" data-plan-sha256="${sha256(planBytes)}" data-view="architecture-overview"/>`)
elements.push(`<rect width="${dimensions.width}" height="100" fill="${colors.header}"/><text x="42" y="43" font-family="Arial,sans-serif" font-size="28" font-weight="700" fill="${colors.ink}">L2 Cache Controller · r4</text><text x="42" y="75" font-family="Arial,sans-serif" font-size="15" fill="${colors.muted}">Top-level architecture overview · 2 requesters · 4 × Bank2 · 32 KiB / bank · modeled IR, not RTL signoff</text><text x="2198" y="44" text-anchor="end" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="${colors.muted}">METHOD B</text><text x="2198" y="72" text-anchor="end" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">direct SVG · no placement Engine</text>`)

// Functional frames reflect the source module's three existing groups.
frame('g_front', 40, 310, 650, 610, 'Admission', colors.admission)
frame('g_lower', 1515, 255, 675, 720, 'Memory side', colors.memory)
frame('g_egress', 700, 1060, 1490, 310, 'Response egress', colors.completion)

// Every top-level resource is shown; Bank2's four same-type instances are laid out as an ordered macro with four identifiable member rows.
boundary('@.req0', 40, 400, 125, 58, 'Req 0', '200 bit', 'in')
boundary('@.req1', 40, 660, 125, 58, 'Req 1', '200 bit', 'in')
block('rq0', 195, 405, 150, 54, colors.requester, 'Req FIFO 0', 'request queue', 'fifo')
block('rdy0', 365, 405, 155, 54, '#f5f7f9', 'Ready 0', 'NOT full', 'resource', 14)
block('bs0', 535, 405, 130, 54, colors.arbiter, 'Bank select 0', 'PA[7:6]', 'resource', 13)
block('rq1', 195, 665, 150, 54, colors.requester, 'Req FIFO 1', 'request queue', 'fifo')
block('rdy1', 365, 665, 155, 54, '#f5f7f9', 'Ready 1', 'NOT full', 'resource', 14)
block('bs1', 535, 665, 130, 54, colors.arbiter, 'Bank select 1', 'PA[7:6]', 'resource', 13)
block('issue', 370, 790, 265, 70, colors.arbiter, 'Bank dispatch', 'shared 2-requester RR', 'resource', 17)
block('rp_issue', 430, 870, 145, 42, '#f1f4f6', 'RR state', 'rp_issue · 4b', 'resource', 13)

boundary('@.mem_fill', 1550, 300, 145, 58, 'Mem fill', '520 bit', 'in')
boundary('@.mem_ack', 1550, 510, 145, 58, 'Mem ack', '8 bit', 'in')
block('fdemux', 1730, 292, 170, 68, colors.arbiter, 'Fill DEMUX', '1 → 4 banks', 'demux', 16)
block('akdemux', 1730, 500, 170, 68, colors.arbiter, 'Ack DEMUX', '1 → 4 banks', 'demux', 16)
block('mrd', 1730, 645, 175, 70, colors.arbiter, 'Mem read arb', '4 → 1 · 48b', 'resource', 15)
block('rp_mrd', 1745, 730, 145, 42, '#f1f4f6', 'RR state', 'rp_mrd · 2b', 'resource', 13)
block('mwr', 1730, 815, 175, 70, colors.arbiter, 'Mem write arb', '4 → 1 · 560b', 'resource', 15)
block('rp_mwr', 1745, 900, 145, 42, '#f1f4f6', 'RR state', 'rp_mwr · 2b', 'resource', 13)
boundary('@.mem_rd', 1970, 650, 190, 58, 'Memory read', '48 bit', 'out')
boundary('@.mem_wr', 1970, 820, 190, 58, 'Memory write', '560 bit', 'out')

// The dotted bank array preserves the index order and makes each member resource visible.
elements.push(`<g data-array-id="bank_array" data-instance-ids="b0 b1 b2 b3" data-electrical-join="false"><rect x="770" y="355" width="650" height="610" rx="14" fill="${colors.bank}" fill-opacity="0.25" stroke="#4f948a" stroke-width="2.5" stroke-dasharray="9 6"/><rect x="790" y="342" width="335" height="28" rx="4" fill="#fff"/><text x="805" y="362" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="#286b65">BANK ARRAY · 4 × Bank2 · ordered index</text>`)
for (let i = 0; i < 4; i++) {
  const id = `b${i}`
  const y = 390 + i * 132
  block(id, 840, y, 500, 100, colors.bank, `Bank ${i}`, `Bank2 · 32 KiB · 8 MSHR`, 'resource', 18)
  text(1318, y + 58, `[${i}]`, 12, '#39746f', 700, 'end')
}
elements.push('</g>')

// Egress resources and the two independent requester response interfaces.
block('reply', 780, 1120, 250, 72, colors.arbiter, 'Response arb', '4 banks → 2 requesters', 'resource', 16)
block('rp_reply', 810, 1210, 165, 44, '#f1f4f6', 'RR state', 'rp_reply · 4b', 'resource', 13)
block('rs0', 1350, 1100, 195, 64, colors.requester, 'Rsp FIFO 0', '144-bit response', 'fifo')
block('rsv0', 1580, 1108, 160, 50, '#f5f7f9', 'Rsp valid 0', 'NOT empty', 'resource', 13)
boundary('@.rsp0', 1955, 1102, 205, 58, 'Rsp 0', '144 bit', 'out')
block('rs1', 1350, 1245, 195, 64, colors.requester, 'Rsp FIFO 1', '144-bit response', 'fifo')
block('rsv1', 1580, 1253, 160, 50, '#f5f7f9', 'Rsp valid 1', 'NOT empty', 'resource', 13)
boundary('@.rsp1', 1955, 1247, 205, 58, 'Rsp 1', '144 bit', 'out')

// Compact direct bundle glyphs. A glyph is a display family, not an electrical net join;
// the independent member IDs, endpoints, widths and indexes are attached in the sidecar.
busGlyph('request_ingress', 'M165 429 H195', 179, 396, 'req0 · 200b', 'middle')
busGlyph('request_ingress', 'M165 689 H195', 179, 652, 'req1 · 200b', 'middle')
busGlyph('request_heads', 'M345 432 H370 V805', 360, 755, '2 indexed request heads · 200b each', 'start')
busGlyph('bank_requests', 'M635 825 H770', 700, 805, '4 independent nets · 200b each · index 0..3', 'middle')
busGlyph('bank_responses', 'M1420 920 H1460 V1155 H1030', 1250, 1028, '4 independent nets · 144b each · index 0..3', 'middle')
busGlyph('response_egress', 'M1030 1155 H1350', 1180, 1132, '2 indexed outputs · 144b each', 'middle')
busGlyph('bank_read_requests', 'M1420 620 H1730 V680', 1570, 607, '4 independent nets · 48b each · index 0..3', 'middle')
busGlyph('bank_writebacks', 'M1420 760 H1730 V850', 1570, 744, '4 independent nets · 560b each · index 0..3', 'middle')
busGlyph('bank_refill_data', 'M1730 326 H1665 V375 H1420', 1545, 377, '4 independent nets · 520b each · index 0..3', 'middle')
busGlyph('bank_writeback_ack', 'M1730 534 H1660 V948 H1420', 1540, 934, '4 independent nets · 8b each · index 0..3', 'middle')

// Singleton data Nets: external outputs plus four separate RR Q/next-state pairs.
const drawSingleton = (netId, d, color = colors.state, width = 1.8, arrow = true, dash = '') => {
  const net = netById.get(netId)
  if (!net) throw new Error(`Missing singleton source Net ${netId}`)
  drawPath(netId, d, color, width, arrow, dash)
}
drawSingleton('t_memfill', 'M1695 329 H1730', colors.refill, 2.2)
drawSingleton('t_memack', 'M1695 539 H1730', colors.ack, 2.2)
drawSingleton('t_memrd', 'M1905 680 H1970', colors.read, 2.2)
drawSingleton('t_memwr', 'M1905 850 H1970', colors.write, 2.2)
drawSingleton('t_rsp0', 'M1545 1132 H1580', colors.response, 2.2)
drawSingleton('t_rsp1', 'M1545 1277 H1580', colors.response, 2.2)

// Local pointer-state data is present in the source and shown close to each owning arbiter.
// Each pair has its own stable IDs in net-map.json; short dashed stubs identify state feedback.
const pointerAnchors = [
  ['rp_issue', 430, 870, 'issue', 500, 860],
  ['rp_mrd', 1745, 730, 'mrd', 1818, 715],
  ['rp_mwr', 1745, 900, 'mwr', 1818, 885],
  ['rp_reply', 810, 1210, 'reply', 905, 1192],
]
for (const [id, x, y, owner, ox, oy] of pointerAnchors) {
  const netOut = owner === 'mrd' ? 't_mrn' : owner === 'mwr' ? 't_mwn' : owner === 'reply' ? 't_rpn' : 't_isn'
  const netBack = owner === 'mrd' ? 't_mrp' : owner === 'mwr' ? 't_mwp' : owner === 'reply' ? 't_rpp' : 't_isp'
  drawSingleton(netOut, `M${ox} ${oy} H${x} V${y + 12}`, colors.state, 1.6, true, '4 3')
  drawSingleton(netBack, `M${x + 145} ${y + 32} H${x + 160} V${oy + 18} H${ox + 1}`, colors.state, 1.6, true, '4 3')
}

// Ready/valid compute nodes are real resources; their control-only Nets remain hidden in the base view.
elements.push(`<path d="M345 432 H356 M345 692 H356 M1545 1132 H1570 M1545 1277 H1570" stroke="${colors.border}" stroke-width="1.5" stroke-dasharray="3 4"/>`)
text(265, 485, 'Ready summary; full/valid control wires are omitted in this data-path view', 11, colors.muted, 500)
text(1510, 1192, 'Valid summary; response control wires are retained in IR/sidecar', 11, colors.muted, 500)

// Indexed families and visible singleton mappings must partition all source Nets exactly once.
const familyNetIds = plan.interfaces.flatMap((family) => family.members.map((member) => member.net_id))
const singletonNetIds = plan.singleton_nets
const hiddenNetIds = plan.hidden_semantic_nets
const assigned = [...familyNetIds, ...singletonNetIds, ...hiddenNetIds]
if (new Set(assigned).size !== module.nets.length || module.nets.some((net) => !assigned.includes(net.id))) throw new Error(`Plan Net partition mismatch ${new Set(assigned).size}/${module.nets.length}`)
if (resourceGeometry.size !== module.instances.length || module.instances.some((instance) => !resourceGeometry.has(instance.id))) throw new Error(`Rendered resource coverage mismatch ${resourceGeometry.size}/${module.instances.length}`)
const rectangles = [...resourceGeometry.entries()]
const overlaps = []
for (let i = 0; i < rectangles.length; i++) for (let j = i + 1; j < rectangles.length; j++) {
  const [aId, a] = rectangles[i], [bId, b] = rectangles[j]
  if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) overlaps.push([aId, bId])
}
if (overlaps.length) throw new Error(`Resource-box overlap: ${JSON.stringify(overlaps)}`)

// Visible geometry is an overview abstraction; individual bundle member pins are disclosed in the sidecar and require the expanded detail view.
const interfaces = plan.interfaces.map((family) => ({
  id: family.id,
  electrical_join: false,
  display: 'indexed family glyph at the architectural group boundary; individual member strokes are abstracted in this overview',
  members: family.members.map(({ net_id, index }) => {
    const net = netById.get(net_id)
    if (!net) throw new Error(`${family.id}: missing Net ${net_id}`)
    return { net_id, index, width_bits: net.physical_width_bits ?? net.width_bits, source: terminalId(net.source), sinks: net.sinks.map(terminalId) }
  }),
}))
const singletonMap = plan.singleton_nets.map((net_id) => {
  const net = netById.get(net_id)
  return { net_id, kind: net.kind, width_bits: net.physical_width_bits ?? net.width_bits, source: terminalId(net.source), sinks: net.sinks.map(terminalId) }
})
const hiddenMap = plan.hidden_semantic_nets.map((net_id) => {
  const net = netById.get(net_id)
  return { net_id, kind: net.kind, width_bits: net.physical_width_bits ?? net.width_bits, source: terminalId(net.source), sinks: net.sinks.map(terminalId) }
})

elements.push(`<g aria-label="legend"><rect x="45" y="1390" width="2150" height="50" rx="8" fill="#f7f9fb" stroke="${colors.border}"/><text x="70" y="1421" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${colors.ink}">INDEXED BUNDLE:</text><text x="212" y="1421" font-family="Arial,sans-serif" font-size="13" fill="${colors.ink}">each family contains independent Nets; no electrical join. Exact Net ID, index, endpoint and width are listed in net-map.json.</text><text x="2170" y="1421" text-anchor="end" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">66 control Nets hidden from view, retained in IR</text></g></svg>`)
const svg = elements.join('\n')
const outDir = path.join(root, base, 'artifacts/direct-overview-r1')
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'diagram.svg'), svg)
fs.writeFileSync(path.join(outDir, 'diagram.png'), new Resvg(svg, { fitTo: { mode: 'width', value: dimensions.width } }).render().asPng())
const netMap = {
  status: 'PASS_PLAN_TO_SOURCE_NET_PARTITION_ONLY',
  method: 'B direct SVG; authored coordinates and SVG primitives; production placement/router bypassed',
  source: { path: plan.source.path, revision: circuit.revision, sha256: sha256(circuitBytes), module: module.id },
  plan_sha256: sha256(planBytes),
  view: { purpose: plan.view.purpose, scope: plan.view.scope, abstraction: plan.view.abstraction },
  resource_map: Object.fromEntries([...resourceGeometry.keys()].map((id) => [id, { instance_id: id, type: instanceById.get(id).type, displayed_as: /^b[0-3]$/.test(id) ? 'indexed Bank Array member row' : 'individual symbol' }])),
  interfaces,
  singleton_nets: singletonMap,
  hidden_semantic_nets: hiddenMap,
  source_net_partition: { source_count: module.nets.length, indexed_family_members: familyNetIds.length, singleton_count: singletonNetIds.length, hidden_semantic_count: hiddenNetIds.length, total: assigned.length, unique: new Set(assigned).size },
  geometry: { resource_boxes: resourceGeometry.size, resource_box_overlaps: overlaps, bundle_member_terminal_geometry: 'abstracted to the Bank Array/interface group boundary in this overview; use expanded detail for individual port geometry' },
  limitations: ['Fixture IR is synthetic and not RTL/signoff verified.', 'Bundle family placement is an overview glyph; member-to-port route geometry is not shown individually.', 'Arbiter implementation details and all control Nets are not expanded in this view.', 'No independent image-only review has been completed yet.'],
}
fs.writeFileSync(path.join(outDir, 'net-map.json'), `${JSON.stringify(netMap, null, 2)}\n`)
fs.writeFileSync(path.join(outDir, 'validation.json'), `${JSON.stringify({
  status: 'PASS_PLAN_TO_SOURCE_NET_PARTITION_AND_RESOURCE_BOX_OVERLAP_CHECK_ONLY',
  source_sha256: sha256(circuitBytes),
  source_instances: module.instances.length,
  rendered_instance_members: resourceGeometry.size,
  source_nets: module.nets.length,
  partitioned_nets: assigned.length,
  unique_nets: new Set(assigned).size,
  indexed_families: plan.interfaces.length,
  indexed_nets: familyNetIds.length,
  singleton_nets: singletonNetIds.length,
  hidden_control_nets: hiddenNetIds.length,
  resource_box_overlaps: overlaps,
  image_review: 'NOT_REVIEWED',
  endpoint_geometry: 'overview family glyphs map to group/interface boundaries; member-port geometry is not proven by this validator',
}, null, 2)}\n`)
fs.writeFileSync(path.join(outDir, 'README.md'), `# L2C r4 direct overview candidate R1\n\nMethod B direct SVG from accepted evaluation source ${sha256(circuitBytes)}. The production placement/router was bypassed.\n\n- ${module.instances.length}/${module.instances.length} top-level resources are represented; four Bank2 instances appear as indexed rows in the Bank Array glyph.\n- ${module.nets.length}/${module.nets.length} source Nets are partitioned once: ${familyNetIds.length} indexed family members, ${singletonNetIds.length} singleton data/state Nets, and ${hiddenNetIds.length} hidden control Nets retained in the sidecar.\n- ` + '`validation.json`' + ` checks source partition and resource-box non-overlap only.\n- ` + '`net-map.json`' + ` preserves every member Net ID, index, width and endpoint. The indexed-bundle line is an overview abstraction; individual member pin routes are not geometrically displayed.\n- A blind image-only review is pending. This candidate cannot be called visually accepted until the reviewer reads it back.\n- Not RTL-verified and not an implementation detail schematic.\n\nReproduce with ` + '`node samples/astra/l2c-v2-r4/render-direct-overview.mjs`' + `.\n`)
console.log(JSON.stringify({ output: path.relative(root, outDir), source_instances: module.instances.length, source_nets: module.nets.length, indexed_family_members: familyNetIds.length, singleton_nets: singletonNetIds.length, hidden_controls: hiddenNetIds.length, resource_box_overlaps: overlaps.length }, null, 2))
