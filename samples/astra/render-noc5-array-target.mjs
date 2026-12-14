import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

// Alternative architecture view: collapse repeated port instances into
// indexed arrays while retaining every source Net and endpoint in the map.
const root=process.cwd()
const out=path.join(root,'samples/astra/artifacts/ir-layout-candidates-20261215')
const sourcePath=path.join(root,'samples/astra/noc5-pr15-35fe122/circuit.json')
const sourceBytes=fs.readFileSync(sourcePath)
const circuit=JSON.parse(sourceBytes)
const module=circuit.modules.find(m=>m.id==='NOC5')
const ports=['N','E','S','W','L']
const endpoint=(instanceId,portId)=>({instance_id:instanceId,port_id:portId})
const same=(a,b)=>a.instance_id===b.instance_id&&a.port_id===b.port_id
const portFor=ep=>ep.instance_id==null?module.ports.find(p=>p.id===ep.port_id):module.instances.find(i=>i.id===ep.instance_id)?.ports.find(p=>p.id===ep.port_id)
const nets=new Map(module.nets.map(n=>[n.id,n]))
if(nets.size!==51) throw new Error(`expected 51 source Nets, got ${nets.size}`)
let checked=0
for(const net of module.nets){
  const width=net.physical_width_bits??net.width_bits
  for(const [ep,dir] of [[net.source,net.source.instance_id==null?'in':'out'],...net.sinks.map(e=>[e,e.instance_id==null?'out':'in'])]){
    const p=portFor(ep);checked++
    if(!p||p.direction!==dir||p.kind!==net.kind||p.width_bits!==width) throw new Error(`${net.id}: endpoint declaration mismatch`)
  }
}
const summaries=[
  ['Ingress','ff','RX FF','register'],['Ingress','pick','Input RR','control'],['Ingress','mux','VC MUX','switch'],['Ingress','ret','Credit FF','register'],
  ['Egress','pipe','TX FF','register'],['Egress','split','Delta','control'],['Egress','ready','Pack permit','control'],['Egress','cnt0','Credit 0','register'],['Egress','cnt1','Credit 1','register'],
]
for(const [mid,id,label,type] of summaries){const x=circuit.modules.find(m=>m.id===mid)?.instances.find(i=>i.id===id);if(!x||x.label!==label||x.type!==type)throw new Error(`${mid}.${id}: diagram summary mismatch`)}
const body=[]
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const text=(x,y,s,cls='body',anchor='start')=>body.push(`<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(s)}</text>`)
const rect=(x,y,w,h,cls,rx=10)=>body.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${cls}"/>`)
const drawPath=(d,cls,attrs='')=>body.push(`<path d="${d}" class="${cls}" ${attrs}/>`)

body.push('<rect width="1600" height="1000" fill="#fff"/>')
text(42,48,'5-port VC mesh router · indexed port-array view','title')
text(42,76,'Repeated port instances summarized as arrays · every indexed stroke maps to separate source Nets','subtitle')
rect(290,150,380,590,'group');text(312,181,'INGRESS ARRAY · 5 PORTS','groupTitle')
rect(1020,150,340,590,'group');text(1042,181,'EGRESS ARRAY · 5 PORTS','groupTitle')
rect(705,260,290,390,'crossbar');text(850,296,'5 × 5 CROSSBAR','nodeTitle','middle');text(850,319,'head[p] / out[p] · 5 independent 64b Nets','detail','middle');text(850,338,'symbolic switching fabric','detail','middle')
const mx=[760,805,850,895,940],my=[375,425,475,525,575]
for(const y of my)body.push(`<path d="M745 ${y} H955" class="matrix"/>`)
for(const x of mx)body.push(`<path d="M${x} 355 V595" class="matrix"/>`)
for(const x of mx)for(const y of my)body.push(`<circle cx="${x}" cy="${y}" r="3.5" class="dot"/>`)
for(let i=0;i<5;i++){text(mx[i],345,`O${i}`,'idx','middle');text(735,my[i]+4,`I${i}`,'idx','end')}

const rowY=225, step=96
for(let i=0;i<5;i++){
  const p=ports[i],y=rowY+i*step
  rect(316,y,328,74,'ingress',7);text(480,y+25,`${p} ingress`,'nodeTitle','middle')
  text(480,y+47,'VC0/VC1 FIFO · 4 × 64b','detail','middle');text(480,y+65,'Input RR · VC MUX · route','detail','middle')
  rect(1036,y,308,74,'egress',7);text(1190,y+25,`${p} egress`,'nodeTitle','middle')
  text(1190,y+47,'credit counters · 0–4','detail','middle');text(1190,y+65,'Delta/permit · TX FF','detail','middle')
}
rect(45,360,180,96,'boundary');text(135,393,'Mesh RX','nodeTitle','middle');text(135,417,'5 × 64-bit inputs','detail','middle');text(135,439,'rx[N,E,S,W,L]','idx','middle')
rect(45,500,180,96,'boundary');text(135,533,'Backpressure','nodeTitle','middle');text(135,557,'5 × 2-bit outputs','detail','middle');text(135,579,'back[N,E,S,W,L]','idx','middle')
rect(1375,360,180,96,'boundary');text(1465,393,'Mesh TX','nodeTitle','middle');text(1465,417,'5 × 64-bit outputs','detail','middle');text(1465,439,'tx[N,E,S,W,L]','idx','middle')
rect(1375,500,180,96,'boundary');text(1465,533,'Credit return','nodeTitle','middle');text(1465,557,'5 × 2-bit inputs','detail','middle');text(1465,579,'credit[N,E,S,W,L]','idx','middle')

const bundleDefs=[
  {id:'rx',ids:ports.map(p=>`rx${p}`),source:p=>endpoint(null,`rx${p}`),sink:p=>endpoint(`i${p}`,'rx'),d:'M225 408 H290',cls:'data',label:'RX → Ingress · 5 × 64b',labelX:255,labelY:397,anchor:'middle'},
  {id:'back',ids:ports.map(p=>`back${p}`),source:p=>endpoint(`i${p}`,'back'),sink:p=>endpoint(null,`back${p}`),d:'M290 548 H225',cls:'control',label:'Ingress → Backpressure · 5 × 2b',labelX:258,labelY:537,anchor:'middle'},
  {id:'head',ids:ports.map(p=>`head${p}`),source:p=>endpoint(`i${p}`,'head'),sink:p=>endpoint('x',`head${p}`),d:'M670 445 H705',cls:'data',label:'head[p] · 5 × 64b',labelX:687,labelY:434,anchor:'middle'},
  {id:'out',ids:ports.map(p=>`out${p}`),source:p=>endpoint('x',`out${p}`),sink:p=>endpoint(`o${p}`,'out'),d:'M995 485 H1020',cls:'data',label:'out[p] · 5 × 64b',labelX:1012,labelY:474,anchor:'middle'},
  {id:'tx',ids:ports.map(p=>`tx${p}`),source:p=>endpoint(`o${p}`,'tx'),sink:p=>endpoint(null,`tx${p}`),d:'M1360 408 H1375',cls:'data',label:'Egress → TX · 5 × 64b',labelX:1393,labelY:397,anchor:'middle'},
  {id:'credit',ids:ports.map(p=>`credit${p}`),source:p=>endpoint(null,`credit${p}`),sink:p=>endpoint(`o${p}`,'credit'),d:'M1375 548 H1360',cls:'control',label:'Credit → Egress · 5 × 2b',labelX:1393,labelY:537,anchor:'middle'},
]
const bundles=[]
for(const b of bundleDefs){
  for(let i=0;i<ports.length;i++){const n=nets.get(b.ids[i]),p=ports[i];if(!n||n.sinks.length!==1||!same(n.source,b.source(p))||!same(n.sinks[0],b.sink(p)))throw new Error(`${b.ids[i]}: bundle endpoint mismatch`)}
  drawPath(b.d,b.cls,`data-bundle-id="${b.id}" data-net-ids="${b.ids.join(' ')}"`)
  bundles.push({bundle_id:b.id,label:b.label,net_ids:b.ids,source_sink_pairs:b.ids.map((id,i)=>({net_id:id,source:nets.get(id).source,sink:nets.get(id).sinks[0]})),route:b.d})
}

rect(705,775,290,96,'allocator');text(850,800,'OUTPUT RR · 5 GRANTS','nodeTitle','middle');text(850,821,'shared switch allocator','detail','middle');text(850,842,'REQ 5×10b · ACCEPT 5×1b','detail','middle');text(850,860,'PERMIT / GRANT · 5×2b','detail','middle')
drawPath('M850 780 V650','select','data-net-id="select"')
const select=nets.get('select');if(!select||!same(select.source,endpoint('sa','select'))||!same(select.sinks[0],endpoint('x','select')))throw new Error('select: endpoint mismatch')
const controlDefs=[
  {id:'request',ids:ports.map(p=>`request${p}`),source:p=>endpoint(`i${p}`,'request'),sink:p=>endpoint('sa',`request${p}`),d:'M670 806 H705',label:'REQ · 5 × 10b'},
  {id:'accept',ids:ports.map(p=>`accept${p}`),source:p=>endpoint('sa',`accept${p}`),sink:p=>endpoint(`i${p}`,'accept'),d:'M705 840 H670',label:'ACCEPT · 5 × 1b'},
  {id:'permit',ids:ports.map(p=>`permit${p}`),source:p=>endpoint(`o${p}`,'permit'),sink:p=>endpoint('sa',`permit${p}`),d:'M1020 806 H995',label:'PERMIT · 5 × 2b'},
  {id:'grant',ids:ports.map(p=>`grant${p}`),source:p=>endpoint('sa',`grant${p}`),sink:p=>endpoint(`o${p}`,'grant'),d:'M995 840 H1020',label:'GRANT · 5 × 2b'},
]
const controlBundles=[]
for(const b of controlDefs){
  for(let i=0;i<ports.length;i++){const n=nets.get(b.ids[i]),p=ports[i];if(!n||n.sinks.length!==1||!same(n.source,b.source(p))||!same(n.sinks[0],b.sink(p)))throw new Error(`${b.ids[i]}: control bundle endpoint mismatch`)}
  drawPath(b.d,'controlBundle',`data-bundle-id="${b.id}" data-net-ids="${b.ids.join(' ')}"`)
  controlBundles.push({bundle_id:b.id,label:b.label,net_ids:b.ids,source_sink_pairs:b.ids.map(id=>({net_id:id,source:nets.get(id).source,sink:nets.get(id).sinks[0]})),route:b.d})
}
text(42,920,'Indexed strokes represent separate Nets. Use the port index in the map for exact endpoint correspondence.','footnote')
drawPath('M42 955 H80','data');text(90,960,'64b data · solid','legend')
drawPath('M300 955 H338','control');text(348,960,'backpressure / credit · dashed','legend')
drawPath('M645 955 H683','select');text(693,960,'select register · purple','legend')
drawPath('M1000 955 H1038','controlBundle');text(1048,960,'indexed control bundle · dotted','legend')

const defs='<defs><marker id="arrow" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L9 4 L0 8 Z" fill="#243c56"/></marker><marker id="gray" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L9 4 L0 8 Z" fill="#717e8b"/></marker><marker id="purple" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L9 4 L0 8 Z" fill="#80629a"/></marker></defs>'
const style='<style>text{font-family:Arial,sans-serif;fill:#20364e}.title{font-size:28px;font-weight:700}.subtitle{font-size:16px;fill:#52677c}.group{fill:#f8fafc;stroke:#8ea4b9;stroke-width:1.5;stroke-dasharray:7 6}.groupTitle{font-size:17px;font-weight:700;fill:#435d76}.ingress{fill:#e8f1f2;stroke:#263e56;stroke-width:2}.egress{fill:#e5eff4;stroke:#263e56;stroke-width:2}.crossbar{fill:#fff0d2;stroke:#263e56;stroke-width:2}.matrix{stroke:#c1ad7a;stroke-width:1.3}.dot{fill:#806b3d}.idx{font-size:12px;font-weight:700;fill:#806b3d}.allocator{fill:#eee8f5;stroke:#263e56;stroke-width:2}.boundary{fill:#deebf3;stroke:#536f89;stroke-width:1.5}.nodeTitle{font-size:16px;font-weight:700}.detail{font-size:12px;fill:#435d76}.bundle{font-size:11px;font-weight:700;fill:#435d76;paint-order:stroke;stroke:#fff;stroke-width:4px}.legend{font-size:13px;fill:#435d76}.footnote{font-size:13px;fill:#52677c}.data{fill:none;stroke:#243c56;stroke-width:2;marker-end:url(#arrow)}.control{fill:none;stroke:#717e8b;stroke-width:1.7;stroke-dasharray:7 5;marker-end:url(#gray)}.controlBundle{fill:none;stroke:#717e8b;stroke-width:1.5;stroke-dasharray:2 4;marker-end:url(#gray)}.select{fill:none;stroke:#80629a;stroke-width:2;stroke-dasharray:8 5;marker-end:url(#purple)}</style>'
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000" role="img" aria-labelledby="t d"><title id="t">NOC5 indexed-array architecture target</title><desc id="d">Five Ingress and Egress instances are summarized as arrays around a symbolic five by five Crossbar; each indexed bundle retains the five separate source Nets.</desc>${defs}${style}${body.join('')}</svg>`
const represented=[...bundleDefs.flatMap(b=>b.ids),'select',...controlDefs.flatMap(b=>b.ids)]
if(represented.length!==51||new Set(represented).size!==51||module.nets.some(n=>!represented.includes(n.id)))throw new Error('array target does not represent every source Net exactly once')
const svgPath=path.join(out,'noc5-array-target.svg'),pngPath=path.join(out,'noc5-array-target.png')
fs.writeFileSync(svgPath,svg)
const png=new Resvg(svg,{fitTo:{mode:'width',value:1600}}).render().asPng();fs.writeFileSync(pngPath,png)
const map={module:module.id,circuit_revision:circuit.revision,source:path.relative(root,sourcePath).replaceAll('\\','/'),source_sha256:crypto.createHash('sha256').update(sourceBytes).digest('hex'),image:path.basename(pngPath),image_sha256:crypto.createHash('sha256').update(png).digest('hex'),status:'unreviewed architecture-view candidate',source_net_count:module.nets.length,checked_endpoint_references:checked,individually_drawn_net_ids:['select'],bundles:[...bundles,...controlBundles],represented_net_ids:represented,omitted_net_ids:[],nets:module.nets.map(n=>({net_id:n.id,kind:n.kind,width_bits:n.physical_width_bits??n.width_bits,source:n.source,sinks:n.sinks}))}
fs.writeFileSync(path.join(out,'noc5-array-target.net-map.json'),JSON.stringify(map,null,2)+'\n')
console.log(JSON.stringify({image:pngPath,source_nets:nets.size,checked_endpoint_references:checked,bundles:map.bundles.length,represented:represented.length,omitted:0},null,2))
