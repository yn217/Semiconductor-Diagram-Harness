import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Graphviz } from '@hpcc-js/wasm-graphviz'
import { Resvg } from '@resvg/resvg-js'

// Review-only target-layout probes. They consume source Circuit IR directly,
// keep every top-level instance and Net as a distinct graph object, and do not
// call the production placer/router. They are not signoff schematics.
const root = process.cwd()
const out = path.join(root, 'samples/astra/artifacts/ir-layout-candidates-20261215')
fs.mkdirSync(out, { recursive: true })
const gv = await Graphviz.load()

const specs = [
  {
    id: 'dma2-lr', file: 'samples/astra/dma2-7db6dc7/input/circuit.json', module: 'DMA2V2',
    label: 'DMA2V2 / two independent channels + shared AXI resources', engine: 'dot', rankdir: 'LR',
    drawNet: (net) => net.kind !== 'control' || ['awgnt', 'wsel', 'wlast'].includes(net.id),
    group: (id) => id === 'csr' ? 'control' : /^ch[01]$/.test(id) ? id : 'shared',
  },
  {
    id: 'dma2-tb', file: 'samples/astra/dma2-7db6dc7/input/circuit.json', module: 'DMA2V2',
    label: 'DMA2V2 / channel rows, shared port fabrics as columns', engine: 'dot', rankdir: 'TB',
    drawNet: (net) => net.kind !== 'control' || ['awgnt', 'wsel', 'wlast'].includes(net.id),
    group: (id) => id === 'csr' ? 'control' : /^ch[01]$/.test(id) ? id : 'shared',
  },
  {
    id: 'dma2-fabric-split', file: 'samples/astra/dma2-7db6dc7/input/circuit.json', module: 'DMA2V2',
    label: 'DMA2V2 / separate read and write shared-resource groups', engine: 'dot', rankdir: 'LR',
    drawNet: (net) => net.kind !== 'control' || ['awgnt', 'wsel', 'wlast'].includes(net.id),
    group: (id) => id === 'csr' ? 'control' : /^ch[01]$/.test(id) ? id : ['ar_arb', 'r_dmx'].includes(id) ? 'readFabric' : 'writeFabric',
  },
  {
    id: 'noc5-lr', file: 'samples/astra/noc5-pr15-35fe122/circuit.json', module: 'NOC5',
    label: 'NOC5 / five port lanes around the shared switch fabric', engine: 'dot', rankdir: 'LR',
    drawNet: (net) => net.kind !== 'control' || net.id === 'select',
    group: (id) => id === 'x' ? 'fabric' : id === 'sa' ? 'allocator' : /^[io][NSEWL]$/.test(id) ? id : 'other',
  },
  {
    id: 'noc5-tb', file: 'samples/astra/noc5-pr15-35fe122/circuit.json', module: 'NOC5',
    label: 'NOC5 / ingress, fabric, egress with allocator context', engine: 'dot', rankdir: 'TB',
    drawNet: (net) => net.kind !== 'control' || net.id === 'select',
    group: (id) => id === 'x' ? 'fabric' : id === 'sa' ? 'allocator' : /^[io][NSEWL]$/.test(id) ? id : 'other',
  },
  {
    id: 'noc5-port-tiles', file: 'samples/astra/noc5-pr15-35fe122/circuit.json', module: 'NOC5',
    label: 'NOC5 / port tiles around the shared crossbar', engine: 'dot', rankdir: 'LR',
    drawNet: (net) => net.kind !== 'control' || net.id === 'select',
    group: (id) => id === 'x' ? 'fabric' : id === 'sa' ? 'allocator' : /^[io][NSEWL]$/.test(id) ? `port${id.slice(1)}` : 'other',
  },
]

const esc = (s) => String(s).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n')
const q = (s) => `"${esc(s)}"`
const endpointNode = (ep) => ep.instance_id ?? `PORT_${ep.port_id}`
const palette = {
  data: ['#356da2', 'solid'],
  address: ['#267c79', 'solid'],
  control: ['#8a6a9b', 'dashed'],
  status: ['#aa7445', 'dashed'],
}

function makeDot(spec, circuit, module) {
  const visibleNets = module.nets.filter((net) => !spec.drawNet || spec.drawNet(net))
  const visibleBoundaryIds = new Set(visibleNets.flatMap((net) => [net.source, ...net.sinks]).filter((ep) => ep.instance_id == null).map((ep) => ep.port_id))
  const boundary = new Map(module.ports.filter((p) => visibleBoundaryIds.has(p.id)).map((p) => [p.id, p]))
  const ids = new Set(module.instances.map((i) => i.id))
  const lines = [
    'digraph G {',
    'graph [bgcolor="#ffffff", pad="0.24", margin="0", nodesep="0.28", ranksep="0.62", splines="ortho", compound=true, newrank=true, fontname="Arial", fontsize=20, labelloc=t, labeljust=l, xlabel="Only selected signal classes are drawn; every source Net and endpoint remains in the adjacent net map.", label=' + q(spec.label) + '];',
    'node [shape=box, style="rounded,filled", color="#253c54", penwidth=1.25, fontname="Arial", fontsize=11, margin="0.13,0.09", fillcolor="#edf3f8", fontcolor="#1d3146"];',
    'edge [fontname="Arial", fontsize=8, arrowsize=0.62, penwidth=1.1, color="#356da2", fontcolor="#40556a"];',
    `layout=${spec.engine};`,
  ]
  if (spec.rankdir) lines.push(`rankdir=${spec.rankdir};`)

  for (const inst of module.instances) {
    const short = inst.id.replaceAll('_', ' ')
    const detail = inst.detail ? '\n' + inst.detail : ''
    const fill = ['shared', 'fabric', 'readFabric', 'writeFabric'].includes(spec.group(inst.id)) ? '#fff0d2'
      : ['control', 'allocator'].includes(spec.group(inst.id)) ? '#e9e0f2'
      : '#e5f0f1'
    const title = inst.label || inst.module_ref || inst.type || 'resource'
    lines.push(`${q(inst.id)} [label=${q(`${short}\n${title}${detail}`)}, fillcolor=${q(fill)}];`)
  }

  for (const [id, p] of boundary) {
    const dir = p.direction === 'in' ? 'IN' : 'OUT'
    const label = `${p.name ?? p.id}\n${dir} · ${p.width_bits ?? '?'} bit · ${p.kind}`
    lines.push(`${q(`PORT_${id}`)} [shape=tab, label=${q(label)}, fillcolor="#dcebf4", color="#54718b"];`)
  }

  // Graphviz clusters communicate ownership only; they do not add circuit blocks.
  const groups = new Map()
  for (const inst of module.instances) {
    const g = spec.group(inst.id)
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g).push(inst.id)
  }
  let ci = 0
  for (const [group, members] of groups) {
    if (group === 'other' || members.length === 1) continue
    const title = group === 'ch0' ? 'Channel 0' : group === 'ch1' ? 'Channel 1' : group === 'control' ? 'CSR control' : group === 'shared' ? 'Shared AXI arbitration / steering' : group === 'readFabric' ? 'Read fabric' : group === 'writeFabric' ? 'Write fabric' : group === 'fabric' ? 'Crossbar fabric' : group === 'allocator' ? 'Shared allocation' : group.startsWith('port') ? `${group.slice(4)} port tile` : group
    lines.push(`subgraph cluster_${ci++} { label=${q(title)}; color="#9db1c4"; style="rounded,dashed"; penwidth=1; ${members.map(q).join('; ')}; }`)
  }

  const countByPair = new Map()
  for (const net of visibleNets) {
    const [color, style] = palette[net.kind] ?? ['#607080', 'dashed']
    const width = net.physical_width_bits ?? net.width_bits ?? '?'
    const src = endpointNode(net.source)
    if (net.source.instance_id == null && !boundary.has(net.source.port_id)) throw new Error(`unknown source port ${net.id}`)
    for (const sink of net.sinks) {
      const dst = endpointNode(sink)
      if (sink.instance_id == null && !boundary.has(sink.port_id)) throw new Error(`unknown sink port ${net.id}`)
      if (src === dst || (src !== `PORT_${net.source.port_id}` && !ids.has(src)) || (dst !== `PORT_${sink.port_id}` && !ids.has(dst))) throw new Error(`invalid endpoint in ${net.id}`)
      const pair = `${src}->${dst}`
      const offset = countByPair.get(pair) ?? 0
      countByPair.set(pair, offset + 1)
      const label = `${net.id} · ${width}b`
      lines.push(`${q(src)} -> ${q(dst)} [label=${q(label)}, color=${q(color)}, fontcolor=${q(color)}, style=${style}, minlen=${offset ? 2 : 1}];`)
    }
  }

  // Keep boundary inputs and outputs on the corresponding sides for the two orthogonal views.
  if (spec.rankdir === 'LR') {
    const left = [...boundary.values()].filter((p) => p.direction === 'in').map((p) => q(`PORT_${p.id}`))
    const right = [...boundary.values()].filter((p) => p.direction === 'out').map((p) => q(`PORT_${p.id}`))
    if (left.length) lines.push(`{ rank=source; ${left.join('; ')}; }`)
    if (right.length) lines.push(`{ rank=sink; ${right.join('; ')}; }`)
  }
  lines.push('}')
  return lines.join('\n')
}

function assertTopModuleConnections(module) {
  const portFor = (instanceId, portId) => instanceId == null
    ? module.ports.find((p) => p.id === portId)
    : module.instances.find((i) => i.id === instanceId)?.ports.find((p) => p.id === portId)
  const ids = new Set()
  let endpointCount = 0
  for (const net of module.nets) {
    if (ids.has(net.id)) throw new Error(`duplicate Net ID ${net.id}`)
    ids.add(net.id)
    const width = net.physical_width_bits ?? net.width_bits
    const sourceDirection = net.source.instance_id == null ? 'in' : 'out'
    const endpointChecks = [[net.source, sourceDirection], ...net.sinks.map((sink) => [sink, sink.instance_id == null ? 'out' : 'in'])]
    for (const [ep, direction] of endpointChecks) {
      endpointCount++
      const port = portFor(ep.instance_id, ep.port_id)
      if (!port) throw new Error(`${net.id}: missing ${ep.instance_id ?? '@'}.${ep.port_id}`)
      if (port.direction !== direction) throw new Error(`${net.id}: ${ep.instance_id ?? '@'}.${ep.port_id} should be ${direction}`)
      if (port.kind !== net.kind) throw new Error(`${net.id}: kind mismatch at ${ep.instance_id ?? '@'}.${ep.port_id}`)
      if (port.width_bits !== width) throw new Error(`${net.id}: width mismatch at ${ep.instance_id ?? '@'}.${ep.port_id}`)
    }
  }
  return { sourceNetCount: ids.size, endpointCount }
}

const manifest = { description: 'Review-only source-IR layout candidates; not production harness output.', candidates: [] }
for (const spec of specs) {
  const sourcePath = path.join(root, spec.file)
  const bytes = fs.readFileSync(sourcePath)
  const circuit = JSON.parse(bytes)
  const module = circuit.modules.find((m) => m.id === spec.module)
  if (!module) throw new Error(`missing module ${spec.module}`)
  const connectionCheck = assertTopModuleConnections(module)
  const dot = makeDot(spec, circuit, module)
  const svg = gv.layout(dot, 'svg', spec.engine)
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1800 } }).render().asPng()
  const base = path.join(out, spec.id)
  fs.writeFileSync(`${base}.dot`, dot)
  fs.writeFileSync(`${base}.svg`, svg)
  fs.writeFileSync(`${base}.png`, png)
  const endpoints = module.nets.map((n) => ({
    net_id: n.id,
    kind: n.kind,
    width_bits: n.physical_width_bits ?? n.width_bits,
    source: n.source,
    sinks: n.sinks,
  }))
  fs.writeFileSync(`${base}.net-map.json`, JSON.stringify({ module: spec.module, revision: circuit.revision, source_sha256: crypto.createHash('sha256').update(bytes).digest('hex'), net_count: module.nets.length, nets: endpoints }, null, 2) + '\n')
  const drawn = module.nets.filter((n) => !spec.drawNet || spec.drawNet(n)).map((n) => n.id)
  manifest.candidates.push({ id: spec.id, module: spec.module, engine: spec.engine, rankdir: spec.rankdir, source: spec.file, source_sha256: crypto.createHash('sha256').update(bytes).digest('hex'), instances: module.instances.length, source_nets: module.nets.length, checked_net_count: connectionCheck.sourceNetCount, checked_endpoint_reference_count: connectionCheck.endpointCount, drawn_net_count: drawn.length, drawn_net_ids: drawn, omitted_net_ids: module.nets.filter((n) => !drawn.includes(n.id)).map((n) => n.id), png_sha256: crypto.createHash('sha256').update(png).digest('hex') })
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify(manifest, null, 2))
