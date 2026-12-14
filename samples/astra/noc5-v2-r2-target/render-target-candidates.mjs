import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

// Draft structural views of the exact v2-r2 synthetic fixture. These are not
// production schematics, timing diagrams, or RTL evidence.
const root = process.cwd()
const dir = path.join(root, 'samples/astra/noc5-v2-r2-target')
const circuitBytes = fs.readFileSync(path.join(dir, 'source/circuit.json'))
const circuit = JSON.parse(circuitBytes)
const top = circuit.modules.find((module) => module.id === circuit.top_module_id)
const sourceCommit = JSON.parse(fs.readFileSync(path.join(dir, 'source/SOURCE.json'), 'utf8')).source_commit
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex')
const ports = ['N', 'E', 'S', 'W', 'L']

function validateCircuit() {
  if (circuit.revision !== 'noc5v2-2') throw new Error(`Unexpected source revision ${circuit.revision}`)
  if (top.nets.length !== 122) throw new Error(`Expected 122 source Nets, found ${top.nets.length}`)
  const ids = new Set()
  const portFor = (endpoint) => endpoint.instance_id == null
    ? top.ports.find((port) => port.id === endpoint.port_id)
    : top.instances.find((instance) => instance.id === endpoint.instance_id)?.ports.find((port) => port.id === endpoint.port_id)
  for (const net of top.nets) {
    if (ids.has(net.id)) throw new Error(`Duplicate Net ID ${net.id}`)
    ids.add(net.id)
    const endpoints = [[net.source, net.source.instance_id == null ? 'in' : 'out'], ...net.sinks.map((endpoint) => [endpoint, endpoint.instance_id == null ? 'out' : 'in'])]
    const widths = new Set()
    for (const [endpoint, direction] of endpoints) {
      const port = portFor(endpoint)
      if (!port) throw new Error(`${net.id}: missing ${endpoint.instance_id ?? '@'}.${endpoint.port_id}`)
      if (port.direction !== direction || port.kind !== net.kind) throw new Error(`${net.id}: endpoint kind/direction mismatch at ${endpoint.instance_id ?? '@'}.${endpoint.port_id}`)
      widths.add(port.width_bits)
    }
    if (widths.size !== 1) throw new Error(`${net.id}: endpoint width mismatch ${[...widths]}`)
  }
  return ids
}

const sourceNetIds = validateCircuit()
const netById = new Map(top.nets.map((net) => [net.id, net]))
const endpoint = (ep) => ({ instance_id: ep.instance_id ?? null, port_id: ep.port_id })
const displayGroups = []
const assignments = new Map()
const individuallyDrawn = []

function addGroup(id, title, netIds, displayType = 'indexed-summary') {
  for (const netId of netIds) {
    if (!sourceNetIds.has(netId)) throw new Error(`${id}: source Net ${netId} does not exist`)
    if (assignments.has(netId)) throw new Error(`${netId}: assigned to both ${assignments.get(netId)} and ${id}`)
    assignments.set(netId, id)
  }
  displayGroups.push({ id, title, display_type: displayType, net_ids: netIds })
}

for (const port of ports) {
  addGroup(`data-${port}`, `${port} port data`, [`rx${port}`, `xin${port}`, `xo${port}`, `tx${port}`], 'individual-data-edges')
  individuallyDrawn.push(`rx${port}`, `xin${port}`, `xo${port}`, `tx${port}`)
  addGroup(`input-control-${port}`, `${port} input/control relations`, [
    `rxv${port}`, `ovf${port}`, `cout${port}`,
    `vareq${port}_0`, `vareq${port}_1`, `vagnt${port}_0`, `vagnt${port}_1`,
    `sareq${port}_0`, `sareq${port}_1`, `sagnt${port}`,
  ])
  addGroup(`output-control-${port}`, `${port} output/control relations`, [
    `cin${port}`, `txv${port}`, `vfree${port}`, `valloc${port}`, `crok${port}`, `sadec${port}`,
    `xsel${port}`, `xselr${port}`, `gv${port}`, `gvr${port}`,
  ])
}
addGroup('coordinate-control', 'router coordinate and fanout', ['coord_in', 'coord'])
if (assignments.size !== sourceNetIds.size || [...sourceNetIds].some((id) => !assignments.has(id))) {
  const missing = [...sourceNetIds].filter((id) => !assignments.has(id))
  throw new Error(`Display plan omits ${missing.length} source Nets: ${missing.join(', ')}`)
}

const C = {
  ink: '#1e3550', muted: '#536b84', frame: '#89a2bc', bg: '#ffffff', group: '#f5f8fb',
  input: '#e7f1f6', output: '#eaf2e4', shared: '#ffedcc', state: '#e7e8f5',
  data: '#315f8b', ctrl: '#637f9d', credit: '#9a6945', note: '#fdf7e9',
}
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function text(x, y, str, size = 20, color = C.ink, weight = 400, anchor = 'start') {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-family="Arial,Meiryo,sans-serif" font-size="${size}" font-weight="${weight}">${esc(str)}</text>`
}
function multiline(x, y, lines, size = 16, color = C.muted, line = 22, anchor = 'middle') {
  return lines.map((lineText, index) => text(x, y + index * line, lineText, size, color, 400, anchor)).join('')
}
function rect(x, y, w, h, fill = C.bg, stroke = C.ink, rx = 7, dash = '') {
  const d = dash ? ` stroke-dasharray="${dash}"` : ''
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2"${d}/>`
}
function frame(x, y, w, h, title) {
  return `${rect(x, y, w, h, C.group, C.frame, 12, '8 6')}${text(x + 18, y + 28, title, 17, C.muted, 700)}`
}
function edge(d, label, { color = C.data, dash = '', width = 3, labelX, labelY, arrow = true } = {}) {
  const dashAttr = dash ? ` stroke-dasharray="${dash}"` : ''
  const end = arrow ? ' marker-end="url(#arrow)"' : ''
  let out = `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"${dashAttr}${end}/>`
  if (label) out += text(labelX, labelY, label, 14, color, 700, 'middle')
  return out
}
function card(x, y, w, h, title, subtitle, fill) {
  return `${rect(x, y, w, h, fill)}${text(x + w / 2, y + 26, title, 17, C.ink, 700, 'middle')}${text(x + w / 2, y + 49, subtitle, 14, C.muted, 400, 'middle')}`
}
function base(title, subtitle, width = 1600, height = 1040) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Arial,Meiryo,sans-serif"><defs><marker id="arrow" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0,0 L9,4 L0,8 Z" fill="${C.data}"/></marker><marker id="arrow-ctrl" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0,0 L9,4 L0,8 Z" fill="${C.ctrl}"/></marker></defs><rect width="100%" height="100%" fill="${C.bg}"/>${text(44, 48, title, 30, C.ink, 700)}${text(44, 77, subtitle, 16, C.muted)}`
}
function inject(svg, content) { return svg.replace('</svg>', `${content}</svg>`) }
function controlLegend(y = 990) {
  return [
    text(44, y, 'Dashed control summaries represent indexed independent Nets; no electrical join is implied.', 15, C.ctrl),
    text(44, y + 24, 'Structural view of synthetic fixture only · widths/endpoints/member IDs in .net-map.json · RTL/cycle behavior not verified.', 14, C.muted),
  ].join('')
}
function xbar(x, y, w, h, mini = false) {
  let s = rect(x, y, w, h, C.shared, C.ink, 5)
  s += text(x + w / 2, y + 30, '5 × 5 Crossbar', mini ? 16 : 20, C.ink, 700, 'middle')
  s += text(x + w / 2, y + 52, 'shared switch resource', 13, C.muted, 400, 'middle')
  const cols = 5, rows = 5, sx = x + w * 0.25, sy = y + h * 0.36, dx = (w * 0.5) / (cols - 1), dy = (h * 0.48) / (rows - 1)
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) s += `<circle cx="${sx + i * dx}" cy="${sy + j * dy}" r="3.5" fill="${C.ink}"/>`
  s += text(x + w / 2, y + h - 14, 'symbolic matrix · internal cells not specified', 11, C.muted, 400, 'middle')
  return s
}
function unitArray(x, y, direction, fill, w = 220, rowGap = 70) {
  let s = ''
  const blockIds = []
  ports.forEach((port, i) => {
    const yy = y + i * rowGap
    const title = direction === 'input' ? `InputUnit ${port}` : `OutputUnit ${port}`
    const sub = direction === 'input' ? 'VC0/VC1 FIFO · RC/state' : 'VC state · credit · TX'
    const id = direction === 'input' ? `iu${port}` : `ou${port}`
    blockIds.push(id)
    s += card(x, yy, w, 56, title, sub, fill)
    s += text(x - 13, yy + 35, port, 12, C.muted, 700, 'end')
  })
  return { svg: s, blockIds }
}
function individualDataMap(netId, groupId, label) {
  const net = netById.get(netId)
  const getPort = (ep) => ep.instance_id == null ? top.ports.find((port) => port.id === ep.port_id) : top.instances.find((instance) => instance.id === ep.instance_id).ports.find((port) => port.id === ep.port_id)
  return { net_id: net.id, kind: net.kind, width_bits: getPort(net.source).width_bits, source: endpoint(net.source), sinks: net.sinks.map(endpoint), display_group_id: groupId, display_label: label }
}

function layoutA() {
  const width = 1600, height = 1040, y0 = 300, gap = 70, rowH = 56
  let s = base('NOC5 v2-r2 · shared-fabric view', 'Candidate A · five ingress lanes → shared crossbar → five egress lanes · synthetic fixture')
  s += frame(90, 235, 320, 470, 'Ingress array · BW / RC')
  s += frame(1190, 235, 320, 470, 'Egress array · VC state / credit')
  s += frame(610, 235, 380, 470, 'Shared switching fabric · ST')
  const inputs = unitArray(140, y0, 'input', C.input, 240, gap)
  const outputs = unitArray(1260, y0, 'output', C.output, 220, gap)
  s += inputs.svg + outputs.svg + xbar(650, 275, 300, 390)
  ports.forEach((port, i) => {
    const y = y0 + i * gap + rowH / 2
    s += rect(28, y - 17, 72, 34, C.bg, C.frame, 3)
    s += text(64, y + 5, `rx${port}`, 13, C.ink, 700, 'middle')
    s += edge(`M100 ${y} H140`, '64b', { labelX: 120, labelY: y - 8, width: 2.5 })
    s += edge(`M380 ${y} H650`, `xin${port}`, { labelX: 515, labelY: y - 8, width: 2.5 })
    s += edge(`M950 ${y} H1260`, `xo${port}`, { labelX: 1100, labelY: y - 8, width: 2.5 })
    s += edge(`M1480 ${y} H1530`, `tx${port}`, { labelX: 1505, labelY: y - 8, width: 2.5 })
    s += rect(1530, y - 17, 52, 34, C.bg, C.frame, 3)
    s += text(1556, y + 5, '64b', 13, C.ink, 700, 'middle')
  })
  s += card(650, 118, 300, 80, 'SA → ST register banks', ['Select ×5', 'Grant ×5'].join(' · '), C.state)
  s += edge('M800 198 V275', 'registered select to Xbar', { color: C.ctrl, dash: '7 6', width: 2, labelX: 850, labelY: 225 })
  s += card(410, 790, 260, 86, 'VC Allocator', 'head / VC allocation', C.shared)
  s += card(700, 790, 260, 86, 'Switch Allocator', 'per-output arbitration', C.shared)
  s += card(990, 790, 300, 86, 'Control/state relationships', 'per-port indexed summaries', C.note)
  s += edge('M300 705 V750 H540 V790', 'input req/grant bundles ×5', { color: C.ctrl, dash: '7 6', width: 2, labelX: 390, labelY: 752 })
  s += edge('M1300 705 V755 H850 V790', 'credit/eligibility bundles ×5', { color: C.credit, dash: '7 6', width: 2, labelX: 1120, labelY: 752 })
  s += edge('M800 705 V790', 'control', { color: C.ctrl, dash: '7 6', width: 2, labelX: 830, labelY: 750 })
  s += card(90, 112, 330, 74, 'Router coordinate', 'coord_in → shared coord → 5 RC inputs', C.note)
  s += edge('M255 186 V235', 'coordinate fanout', { color: C.ctrl, dash: '7 6', width: 2, labelX: 330, labelY: 216 })
  s += controlLegend(945)
  return `${s}</svg>`
}

function layoutB() {
  const width = 1600, height = 1170
  let s = base('NOC5 v2-r2 · compass-port view', 'Candidate B · physical port adjacency around the shared fabric · no timing claim', width, height)
  const cx = 790, cy = 500
  s += frame(560, 375, 460, 330, 'Shared switch core')
  s += xbar(640, 430, 300, 230)
  // Five port tiles. Each tile keeps the real InputUnit and OutputUnit distinct.
  const tiles = [
    { p: 'N', x: 610, y: 115, w: 360, h: 185, iu: [635, 165], ou: [825, 165], rx: 'M700 115 V165', tx: 'M900 165 V115', xin: `M700 221 V375`, xo: `M900 375 V221`, labels: [[700,145],[900,145],[700,335],[900,335]] },
    { p: 'E', x: 1155, y: 400, w: 360, h: 250, iu: [1180, 425], ou: [1180, 535], rx: 'M1515 460 H1350', tx: 'M1350 590 H1515', xin: 'M1180 455 H1020', xo: 'M1020 585 H1180', labels: [[1460,448],[1465,580],[1080,444],[1080,612]] },
    { p: 'S', x: 610, y: 765, w: 360, h: 185, iu: [635, 790], ou: [825, 790], rx: 'M700 975 V846', tx: 'M900 846 V975', xin: 'M700 790 V660', xo: 'M900 660 V790', labels: [[700,968],[900,968],[700,740],[900,740]] },
    { p: 'W', x: 85, y: 400, w: 360, h: 250, iu: [110, 425], ou: [110, 535], rx: 'M85 460 H110', tx: 'M110 590 H85', xin: 'M280 455 H560 V500 H640', xo: 'M640 590 H560 V585 H280', labels: [[98,448],[98,580],[458,432],[458,612]] },
    { p: 'L', x: 85, y: 755, w: 360, h: 195, iu: [110, 790], ou: [300, 790], rx: 'M150 978 V846', tx: 'M345 846 V978', xin: 'M280 818 H500 V650 H640', xo: 'M940 650 H1010 V770 H385 V790', labels: [[150,970],[345,970],[450,730],[680,730]] },
  ]
  for (const tile of tiles) {
    s += frame(tile.x, tile.y, tile.w, tile.h, `${tile.p} port tile`)
    s += card(...tile.iu, 170, 56, `Input ${tile.p}`, 'VC FIFO · RC/state', C.input)
    s += card(...tile.ou, 170, 56, `Output ${tile.p}`, 'VC state · credit', C.output)
    // This concept view draws the exact data-port Net IDs separately.
    const rxId = `rx${tile.p}`, xinId = `xin${tile.p}`, xoId = `xo${tile.p}`, txId = `tx${tile.p}`
    s += edge(tile.rx, rxId, { width: 2.5, labelX: tile.labels[0][0], labelY: tile.labels[0][1] })
    s += edge(tile.xin, xinId, { width: 2.5, labelX: tile.labels[2][0], labelY: tile.labels[2][1] })
    s += edge(tile.xo, xoId, { width: 2.5, labelX: tile.labels[3][0], labelY: tile.labels[3][1] })
    s += edge(tile.tx, txId, { width: 2.5, labelX: tile.labels[1][0], labelY: tile.labels[1][1] })
  }
  s += card(465, 755, 300, 94, 'VC Allocator', 'shared across 5 inputs / outputs', C.shared)
  s += card(800, 755, 300, 94, 'Switch Allocator', 'shared requests / grants', C.shared)
  s += card(555, 1000, 455, 75, 'SA → ST state · Select Reg ×5 · Grant Reg ×5', 'parallel output-indexed state, not a serial register chain', C.state)
  s += card(1125, 770, 390, 95, 'Credit / VC state', 'per-output resources remain inside OutputUnit tiles', C.note)
  s += edge('M615 755 V725 H520 V610', 'input control ×5', { color: C.ctrl, dash: '7 6', width: 2, labelX: 545, labelY: 720 })
  s += edge('M950 755 V720 H1085 V620', 'output eligibility ×5', { color: C.credit, dash: '7 6', width: 2, labelX: 1040, labelY: 718 })
  s += edge('M800 849 V1000', 'registered select/grant', { color: C.ctrl, dash: '7 6', width: 2, labelX: 885, labelY: 920 })
  s += card(1120, 1050, 390, 62, 'Coordinate source → 5 input RCs', 'fixture-level structural relation', C.note)
  s += controlLegend(1130)
  return `${s}</svg>`
}

function layoutC() {
  const width = 1600, height = 1080, rowY = 280, gap = 70
  let s = base('NOC5 v2-r2 · separated data/control planes', 'Candidate C · full data fabric above, functionally adjacent shared control below')
  s += frame(105, 220, 300, 430, 'Input datapath · BW / RC')
  s += frame(1190, 220, 300, 430, 'Output datapath · LT')
  s += frame(610, 220, 380, 430, 'ST · shared crossbar')
  const inputs = unitArray(145, rowY, 'input', C.input, 220, gap)
  const outputs = unitArray(1215, rowY, 'output', C.output, 220, gap)
  s += inputs.svg + outputs.svg + xbar(650, 260, 300, 340)
  ports.forEach((port, i) => {
    const y = rowY + i * gap + 28
    s += edge(`M48 ${y} H145`, `rx${port}`, { width: 2.5, labelX: 95, labelY: y - 8 })
    s += edge(`M365 ${y} H650`, `xin${port}`, { width: 2.5, labelX: 505, labelY: y - 8 })
    s += edge(`M950 ${y} H1215`, `xo${port}`, { width: 2.5, labelX: 1080, labelY: y - 8 })
    s += edge(`M1435 ${y} H1545`, `tx${port}`, { width: 2.5, labelX: 1490, labelY: y - 8 })
  })
  // Shared control resources are adjacent to the resources they govern.
  s += frame(70, 740, 1460, 235, 'Control / allocation / registered selection · independent indexed relations')
  s += card(110, 805, 275, 90, 'Router Coordinate', 'to the five RC inputs', C.note)
  s += card(445, 805, 275, 90, 'VC Allocator', 'VA requests ↔ grants', C.shared)
  s += card(780, 805, 275, 90, 'Switch Allocator', 'SA requests + credit eligibility', C.shared)
  s += card(1115, 805, 365, 90, 'SA → ST register arrays', 'Select ×5 · Grant ×5', C.state)
  s += edge('M250 740 V650', 'coord / RC', { color: C.ctrl, dash: '7 6', width: 2, labelX: 300, labelY: 685 })
  s += edge('M580 740 V690 H300 V650', 'VA req/grant ×5 ports ×2 VCs', { color: C.ctrl, dash: '7 6', width: 2, labelX: 445, labelY: 685 })
  s += edge('M915 740 V690 H300 V650', 'SA request/grant ×5 ports ×2 VCs', { color: C.ctrl, dash: '7 6', width: 2, labelX: 710, labelY: 685 })
  s += edge('M915 740 V690 H1330 V650', 'credit eligibility / update ×5 outputs', { color: C.credit, dash: '7 6', width: 2, labelX: 1120, labelY: 685 })
  s += edge('M1295 740 V650', 'select/grant state ×5 outputs', { color: C.ctrl, dash: '7 6', width: 2, labelX: 1380, labelY: 685 })
  s += controlLegend(1005)
  return `${s}</svg>`
}

const candidates = [
  { id: 'candidate-a-shared-fabric', svg: layoutA(), concept: 'linear shared-fabric; allocators below the data path, registered select/grant near the crossbar' },
  { id: 'candidate-b-compass-ports', svg: layoutB(), concept: 'compass-oriented port tiles around the shared crossbar, with a separate control rail' },
  { id: 'candidate-c-dual-plane', svg: layoutC(), concept: 'horizontal data plane with a dedicated control/allocation plane adjacent to governed resources' },
]

for (const candidate of candidates) {
  const svgBytes = Buffer.from(candidate.svg)
  const svgPath = path.join(dir, `${candidate.id}.svg`)
  const pngPath = path.join(dir, `${candidate.id}.png`)
  fs.writeFileSync(svgPath, svgBytes)
  const png = new Resvg(candidate.svg, { fitTo: { mode: 'original' } }).render().asPng()
  fs.writeFileSync(pngPath, png)
  const mappings = [...assignments].map(([netId, groupId]) => {
    const net = netById.get(netId)
    const getPort = (ep) => ep.instance_id == null ? top.ports.find((port) => port.id === ep.port_id) : top.instances.find((instance) => instance.id === ep.instance_id).ports.find((port) => port.id === ep.port_id)
    return { net_id: netId, kind: net.kind, width_bits: getPort(net.source).width_bits, source: endpoint(net.source), sinks: net.sinks.map(endpoint), display_group_id: groupId }
  })
  const groups = displayGroups.map((group) => ({ ...group, member_endpoint_mapping: group.net_ids.map((id) => ({ net_id: id, source: endpoint(netById.get(id).source), sinks: netById.get(id).sinks.map(endpoint) })) }))
  const map = {
    schema_version: '1.0', circuit_revision: circuit.revision, source_commit: sourceCommit,
    source_circuit_sha256: sha256(circuitBytes), candidate_id: candidate.id, concept: candidate.concept,
    status: 'candidate only; conditional structural review; not user-approved; not RTL or cycle verified',
    counts: { source_nets: top.nets.length, source_endpoints: top.nets.reduce((n, net) => n + 1 + net.sinks.length, 0), individually_drawn_data_nets: individuallyDrawn.length, summarized_control_nets: top.nets.length - individuallyDrawn.length, omitted_nets: 0 },
    data_edges: individuallyDrawn.map((id) => individualDataMap(id, assignments.get(id), id)),
    display_groups: groups, net_mappings: mappings,
    warnings: ['Dashed group connectors summarize indexed independent nets; they do not imply electrical joining.', 'Card-to-port placement is a conceptual view anchor, not pin geometry.', 'The symbolic crossbar does not assert internal cells.', 'Cycle behavior, arbitration semantics, RTL equivalence, and deadlock properties are not verified.'],
    artifacts: { svg_sha256: sha256(svgBytes), png_sha256: sha256(png) },
  }
  fs.writeFileSync(path.join(dir, `${candidate.id}.net-map.json`), `${JSON.stringify(map, null, 2)}\n`)
  console.log(`${candidate.id}: nets=${mappings.length}, endpoints=${map.counts.source_endpoints}, png=${map.artifacts.png_sha256}`)
}

