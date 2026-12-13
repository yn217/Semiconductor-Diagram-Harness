import fs from 'node:fs'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const base='samples/astra/l2c-v2-r4'
const bytes=fs.readFileSync(`${base}/circuit.json`)
const circuit=JSON.parse(bytes)
const module=circuit.modules.find(m=>m.id==='L2C2')
const inst=new Map(module.instances.map(i=>[i.id,i]))
const netMap=new Map(module.nets.map(n=>[n.id,n]))
const sourceHash=crypto.createHash('sha256').update(bytes).digest('hex')
const C={ink:'#18324d',muted:'#536f8b',grid:'#a5b8c8',fill:'#218378',ack:'#8a7052',read:'#795f9b',write:'#b06c36',rsp:'#a13d69',bank:'#e1f0ed',arb:'#fff0d4',fifo:'#e7e4f1'}
const banks=Array.from({length:4},(_,i)=>({id:`b${i}`,box:{x:850,y:230+160*i,w:300,h:100},anchor:{left:[850,280+160*i],right:[1150,280+160*i]}}))
const sourcePorts=Array.from({length:4},(_,i)=>[420,450+20*i])
const sourceTracks=[550,620,700,650]
const sinkPorts=Array.from({length:4},(_,i)=>[1280,450+20*i])
const sinkTracks=[1210,1170,1160,1220]
const families=[
  {id:'bank_refill_data',title:'L2 Cache · Refill Data Detail',subtitle:'Fill DEMUX outputs to four exact Bank fill ports',dir:'source-to-bank',src:{id:'fdemux',label:'Fill DEMUX',detail:'select by bank ID',ports:Array.from({length:4},(_,i)=>`o${i}`),color:C.fill},width:520,netIds:Array.from({length:4},(_,i)=>`t_b${i}fill`),prefix:'fill',color:C.fill,input:{net:'t_memfill',port:'@.mem_fill',sink:'fdemux.in',label:'Memory fill',width:520}},
  {id:'bank_writeback_ack',title:'L2 Cache · Writeback Ack Detail',subtitle:'Ack DEMUX outputs to four exact Bank ack ports',dir:'source-to-bank',src:{id:'akdemux',label:'Ack DEMUX',detail:'select by bank ID',ports:Array.from({length:4},(_,i)=>`o${i}`),color:C.ack},width:8,netIds:Array.from({length:4},(_,i)=>`t_b${i}ack`),prefix:'ack',color:C.ack,input:{net:'t_memack',port:'@.mem_ack',sink:'akdemux.in',label:'Memory ack',width:8}},
  {id:'bank_read_requests',title:'L2 Cache · Memory Read Request Detail',subtitle:'Four Bank read queues into shared 4:1 read arbiter',dir:'bank-to-arb',srcPorts:Array.from({length:4},(_,i)=>`b${i}.mrq`),sink:{id:'mrd',label:'Memory read arb',detail:'4 → 1 RR · 48b',portIds:Array.from({length:4},(_,i)=>`i${i}`),color:C.arb},output:{net:'t_memrd',source:'mrd.o',port:'@.mem_rd',label:'Memory read',width:48},width:48,netIds:Array.from({length:4},(_,i)=>`t_b${i}mrq`),color:C.read},
  {id:'bank_writebacks',title:'L2 Cache · Writeback Request Detail',subtitle:'Four Bank writeback queues into shared 4:1 write arbiter',dir:'bank-to-arb',srcPorts:Array.from({length:4},(_,i)=>`b${i}.mwb`),sink:{id:'mwr',label:'Memory write arb',detail:'4 → 1 RR · 560b',portIds:Array.from({length:4},(_,i)=>`i${i}`),color:C.arb},output:{net:'t_memwr',source:'mwr.o',port:'@.mem_wr',label:'Memory write',width:560},width:560,netIds:Array.from({length:4},(_,i)=>`t_b${i}mwb`),color:C.write},
  {id:'bank_responses',title:'L2 Cache · Bank Response Detail',subtitle:'Four Bank response queues into shared response arbiter and requester queues',dir:'response',srcPorts:Array.from({length:4},(_,i)=>`b${i}.rsp`),sink:{id:'reply',label:'Response arb',detail:'RR · 4 banks to 2 requesters',portIds:Array.from({length:4},(_,i)=>`rsp${i}`),color:C.arb},outputs:[{net:'t_o0',source:'reply.out0',sink:'rs0.in',width:144,index:0},{net:'t_o1',source:'reply.out1',sink:'rs1.in',width:144,index:1}],ports:[{net:'t_rsp0',source:'rs0.out',sink:'@.rsp0',width:144,index:0},{net:'t_rsp1',source:'rs1.out',sink:'@.rsp1',width:144,index:1}],width:144,netIds:Array.from({length:4},(_,i)=>`t_b${i}rsp`),color:C.rsp},
]
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const sourcePort=(ref)=>{const [id,pid]=ref.split('.');return inst.get(id)?.ports.find(p=>p.id===pid)}
const targetPort=sourcePort
const pathsFor=(family)=>family.netIds.map((id,i)=>{
  const n=netMap.get(id);if(!n)throw new Error(`Missing source net ${id}`)
  const s=n.source, t=n.sinks[0]
  const expectedSource=family.dir==='source-to-bank'?`${family.src.id}.${family.src.ports[i]}`:`b${i}.${family.srcPorts[i].split('.')[1]}`
  const expectedSink=family.dir==='source-to-bank'?`b${i}.${family.prefix}`:`${family.sink.id}.${family.sink.portIds[i]}`
  if(`${s.instance_id}.${s.port_id}`!==expectedSource||n.sinks.length!==1||`${t.instance_id}.${t.port_id}`!==expectedSink)throw new Error(`Source endpoint mapping error for ${id}`)
  const width=n.physical_width_bits??n.width_bits
  if(width!==family.width)throw new Error(`Width mismatch ${id}: ${width}/${family.width}`)
  const sp=sourcePort(expectedSource),tp=targetPort(expectedSink)
  if(!sp||sp.direction!=='out'||sp.kind!=='data'||sp.width_bits!==family.width)throw new Error(`Invalid source port for ${id}`)
  if(!tp||tp.direction!=='in'||tp.kind!=='data'||tp.width_bits!==family.width)throw new Error(`Invalid sink port for ${id}`)
  let points
  if(family.dir==='source-to-bank'){const sx=family.input?490:420,sy=sourcePorts[i][1];points=[[sx,sy],[sourceTracks[i],sy],[sourceTracks[i],banks[i].anchor.left[1]],banks[i].anchor.left]}
  else points=[banks[i].anchor.right,[sinkTracks[i],banks[i].anchor.right[1]],[sinkTracks[i],sinkPorts[i][1]],sinkPorts[i]]
  return {net:id,index:i,width_bits:width,source:expectedSource,sink:expectedSink,points}
})
const cross=(a,b,c,d)=>{const ah=a[1]===b[1],ch=c[1]===d[1];if(ah===ch)return false;const h=ah?[a,b]:[c,d],v=ah?[c,d]:[a,b],x=v[0][0],y=h[0][1];return x>Math.min(h[0][0],h[1][0])&&x<Math.max(h[0][0],h[1][0])&&y>Math.min(v[0][1],v[1][1])&&y<Math.max(v[0][1],v[1][1])}
function render(f){
  const routes=pathsFor(f),els=[],drawnNets=routes.map(r=>({...r}))
  const txt=(x,y,s,size=14,color=C.ink,weight=500,anchor='middle')=>els.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(s)}</text>`)
  const marker=`<marker id="arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0 0 L9 4.5 L0 9 Z" fill="${f.color}"/></marker>`
  els.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1900" height="1040" viewBox="0 0 1900 1040"><defs>${marker}</defs><rect width="1900" height="1040" fill="white"/><rect width="1900" height="105" fill="#edf3f9"/><text x="40" y="45" font-family="Arial,sans-serif" font-size="27" font-weight="700" fill="${C.ink}">${esc(f.title)}</text><text x="40" y="77" font-family="Arial,sans-serif" font-size="15" fill="${C.muted}">${esc(f.subtitle)} · source ${esc(circuit.revision)}</text><path d="M1350 52 H1410" stroke="${f.color}" stroke-width="4" marker-end="url(#arrow)"/><text x="1424" y="57" font-family="Arial,sans-serif" font-size="14" fill="${C.ink}">4 independent Nets · ${f.width} bits each · index 0–3</text>`)
  const panel=(x,y,w,h,name,color=C.grid)=>els.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#f7f9fb" stroke="${color}" stroke-width="2" stroke-dasharray="8 6"/><text x="${x+22}" y="${y+28}" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="${C.muted}">${esc(name.toUpperCase())}</text>`)
  panel(80,190,505,700,f.dir==='source-to-bank'?'DEMULTIPLEXER / SOURCE':'',C.grid)
  panel(630,190,f.dir==='bank-to-arb'||f.dir==='response'?625:690,700,'ORDERED BANK ARRAY · SAME GEOMETRY','#6fa69d')
  if(f.dir!=='source-to-bank')panel(1275,190,545,700,'SHARED ARBITRATION / DESTINATION')
  for(let i=0;i<4;i++){
    const b=banks[i],port=f.dir==='source-to-bank'?f.prefix:f.srcPorts[i].split('.')[1],side=f.dir==='source-to-bank'?'left':'right'
    els.push(`<g data-instance-id="b${i}"><rect x="${b.box.x}" y="${b.box.y}" width="${b.box.w}" height="${b.box.h}" rx="7" fill="${C.bank}" stroke="${C.ink}" stroke-width="2"/><text x="1000" y="${b.box.y+40}" text-anchor="middle" font-family="Arial,sans-serif" font-size="19" font-weight="700" fill="${C.ink}">Bank ${i}</text><text x="1000" y="${b.box.y+68}" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="${C.muted}">32 KiB · 8 MSHR</text><circle cx="${b.anchor[side][0]}" cy="${b.anchor[side][1]}" r="5" fill="${f.color}"/><text x="${side==='left'?860:1140}" y="${b.anchor[side][1]+5}" text-anchor="${side==='left'?'start':'end'}" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${f.color}">${esc(port)}</text></g>`)
  }
  const drawBox=(id,x,y,w,h,label,detail,fill,kind='rect')=>{
    if(!inst.has(id))throw new Error(`Unknown instance ${id}`)
    const shape=kind==='demux'?`<path d="M${x} ${y} H${x+w-14} L${x+w} ${y+h/2} L${x+w-14} ${y+h} H${x} Z" fill="${fill}" stroke="${C.ink}" stroke-width="2"/>`:`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${fill}" stroke="${C.ink}" stroke-width="2"/>`
    const labelX=id==='reply'?x+w*0.72:x+w/2
    els.push(`<g data-instance-id="${esc(id)}">${shape}<text x="${labelX}" y="${y+h/2-4}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${id==='reply'?15:17}" font-weight="700" fill="${C.ink}">${esc(label)}</text><text x="${labelX}" y="${y+h/2+20}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${id==='reply'?10:12}" fill="${C.muted}">${esc(detail)}</text></g>`)
  }
  const boundary=(x,y,w,h,label,detail)=>{els.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="white" stroke="${C.ink}" stroke-width="2"/><text x="${x+w/2}" y="${y+23}" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${C.ink}">${esc(label)}</text><text x="${x+w/2}" y="${y+43}" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="${C.muted}">${esc(detail)}</text>`)}
  if(f.dir==='source-to-bank'){
    const s=f.src
    if(f.input){boundary(100,451,100,58,f.input.label,`${f.input.width} bits`);drawBox(s.id,280,430,210,100,s.label,s.detail,C.arb,'demux')
      for(let i=0;i<4;i++)txt(470,454+20*i,s.ports[i],10,f.color,700,'end')
      const n=netMap.get(f.input.net),sp=sourcePort(`${s.id}.in`),mp=module.ports.find(p=>p.id===f.input.port.split('.')[1])
      if(!n||`${n.source.instance_id??'@'}.${n.source.port_id}`!==f.input.port||(n.physical_width_bits??n.width_bits)!==f.input.width||!mp||mp.direction!=='in'||mp.kind!=='data'||mp.width_bits!==f.input.width||!sp||sp.direction!=='in'||sp.kind!=='data'||sp.width_bits!==f.input.width||n.sinks.length!==1||n.sinks[0]?.instance_id!==s.id||n.sinks[0]?.port_id!=='in')throw new Error(`Invalid external input ${f.input.net}`)
      drawnNets.push({net:f.input.net,width_bits:f.input.width,source:f.input.port,sink:`${s.id}.in`,points:[[200,480],[280,480]]})
      els.push(`<path data-net-id="${f.input.net}" d="M200 480 H280" fill="none" stroke="${f.color}" stroke-width="3" marker-end="url(#arrow)"/>`)
    }else{
      drawBox(s.id,200,430,220,100,s.label,s.detail,C.arb)
      for(let i=0;i<4;i++)txt(408,454+20*i,s.ports[i],10,f.color,700,'end')
    }
    for(let i=0;i<4;i++){
      const y=450+20*i
      const d=`M${routes[i].points[0][0]} ${routes[i].points[0][1]} H${sourceTracks[i]} V${banks[i].anchor.left[1]} H${banks[i].anchor.left[0]}`
      els.push(`<path data-net-id="${routes[i].net}" data-index="${i}" data-source="${routes[i].source}" data-sink="${routes[i].sink}" d="${d}" fill="none" stroke="${f.color}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrow)"/><text x="${sourceTracks[i]+8}" y="${banks[i].anchor.left[1]-8}" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${f.color}">[${i}]</text>`)
    }
  } else {
    const a=f.sink
    drawBox(a.id,1280,430,230,100,a.label,a.detail,C.arb)
    for(let i=0;i<4;i++)txt(1294,455+20*i,a.portIds[i],11,f.color,700,'start')
    if(f.dir==='bank-to-arb'){
      for(let i=0;i<4;i++){
        const d=`M1150 ${banks[i].anchor.right[1]} H${sinkTracks[i]} V${sinkPorts[i][1]} H1280`
        els.push(`<path data-net-id="${routes[i].net}" data-index="${i}" data-source="${routes[i].source}" data-sink="${routes[i].sink}" d="${d}" fill="none" stroke="${f.color}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrow)"/>`)
      }
      boundary(1580,451,200,58,f.output.label,`${f.output.width} bits`)
      const [sId,sPort]=f.output.source.split('.'),[tId,tPort]=f.output.port.split('.')
      const n=netMap.get(f.output.net),sp=sourcePort(f.output.source),tp=module.ports.find(p=>p.id===tPort)
      if(!n||`${n.source.instance_id}.${n.source.port_id}`!==f.output.source||n.sinks.length!==1||`${n.sinks[0].instance_id??'@'}.${n.sinks[0].port_id}`!==f.output.port||(n.physical_width_bits??n.width_bits)!==f.output.width||!sp||sp.direction!=='out'||sp.kind!=='data'||sp.width_bits!==f.output.width||!tp||tp.direction!=='out'||tp.kind!=='data'||tp.width_bits!==f.output.width)throw new Error(`Invalid memory output ${f.output.net}`)
      drawnNets.push({net:f.output.net,width_bits:f.output.width,source:f.output.source,sink:f.output.port,points:[[1510,480],[1580,480]]})
      els.push(`<path data-net-id="${f.output.net}" d="M1510 480 H1580" fill="none" stroke="${f.color}" stroke-width="3" marker-end="url(#arrow)"/>`)
    }else{
      // Four Bank response Nets enter reply; two distinct reply Nets fan out to queues and two queue outputs reach their own external ports.
      for(let i=0;i<4;i++){
        const d=`M1150 ${banks[i].anchor.right[1]} H${sinkTracks[i]} V${sinkPorts[i][1]} H1280`
        els.push(`<path data-net-id="${routes[i].net}" data-index="${i}" data-source="${routes[i].source}" data-sink="${routes[i].sink}" d="${d}" fill="none" stroke="${f.color}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrow)"/>`)
      }
      drawBox('rs0',1580,330,180,70,'Rsp FIFO 0','4 × 144b',C.fifo)
      drawBox('rs1',1580,650,180,70,'Rsp FIFO 1','4 × 144b',C.fifo)
      boundary(1770,336,120,58,'Rsp 0','144 bits');boundary(1770,656,120,58,'Rsp 1','144 bits')
      const extra=[
        {net:'t_o0',s:[1510,460],d:[1580,365],sref:'reply.out0',tref:'rs0.in',width:144,track:1540},
        {net:'t_o1',s:[1510,500],d:[1580,685],sref:'reply.out1',tref:'rs1.in',width:144,track:1555},
        {net:'t_rsp0',s:[1760,365],d:[1770,365],sref:'rs0.out',tref:'@.rsp0',width:144},
        {net:'t_rsp1',s:[1760,685],d:[1770,685],sref:'rs1.out',tref:'@.rsp1',width:144},
      ]
      for(const q of extra){
        const n=netMap.get(q.net),[sid,spid]=q.sref.split('.'),[tid,tpId]=q.tref.split('.')
        if(!n||`${n.source.instance_id??'@'}.${n.source.port_id}`!==q.sref||n.sinks[0]?.port_id!==tpId||(n.physical_width_bits??n.width_bits)!==q.width)throw new Error(`Invalid response egress Net ${q.net}`)
        const sPort=sid==='@'?module.ports.find(p=>p.id===spid):sourcePort(q.sref)
        const tPort=tid==='@'?module.ports.find(p=>p.id===tpId):sourcePort(q.tref)
        const sourceRef=`${n.source.instance_id??'@'}.${n.source.port_id}`,sinkRef=`${n.sinks[0].instance_id??'@'}.${n.sinks[0].port_id}`
        const expectedSourceDirection=sid==='@'?'in':'out',expectedSinkDirection=tid==='@'?'out':'in'
        if(sourceRef!==q.sref||sinkRef!==q.tref||!sPort||!tPort||sPort.direction!==expectedSourceDirection||tPort.direction!==expectedSinkDirection||sPort.kind!=='data'||tPort.kind!=='data'||sPort.width_bits!==q.width||tPort.width_bits!==q.width)throw new Error(`Invalid port endpoint/direction/width ${q.net}`)
        let d
        if(q.track)d=`M${q.s[0]} ${q.s[1]} H${q.track} V${q.d[1]} H${q.d[0]}`
        else d=`M${q.s[0]} ${q.s[1]} H${q.d[0]}`
        const points=q.track?[q.s,[q.track,q.s[1]],[q.track,q.d[1]],q.d]:[q.s,q.d]
        drawnNets.push({net:q.net,width_bits:q.width,source:q.sref,sink:q.tref,points})
        els.push(`<path data-net-id="${q.net}" d="${d}" fill="none" stroke="${f.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrow)"/>`)
      }
    }
  }
  // Route plan crossings and resource-box collisions are checked from the same geometry serialized in SVG.
  const segments=[]
  const allRoutes=drawnNets.map(r=>({id:r.net,points:r.points}))
  for(const r of allRoutes)for(let i=1;i<r.points.length;i++)segments.push({id:r.id,a:r.points[i-1],b:r.points[i]})
  const crossings=[]
  for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++)if(segments[i].id!==segments[j].id&&cross(segments[i].a,segments[i].b,segments[j].a,segments[j].b))crossings.push([segments[i].id,segments[j].id])
  if(crossings.length)throw new Error(`${f.id} routes cross: ${JSON.stringify(crossings)}`)
  const blocks=f.dir==='source-to-bank'?[{x:f.input?280:200,y:430,w:f.input?210:220,h:100},...banks.map(b=>b.box)]:[...banks.map(b=>b.box),{x:1280,y:430,w:230,h:100},...(f.dir==='response'?[{x:1580,y:330,w:180,h:70},{x:1580,y:650,w:180,h:70},{x:1770,y:336,w:120,h:58},{x:1770,y:656,w:120,h:58}]:[{x:1580,y:451,w:200,h:58}])]
  const overlaps=[]
  for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++){const a=blocks[i],b=blocks[j];if(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y)overlaps.push([i,j])}
  if(overlaps.length)throw new Error(`${f.id} symbol overlaps: ${JSON.stringify(overlaps)}`)
  const footer=`${routes.length} indexed Nets exact; widths and endpoints checked against Circuit IR. Controller/status Nets are retained in source IR but hidden in this focused data view.`
  els.push(`<rect x="80" y="930" width="1740" height="62" rx="8" fill="#f7f9fb" stroke="${C.grid}"/><text x="105" y="957" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${C.ink}">FOCUSED DETAIL</text><text x="260" y="957" font-family="Arial,sans-serif" font-size="13" fill="${C.ink}">${esc(footer)}</text><text x="105" y="980" font-family="Arial,sans-serif" font-size="12" fill="${C.muted}">This page expands one indexed interface family; use the architecture overview for surrounding subsystem context.</text></svg>`)
  const xml=els.join('\n'),out=`${base}/artifacts/${f.id}-detail-r1`
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(`${out}/diagram.svg`,xml)
  const png=new Resvg(xml).render().asPng();fs.writeFileSync(`${out}/diagram.png`,png)
  const imageHash=crypto.createHash('sha256').update(png).digest('hex')
  const reviewPath=`${out}/review.json`,review=fs.existsSync(reviewPath)?JSON.parse(fs.readFileSync(reviewPath,'utf8')):null
  const reviewText=review?.image_sha256===imageHash?`Independent blind image review: ${review.result}. See review.json.`:'Independent blind image review is pending.'
  const maps=drawnNets.map(r=>({net_id:r.net,index:r.index??null,width_bits:r.width_bits,source:r.source,sink:r.sink,source_anchor:r.points[0],sink_anchor:r.points.at(-1),route_points:r.points}))
  const validation={status:'PASS_ENDPOINTS_PORT_CONTRACTS_WIDTHS_NO_ROUTE_CROSSINGS_AND_NO_SYMBOL_OVERLAPS',source_revision:circuit.revision,source_sha256:sourceHash,image_sha256:imageHash,indexed_net_count:routes.length,displayed_net_count:maps.length,width_bits:f.width,net_mappings:maps,route_crossings:crossings,symbol_overlaps:overlaps,review:review?.image_sha256===imageHash?review.result:'PENDING'}
  fs.writeFileSync(`${out}/net-map.json`,JSON.stringify({source_revision:circuit.revision,source_sha256:sourceHash,view_id:f.id,nets:maps},null,2)+'\n')
  fs.writeFileSync(`${out}/validation.json`,JSON.stringify(validation,null,2)+'\n')
  fs.writeFileSync(`${out}/README.md`,`# ${f.title}\n\nFocused indexed detail from L2C r4. Source SHA-256: ${sourceHash}. Reproduce with node samples/astra/l2c-v2-r4/render-other-bank-interface-details.mjs.\n\nThe visible primary family has ${routes.length} exact, independent Net endpoints, ${f.width}-bit width, index order and source/sink port geometry checked against the Circuit IR. See validation.json and net-map.json. Other signals and controller relations remain outside this focused view. ${reviewText}\n`)
  return {id:f.id,out,nets:routes.length,crossings:crossings.length,overlaps:overlaps.length}
}

const results=families.map(render)
console.log(JSON.stringify({source_revision:circuit.revision,source_sha256:sourceHash,views:results},null,2))
