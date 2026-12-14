import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

// Source-check a manually authored architecture-view target sketch. This is
// review material, not output from the production placement/routing engine.
const root = process.cwd()
const out = path.join(root, 'samples/astra/artifacts/ir-layout-candidates-20261215')
const svgPath = path.join(out, 'dma2-architecture-target.svg')
const circuitPath = path.join(root, 'samples/astra/dma2-7db6dc7/input/circuit.json')
const circuitBytes = fs.readFileSync(circuitPath)
const circuit = JSON.parse(circuitBytes)
const module = circuit.modules.find((m) => m.id === 'DMA2V2')
const svg = fs.readFileSync(svgPath, 'utf8')
const drawnIds = ['csr_req','csr_rsp','hd0','hd1','ar0','ar1','m_ar','m_r','r0','r1','aw0','aw1','m_aw','awgnt','wsel','wlast','w0','w1','m_w','m_b','b0','b1']
const portFor = (ep) => ep.instance_id == null
  ? module.ports.find((p) => p.id === ep.port_id)
  : module.instances.find((i) => i.id === ep.instance_id)?.ports.find((p) => p.id === ep.port_id)
const netIds = new Set()
let endpointCount = 0
for (const net of module.nets) {
  if (netIds.has(net.id)) throw new Error(`duplicate Net ID ${net.id}`)
  netIds.add(net.id)
  const width = net.physical_width_bits ?? net.width_bits
  for (const [ep, direction] of [[net.source, net.source.instance_id == null ? 'in' : 'out'], ...net.sinks.map((e) => [e, e.instance_id == null ? 'out' : 'in'])]) {
    endpointCount++
    const port = portFor(ep)
    if (!port) throw new Error(`${net.id}: missing endpoint ${ep.instance_id ?? '@'}.${ep.port_id}`)
    if (port.direction !== direction || port.kind !== net.kind || port.width_bits !== width) throw new Error(`${net.id}: endpoint declaration mismatch at ${ep.instance_id ?? '@'}.${ep.port_id}`)
  }
}
for (const id of drawnIds) {
  const net = module.nets.find((n) => n.id === id)
  if (!net) throw new Error(`unknown drawn Net ${id}`)
  if (!svg.includes(id)) throw new Error(`drawn Net label missing from SVG: ${id}`)
}
const omitted = module.nets.filter((n) => !drawnIds.includes(n.id)).map((n) => n.id)
const pngPath = path.join(out, 'dma2-architecture-target.png')
const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1600 } }).render().asPng()
fs.writeFileSync(pngPath, png)
const netMap = {
  module: module.id,
  circuit_revision: circuit.revision,
  source: path.relative(root, circuitPath).replaceAll('\\', '/'),
  source_sha256: crypto.createHash('sha256').update(circuitBytes).digest('hex'),
  image: path.basename(pngPath),
  image_sha256: crypto.createHash('sha256').update(png).digest('hex'),
  review_status: 'author target sketch; not independently reviewed or user-approved',
  source_net_count: module.nets.length,
  checked_endpoint_references: endpointCount,
  drawn_net_ids: drawnIds,
  omitted_net_ids: omitted,
  nets: module.nets.map((n) => ({ net_id: n.id, kind: n.kind, payload_width_bits: n.payload_width_bits ?? null, physical_width_bits: n.physical_width_bits ?? n.width_bits ?? null, source: n.source, sinks: n.sinks })),
}
fs.writeFileSync(path.join(out, 'dma2-architecture-target.net-map.json'), JSON.stringify(netMap, null, 2) + '\n')
console.log(JSON.stringify({ image: pngPath, source_nets: netIds.size, checked_endpoints: endpointCount, drawn: drawnIds.length, omitted: omitted }, null, 2))
