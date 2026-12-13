import fs from 'node:fs'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const base = 'samples/astra/l2c-v2-r4'
const bytes = fs.readFileSync(`${base}/circuit.json`)
const circuit = JSON.parse(bytes)
const module = circuit.modules.find(m => m.id === 'L2C2')
const instances = new Map(module.instances.map(i => [i.id, i]))
const nets = new Map(module.nets.map(n => [n.id, n]))
const sourceHash = crypto.createHash('sha256').update(bytes).digest('hex')
const C = { ink: '#18324d', muted: '#536f8b', line: '#426582', request: '#2b6b9d', fill: '#278477', ack: '#9a754e', read: '#725a9a', write: '#b06c36', response: '#a1446d', bg: '#f5f8fb', bank: '#e1f0ed', control: '#eff2f6' }

const families = [
  { id: 'request', color: C.request, label: 'Bank request', width: 200, ids: Array.from({ length: 4 }, (_, i) => `t_b${i}req`), source: i => `issue.req${i}`, sink: i => `b${i}.req`, detail: 'D1' },
  { id: 'refill', color: C.fill, label: 'Refill data', width: 520, ids: Array.from({ length: 4 }, (_, i) => `t_b${i}fill`), source: i => `fdemux.o${i}`, sink: i => `b${i}.fill`, detail: 'D2' },
  { id: 'ack', color: C.ack, label: 'Writeback ack', width: 8, ids: Array.from({ length: 4 }, (_, i) => `t_b${i}ack`), source: i => `akdemux.o${i}`, sink: i => `b${i}.ack`, detail: 'D3' },
  { id: 'read', color: C.read, label: 'Memory read', width: 48, ids: Array.from({ length: 4 }, (_, i) => `t_b${i}mrq`), source: i => `b${i}.mrq`, sink: i => `mrd.i${i}`, detail: 'D4' },
  { id: 'write', color: C.write, label: 'Writeback data', width: 560, ids: Array.from({ length: 4 }, (_, i) => `t_b${i}mwb`), source: i => `b${i}.mwb`, sink: i => `mwr.i${i}`, detail: 'D5' },
  { id: 'response', color: C.response, label: 'Bank response', width: 144, ids: Array.from({ length: 4 }, (_, i) => `t_b${i}rsp`), source: i => `b${i}.rsp`, sink: i => `reply.rsp${i}`, detail: 'D6' },
]
const ref = ep => `${ep.instance_id ?? '@'}.${ep.port_id}`
const map = []
for (const f of families) for (let i = 0; i < 4; i++) {
  const n = nets.get(f.ids[i])
  if (!n || n.kind !== 'data' || n.sinks.length !== 1) throw new Error(`Invalid family member ${f.ids[i]}`)
  const source = ref(n.source), sink = ref(n.sinks[0]), width = n.physical_width_bits ?? n.payload_width_bits
  if (source !== f.source(i) || sink !== f.sink(i) || width !== f.width) throw new Error(`Endpoint/index/width mismatch ${f.ids[i]}: ${source} -> ${sink}, ${width}`)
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
e.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs><rect width="100%" height="100%" fill="white"/><rect width="1800" height="100" fill="#edf3f9"/>`)
text(40, 42, 'L2 Cache Controller · Architecture overview', 30, C.ink, 700, 'start')
text(40, 74, 'Accepted r4 top-level Circuit IR · each indexed bus represents four independent Net members', 16, C.muted, 500, 'start')
text(1750, 44, 'VIEW 00', 18, C.ink, 700, 'end'); text(1750, 74, 'Detail sheets D1–D6', 14, C.muted, 500, 'end')

// Request/admission resources: the two FIFO outputs are shared with bank-select logic in the source IR.
rect(45, 165, 420, 315, C.bg, '#91a9be', 14, 2); text(68, 198, 'REQUEST ADMISSION', 15, C.muted, 700, 'start')
box(75, 230, 130, 78, 'Req FIFO 0', '4 × 200b', '#e7e4f1')
box(75, 350, 130, 78, 'Req FIFO 1', '4 × 200b', '#e7e4f1')
box(265, 230, 155, 78, 'Bank select 0', 'PA[7:6]', C.bg)
box(265, 350, 155, 78, 'Bank select 1', 'PA[7:6]', C.bg)
box(270, 500, 185, 90, 'Bank dispatch', '2 requesters × 4 banks · RR', '#fff0d4')
arrow('M205 268 H265', C.request, 3); arrow('M205 388 H265', C.request, 3)
arrow('M205 285 H230 V535 H270', C.request, 3); arrow('M205 405 H242 V555 H270', C.request, 3)
text(220, 519, 'FIFO heads', 12, C.muted)

// Memory-side resources.
rect(1335, 155, 420, 440, C.bg, '#91a9be', 14, 2); text(1358, 188, 'MEMORY INTERFACE', 15, C.muted, 700, 'start')
box(1370, 220, 150, 68, 'Fill DEMUX', '1 → 4 by bank ID', '#fff0d4')
box(1370, 325, 150, 68, 'Ack DEMUX', '1 → 4 by bank ID', '#fff0d4')
box(1370, 440, 150, 68, 'Read arbiter', '4 → 1 · RR', '#fff0d4')
box(1570, 440, 145, 68, 'Memory port', '48b read', '#e7e4f1')
box(1370, 530, 150, 60, 'Write arbiter', '4 → 1 · RR', '#fff0d4')
box(1570, 530, 145, 60, 'Memory port', '560b write', '#e7e4f1')
box(1570, 220, 145, 68, 'Memory fill', '520b input', '#e7e4f1')
box(1570, 325, 145, 68, 'Memory ack', '8b input', '#e7e4f1')
arrow('M1570 254 H1520', C.fill, 3); arrow('M1570 359 H1520', C.ack, 3)
arrow('M1520 474 H1570', C.read, 3); arrow('M1520 542 H1570', C.write, 3)

// The repeated resource is intentionally a macro in this overview; member endpoints are expanded on D1–D6.
rect(675, 265, 445, 315, C.bank, '#6fa69d', 14, 3); text(897, 305, 'L2 BANK ARRAY', 23, C.ink, 700)
text(897, 333, '4 ordered instances · 32 KiB / bank · 8 MSHR / bank', 15, C.muted)
for (let i = 0; i < 4; i++) { rect(720 + i * 94, 365, 82, 72, 'white', '#6fa69d', 7, 2); text(761 + i * 94, 395, `Bank ${i}`, 15, C.ink, 700); text(761 + i * 94, 419, '32 KiB', 12, C.muted) }
text(897, 475, 'Indexed interfaces remain electrically independent', 14, C.ink, 600)
text(897, 501, 'Exact Net → port mapping is on the referenced detail sheet', 13, C.muted)

// Six abstract bundle connections. Each is source-checked above; the references identify the endpoint-expanded sheet.
const bus = (d, color, label, detail, labelX, labelY, labelW = 210) => { arrow(d, color, 4); rect(labelX - labelW / 2, labelY - 17, labelW, 32, 'white', color, 6, 1.5); text(labelX, labelY + 5, `${label} · ${detail}`, 12, C.ink, 600) }
bus('M455 545 H675', C.request, 'Request', '4 × 200b · [i] → Bank[i] · D1', 565, 515, 230)
bus('M1370 254 H1290 V405 H1120', C.fill, 'Refill', '4 × 520b · D2', 1250, 300)
bus('M1370 359 H1310 V425 H1120', C.ack, 'Ack', '4 × 8b · D3', 1255, 375)
bus('M1120 450 H1270 V474 H1370', C.read, 'Read request', '4 × 48b · D4', 1270, 438)
bus('M1120 480 H1290 V560 H1370', C.write, 'Writeback', '4 × 560b · D5', 1275, 515)

// Response egress in the source topology.
rect(440, 690, 920, 250, C.bg, '#91a9be', 14, 2); text(464, 723, 'RESPONSE EGRESS', 15, C.muted, 700, 'start')
box(790, 755, 230, 68, 'Response arbiter', '4 Banks → 2 requesters · RR', '#fff0d4')
box(555, 840, 160, 62, 'Rsp FIFO 0', '4 × 144b', '#e7e4f1')
box(1095, 840, 160, 62, 'Rsp FIFO 1', '4 × 144b', '#e7e4f1')
box(555, 1030, 120, 58, 'Rsp 0', '144b', '#e7e4f1'); box(1095, 1030, 120, 58, 'Rsp 1', '144b', '#e7e4f1')
bus('M897 580 V725 H850 V755', C.response, 'Response', '4 × 144b · Bank[i] → requester arb · D6', 1070, 650, 290)
arrow('M790 790 H715 V840', C.response, 3); arrow('M1020 790 H1095 V840', C.response, 3)
arrow('M635 902 V1030', C.response, 2); arrow('M1175 902 V1030', C.response, 2)
text(905, 925, 'Queue outputs map one-to-one to requester response ports', 13, C.muted)

// Explicit view-set contract rather than pretending this macro sheet expands every endpoint.
rect(45, 1110, 1710, 145, '#f7f9fb', '#91a9be', 12, 2)
text(70, 1145, 'VIEW CONTRACT', 15, C.ink, 700, 'start')
text(70, 1176, 'This overview abstracts the 4-bank array and its six indexed data families; it does not show every Bank pin or control route.', 15, C.ink, 500, 'start')
text(70, 1204, 'D1 Request · D2 Refill · D3 Ack · D4 Read · D5 Writeback · D6 Response. Each detail sheet names all four Net IDs and exact source/sink ports.', 14, C.muted, 500, 'start')
text(70, 1232, 'Control/state topology: 66 source Nets are inventoried in control-topology.json; a readable control view is still pending.', 14, C.muted, 500, 'start')
e.push('</svg>')

const svg = e.join('\n')
const out = `${base}/artifacts/direct-overview-r3`
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(`${out}/diagram.svg`, svg)
const png = new Resvg(svg).render().asPng()
fs.writeFileSync(`${out}/diagram.png`, png)
const imageHash = crypto.createHash('sha256').update(png).digest('hex')
const netMap = { source_revision: circuit.revision, source_sha256: sourceHash, image_sha256: imageHash, abstraction: 'four-Bank macro; six indexed interface families expanded by D1-D6', bundles: families.map(f => ({ family: f.id, label: f.label, detail_view: f.detail, width_bits_per_member: f.width, member_count: 4, members: map.filter(n => n.family === f.id) })) }
fs.writeFileSync(`${out}/net-map.json`, JSON.stringify(netMap, null, 2) + '\n')
const reviewPath = `${out}/review.json`
const review = fs.existsSync(reviewPath) ? JSON.parse(fs.readFileSync(reviewPath, 'utf8')) : null
const checks = { status: 'PASS_MACRO_BUNDLE_MEMBERS_EXACTLY_MAP_TO_SOURCE_NETS_AND_PORTS', source_sha256: sourceHash, image_sha256: imageHash, source_net_count: map.length, exact_endpoint_mappings: map.length, family_count: families.length, resource_geometry_overlap_check: 'NOT_RUN', control_net_count: module.nets.filter(n => n.kind === 'control').length, control_view: 'NOT_RENDERED', visual_review: review?.image_sha256 === imageHash ? review.result : 'PENDING', review_file: review?.image_sha256 === imageHash ? 'review.json' : null }
fs.writeFileSync(`${out}/validation.json`, JSON.stringify(checks, null, 2) + '\n')
const reviewStatus = review?.image_sha256 === imageHash ? `Independent blind review: ${review.result}.` : 'Independent blind image review pending.'
fs.writeFileSync(`${out}/README.md`, `# L2C r4 architecture overview R3\n\nReproduce with \`node samples/astra/l2c-v2-r4/render-overview-r3.mjs\`. Source SHA-256: ${sourceHash}; PNG SHA-256: ${imageHash}.\n\nThe central four-Bank macro is a declared overview abstraction. Six indexed interface bundles are source-checked against 24 independent Net IDs, exact endpoints and widths. D1–D6 expand those members. This is not a pin-expanded schematic and does not claim control coverage.\n\n${reviewStatus}\n\nLimitations: control/state routes are not drawn (their 66 source Nets are inventoried separately), external handshake detail is incomplete, and box overlap checks are not part of this generator. See validation.json and net-map.json.\n`)
console.log(JSON.stringify({ ...checks, output: out }, null, 2))
