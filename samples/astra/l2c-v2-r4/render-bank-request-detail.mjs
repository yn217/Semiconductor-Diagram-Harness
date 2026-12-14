import fs from 'node:fs'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const base='samples/astra/l2c-v2-r4'
const circuitBytes=fs.readFileSync(`${base}/circuit.json`)
const circuit=JSON.parse(circuitBytes)
const module=circuit.modules.find(m=>m.id==='L2C2')
const instances=new Map(module.instances.map(i=>[i.id,i]))
const nets=new Map(module.nets.map(n=>[n.id,n]))
const sourceHash=crypto.createHash('sha256').update(circuitBytes).digest('hex')
const colors={ink:'#18324d',muted:'#536f8b',grid:'#a5b8c8',request:'#356da2',bank:'#e1f0ed',arb:'#fff0d4'}
const expected=Array.from({length:4},(_,i)=>({id:`t_b${i}req`,index:i,source:{instance_id:'issue',port_id:`req${i}`},sink:{instance_id:`b${i}`,port_id:'req'},points:[[420,450+20*i],[ [550,620,700,650][i],450+20*i],[ [550,620,700,650][i],280+160*i],[850,280+160*i]]}))
const rects=[{id:'issue',x:200,y:430,w:220,h:100},...Array.from({length:4},(_,i)=>({id:`b${i}`,x:850,y:230+160*i,w:300,h:100}))]
const svg=[]
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const txt=(x,y,s,size=15,color=colors.ink,weight=500,anchor='middle')=>svg.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(s)}</text>`)
svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1040" viewBox="0 0 1600 1040"><defs><marker id="arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0 0 L9 4.5 L0 9 Z" fill="${colors.request}"/></marker></defs><rect width="1600" height="1040" fill="white"/><rect width="1600" height="105" fill="#edf3f9"/><text x="40" y="45" font-family="Arial,sans-serif" font-size="27" font-weight="700" fill="${colors.ink}">L2 Cache · Bank Request Detail</text><text x="40" y="77" font-family="Arial,sans-serif" font-size="15" fill="${colors.muted}">One data interface expanded to four exact instance endpoints · source revision ${esc(circuit.revision)}</text><path d="M1120 52 H1180" stroke="${colors.request}" stroke-width="4" marker-end="url(#arrow)"/><text x="1194" y="57" font-family="Arial,sans-serif" font-size="14" fill="${colors.ink}">4 independent Nets · 200 bits each · index 0–3</text>`)
svg.push(`<rect x="85" y="190" width="480" height="700" rx="12" fill="#f7f9fb" stroke="${colors.grid}" stroke-width="2" stroke-dasharray="8 6"/><rect x="630" y="190" width="690" height="700" rx="12" fill="#f5f9f8" stroke="#6fa69d" stroke-width="2" stroke-dasharray="8 6"/>`)
txt(110,220,'BANK DISPATCH',15,colors.muted,700,'start')
txt(660,220,'ORDERED BANK ARRAY',15,colors.muted,700,'start')
svg.push(`<g data-instance-id="issue"><rect x="200" y="430" width="220" height="100" rx="6" fill="${colors.arb}" stroke="${colors.ink}" stroke-width="2"/><text x="310" y="472" text-anchor="middle" font-family="Arial,sans-serif" font-size="18" font-weight="700" fill="${colors.ink}">Bank dispatch</text><text x="310" y="500" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="${colors.muted}">2 requesters · RR arbitration</text></g>`)
const bankRows=[]
for(let i=0;i<4;i++){
  const y=230+160*i, cy=y+50
  bankRows.push({id:`b${i}`,x:850,y,w:300,h:100,port:{x:850,y:cy}})
  svg.push(`<g data-instance-id="b${i}"><rect x="850" y="${y}" width="300" height="100" rx="7" fill="${colors.bank}" stroke="${colors.ink}" stroke-width="2"/><text x="1000" y="${y+40}" text-anchor="middle" font-family="Arial,sans-serif" font-size="19" font-weight="700" fill="${colors.ink}">Bank ${i}</text><text x="1000" y="${y+68}" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="${colors.muted}">32 KiB · 8 MSHR</text><circle cx="850" cy="${cy}" r="5" fill="${colors.request}"/><text x="838" y="${cy+5}" text-anchor="end" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="${colors.request}">req</text></g>`)
}
for(const n of expected){
  const net=nets.get(n.id)
  if(!net)throw new Error(`Missing source Net ${n.id}`)
  const source=net.source, sink=net.sinks[0]
  if(source.instance_id!==n.source.instance_id||source.port_id!==n.source.port_id||net.sinks.length!==1||sink.instance_id!==n.sink.instance_id||sink.port_id!==n.sink.port_id)throw new Error(`Endpoint mismatch ${n.id}`)
  if((net.physical_width_bits??net.width_bits)!==200)throw new Error(`Width mismatch ${n.id}`)
  const sourcePort=instances.get(n.source.instance_id)?.ports.find(p=>p.id===n.source.port_id)
  const sinkPort=instances.get(n.sink.instance_id)?.ports.find(p=>p.id===n.sink.port_id)
  if(!sourcePort||sourcePort.direction!=='out'||sourcePort.kind!=='data'||sourcePort.width_bits!==200)throw new Error(`Source port contract mismatch ${n.id}`)
  if(!sinkPort||sinkPort.direction!=='in'||sinkPort.kind!=='data'||sinkPort.width_bits!==200)throw new Error(`Sink port contract mismatch ${n.id}`)
  const d=n.points.map(([x,y],i)=>`${i?'L':'M'}${x} ${y}`).join(' ')
  svg.push(`<path data-net-id="${n.id}" data-index="${n.index}" data-width-bits="200" data-source="issue.req${n.index}" data-sink="b${n.index}.req" d="${d}" fill="none" stroke="${colors.request}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrow)"/>`)
  txt(n.points[2][0]+10,n.points[2][1]-8,`[${n.index}]`,12,colors.request,700,'start')
}
svg.push(`<rect x="85" y="930" width="1430" height="65" rx="8" fill="#f7f9fb" stroke="${colors.grid}"/><text x="110" y="958" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${colors.ink}">Detail view</text><text x="220" y="958" font-family="Arial,sans-serif" font-size="13" fill="${colors.ink}">Each route terminates at issue.req[i] and Bank[i].req. Other request-head fanout to the bank selectors is shown in the architecture overview.</text><text x="110" y="982" font-family="Arial,sans-serif" font-size="12" fill="${colors.muted}">Net IDs and endpoint coordinates are retained in net-map.json; controller/status nets are outside this focused data-interface view.</text></svg>`)

// Verify each route's declared endpoint coordinates and reject inter-Net orthogonal intersections.
const intersects=(a,b,c,d)=>{
  const ah=a[1]===b[1], ch=c[1]===d[1]
  if(ah===ch)return false
  const h1=ah?[a,b]:[c,d],v1=ah?[c,d]:[a,b]
  const x=v1[0][0],y=h1[0][1]
  return x>Math.min(h1[0][0],h1[1][0])&&x<Math.max(h1[0][0],h1[1][0])&&y>Math.min(v1[0][1],v1[1][1])&&y<Math.max(v1[0][1],v1[1][1])
}
const crossings=[]
for(let i=0;i<expected.length;i++)for(let j=i+1;j<expected.length;j++)for(let a=1;a<expected[i].points.length;a++)for(let b=1;b<expected[j].points.length;b++)if(intersects(expected[i].points[a-1],expected[i].points[a],expected[j].points[b-1],expected[j].points[b]))crossings.push([expected[i].id,expected[j].id])
if(crossings.length)throw new Error(`Net intersections: ${JSON.stringify(crossings)}`)
for(const n of expected){const r=bankRows[n.index];const p0=n.points[0],pn=n.points.at(-1);if(p0[0]!==420||p0[1]!==450+20*n.index||pn[0]!==r.port.x||pn[1]!==r.port.y)throw new Error(`Route geometry does not land on assigned source/sink for ${n.id}`)}
const boxOverlaps=[]
for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const a=rects[i],b=rects[j];if(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y)boxOverlaps.push([a.id,b.id])}
if(boxOverlaps.length)throw new Error(`Resource box overlaps: ${JSON.stringify(boxOverlaps)}`)
const out=`${base}/artifacts/bank-request-detail-r1`
fs.mkdirSync(out,{recursive:true})
const xml=svg.join('\n')
fs.writeFileSync(`${out}/diagram.svg`,xml)
const png=new Resvg(xml).render().asPng()
fs.writeFileSync(`${out}/diagram.png`,png)
const imageHash=crypto.createHash('sha256').update(png).digest('hex')
const reviewPath=`${out}/review.json`
const review=fs.existsSync(reviewPath)?JSON.parse(fs.readFileSync(reviewPath,'utf8')):null
const reviewText=review?.image_sha256===imageHash?`Independent blind image review: ${review.result}. ${review.findings[0]} See review.json.`:'Independent blind image review: pending.'
const netMap=expected.map(n=>({net_id:n.id,index:n.index,width_bits:200,source:`${n.source.instance_id}.${n.source.port_id}`,sink:`${n.sink.instance_id}.${n.sink.port_id}`,source_anchor:n.points[0],sink_anchor:n.points.at(-1),route_points:n.points}))
fs.writeFileSync(`${out}/net-map.json`,JSON.stringify({source:{revision:circuit.revision,sha256:sourceHash,module_id:module.id},view:'bank-request-detail',nets:netMap},null,2)+'\n')
fs.writeFileSync(`${out}/validation.json`,JSON.stringify({status:'PASS_ENDPOINTS_PORT_CONTRACTS_WIDTHS_AND_ROUTE_CROSSINGS',source_revision:circuit.revision,source_sha256:sourceHash,image_sha256:imageHash,net_count:expected.length,all_endpoints_match:true,source_sink_port_contracts:'out/in, data, 200 bits',width_bits:200,orthogonal_intersections:crossings,resource_box_overlaps:boxOverlaps},null,2)+'\n')
fs.writeFileSync(`${out}/README.md`, `# Bank Request detail view R1\n\nFocused expansion of the bank_requests family from accepted L2C r4, source SHA-256 ${sourceHash}. Reproduce with node samples/astra/l2c-v2-r4/render-bank-request-detail.mjs.\n\nFour independent 200-bit Nets are drawn endpoint-to-endpoint from issue.req[i] to b[i].req with visible bank index. The diagram deliberately omits other interface families; see the architecture overview. validation.json checks Net identity, endpoint names, width, route anchors and orthogonal route crossings.\n\n${reviewText}\n`)
console.log(JSON.stringify({output:out,nets:expected.map(n=>n.id),crossings:crossings.length,sourceHash},null,2))
