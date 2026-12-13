import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const root = process.cwd()
const base = path.join(root, 'samples/astra/l2-diagram-planning')
const sourcePath = path.join(root, 'samples/results/L2C/circuit.json')
const sourceBytes = fs.readFileSync(sourcePath)
const circuit = JSON.parse(sourceBytes)
const module = circuit.modules.find((item) => item.id === 'Bank')
if (!module) throw new Error('Bank module missing from the source Circuit IR')

// Direct-authored floorplan for a detail view. Coordinates are experiment input,
// not output from the production placement engine or a generic planner.
const nodes = {
  launch: { x: 45, y: 430, w: 180, h: 92, title: 'Request FF', sub: '200 bit · module instance', type: 'register' },
  array: { x: 300, y: 380, w: 270, h: 170, title: 'Tag + data', sub: 'module instance · 1,276 bit query', type: 'module' },
  probe: { x: 640, y: 380, w: 230, h: 170, title: 'Lookup', sub: 'module instance', type: 'module' },
  reply: { x: 960, y: 180, w: 210, h: 95, title: 'Reply arb', sub: 'switch · policy not specified', type: 'switch' },
  miss: { x: 960, y: 380, w: 210, h: 130, title: 'Miss unit', sub: 'module instance', type: 'module' },
  victim: { x: 1280, y: 500, w: 210, h: 100, title: 'Eviction', sub: 'module instance', type: 'module' },
  update: { x: 320, y: 720, w: 230, h: 120, title: 'Write arb', sub: 'switch · policy not specified', type: 'switch' },
  install: { x: 960, y: 720, w: 200, h: 140, title: 'Refill', sub: 'module instance', type: 'module' },
  lower: { x: 1280, y: 760, w: 210, h: 100, title: 'WB priority', sub: 'switch', type: 'switch' },
}

const colors = {
  request: '#285f9e', lookup: '#415a77', hit: '#247b76', miss: '#b45d24',
  victim: '#8b5d82', refill: '#258554', update: '#6d5b9b', control: '#697989',
  ink: '#1e344d', muted: '#52677c', paper: '#ffffff', panel: '#f4f7fa',
  module: '#e5eef8', switch: '#fff0d7', register: '#e7e1f4',
}

const routeDefs = {
  input: { ends: ['@.req', 'launch.input'], points: [[20, 476], [45, 476]], label: '@req · 200', at: [130, 418], color: 'request' },
  query: { ends: ['launch.query', 'array.query'], points: [[225, 476], [260, 476], [260, 420], [300, 420]], label: 'query · 200', at: [230, 458], color: 'request' },
  ways: { ends: ['array.ways', 'probe.record'], points: [[570, 420], [640, 420]], label: 'ways · 1,276', at: [572, 405], color: 'lookup' },
  hit: { ends: ['probe.hit', 'reply.hit'], points: [[870, 405], [910, 405], [910, 205], [960, 205]], label: 'hit · 144', at: [875, 392], color: 'hit' },
  allocate: { ends: ['probe.miss', 'miss.alloc'], points: [[870, 440], [960, 440]], label: 'miss · 208', at: [878, 425], color: 'miss' },
  evict: { ends: ['probe.victim', 'victim.take'], points: [[870, 510], [1280, 510]], label: 'victim · 560', at: [900, 495], color: 'victim' },
  dirty: { ends: ['probe.dirty', 'victim.dirty'], points: [[870, 540], [1280, 540]], label: 'dirty · 1', at: [900, 555], color: 'control', dash: true },
  writeback: { ends: ['victim.wb', 'lower.writeback'], points: [[1490, 520], [1530, 520], [1530, 700], [1420, 700], [1420, 760]], label: 'writeback · 560', at: [1538, 650], color: 'victim' },
  read: { ends: ['miss.read', 'lower.read'], points: [[1170, 480], [1180, 480], [1180, 880], [1390, 880], [1390, 860]], label: 'read · 560', at: [1188, 640], color: 'miss' },
  command: { ends: ['lower.command', '@.cmd'], points: [[1490, 810], [1740, 810]], label: '@cmd · 560', at: [1610, 795], color: 'miss' },
  line: { ends: ['@.fill', 'install.line'], points: [[1240, 145], [1240, 840], [1160, 840]], label: '@fill · 520', at: [1260, 640], color: 'refill' },
  slot: { ends: ['install.slot', 'miss.slot'], points: [[1040, 720], [1040, 510]], label: 'slot · 3', at: [1085, 590], color: 'control', dash: true },
  pending: { ends: ['miss.pending', 'install.pending'], points: [[1000, 510], [1000, 720]], label: 'pending · 416', at: [1008, 640], color: 'refill' },
  release: { ends: ['install.done', 'miss.done'], points: [[1080, 720], [1080, 510]], label: 'done · 1', at: [1125, 585], color: 'control', dash: true },
  refilled: { ends: ['install.rsp', 'reply.refilled'], points: [[1160, 790], [1200, 790], [1200, 275], [1170, 275]], label: 'refilled · 144', at: [1208, 580], color: 'hit' },
  return: { ends: ['reply.return', '@.rsp'], points: [[1170, 205], [1210, 205]], label: '@rsp · 144', at: [1194, 190], color: 'hit' },
  store: { ends: ['probe.store', 'update.store'], points: [[750, 550], [750, 660], [520, 660], [520, 720]], label: 'store · 560', at: [610, 646], color: 'update' },
  refill: { ends: ['install.write', 'update.refill'], points: [[960, 820], [550, 820]], label: 'write · 560', at: [700, 806], color: 'refill' },
  commit: { ends: ['update.commit', 'array.write'], points: [[360, 720], [360, 680], [280, 680], [280, 560], [520, 560], [520, 550]], label: 'commit · 560', at: [290, 620], color: 'update' },
}

const endpoint = (item) => `${item.instance_id ?? '@'}.${item.port_id}`
const expectedById = new Map(module.nets.map((net) => [net.id, net]))
const terminalPoints = {
  '@.req': [20, 476], 'launch.input': [45, 476], 'launch.query': [225, 476], 'array.query': [300, 420],
  'array.ways': [570, 420], 'probe.record': [640, 420], 'probe.hit': [870, 405], 'reply.hit': [960, 205],
  'probe.miss': [870, 440], 'miss.alloc': [960, 440], 'probe.victim': [870, 510], 'victim.take': [1280, 510],
  'probe.dirty': [870, 540], 'victim.dirty': [1280, 540], 'victim.wb': [1490, 520], 'lower.writeback': [1420, 760],
  'miss.read': [1170, 480], 'lower.read': [1390, 860], 'lower.command': [1490, 810], '@.cmd': [1740, 810],
  '@.fill': [1240, 145], 'install.line': [1160, 840], 'install.slot': [1040, 720], 'miss.slot': [1040, 510],
  'miss.pending': [1000, 510], 'install.pending': [1000, 720], 'install.done': [1080, 720], 'miss.done': [1080, 510],
  'install.rsp': [1160, 790], 'reply.refilled': [1170, 275], 'reply.return': [1170, 205], '@.rsp': [1210, 205],
  'probe.store': [750, 550], 'update.store': [520, 720], 'install.write': [960, 820], 'update.refill': [550, 820],
  'update.commit': [360, 720], 'array.write': [520, 550],
}
if (Object.keys(routeDefs).length !== module.nets.length) throw new Error('Every Bank Net must have one direct-view path')
for (const [id, definition] of Object.entries(routeDefs)) {
  const net = expectedById.get(id)
  if (!net) throw new Error(`Unknown route Net ${id}`)
  if (definition.points.length < 2 || definition.points.some((p) => p.length !== 2)) throw new Error(`${id}: invalid orthogonal route points`)
  for (let i = 1; i < definition.points.length; i++) {
    const [x0, y0] = definition.points[i - 1], [x1, y1] = definition.points[i]
    if (x0 !== x1 && y0 !== y1) throw new Error(`${id}: non-orthogonal segment`)
  }
  if (!net.source || !net.sinks || net.sinks.length !== 1) throw new Error(`${id}: unexpected endpoint shape`)
  if (definition.ends[0] !== endpoint(net.source) || definition.ends[1] !== endpoint(net.sinks[0])) throw new Error(`${id}: route endpoint IDs disagree with Circuit IR`)
  if (JSON.stringify(definition.points[0]) !== JSON.stringify(terminalPoints[definition.ends[0]]) || JSON.stringify(definition.points.at(-1)) !== JSON.stringify(terminalPoints[definition.ends[1]])) throw new Error(`${id}: route coordinates do not meet declared endpoint pins`)
}
for (const id of expectedById.keys()) if (!routeDefs[id]) throw new Error(`Missing route for ${id}`)
for (const [pin, [x, y]] of Object.entries(terminalPoints)) {
  if (pin.startsWith('@.')) continue
  const instance = pin.slice(0, pin.indexOf('.'))
  const box = nodes[instance]
  if (!box) throw new Error(`${pin}: terminal has no visible instance`)
  const epsilon = 0.001
  const onBoundary = Math.abs(x - box.x) < epsilon || Math.abs(x - box.x - box.w) < epsilon || Math.abs(y - box.y) < epsilon || Math.abs(y - box.y - box.h) < epsilon
  if (!onBoundary) throw new Error(`${pin}: terminal coordinate is not on its instance boundary`)
}

const operations = {
  ReadHit: { nets: ['input', 'query', 'ways', 'hit', 'return'], caption: 'Read hit · tag/data lookup returns hit payload' },
  ReadMissRefill: { nets: ['input', 'query', 'ways', 'allocate', 'read', 'command', 'line', 'pending', 'slot', 'refill', 'commit', 'refilled', 'return'], caption: 'Read miss / refill · allocate, fetch line, install, return' },
  DirtyEviction: { nets: ['input', 'query', 'ways', 'evict', 'dirty', 'writeback', 'command'], caption: 'Dirty eviction · victim and dirty state enter lower priority path' },
}

const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const pointPath = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ')
const widthText = (id) => {
  const net = expectedById.get(id)
  return net.physical_width_bits != null ? `${net.physical_width_bits} bit` : `${net.width_bits} bit`
}

function makeSvg(highlight = null) {
  const active = highlight ? new Set(operations[highlight].nets) : null
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1840" height="980" viewBox="0 0 1840 980"><defs>`
  for (const color of Object.values(colors)) svg += `<marker id="a-${color.slice(1)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${color}"/></marker>`
  svg += `</defs><rect width="1840" height="1100" fill="#fff"/><rect x="0" y="0" width="1840" height="92" fill="#edf3f8"/>`
  svg += `<text x="34" y="39" font-family="Arial,sans-serif" font-size="28" font-weight="700" fill="${colors.ink}">L2 Cache · Bank module detail</text><text x="36" y="70" font-family="Arial,sans-serif" font-size="15" fill="${colors.muted}">L2C-1 · exact Bank hierarchy · 9 instances · ${module.nets.length} Nets · static datapath and control dependencies</text>`
  svg += `<text x="1800" y="35" text-anchor="end" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="${colors.ink}">${highlight ? esc(operations[highlight].caption) : 'DIRECT SVG · FIXED DETAIL GEOMETRY'}</text><text x="1800" y="62" text-anchor="end" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">AI-authored candidate · manual coordinates · not production Engine output</text>`
  svg += `<text x="35" y="119" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">Input / lookup</text><path d="M145 115h24" stroke="${colors.request}" stroke-width="3"/><text x="175" y="119" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">Refill / return</text><path d="M290 115h24" stroke="${colors.refill}" stroke-width="3"/><text x="320" y="119" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">Miss / lower memory</text><path d="M455 115h24" stroke="${colors.miss}" stroke-width="3"/><text x="485" y="119" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">Update / eviction</text><path d="M620 115h24" stroke="${colors.update}" stroke-width="3"/><text x="650" y="119" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">Dashed = control / address dependency</text>`

  for (const [id, def] of Object.entries(routeDefs)) {
    if (!highlight && ['dirty', 'release'].includes(id)) continue
    const net = expectedById.get(id)
    const highlighted = !active || active.has(id)
    const color = highlight && !highlighted ? '#c9d2db' : colors[def.color]
    const opacity = highlight && !highlighted ? 0.55 : 1
    const width = highlight && highlighted ? 5 : 3
    svg += `<path d="${pointPath(def.points)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="square" opacity="${opacity}" ${def.dash ? 'stroke-dasharray="8 6"' : ''} marker-end="url(#a-${color.slice(1)})"/>`
    if (highlight && highlighted) svg += `<rect x="${def.at[0] - 5}" y="${def.at[1] - 16}" width="${Math.max(58, def.label.length * 7.1)}" height="21" rx="4" fill="${color}"/><text x="${def.at[0]}" y="${def.at[1]}" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="#fff">${esc(def.label)}</text>`
    else if (!highlight) svg += `<rect x="${def.at[0] - 4}" y="${def.at[1] - 14}" width="${Math.max(45, def.label.length * 6.7)}" height="18" rx="3" fill="#fff" opacity="0.94"/><text x="${def.at[0]}" y="${def.at[1]}" font-family="Arial,sans-serif" font-size="11" font-weight="600" fill="${color}" opacity="${opacity}">${esc(def.label)}</text>`
  }

  svg += `<text x="1240" y="132" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${colors.refill}">@fill input · 520 bit</text>`

  for (const [id, n] of Object.entries(nodes)) {
    const moduleInstance = module.instances.find((instance) => instance.id === id)
    if (!moduleInstance) throw new Error(`Node ${id} is not a Bank instance`)
    const fill = colors[n.type] ?? colors.module
    svg += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="8" fill="${fill}" stroke="${colors.ink}" stroke-width="2.2"/>`
    if (n.type === 'register') svg += `<path d="M${n.x + 12} ${n.y + 3}v${n.h - 6}M${n.x + 19} ${n.y + 3}v${n.h - 6}" stroke="${colors.ink}" stroke-width="1.3"/>`
    svg += `<text x="${n.x + n.w / 2}" y="${n.y + n.h / 2 - 5}" text-anchor="middle" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="${colors.ink}">${esc(n.title)}</text><text x="${n.x + n.w / 2}" y="${n.y + n.h / 2 + 19}" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" fill="${colors.muted}">${esc(n.sub)}</text>`
  }

  // Draw explicit external boundary terminals so routes do not disappear off-canvas.
  svg += `<circle cx="20" cy="476" r="6" fill="${colors.request}"/><text x="24" y="413" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${colors.request}">@req input</text>`
  svg += `<circle cx="1240" cy="145" r="6" fill="${colors.refill}"/>`
  svg += `<circle cx="1210" cy="205" r="6" fill="${colors.hit}"/><text x="1252" y="211" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${colors.hit}">@rsp output</text>`
  svg += `<circle cx="1740" cy="810" r="6" fill="${colors.miss}"/><text x="1740" y="838" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${colors.miss}">@cmd output</text>`

  svg += `<rect x="34" y="915" width="1772" height="48" rx="6" fill="#f4f7fa"/><text x="48" y="935" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${colors.ink}">VIEW LIMITS</text><text x="48" y="953" font-family="Arial,sans-serif" font-size="11" fill="${colors.muted}">One Bank instance only. Outputs go to parent rsp and the lower memory cmd port. Control/address dependencies are dashed; the direct-drawn candidate is not an RTL or protocol proof.</text></svg>`
  return svg
}

const out = path.join(base, 'artifacts', 'direct-bank-detail-v2')
fs.mkdirSync(out, { recursive: true })
const sourceHash = crypto.createHash('sha256').update(sourceBytes).digest('hex')
const audit = {
  status: 'PASS_ENDPOINT_ID_COVERAGE_ONLY',
  source_revision: circuit.revision,
  source_sha256: sourceHash,
  module: module.id,
  visible_instances: Object.keys(nodes).length,
  source_nets: module.nets.length,
  rendered_net_ids: Object.keys(routeDefs).sort(),
  coverage_bijective: Object.keys(routeDefs).length === module.nets.length && [...expectedById.keys()].every((id) => Boolean(routeDefs[id])),
  net_map: module.nets.map((net) => ({
    net_id: net.id,
    kind: net.kind,
    width_bits: net.physical_width_bits ?? net.width_bits,
    source: endpoint(net.source),
    sinks: net.sinks.map(endpoint),
    path_points: routeDefs[net.id].points,
  })),
  orthogonal_paths: true,
  endpoint_ids_match_ir: true,
  endpoints_on_instance_boundaries: true,
  limitations: ['port order on block edges is not derived from a production pin-assignment engine', 'route crossings and label collisions are not automatically rejected by this artifact', 'no RTL or protocol proof', 'not production Engine output'],
}
fs.writeFileSync(path.join(out, 'source-audit.json'), JSON.stringify(audit, null, 2) + '\n')
for (const [filename, selected] of [['base', null], ...Object.keys(operations).map((key) => [key, key])]) {
  const svg = makeSvg(selected)
  fs.writeFileSync(path.join(out, `${filename}.svg`), svg)
  fs.writeFileSync(path.join(out, `${filename}.png`), new Resvg(svg, { fitTo: { mode: 'width', value: 1800 } }).render().asPng())
}
  console.log(JSON.stringify({ status: audit.status, source_sha256: sourceHash, module: module.id, visible_instances: Object.keys(nodes).length, source_nets: module.nets.length, bijection: audit.coverage_bijective, endpoint_ids_match_ir: audit.endpoint_ids_match_ir, endpoints_on_instance_boundaries: audit.endpoints_on_instance_boundaries, out }, null, 2))
