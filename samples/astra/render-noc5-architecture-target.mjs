import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

// Hand-authored architecture-view target; every displayed signal is checked
// against the saved top-level NOC5 Circuit IR and mapped to its original Net.
const root = process.cwd()
const out = path.join(root, 'samples/astra/artifacts/ir-layout-candidates-20261215')
const sourcePath = path.join(root, 'samples/astra/noc5-pr15-35fe122/circuit.json')
const sourceBytes = fs.readFileSync(sourcePath)
const circuit = JSON.parse(sourceBytes)
const module = circuit.modules.find((m) => m.id === 'NOC5')
const requireResource = (moduleId,id,type,label,detail) => {
  const owner=circuit.modules.find((m)=>m.id===moduleId)
  const item=owner?.instances.find((i)=>i.id===id)
  if(!item||item.type!==type||item.label!==label||(detail!==undefined&&item.detail!==detail)) throw new Error(`${moduleId}.${id}: child resource differs from diagram summary`)
  return item
}
// Keep the compact child-resource descriptions tied to the actual expanded IR.
requireResource('Ingress','ff','register','RX FF')
requireResource('Ingress','pick','control','Input RR')
requireResource('Ingress','mux','switch','VC MUX')
requireResource('Ingress','ret','register','Credit FF')
requireResource('Ingress','xy0','compute','XY 0','compare')
requireResource('Ingress','xy1','compute','XY 1','compare')
for(const id of ['q0','q1']) {
  const fifo=requireResource('Ingress',id,'fifo',id==='q0'?'VC 0':'VC 1','4 x 64')
  if(fifo.ports.filter((p)=>p.direction==='out'&&p.width_bits===64).length!==1) throw new Error(`Ingress.${id}: expected a 64-bit FIFO read port`)
}
requireResource('Egress','pipe','register','TX FF','64 bit')
requireResource('Egress','split','control','Delta','return - grant')
requireResource('Egress','ready','control','Pack permit')
for(const id of ['cnt0','cnt1']) requireResource('Egress',id,'register',id==='cnt0'?'Credit 0':'Credit 1','0 to 4')
const svgEscape = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const directions = ['N','E','S','W','L']
const drawnIds = directions.flatMap((p) => [`rx${p}`,`head${p}`,`out${p}`,`tx${p}`,`back${p}`,`credit${p}`]).concat('select')
const controlFamilies = [
  { id:'request', label:'REQ [N,E,S,W,L] · 10b each', source:(p)=>endpoint(`i${p}`,'request'), sink:(p)=>endpoint('sa',`request${p}`), start:{x:548,y:1135}, end:{x:765,y:1135} },
  { id:'accept', label:'ACCEPT [N,E,S,W,L] · 1b each', source:(p)=>endpoint('sa',`accept${p}`), sink:(p)=>endpoint(`i${p}`,'accept'), start:{x:765,y:1170}, end:{x:548,y:1170} },
  { id:'permit', label:'PERMIT [N,E,S,W,L] · 2b each', source:(p)=>endpoint(`o${p}`,'permit'), sink:(p)=>endpoint('sa',`permit${p}`), start:{x:1252,y:1135}, end:{x:1015,y:1135} },
  { id:'grant', label:'GRANT [N,E,S,W,L] · 2b each', source:(p)=>endpoint('sa',`grant${p}`), sink:(p)=>endpoint(`o${p}`,'grant'), start:{x:1015,y:1170}, end:{x:1252,y:1170} },
]
const endpoint = (instanceId, portId) => ({ instance_id: instanceId, port_id: portId })
const sameEndpoint = (a,b) => a.instance_id === b.instance_id && a.port_id === b.port_id
const pathBinding = (id) => {
  if (id === 'select') return { source: endpoint('sa','select'), sink: endpoint('x','select'), start: {x:890,y:1110}, end: {x:890,y:1003} }
  const p = id.at(-1)
  const y = 245 + directions.indexOf(p) * 164
  const bindings = {
    [`rx${p}`]: { source: endpoint(null,`rx${p}`), sink: endpoint(`i${p}`, 'rx'), start:{x:184,y:y-29}, end:{x:222,y:y-29} },
    [`back${p}`]: { source: endpoint(`i${p}`,'back'), sink: endpoint(null,`back${p}`), start:{x:222,y:y+39}, end:{x:184,y:y+39} },
    [`head${p}`]: { source: endpoint(`i${p}`,'head'), sink: endpoint('x',`head${p}`), start:{x:492,y}, end:{x:680,y} },
    [`out${p}`]: { source: endpoint('x',`out${p}`), sink: endpoint(`o${p}`,'out'), start:{x:1100,y}, end:{x:1280,y} },
    [`tx${p}`]: { source: endpoint(`o${p}`,'tx'), sink: endpoint(null,`tx${p}`), start:{x:1550,y:y-29}, end:{x:1615,y:y-29} },
    [`credit${p}`]: { source: endpoint(null,`credit${p}`), sink: endpoint(`o${p}`,'credit'), start:{x:1615,y:y+39}, end:{x:1550,y:y+39} },
  }
  return bindings[id]
}
const routeEnds = (d) => {
  const tokens = d.match(/[MHV]|-?\d+(?:\.\d+)?/g)
  let x, y
  for (let i=0;i<tokens.length;) {
    const cmd=tokens[i++]
    if (cmd==='M') { x=Number(tokens[i++]); y=Number(tokens[i++]) }
    else if (cmd==='H') x=Number(tokens[i++])
    else if (cmd==='V') y=Number(tokens[i++])
    else throw new Error(`unsupported route command ${cmd}`)
  }
  return {x,y}
}
const drawnPathBindings = []
const portFor = (ep) => ep.instance_id == null
  ? module.ports.find((p) => p.id === ep.port_id)
  : module.instances.find((i) => i.id === ep.instance_id)?.ports.find((p) => p.id === ep.port_id)
const netIds = new Set()
let endpoints = 0
for (const net of module.nets) {
  if (netIds.has(net.id)) throw new Error(`duplicate Net ID ${net.id}`)
  netIds.add(net.id)
  const width = net.physical_width_bits ?? net.width_bits
  for (const [ep, direction] of [[net.source, net.source.instance_id == null ? 'in' : 'out'], ...net.sinks.map((e) => [e, e.instance_id == null ? 'out' : 'in'])]) {
    endpoints++
    const port = portFor(ep)
    if (!port) throw new Error(`${net.id}: missing endpoint ${ep.instance_id ?? '@'}.${ep.port_id}`)
    if (port.direction !== direction || port.kind !== net.kind || port.width_bits !== width) throw new Error(`${net.id}: endpoint declaration mismatch at ${ep.instance_id ?? '@'}.${ep.port_id}`)
  }
}

const body = []
const t = (x, y, value, cls = 'body', anchor = 'start') => body.push(`<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${svgEscape(value)}</text>`)
const rect = (x, y, w, h, cls, rx = 10) => body.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${cls}"/>`)
const line = (d, cls, id, lx, ly) => {
  const net = module.nets.find((n) => n.id === id)
  const binding = pathBinding(id)
  if (!net || !binding || net.sinks.length !== 1) throw new Error(`${id}: missing single-sink source mapping`)
  const same = (a,b) => a.instance_id === b.instance_id && a.port_id === b.port_id
  if (!same(net.source,binding.source) || !same(net.sinks[0],binding.sink)) throw new Error(`${id}: declared endpoints differ from Circuit IR`)
  const ends = routeEnds(d)
  if (ends.x !== binding.end.x || ends.y !== binding.end.y) throw new Error(`${id}: SVG route endpoint does not meet mapped sink anchor`)
  const first = d.match(/^M\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/)
  if (!first || Number(first[1]) !== binding.start.x || Number(first[2]) !== binding.start.y) throw new Error(`${id}: SVG route start does not meet mapped source anchor`)
  body.push(`<path d="${d}" class="${cls}" data-net-id="${id}" data-source-instance="${binding.source.instance_id ?? ''}" data-source-port="${binding.source.port_id}" data-sink-instance="${binding.sink.instance_id ?? ''}" data-sink-port="${binding.sink.port_id}"/>`)
  drawnPathBindings.push({net_id:id,source:binding.source,sink:binding.sink,start:binding.start,end:ends})
  t(lx, ly, id, 'net')
}
const centerY = (p) => 245 + directions.indexOf(p) * 164

body.push('<rect width="1800" height="1260" fill="#fff"/>')
t(42,47,'5-port VC mesh router · 2 virtual channels','title')
t(42,75,'Architecture target sketch · repeated port resources flank the shared switch fabric','subtitle')
rect(38,118,510,970,'group'); t(58,150,'INGRESS PORT UNITS','groupTitle')
rect(565,118,670,970,'group'); t(585,150,'SHARED SWITCH FABRIC','groupTitle')
rect(1252,118,510,970,'group'); t(1272,150,'EGRESS PORT UNITS','groupTitle')

for (const p of directions) {
  const y = centerY(p)
  // Boundary tabs distinguish forward flit data from reverse backpressure.
  rect(58,y-46,126,34,'boundary',6); t(121,y-24,`rx${p} · IN`,'portText','middle')
  rect(58,y+22,126,34,'boundary',6); t(121,y+44,`back${p} · OUT`,'portText','middle')
  rect(222,y-62,270,124,'ingress',12)
  t(357,y-30,`${p} ingress`,'nodeTitle','middle')
  t(357,y-7,'RX FF · VC split','nodeDetail','middle')
  t(357,y+15,'VC0 / VC1 FIFO · 4 × 64b · XY route','nodeDetail','middle')
  t(357,y+38,'Input RR · VC mux · credit FF','nodeDetail','middle')

  rect(1280,y-62,270,124,'egress',12)
  t(1415,y-30,`${p} egress`,'nodeTitle','middle')
  t(1415,y-7,'Credit Cnt0 / Cnt1 · 0–4','nodeDetail','middle')
  t(1415,y+15,'Delta / permit · TX FF','nodeDetail','middle')
  t(1415,y+38,'VC state · grant interface','nodeDetail','middle')
  rect(1615,y-46,126,34,'boundary',6); t(1678,y-24,`tx${p} · OUT`,'portText','middle')
  rect(1615,y+22,126,34,'boundary',6); t(1678,y+44,`credit${p} · IN`,'portText','middle')

  // Each arrow is a distinct source Net. Equal widths are identified by legend.
  line(`M184 ${y-29} H222`,'data','rx'+p,188,y-37)
  line(`M222 ${y+39} H184`,'control','back'+p,188,y+57)
  line(`M492 ${y} H680`,'data','head'+p,566,y-9)
  line(`M1100 ${y} H1280`,'data','out'+p,1150,y-9)
  line(`M1550 ${y-29} H1615`,'data','tx'+p,1566,y-37)
  line(`M1615 ${y+39} H1550`,'control','credit'+p,1565,y+57)
}

// Shared 5x5 switching resource, with five explicitly indexed data ports.
rect(680,183,420,820,'crossbar',10)
t(890,215,'5 × 5 CROSSBAR','nodeTitle','middle')
t(890,240,'symbolic crosspoint fabric','nodeDetail','middle')
// Generic crosspoint symbol communicates the 5x5 switching function without
// asserting a particular mux-cell or transistor implementation in the IR.
const matrixX = [760,825,890,955,1020]
const matrixY = [330,455,580,705,830]
for (const y of matrixY) body.push(`<path d="M740 ${y} H1040" class="matrixRail"/>`)
for (const x of matrixX) body.push(`<path d="M${x} 305 V855" class="matrixRail"/>`)
for (const x of matrixX) for (const y of matrixY) body.push(`<circle cx="${x}" cy="${y}" r="5" class="crosspoint"/>`)
for (let i=0;i<5;i++) {
  t(matrixX[i],292,`O${i}`,'matrixIndex','middle')
  t(727,matrixY[i]+4,`I${i}`,'matrixIndex','end')
}
for (let i=0;i<5;i++) {
  const y= centerY(directions[i])
  body.push(`<path d="M680 ${y} h24 M1076 ${y} h24" class="portTick"/>`)
}

// The top-level Circuit IR has one Output RR and one 15-bit select Net.
rect(765,1110,250,78,'allocator',12)
t(890,1141,'OUTPUT RR · 5 GRANTS','nodeTitle','middle')
t(890,1165,'shared switch allocator','nodeDetail','middle')
line('M890 1110 V1003','select','select',908,1056)

// Indexed display bundles summarize independent Nets; the source map retains
// every endpoint, so these strokes must never be interpreted as electrical joins.
const bundledNets=[]
for (const family of controlFamilies) {
  const ids=directions.map((p)=>`${family.id}${p}`)
  const route=`M${family.start.x} ${family.start.y} H${family.end.x}`
  const routeEnd=routeEnds(route)
  if(routeEnd.x!==family.end.x||routeEnd.y!==family.end.y) throw new Error(`${family.id}: bundle route endpoint mismatch`)
  body.push(`<path d="${route}" class="controlBundle" data-bundle-id="${family.id}" data-net-ids="${ids.join(' ')}"/>`)
  const y=family.start.y===1135?1124:1159
  const left=family.id==='request'||family.id==='accept'
  t(left?548:1252,y,family.label,'bundleLabel',left?'start':'end')
  const netEndpoints=[]
  for(const p of directions){
    const id=`${family.id}${p}`,net=module.nets.find((n)=>n.id===id)
    if(!net||net.sinks.length!==1||!sameEndpoint(net.source,family.source(p))||!sameEndpoint(net.sinks[0],family.sink(p))) throw new Error(`${id}: control bundle endpoint mismatch`)
    netEndpoints.push({net_id:id,source:net.source,sink:net.sinks[0]})
  }
  bundledNets.push({bundle_id:family.id,label:family.label,net_ids:ids,endpoints:netEndpoints,start:family.start,end:routeEnd})
}

// Legend and disclosure.
body.push('<path d="M48 1210 H95" class="data"/>'); t(107,1215,'Flit data 64b · solid','legend')
body.push('<path d="M330 1210 H377" class="control"/>'); t(389,1215,'backpressure / credit 2b · dashed','legend')
body.push('<path d="M700 1210 H747" class="select"/>'); t(759,1215,'registered select 15b · purple dashed','legend')
body.push('<path d="M1050 1210 H1097" class="controlBundle"/>'); t(1109,1215,'indexed allocator control · dotted','legend')
t(48,1244,'Indexed control strokes group independent port Nets for display; no electrical join is implied. Matrix marks are symbolic, not asserted internal cells.','footnote')

const style = `<style>text{font-family:Arial,sans-serif;fill:#20364e}.title{font-size:28px;font-weight:700}.subtitle{font-size:16px;fill:#52677c}.group{fill:#f8fafc;stroke:#8ea4b9;stroke-width:1.5;stroke-dasharray:7 6}.groupTitle{font-size:17px;font-weight:700;fill:#435d76}.ingress{fill:#e8f1f2;stroke:#263e56;stroke-width:2}.egress{fill:#e5eff4;stroke:#263e56;stroke-width:2}.crossbar{fill:#fff0d2;stroke:#263e56;stroke-width:2}.matrixRail{stroke:#c1ad7a;stroke-width:1.5}.crosspoint{fill:#806b3d;stroke:#fff;stroke-width:1}.matrixIndex{font-size:12px;font-weight:700;fill:#806b3d}.allocator{fill:#eee8f5;stroke:#263e56;stroke-width:2}.boundary{fill:#deebf3;stroke:#536f89;stroke-width:1.5}.nodeTitle{font-size:17px;font-weight:700}.nodeDetail{font-size:13px;fill:#435d76}.portText{font-size:12px;font-weight:700}.portIndex{font-size:13px;font-weight:700;fill:#435d76}.net{font-size:11px;font-weight:700;fill:#344f69;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}.bundleLabel{font-size:12px;font-weight:700;fill:#536f89;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}.legend{font-size:14px;fill:#435d76}.footnote{font-size:13px;fill:#52677c}.portTick{stroke:#7e94aa;stroke-width:1.4}.data{fill:none;stroke:#243c56;stroke-width:2.2;marker-end:url(#arrow)}.control{fill:none;stroke:#717e8b;stroke-width:1.8;stroke-dasharray:7 5;marker-end:url(#arrowGray)}.controlBundle{fill:none;stroke:#717e8b;stroke-width:1.7;stroke-dasharray:2 4;marker-end:url(#arrowGray)}.select{fill:none;stroke:#80629a;stroke-width:2.2;stroke-dasharray:8 5;marker-end:url(#arrowPurple)}</style>`
const defs = `<defs><marker id="arrow" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L9 4 L0 8 Z" fill="#243c56"/></marker><marker id="arrowGray" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L9 4 L0 8 Z" fill="#717e8b"/></marker><marker id="arrowPurple" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L9 4 L0 8 Z" fill="#80629a"/></marker></defs>`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1260" viewBox="0 0 1800 1260" role="img" aria-labelledby="title desc"><title id="title">NOC5 hand-authored architecture target</title><desc id="desc">Five repeated ingress ports feed a shared crossbar, then five egress ports. Credit, backpressure, and allocator selection are shown separately.</desc>${defs}${style}${body.join('')}</svg>`

for (const id of drawnIds) {
  if (!module.nets.some((n) => n.id === id)) throw new Error(`unknown displayed Net ${id}`)
  if (!svg.includes(`>${id}<`)) throw new Error(`missing displayed Net label ${id}`)
}
const bundledIds=bundledNets.flatMap((b)=>b.net_ids)
const representedIds=[...drawnIds,...bundledIds]
const omitted = module.nets.filter((n) => !representedIds.includes(n.id)).map((n) => n.id)
if (drawnIds.length !== 31 || bundledIds.length !== 20 || omitted.length !== 0 || new Set(representedIds).size!==51) throw new Error('unexpected NOC5 view inventory')
const svgPath = path.join(out,'noc5-architecture-target.svg')
const pngPath = path.join(out,'noc5-architecture-target.png')
fs.writeFileSync(svgPath,svg)
const png = new Resvg(svg,{fitTo:{mode:'width',value:1800}}).render().asPng()
fs.writeFileSync(pngPath,png)
const netMap = {
  module:module.id,
  circuit_revision:circuit.revision,
  source:path.relative(root,sourcePath).replaceAll('\\','/'),
  source_sha256:crypto.createHash('sha256').update(sourceBytes).digest('hex'),
  image:path.basename(pngPath),
  image_sha256:crypto.createHash('sha256').update(png).digest('hex'),
  review_status:'author target sketch; not independently reviewed or user-approved',
  source_net_count:module.nets.length,
  checked_endpoint_references:endpoints,
  drawn_net_ids:representedIds,
  individually_drawn_net_ids:drawnIds,
  bundled_net_ids:bundledIds,
  omitted_net_ids:omitted,
  drawn_path_bindings:drawnPathBindings,
  control_bundles:bundledNets,
  nets:module.nets.map((n)=>({net_id:n.id,kind:n.kind,payload_width_bits:n.payload_width_bits??null,physical_width_bits:n.physical_width_bits??n.width_bits??null,source:n.source,sinks:n.sinks})),
}
fs.writeFileSync(path.join(out,'noc5-architecture-target.net-map.json'),JSON.stringify(netMap,null,2)+'\n')
console.log(JSON.stringify({image:pngPath,source_nets:netIds.size,checked_endpoints:endpoints,individual_nets:drawnIds.length,bundled_nets:bundledIds.length,omitted:omitted.length},null,2))
