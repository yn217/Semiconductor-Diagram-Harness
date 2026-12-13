import fs from 'node:fs'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const root = process.cwd()
const planPath = `${root}/samples/astra/l2-diagram-planning/plan.json`
const sourcePath = `${root}/samples/results/L2C/circuit.json`
const outputDir = `${root}/samples/astra/l2-diagram-planning/artifacts/direct-overview-v1`
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'))
const raw = fs.readFileSync(sourcePath)
const circuit = JSON.parse(raw)
const top = circuit.modules.find((module) => module.id === circuit.top_module_id)
if (!top || top.id !== 'L2C') throw new Error('expected top module L2C')

const endpoint = (item) => `${item.instance_id}.${item.port_id}`
const netById = new Map(top.nets.map((net) => [net.id, net]))
const mapped = []
for (const family of plan.bundle_families) {
  if (family.net_ids.length !== family.count) throw new Error(`${family.id}: wrong member count`)
  for (let bank = 0; bank < family.count; bank++) {
    const netId = family.net_ids[bank]
    const net = netById.get(netId)
    if (!net) throw new Error(`${family.id}: missing ${netId}`)
    if (net.kind !== 'data' || net.physical_width_bits !== family.width_bits_each)
      throw new Error(`${netId}: kind or width mismatch`)
    const bankId = `b${bank}`
    const bankEndpoint = {
      request: `${bankId}.req`,
      refill: `${bankId}.fill`,
      memory_command: `${bankId}.cmd`,
      response: `${bankId}.rsp`,
    }[family.id]
    const endpoints = [net.source, ...net.sinks].map(endpoint)
    if (!endpoints.includes(bankEndpoint)) throw new Error(`${netId}: Bank index mismatch`)
    mapped.push({ family: family.id, index: bank, net_id: netId, width_bits: net.physical_width_bits, source: endpoint(net.source), sinks: net.sinks.map(endpoint) })
  }
}
for (const netId of plan.singleton_nets) {
  if (!netById.has(netId)) throw new Error(`missing singleton Net ${netId}`)
}
const allMapped = [...mapped.map((item) => item.net_id), ...plan.singleton_nets]
if (new Set(allMapped).size !== allMapped.length || allMapped.length !== top.nets.length)
  throw new Error(`view mapping is not a bijection (${allMapped.length}/${top.nets.length})`)

const colors = { request: '#3569a6', refill: '#168477', memory_command: '#8b64a9', response: '#a4552c', neutral: '#243b53' }
const esc = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const rect = (x, y, w, h, fill, stroke = '#27435d', rx = 8, sw = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
const text = (x, y, value, size = 18, anchor = 'middle', fill = '#20344a', weight = 400) => `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}">${esc(value)}</text>`
const arrow = (points, color, width = 4, dash = '') => {
  const marker = color.replace('#', 'm')
  const coords = points.map((point) => point.join(',')).join(' ')
  const [x1, y1] = points.at(-2), [x2, y2] = points.at(-1)
  const angle = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI
  return `<polyline points="${coords}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/><path d="M0,-7 L14,0 L0,7 Z" fill="${color}" transform="translate(${x2} ${y2}) rotate(${angle})"/>`
}
const bundle = (points, color, label, sublabel, labelAt, offset = 0) => {
  // The bundled line is explicitly a logical view edge, not a shared conductor.
  const shifted = points.map(([x, y], i) => [x + (i === 0 || i === points.length - 1 ? 0 : offset), y])
  const [lx, ly] = shifted[Math.floor(shifted.length / 2)]
  const [tx, ty, anchor = 'middle'] = labelAt
  const bx = anchor === 'middle' ? tx - 145 : anchor === 'end' ? tx - 290 : tx
  return arrow(shifted, color, 6) + `<path d="M${lx - 13} ${ly - 9} l7 18 M${lx + 1} ${ly - 9} l7 18" stroke="white" stroke-width="4"/><path d="M${lx - 13} ${ly - 9} l7 18 M${lx + 1} ${ly - 9} l7 18" stroke="${color}" stroke-width="1.5"/>` + `<rect x="${bx}" y="${ty - 18}" width="290" height="42" rx="5" fill="white" fill-opacity=".94"/>` + text(tx, ty, label, 17, anchor, color, 700) + text(tx, ty + 18, sublabel, 12, anchor, '#425a70')
}

let s = `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1260" viewBox="0 0 1800 1260"><rect width="1800" height="1260" fill="#fff"/>`
s += rect(0, 0, 1800, 110, '#edf3f8', '#edf3f8', 0, 0)
s += text(42, 47, 'L2 Cache Controller — Bank interface overview', 30, 'start', '#203a56', 700)
s += text(44, 80, 'L2C-1 · 4 × 32 KiB Banks · 8 MSHR / Bank · 2 requesters · 1 GHz', 18, 'start', '#48627c')
s += text(1754, 43, 'ARCHITECTURE VIEW', 16, 'end', '#203a56', 700)
s += text(1754, 72, 'Bank internals omitted', 14, 'end', '#48627c')
s += text(42, 143, 'View links group independent Nets; they do not create electrical joins. Exact member IDs and endpoints are listed below.', 15, 'start', '#425a70')

// Function areas; the Bank Array is the visual anchor and owns four repeated instances.
s += rect(36, 208, 410, 390, '#f7f9fc', '#8ba2b8', 10, 1.5) + text(56, 238, 'ADMISSION', 16, 'start', '#425d78', 700)
s += rect(565, 256, 620, 484, '#f5faf9', '#168477', 12, 2) + text(585, 286, 'BANK ARRAY · 4 generated instances', 18, 'start', '#24685f', 700)
s += text(585, 312, '4 × 32 KiB · 8 MSHR per Bank · shared interface overview', 14, 'start', '#48627c')
s += rect(1218, 208, 540, 390, '#f7f9fc', '#8ba2b8', 10, 1.5) + text(1238, 238, 'MEMORY INTERFACE', 16, 'start', '#425d78', 700)
s += rect(670, 786, 1088, 168, '#f7f9fc', '#8ba2b8', 10, 1.5) + text(690, 816, 'COMPLETION', 16, 'start', '#425d78', 700)

// Client request FIFOs and the round-robin Bank dispatcher.
s += rect(65, 324, 145, 72, '#e6ddfa') + text(137, 354, 'Req 0 Q', 19, 'middle', '#20344a', 700) + text(137, 378, '4 × 200 bit', 15, 'middle', '#48627c')
s += rect(65, 444, 145, 72, '#e6ddfa') + text(137, 474, 'Req 1 Q', 19, 'middle', '#20344a', 700) + text(137, 498, '4 × 200 bit', 15, 'middle', '#48627c')
s += rect(264, 350, 150, 146, '#fff0d9', '#a86c34', 8, 2) + text(339, 394, 'Bank Dispatch', 18, 'middle', '#20344a', 700) + text(339, 420, '2 → 4 RR arbiter', 15, 'middle', '#48627c') + text(339, 453, 'one request / Bank', 13, 'middle', '#48627c')
s += arrow([[210, 360], [236, 360], [236, 390], [264, 390]], colors.request, 3) + text(229, 348, 'in0 · 200b', 12, 'middle', colors.request, 700)
s += arrow([[210, 480], [236, 480], [236, 455], [264, 455]], colors.request, 3) + text(229, 505, 'in1 · 200b', 12, 'middle', colors.request, 700)

// Four repeated Banks are placed as an array, not inferred from an arbitrary row of nodes.
const bankBoxes = [[620, 360], [900, 360], [620, 530], [900, 530]]
bankBoxes.forEach(([x, y], i) => {
  s += rect(x, y, 230, 88, '#e1f3f1', '#168477', 7, 2)
  s += text(x + 115, y + 34, `Bank ${i}`, 19, 'middle', '#20344a', 700)
  s += text(x + 115, y + 62, '32 KiB · 8 MSHR', 15, 'middle', '#48627c')
})
s += rect(852, 442, 94, 92, '#fff', '#a8bac8', 7, 1.5) + text(899, 480, 'Array', 15, 'middle', '#48627c', 700) + text(899, 503, 'index', 13, 'middle', '#48627c')

// Bundle edges are intentionally drawn as one indexed view edge per family.
s += bundle([[414, 423], [495, 423], [565, 423]], colors.request, 'REQ [0..3] · 4 × 200 bit', 'req0..3 → Bank 0..3', [489, 382], -7)

// Memory return queue and explicit 1→4 demultiplexing.
s += rect(635, 132, 145, 72, '#e6ddfa') + text(707, 162, 'Return Q', 19, 'middle', '#20344a', 700) + text(707, 186, '4 × 520 bit', 15, 'middle', '#48627c')
s += rect(840, 122, 235, 92, '#fff0d9', '#a86c34', 8, 2) + text(957, 159, 'Fill DEMUX', 19, 'middle', '#20344a', 700) + text(957, 186, '1 input → 4 Bank outputs', 14, 'middle', '#48627c')
s += arrow([[780, 168], [840, 168]], colors.neutral, 3) + text(810, 153, 'response · 520b', 12, 'middle', colors.neutral, 700)
s += bundle([[957, 214], [957, 256]], colors.refill, 'REFILL [0..3] · 4 × 520 bit', 'fill0..3 → Bank 0..3', [1090, 235, 'start'], -4)

// Four Bank command members enter an abstract shared arbiter; its policy is unspecified.
s += rect(1455, 465, 235, 84, '#fff0d9', '#a86c34', 8, 2) + text(1572, 497, 'Memory arbiter', 18, 'middle', '#20344a', 700) + text(1572, 524, '4 inputs → 1 output · policy unspecified', 12, 'middle', '#48627c')
s += bundle([[1185, 505], [1316, 505], [1455, 505]], colors.memory_command, 'CMD [0..3] · 4 × 560 bit', 'cmd0..3 → arbiter', [1302, 470], 5)
s += rect(1492, 566, 160, 52, '#e6ddfa') + text(1572, 588, 'Mem Q', 17, 'middle', '#20344a', 700) + text(1572, 608, '4 × 560 bit', 12, 'middle', '#48627c')
s += arrow([[1572, 549], [1572, 566]], colors.neutral, 2.5)

// Bank responses feed the RR response arbiter; two independent client queues receive results.
s += rect(820, 838, 220, 78, '#fff0d9', '#a86c34', 8, 2) + text(930, 870, 'Response arbiter', 18, 'middle', '#20344a', 700) + text(930, 894, '4 → 2 round-robin', 14, 'middle', '#48627c')
s += bundle([[900, 740], [900, 808], [930, 838]], colors.response, 'RSP [0..3] · 4 × 144 bit', 'rsp0..3 → arbiter', [700, 775, 'start'], 5)
s += rect(1135, 833, 155, 54, '#e6ddfa') + text(1212, 856, 'Rsp 0 Q', 17, 'middle', '#20344a', 700) + text(1212, 876, '4 × 144 bit', 12, 'middle', '#48627c')
s += rect(1135, 900, 155, 42, '#e6ddfa') + text(1212, 918, 'Rsp 1 Q · 4 × 144 bit', 13, 'middle', '#20344a', 700)
s += arrow([[1040, 863], [1135, 863]], colors.neutral, 3) + text(1085, 850, 'out0 · 144b', 12, 'middle', colors.neutral, 700)
s += arrow([[1040, 888], [1080, 888], [1080, 921], [1135, 921]], colors.neutral, 3) + text(1085, 910, 'out1 · 144b', 12, 'middle', colors.neutral, 700)

// Connection matrix: exact IDs remain readable even though the top view uses bundle edges.
const tableX = 42, tableY = 1000, rowH = 43
s += text(tableX, 984, 'EXACT BANK MEMBER MAP · bundle edges are not electrical joins', 15, 'start', '#203a56', 700)
const cols = [{ x: 42, w: 150, t: 'Bank' }, { x: 192, w: 330, t: 'Bank request · 200b' }, { x: 522, w: 330, t: 'Refill · 520b' }, { x: 852, w: 370, t: 'Memory command · 560b' }, { x: 1222, w: 370, t: 'Response · 144b' }]
for (const c of cols) { s += rect(c.x, tableY, c.w, 38, '#e9eff5', '#b1c1d0', 0, 1); s += text(c.x + 10, tableY + 25, c.t, 13, 'start', '#203a56', 700) }
for (let bank = 0; bank < 4; bank++) {
  const y = tableY + 38 + bank * rowH
  const row = [`Bank ${bank}`, `req${bank}`, `fill${bank}`, `cmd${bank}`, `rsp${bank}`]
  cols.forEach((c, i) => { s += rect(c.x, y, c.w, rowH, i === 0 ? '#f5f8fb' : '#fff', '#d3dde6', 0, 1); s += text(c.x + 10, y + 27, row[i], 14, 'start', i ? colors[['request', 'refill', 'memory_command', 'response'][i - 1]] : '#20344a', i ? 600 : 700) })
}
s += text(42, 1238, 'Singleton links retained: response(Return Q→DEMUX), memory(arbiter→Mem Q), in0/in1, out0/out1. See view-map.json for endpoint ports.', 12, 'start', '#536b80')
s += '</svg>'

fs.mkdirSync(outputDir, { recursive: true })
fs.writeFileSync(`${outputDir}/diagram.svg`, s)
fs.writeFileSync(`${outputDir}/diagram.png`, new Resvg(s, { fitTo: { mode: 'width', value: 1800 } }).render().asPng())
const viewMap = {
  schema_version: '0.1',
  source_circuit_sha256: crypto.createHash('sha256').update(raw).digest('hex'),
  source_module: top.id,
  source_revision: circuit.revision,
  representation: 'architecture overview with four indexed bundle edges; no electrical merging',
  bundle_families: plan.bundle_families.map((family) => ({ ...family, members: mapped.filter((item) => item.family === family.id) })),
  singleton_nets: plan.singleton_nets.map((id) => { const net = netById.get(id); return { net_id: id, width_bits: net.physical_width_bits, source: endpoint(net.source), sinks: net.sinks.map(endpoint) } }),
  mapped_net_count: allMapped.length,
  source_net_count: top.nets.length,
  bijection: true,
  limits: [
    'Architecture overview only; Bank internal logic is not expanded.',
    'Bundle edges are visual grouping and are not electrical joins.',
    'The top-level Circuit IR does not describe the internal selector/arbitration implementation of Memory arbiter.',
    'No timing, protocol or RTL-equivalence proof is claimed.'
  ]
}
fs.writeFileSync(`${outputDir}/view-map.json`, JSON.stringify(viewMap, null, 2) + '\n')
fs.writeFileSync(`${outputDir}/validation.json`, JSON.stringify({ status: 'PASS_TOPOLOGY_ONLY', mapped_net_count: allMapped.length, source_net_count: top.nets.length, families: viewMap.bundle_families.map(({ id, members }) => ({ id, member_count: members.length })), singletons: viewMap.singleton_nets.map(({ net_id }) => net_id), limitations: viewMap.limits }, null, 2) + '\n')
console.log(JSON.stringify({ status: 'PASS_TOPOLOGY_ONLY', mapped_net_count: allMapped.length, source_net_count: top.nets.length, outputDir }, null, 2))
