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
let svg = fs.readFileSync(svgPath, 'utf8')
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
const point = (instanceId, portId) => ({ instance_id: instanceId, port_id: portId })
const bindings = {
  csr_req: [point(null,'csr_req'),point('csr','req'),'M126 462 H160',{x:126,y:462},{x:160,y:462}],
  csr_rsp: [point('csr','rsp'),point(null,'csr_rsp'),'M160 509 H126',{x:160,y:509},{x:126,y:509}],
  hd0: [point('csr','hd0'),point('ch0','head'),'M392 445 H430 V290 H392',{x:392,y:445},{x:392,y:290}],
  hd1: [point('csr','hd1'),point('ch1','head'),'M392 510 H455 V690 H392',{x:392,y:510},{x:392,y:690}],
  ar0: [point('ch0','ar'),point('ar_arb','i0'),'M392 270 H510 V258 H560',{x:392,y:270},{x:560,y:258}],
  ar1: [point('ch1','ar'),point('ar_arb','i1'),'M392 660 H500 V293 H560',{x:392,y:660},{x:560,y:293}],
  m_ar: [point('ar_arb','o'),point(null,'m_ar'),'M690 270 H1300',{x:690,y:270},{x:1300,y:270}],
  m_r: [point(null,'m_r'),point('r_dmx','r'),'M1300 430 H555',{x:1300,y:430},{x:555,y:430}],
  r0: [point('r_dmx','o0'),point('ch0','r'),'M470 420 H440 V290 H392',{x:470,y:420},{x:392,y:290}],
  r1: [point('r_dmx','o1'),point('ch1','r'),'M470 442 H430 V680 H392',{x:470,y:442},{x:392,y:680}],
  aw0: [point('ch0','aw'),point('aw_arb','i0'),'M392 322 H520 V650 H560',{x:392,y:322},{x:560,y:650}],
  aw1: [point('ch1','aw'),point('aw_arb','i1'),'M392 710 H530 V690 H560',{x:392,y:710},{x:560,y:690}],
  m_aw: [point('aw_arb','o'),point(null,'m_aw'),'M690 665 H1300',{x:690,y:665},{x:1300,y:665}],
  awgnt: [point('aw_arb','gnt'),point('w_ord','push'),'M690 682 H760',{x:690,y:682},{x:760,y:682}],
  wsel: [point('w_ord','sel'),point('w_mux','sel'),'M910 665 H1005',{x:910,y:665},{x:1005,y:665}],
  wlast: [point('w_mux','wlast'),point('w_ord','pop'),'M1005 690 H950 V735 H910 V700',{x:1005,y:690},{x:910,y:700}],
  w0: [point('ch0','w'),point('w_mux','i0'),'M392 335 H930 V656 H1005',{x:392,y:335},{x:1005,y:656}],
  w1: [point('ch1','w'),point('w_mux','i1'),'M392 728 H960 V682 H1005',{x:392,y:728},{x:1005,y:682}],
  m_w: [point('w_mux','o'),point(null,'m_w'),'M1088 665 H1190 V760 H1300',{x:1088,y:665},{x:1300,y:760}],
  m_b: [point(null,'m_b'),point('b_dmx','b'),'M1300 827 H555',{x:1300,y:827},{x:555,y:827}],
  b0: [point('b_dmx','o0'),point('ch0','b'),'M470 790 H450 V345 H392',{x:470,y:790},{x:392,y:345}],
  b1: [point('b_dmx','o1'),point('ch1','b'),'M470 820 H430 V730 H392',{x:470,y:820},{x:392,y:730}],
}
const parseEnds = (d) => {
  const tokens=d.match(/[MHV]|-?\d+(?:\.\d+)?/g); let x,y
  for(let i=0;i<tokens.length;){const c=tokens[i++];if(c==='M'){x=Number(tokens[i++]);y=Number(tokens[i++])}else if(c==='H')x=Number(tokens[i++]);else if(c==='V')y=Number(tokens[i++]);else throw new Error(`unsupported SVG route command ${c}`)}
  return {x,y}
}
const drawnPathBindings=[]
for (const id of drawnIds) {
  const net=module.nets.find(n=>n.id===id), binding=bindings[id]
  if(!binding || net.sinks.length!==1) throw new Error(`${id}: missing unique visual endpoint map`)
  const [source,sink,d,start,end]=binding
  const same=(a,b)=>a.instance_id===b.instance_id&&a.port_id===b.port_id
  if(!same(net.source,source)||!same(net.sinks[0],sink)) throw new Error(`${id}: mapped endpoints differ from Circuit IR`)
  const escapedD=d.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const routePattern=new RegExp(`<path d="${escapedD}"([^>]*)/>`)
  const routeMatch=svg.match(routePattern)
  if(!routeMatch) throw new Error(`${id}: route geometry not found in target SVG`)
  const routeEnd=parseEnds(d), routeStart=(d.match(/^M\s*(-?\d+)\s+(-?\d+)/)||[]).slice(1).map(Number)
  if(routeEnd.x!==end.x||routeEnd.y!==end.y||routeStart[0]!==start.x||routeStart[1]!==start.y) throw new Error(`${id}: route endpoint differs from visual anchor`)
  const cleanAttrs=routeMatch[1].replace(/\sdata-(?:net-id|source|sink)="[^"]*"/g,'')
  const classAttr=cleanAttrs.match(/\sclass="[^"]+"/)
  if(!classAttr) throw new Error(`${id}: SVG route has no class attribute`)
  const attrs=cleanAttrs.replace(classAttr[0],'')
  svg=svg.replace(routePattern,`<path d="${d}" data-net-id="${id}" data-source="${source.instance_id??'@'}.${source.port_id}" data-sink="${sink.instance_id??'@'}.${sink.port_id}"${classAttr[0]}${attrs}/>`)
  drawnPathBindings.push({net_id:id,source,sink,start,end})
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
  drawn_path_bindings: drawnPathBindings,
  omitted_net_ids: omitted,
  nets: module.nets.map((n) => ({ net_id: n.id, kind: n.kind, payload_width_bits: n.payload_width_bits ?? null, physical_width_bits: n.physical_width_bits ?? n.width_bits ?? null, source: n.source, sinks: n.sinks })),
}
fs.writeFileSync(path.join(out, 'dma2-architecture-target.net-map.json'), JSON.stringify(netMap, null, 2) + '\n')
console.log(JSON.stringify({ image: pngPath, source_nets: netIds.size, checked_endpoints: endpointCount, drawn: drawnIds.length, omitted: omitted }, null, 2))
