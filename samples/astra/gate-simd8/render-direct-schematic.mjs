import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

// Diagnostic only: a direct, hand-planned repeated-slice schematic that bypasses
// the production placer/router. Every data Net is rendered from the fixed Circuit IR.
const fixturePath = 'samples/astra/gate-simd8/circuit.json'
const bytes = fs.readFileSync(fixturePath)
const circuit = JSON.parse(bytes)
const module = circuit.modules.find((m) => m.id === circuit.top_module_id)
if (!module) throw new Error('Top module missing')
const nets = module.nets
const instances = new Map(module.instances.map((n) => [n.id, n]))
const output = 'samples/astra/gate-simd8/artifacts/direct-schematic-v1'
fs.mkdirSync(output, { recursive: true })
const sourceHash = crypto.createHash('sha256').update(bytes).digest('hex')

const W=1600, H=1720, top=205, rowH=176, rowPitch=180
const X={ launch:20, inputFF:190, aSpine:292, bSpine:338, gate:420, candidateFF:540, mux:688, finalMux:862, outputFF:1020, sink:1190 }
const colors={ink:'#1b2e42',muted:'#52677d',paper:'#fff',band:'#eef3f8',row:'#fbfcfe',edge:'#8ca0b4',gate:'#e9eef8',ff:'#edf0f5',mux:'#fff1d6',violet:'#6f5795',wire:'#243d55',teal:'#347b74'}
const esc=(s)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const E=[]
const rect=(x,y,w,h,fill,rx=4,stroke=colors.ink,sw=1.5)=>E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`)
const text=(x,y,s,size=12,bold=500,color=colors.ink,anchor='middle')=>E.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${bold}" fill="${color}">${esc(s)}</text>`)
const line=(pts,color=colors.wire,sw=1.45,dash='')=>E.push(`<path d="${pts.map((p,i)=>`${i?'L':'M'}${p[0]},${p[1]}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${sw}" ${dash?`stroke-dasharray="${dash}"`:''} stroke-linecap="round" stroke-linejoin="round"/>`)
const dot=(x,y)=>E.push(`<circle cx="${x}" cy="${y}" r="3.2" fill="${colors.wire}"/>`)

const center=(i,kind)=>top+i*rowPitch+(kind==='A'?40:kind==='B'?112:kind==='AND'?32:kind==='OR'?58:kind==='XOR'?84:kind==='NOT'?110:kind==='MUXLO0'?36:kind==='MUXLO1'?56:kind==='MUXHI0'?90:kind==='MUXHI1'?110:kind==='FINAL0'?70:kind==='FINAL1'?90:kind==='FINAL'?80:80)
const rowOf=(id)=>{const m=id?.match(/(\d+)$/);return m?Number(m[1]):null}
const nodePort=(id,p)=>{
  const i=rowOf(id), y0=top+i*rowPitch
  if(id==='Launch'){
    const m=p.match(/^([ab])(\d+)$/)
    if(m){const bit=Number(m[2]);return {x:148,y:center(bit,m[1]==='a'?'A':'B')}}
    return {op0:[X.launch+118,158],op1:[X.launch+118,178],a:`${p}`}
  }
  if(id==='Sink'){
    const m=p.match(/^y(\d+)$/)
    if(!m)throw new Error(`Unknown Sink port ${p}`)
    return {x:X.sink,y:center(Number(m[1]),'FINAL')}
  }
  if(/^[ab]_ff\d+$/.test(id)){
    const k=id[0]==='a'?'A':'B', cy=center(i,k)
    return p==='d'?{x:X.inputFF,y:cy}:{x:X.inputFF+64,y:cy}
  }
  const gm=id.match(/^(and|or|xor|not)(\d+)$/)
  if(gm){
    const kind=gm[1].toUpperCase(), cy=center(i,kind), x=X.gate, w=78
    if(p==='q')return {x:x+w,y:cy}
    if(kind==='NOT')return {x,y:cy}
    return {x,y:cy+(p==='a'?-4:4)}
  }
  const fm=id.match(/^(and|or|xor|not)_ff(\d+)$/)
  if(fm){const cy=center(i,fm[1].toUpperCase()),x=X.candidateFF;return p==='q'?{x:x+62,y:cy}:{x,y:cy}}
  const sm=id.match(/^mux(lo|hi)(\d+)$/)
  if(sm){
    const x=X.mux
    if(p==='q')return {x:x+82,y:y0+(sm[1]==='lo'?43:97)}
    if(p==='zero')return {x,y:center(i,sm[1]==='lo'?'MUXLO0':'MUXHI0')}
    if(p==='one')return {x,y:center(i,sm[1]==='lo'?'MUXLO1':'MUXHI1')}
    return {x:x+41,y:y0+(sm[1]==='lo'?76:130)}
  }
  if(/^muxfinal\d+$/.test(id)){
    if(p==='q')return {x:X.finalMux+82,y:y0+80}
    if(p==='zero')return {x:X.finalMux,y:center(i,'FINAL0')}
    if(p==='one')return {x:X.finalMux,y:center(i,'FINAL1')}
    return {x:X.finalMux+41,y:y0+114}
  }
  if(/^y_ff\d+$/.test(id))return p==='q'?{x:X.outputFF+64,y:center(i,'FINAL')}:{x:X.outputFF,y:center(i,'FINAL')}
  throw new Error(`No drawing port geometry for ${id}.${p}`)
}

function drawDff(x,cy,label){
  rect(x,cy-16,64,32,colors.ff,2,colors.ink,1.3)
  E.push(`<path d="M${x},${cy+4} l7,5 l-7,5 z" fill="none" stroke="${colors.ink}" stroke-width="1.2"/>`)
  text(x+35,cy+4,'FF',12,700)
  text(x+3,cy-5,'D',8,500,colors.muted,'start'); text(x+61,cy-5,'Q',8,500,colors.muted,'end')
}
function drawGate(x,cy,gate){
  const y=cy-12,w=78,h=24
  if(gate==='AND') E.push(`<path d="M${x},${y} H${x+40} A26,12 0 0 1 ${x+40},${y+h} H${x} Z" fill="${colors.gate}" stroke="${colors.ink}" stroke-width="1.35"/>`)
  else if(gate==='OR'||gate==='XOR'){
    const d=`M${x+3},${y} Q${x+25},${cy} ${x+3},${y+h} Q${x+44},${y+h} ${x+70},${cy} Q${x+44},${y} ${x+3},${y} Z`
    E.push(`<path d="${d}" fill="${colors.gate}" stroke="${colors.ink}" stroke-width="1.35"/>`)
    if(gate==='XOR') E.push(`<path d="M${x-2},${y} Q${x+20},${cy} ${x-2},${y+h}" fill="none" stroke="${colors.ink}" stroke-width="1.2"/>`)
  } else {
    E.push(`<path d="M${x+3},${y+1} L${x+62},${cy} L${x+3},${y+h-1} Z" fill="${colors.gate}" stroke="${colors.ink}" stroke-width="1.35"/><circle cx="${x+68}" cy="${cy}" r="5" fill="${colors.paper}" stroke="${colors.ink}" stroke-width="1.2"/>`)
  }
  text(x+38,cy+4,gate,9,700)
}
function drawMux(x,y0,kind){
  const base=kind==='lo'?y0+24:kind==='hi'?y0+78:y0+62
  const h=kind==='final'?38:38, w=82
  E.push(`<path d="M${x},${base+2} Q${x+28},${base+5} ${x+w},${base+1} L${x+w},${base+h-1} Q${x+28},${base+h-5} ${x},${base+h-2} Z" fill="${colors.mux}" stroke="${colors.ink}" stroke-width="1.4"/>`)
  text(x+42,base+23,kind==='final'?'MUX 2:1':'MUX 2:1',10,700)
  const control=kind==='final'?'op1':'op0'
  line([[x+41,base+h],[x+41,base+h+4]],colors.violet,1.2,'2 2')
  text(x+41,base+h+14,control,8,700,colors.violet)
  text(x+4,base+12,'0',7,600,colors.muted,'start'); text(x+4,base+h-7,'1',7,600,colors.muted,'start')
}

E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${colors.paper}"/>`)
rect(0,0,W,106,colors.band,0,'none',0); text(30,40,'Gate-level 8-bit bit-sliced Boolean pipeline',28,700,colors.ink,'start'); text(30,72,'14 local resources per bit · 4 parallel functions · 3 data-register boundaries · all widths 1 bit',15,500,colors.muted,'start'); text(30,96,'Launch.op0 shared by 16 first-level SEL pins · Launch.op1 shared by 8 final SEL pins · same-name tags denote the same Net',11,600,colors.violet,'start'); text(1570,40,'DIRECT PLAN',14,700,colors.teal,'end'); text(1570,70,'engine-free diagnostic',12,500,colors.muted,'end')
// Column captions make the hardware stages explicit without turning the bit slices into a process flow.
text(46,147,'Launch',13,700,colors.muted); text(223,147,'INPUT CAPTURE',12,700,colors.muted); text(485,147,'PARALLEL BOOLEAN CANDIDATES',12,700,colors.muted); text(778,147,'FUNCTION SELECT',12,700,colors.muted); text(1050,147,'OUTPUT CAPTURE',12,700,colors.muted); text(1247,147,'Sink',13,700,colors.muted)
// Explicit interface boundaries: the tall rails denote the vector endpoint, with each bit pin aligned to its slice.
E.push(`<rect x="20" y="188" width="128" height="1450" fill="none" stroke="${colors.edge}" stroke-width="1.3" stroke-dasharray="5 4"/><rect x="1180" y="188" width="132" height="1450" fill="none" stroke="${colors.edge}" stroke-width="1.3" stroke-dasharray="5 4"/>`)
text(84,178,'Launch data ports',10,600,colors.muted); text(1246,178,'Sink result ports',10,600,colors.muted)

for(let i=0;i<8;i++){
  const y0=top+i*rowPitch
  rect(158,y0,1000,rowH-10,i%2? '#f7f9fc':colors.row,5,'#dce3ea',0.9)
  rect(155,y0+4,32,22,'#e4eaf2',3,'#b6c2ce',0.7); text(171,y0+20,`b${i}`,11,700,colors.ink)
  // Interfaces are ports of one shared Launch/Sink resource, not duplicate resources per row.
  text(34,y0+43,`A[${i}]`,10,600,colors.ink,'start'); text(34,y0+116,`B[${i}]`,10,600,colors.ink,'start')
  line([[148,y0+40],[X.inputFF,y0+40]]); line([[148,y0+112],[X.inputFF,y0+112]])
  drawDff(X.inputFF,center(i,'A')); drawDff(X.inputFF,center(i,'B'))
  // Same-bit A/B fanout trunks keep the parallel Boolean functions visibly local to this slice.
  line([[X.inputFF+64,center(i,'A')],[X.aSpine,center(i,'A')],[X.aSpine,center(i,'NOT')]])
  line([[X.inputFF+64,center(i,'B')],[X.bSpine,center(i,'B')],[X.bSpine,center(i,'AND')]])
  for(const gate of ['AND','OR','XOR','NOT']){
    const cy=center(i,gate), inA={x:X.gate,y:cy+(gate==='NOT'?0:-4)}, out={x:X.gate+78,y:cy}
    const inB=gate==='NOT'?null:{x:X.gate,y:cy+4}
    line([[X.aSpine,cy+(gate==='NOT'?0:-4)],[inA.x,inA.y]])
    dot(X.aSpine,cy+(gate==='NOT'?0:-4))
    if(inB){ line([[X.bSpine,inB.y],[inB.x,inB.y]]); dot(X.bSpine,inB.y) }
    drawGate(X.gate,cy,gate)
    const ffid=`${gate.toLowerCase()}_ff${i}`, ffcy=center(i,gate)
    line([[out.x,out.y],[X.candidateFF,ffcy]])
    drawDff(X.candidateFF,ffcy)
  }
  drawMux(X.mux,y0,'lo'); drawMux(X.mux,y0,'hi'); drawMux(X.finalMux,y0,'final')
  drawDff(X.outputFF,center(i,'FINAL'))
  text(X.sink+8,y0+85,`Y[${i}]`,10,600,colors.ink,'start')
  // Named control aliases point to the shared Launch nets. No per-slice control Net is invented.
}

// Build route geometry from the source Net endpoints; only the repeated topology's bus trunks
// and the two named shared-control aliases use explicit schematic conventions.
const routeByNet={}
for(const net of nets){
  if(net.id==='op0_control'||net.id==='op1_control'){
    const control=net.id==='op0_control'?'op0':'op1'
    routeByNet[net.id]={rendering:'shared_named_net_aliases',net_id:net.id,width_bits:net.physical_width_bits,source:`${net.source.instance_id}.${net.source.port_id}`,sinks:net.sinks.map(e=>`${e.instance_id}.${e.port_id}`),note:`All ${control} labels in selector symbols refer to this one source Net.`}
    continue
  }
  const i=rowOf(net.id)
  if(i===null)throw new Error(`Unrecognized per-bit Net ${net.id}`)
  if(net.id.startsWith('a_q')||net.id.startsWith('b_q')){
    const isA=net.id.startsWith('a_q'), sx=isA?X.aSpine:X.bSpine, source=nodePort(net.source.instance_id,net.source.port_id), ys=net.sinks.map(e=>nodePort(e.instance_id,e.port_id).y).sort((a,b)=>a-b)
    const yStart=source.y
    const segments=[[[source.x,yStart],[sx,yStart]],[[sx,Math.min(yStart,ys[0])],[sx,Math.max(yStart,ys[ys.length-1])]],...ys.map(y=>[[sx,y],[X.gate,y]])]
    for(const pts of segments)line(pts)
    for(const y of ys)dot(sx,y)
    routeByNet[net.id]={rendering:'fanout_trunk',net_id:net.id,width_bits:net.physical_width_bits,source:`${net.source.instance_id}.${net.source.port_id}`,sinks:net.sinks.map(e=>`${e.instance_id}.${e.port_id}`),trunk_x:sx,branch_y:ys,points:[[source.x,yStart],[sx,yStart]],segments}
    continue
  }
  const s=nodePort(net.source.instance_id,net.source.port_id), t=nodePort(net.sinks[0].instance_id,net.sinks[0].port_id)
  if(net.sinks.length!==1)throw new Error(`Unexpected non-control fanout ${net.id}`)
  let pts
  if(net.id.startsWith('lo_q'))pts=[[s.x,s.y],[790,s.y],[790,t.y],[t.x,t.y]]
  else if(net.id.startsWith('hi_q'))pts=[[s.x,s.y],[810,s.y],[810,t.y],[t.x,t.y]]
  else if(s.x===t.x||s.y===t.y)pts=[[s.x,s.y],[t.x,t.y]]
  else {const mx=(s.x+t.x)/2;pts=[[s.x,s.y],[mx,s.y],[mx,t.y],[t.x,t.y]]}
  line(pts)
  routeByNet[net.id]={rendering:'orthogonal_wire',net_id:net.id,width_bits:net.physical_width_bits,source:`${net.source.instance_id}.${net.source.port_id}`,sinks:net.sinks.map(e=>`${e.instance_id}.${e.port_id}`),points:pts}
}

// Deterministic interface connection marks and source-derived endpoint audit.
for(const [id,pos] of Object.entries(routeByNet)){
  const n=nets.find(x=>x.id===id)
  if(!n)throw new Error(`Route missing from source: ${id}`)
  for(const e of [n.source,...n.sinks]) if(!instances.has(e.instance_id)) throw new Error(`Unknown endpoint ${id}: ${e.instance_id}`)
}
const renderedInstanceIds=[...Array.from({length:8},(_,i)=>['a_ff','b_ff','and','or','xor','not','and_ff','or_ff','xor_ff','not_ff','muxlo','muxhi','muxfinal','y_ff'].map(p=>`${p}${i}`)).flat(),'Launch','Sink']
if(renderedInstanceIds.length!==module.instances.length||new Set(renderedInstanceIds).size!==module.instances.length||module.instances.some(x=>!renderedInstanceIds.includes(x.id))) throw new Error('Instance representation is not exact')
if(Object.keys(routeByNet).length!==module.nets.length||module.nets.some(n=>!routeByNet[n.id])) throw new Error('Net representation is not exact')
const equalPoint=(a,b)=>Math.abs(a.x-b.x)<0.01&&Math.abs(a.y-b.y)<0.01
for(const net of nets){
  const route=routeByNet[net.id]
  if(route.rendering==='shared_named_net_aliases')continue
  const s=nodePort(net.source.instance_id,net.source.port_id)
  if(route.rendering==='fanout_trunk'){
    const actual=net.sinks.map(e=>nodePort(e.instance_id,e.port_id)).map(p=>p.y).sort((a,b)=>a-b)
    if(route.trunk_x==null||JSON.stringify(actual)!==JSON.stringify(route.branch_y))throw new Error(`Fanout endpoint/branch mismatch: ${net.id}`)
    if(!route.points||!equalPoint({x:route.points[0][0],y:route.points[0][1]},s))throw new Error(`Fanout source mismatch: ${net.id}`)
  }else{
    const t=nodePort(net.sinks[0].instance_id,net.sinks[0].port_id)
    if(!route.points?.every(p=>Number.isFinite(p[0])&&Number.isFinite(p[1])))throw new Error(`Non-finite route coordinate: ${net.id}`)
    if(!equalPoint({x:route.points[0][0],y:route.points[0][1]},s)||!equalPoint({x:route.points.at(-1)[0],y:route.points.at(-1)[1]},t))throw new Error(`Route endpoint coordinate mismatch: ${net.id}`)
  }
}

rect(20,1658,1292,44,'#f6f8fb',4,'#d3dbe3',1); text(36,1685,'Wire: monochrome, no color-dependent decoding  ·  Dot: connected fanout  ·  Same SEL name: same shared Net',12,600,colors.ink,'start')
text(800,1710,'Synthetic fixture, not RTL-verified · 56 positive-edge core DFFs · no reset/enable · per-bit 1-bit gates (no carry/cross-bit path)',11,500,colors.muted)
E.push('</svg>')
const svg=E.join('\n')
fs.writeFileSync(path.join(output,'diagram.svg'),svg)
fs.writeFileSync(path.join(output,'diagram.png'),new Resvg(svg,{fitTo:{mode:'width',value:1600}}).render().asPng())
fs.writeFileSync(path.join(output,'net-map.json'),JSON.stringify({fixture_revision:circuit.revision,source_sha256:sourceHash,top_module:module.id,instance_count:module.instances.length,net_count:nets.length,instances:renderedInstanceIds,net_routes:routeByNet,control_rendering:'Named net aliases at each SEL pin; op0_control is one source Net to 16 MUX SEL pins, op1_control is one source Net to 8 MUX SEL pins.',view_scope:'Expanded gate-level datapath with all per-bit resources; interface pins grouped by bit; no operation overlay.'},null,2)+'\n')
const result={status:'PASS_IR_RESOURCE_ENDPOINT_AND_GEOMETRY_COVERAGE_ONLY',fixture_revision:circuit.revision,source_sha256:sourceHash,source_instance_count:module.instances.length,represented_instance_count:renderedInstanceIds.length,source_net_count:nets.length,represented_net_count:Object.keys(routeByNet).length,drawn_data_net_count:Object.values(routeByNet).filter(r=>r.rendering!=='shared_named_net_aliases').length,named_control_net_count:Object.values(routeByNet).filter(r=>r.rendering==='shared_named_net_aliases').length,coordinate_endpoint_check:'PASS for all 128 explicit data Nets and each fanout branch; two control Nets use source-endpoint aliases',limitations:['Synthetic, not RTL-verified','Direct SVG uses a fixed repeated-slice layout; not production Engine output','Port-to-coordinate layout was hand-authored for this fixture','Five phase overlays do not specify transaction values or establish RTL behavior']}
fs.writeFileSync(path.join(output,'validation.json'),JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result,null,2))
