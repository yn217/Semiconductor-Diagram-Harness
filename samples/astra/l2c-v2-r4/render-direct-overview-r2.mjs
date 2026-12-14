import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const base = 'samples/astra/l2c-v2-r4'
const circuitBytes = fs.readFileSync(`${base}/circuit.json`)
const planBytes = fs.readFileSync(`${base}/overview-plan.json`)
const circuit = JSON.parse(circuitBytes)
const plan = JSON.parse(planBytes)
const module = circuit.modules.find((x) => x.id === plan.source.module_id)
const byId = new Map(module.instances.map((x) => [x.id, x]))
const netById = new Map(module.nets.map((x) => [x.id, x]))
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex')
const ink = '#18324d', muted = '#536f8b', line = '#8ca4ba'
const familyColor = { request_ingress: '#356da2', request_heads: '#356da2', bank_requests: '#356da2', bank_responses: '#a13d69', response_egress: '#a13d69', bank_read_requests: '#795f9b', bank_writebacks: '#b06c36', bank_refill_data: '#218378', bank_writeback_ack: '#8a7052' }
const e = []
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const text = (x,y,s,size=15,color=ink,weight=500,anchor='middle') => e.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(s)}</text>`)
const box = (id,x,y,w,h,label,detail='',fill='#fff0d4',shape='rect') => {
  if (!byId.has(id)) throw new Error(`Unknown source instance ${id}`)
  const shapeSvg = shape === 'demux' ? `<path d="M${x} ${y} H${x+w-14} L${x+w} ${y+h/2} L${x+w-14} ${y+h} H${x} Z" fill="${fill}" stroke="${ink}" stroke-width="2"/>` : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${fill}" stroke="${ink}" stroke-width="2"/>`
  const rail = shape === 'fifo' ? `<path d="M${x+8} ${y+6} V${y+h-6} M${x+14} ${y+6} V${y+h-6}" stroke="${ink}" stroke-width="1.5"/>` : ''
  e.push(`<g data-instance-id="${esc(id)}" data-source-type="${esc(byId.get(id).type)}">${shapeSvg}${rail}<text x="${x+w/2}" y="${y+h/2-(detail?3:-5)}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${Math.min(17,Math.max(11,(w-20)/(label.length*.57)))}" font-weight="700" fill="${ink}">${esc(label)}</text>${detail?`<text x="${x+w/2}" y="${y+h/2+18}" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="${muted}">${esc(detail)}</text>`:''}</g>`)
}
const panel = (x,y,w,h,label) => e.push(`<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#f7f9fb" stroke="${line}" stroke-width="2" stroke-dasharray="8 6"/><rect x="${x+18}" y="${y-12}" width="${label.length*9+24}" height="25" rx="4" fill="white"/><text x="${x+28}" y="${y+7}" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="${muted}">${esc(label.toUpperCase())}</text></g>`)
const arrow = (d,color=ink,width=3) => e.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#a${color.slice(1)})"/>`)
const boundary = (x,y,w,h,label,detail) => { e.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="white" stroke="${ink}" stroke-width="2"/>`); text(x+w/2,y+23,label,14,ink,700); text(x+w/2,y+43,detail,12,muted) }
const bundle = (id,d,x,y,label) => {
  const f = plan.interfaces.find((x) => x.id === id)
  if (!f) throw new Error(`Missing family ${id}`)
  const ids = f.members.map((m) => m.net_id)
  e.push(`<g data-interface-family="${id}" data-family-label="${esc(label)}" data-net-ids="${ids.join(' ')}" data-electrical-join="false"><path d="${d}" fill="none" stroke="${familyColor[id]}" stroke-width="4" stroke-linecap="round" marker-end="url(#a${familyColor[id].slice(1)})"/></g>`)
}

e.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1120" viewBox="0 0 1800 1120"><defs>${Object.values(familyColor).concat([ink]).map(c=>`<marker id="a${c.slice(1)}" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0 0 L9 4.5 L0 9 Z" fill="${c}"/></marker>`).join('')}</defs><rect width="1800" height="1120" fill="white"/><rect width="1800" height="185" fill="#edf3f9"/><text x="38" y="42" font-family="Arial,sans-serif" font-size="27" font-weight="700" fill="${ink}">L2 Cache Controller · r4</text><text x="38" y="72" font-family="Arial,sans-serif" font-size="15" fill="${muted}">Architecture overview · two requesters · four indexed banks · grouped interfaces</text><text x="1760" y="43" text-anchor="end" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="${muted}">METHOD B · DIRECT SVG R2</text><text x="1760" y="70" text-anchor="end" font-family="Arial,sans-serif" font-size="12" fill="${muted}">overview abstraction · per-Net routes in detail view</text><path d="M55 125 H110" stroke="${familyColor.request_ingress}" stroke-width="4"/><text x="120" y="130" font-family="Arial,sans-serif" font-size="13" fill="${ink}">Request · 200b</text><path d="M335 125 H390" stroke="${familyColor.bank_refill_data}" stroke-width="4"/><text x="400" y="130" font-family="Arial,sans-serif" font-size="13" fill="${ink}">Refill · 520b</text><path d="M625 125 H680" stroke="${familyColor.bank_read_requests}" stroke-width="4"/><text x="690" y="130" font-family="Arial,sans-serif" font-size="13" fill="${ink}">Memory read · 48b</text><path d="M920 125 H975" stroke="${familyColor.bank_writebacks}" stroke-width="4"/><text x="985" y="130" font-family="Arial,sans-serif" font-size="13" fill="${ink}">Writeback · 560b</text><path d="M1225 125 H1280" stroke="${familyColor.bank_writeback_ack}" stroke-width="4"/><text x="1290" y="130" font-family="Arial,sans-serif" font-size="13" fill="${ink}">Ack · 8b</text><path d="M1480 125 H1535" stroke="${familyColor.bank_responses}" stroke-width="4"/><text x="1545" y="130" font-family="Arial,sans-serif" font-size="13" fill="${ink}">Response · 144b</text>`)

// Compact functional regions; coordinates and symbols are authored directly, not by the production layout Engine.
panel(35,270,475,500,'ADMISSION')
panel(555,205,675,625,'FOUR-BANK ARRAY · ORDERED 0→3')
panel(1290,220,475,560,'MEMORY INTERFACE')
panel(460,865,1305,220,'RESPONSE EGRESS')

// Two requester lanes. Request heads branch to the shared dispatcher and each bank selector.
boundary(48,360,112,58,'Req 0','200-bit payload')
boundary(48,615,112,58,'Req 1','200-bit payload')
box('rq0',190,355,145,66,'Req FIFO 0','4 entries · 200b','#e7e4f1','fifo')
box('rdy0',48,435,112,48,'Ready 0','NOT full','#f3f6f8')
box('bs0',190,495,145,58,'Bank select 0','PA[7:6]','#fff0d4')
box('rq1',190,610,145,66,'Req FIFO 1','4 entries · 200b','#e7e4f1','fifo')
box('rdy1',48,690,112,48,'Ready 1','NOT full','#f3f6f8')
box('bs1',190,690,145,58,'Bank select 1','PA[7:6]','#fff0d4')
box('issue',355,475,135,76,'Bank dispatch','2 × 4 RR','#fff0d4')
box('rp_issue',355,565,135,42,'RR pointer','4-bit state','#f1f4f6')
arrow('M335 388 H360 V493 H355',familyColor.request_heads)
arrow('M335 643 H350 V535 H355',familyColor.request_heads)
arrow('M335 388 H345 V524 H335',familyColor.request_heads,2)
arrow('M335 643 H345 V719 H335',familyColor.request_heads,2)
e.push(`<path d="M335 524 H345 V455 H420 V475 M335 719 H340 V560 H510 V530 H490" fill="none" stroke="${muted}" stroke-width="1.8" stroke-dasharray="5 4" marker-end="url(#a${ink.slice(1)})"/>`)
bundle('bank_requests','M490 512 H555',522,810,'4 independent Bank Requests · 200 bits each · index 0–3')

// Four individually named resources are displayed as an ordered repeated array. The bundle glyphs attach to the array interface, not to fictitious per-pin paths.
e.push(`<g data-array-id="bank_array" data-instance-ids="b0 b1 b2 b3" data-electrical-join="false"><rect x="595" y="286" width="595" height="490" rx="10" fill="#f0f7f5" stroke="#4f948a" stroke-width="2" stroke-dasharray="8 6"/>`)
for(let i=0;i<4;i++) box(`b${i}`,665,320+i*108,450,78,`Bank ${i}`,'32 KiB · 8 MSHR','#deefec')
e.push('</g>')
text(620,302,'ARRAY MEMBERS ARE DISTINCT INSTANCES; INDEX MAP IS IN net-map.json',11,muted,700,'start')

// Fill/ack demultiplexing and the two independent outgoing memory request paths.
boundary(1315,270,130,54,'Mem fill','520 bits')
box('fdemux',1485,263,220,68,'Fill DEMUX','select by bank ID','#fff0d4','demux')
arrow('M1445 297 H1485',familyColor.bank_refill_data)
bundle('bank_refill_data','M1485 331 H1260 V240 H930 V286',1100,224,'4 indexed refill outputs · 520 bits each')
boundary(1315,365,130,54,'Mem ack','8 bits')
box('akdemux',1485,358,220,68,'Ack DEMUX','select by bank ID','#fff0d4','demux')
arrow('M1445 392 H1485',familyColor.bank_writeback_ack)
bundle('bank_writeback_ack','M1485 426 H1260 V810 H930 V776',1100,817,'4 indexed ack outputs · 8 bits each')
box('mrd',1330,505,185,76,'Mem read arb','4 → 1 RR · 48b','#fff0d4')
box('rp_mrd',1330,590,185,38,'RR pointer','2-bit state','#f1f4f6')
box('mwr',1330,670,185,76,'Mem write arb','4 → 1 RR · 560b','#fff0d4')
box('rp_mwr',1330,755,185,38,'RR pointer','2-bit state','#f1f4f6')
boundary(1570,512,170,58,'Memory read','48 bits')
boundary(1570,680,170,58,'Memory write','560 bits')
bundle('bank_read_requests','M1190 455 H1248 V535 H1330',1248,485,'4 indexed read requests · 48 bits each')
bundle('bank_writebacks','M1190 670 H1278 V710 H1330',1278,650,'4 indexed writebacks · 560 bits each')
arrow('M1515 543 H1570','#795f9b',2.8)
arrow('M1515 708 H1570','#b06c36',2.8)

// Four bank responses are grouped at the array boundary, then selected to two response queues.
bundle('bank_responses','M745 830 V922',900,798,'4 indexed bank responses · 144 bits each')
box('reply',635,922,220,72,'Response arb','4 banks → 2 requesters · RR','#fff0d4')
box('rp_reply',665,1005,160,40,'RR pointer','4-bit state','#f1f4f6')
box('rs0',995,910,155,62,'Rsp FIFO 0','4 × 144b','#e7e4f1','fifo')
box('rsv0',1170,875,145,38,'Rsp valid 0','NOT empty','#f3f6f8')
boundary(1515,908,190,58,'Rsp 0','144 bits')
box('rs1',995,1000,155,62,'Rsp FIFO 1','4 × 144b','#e7e4f1','fifo')
box('rsv1',1330,875,145,38,'Rsp valid 1','NOT empty','#f3f6f8')
boundary(1515,998,190,58,'Rsp 1','144 bits')
e.push(`<path d="M855 958 H930 V940 H995 M930 958 V1031 H995" fill="none" stroke="${familyColor.response_egress}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M930 940 H995 M930 1031 H995" fill="none" stroke="${familyColor.response_egress}" stroke-width="3" marker-end="url(#aa56636)"/>`)
const egressFamily=plan.interfaces.find((f)=>f.id==='response_egress')
e.push(`<g data-interface-family="response_egress" data-net-ids="${egressFamily.members.map(m=>m.net_id).join(' ')}" data-electrical-join="false" aria-label="two indexed outputs, 144 bits each"></g>`)
arrow('M1150 941 H1515','#a56636',2.8)
arrow('M1150 1031 H1515','#a56636',2.8)

// Requester-side bundles, inventory and legend. Control Nets are retained in IR but hidden in this data-path overview.
bundle('request_ingress','M160 389 H190',160,352,'Req0 · 200b')
bundle('request_ingress','M160 644 H190',160,607,'Req1 · 200b')
const headFamily=plan.interfaces.find((f)=>f.id==='request_heads')
e.push(`<g data-interface-family="request_heads" data-net-ids="${headFamily.members.map(m=>m.net_id).join(' ')}" data-electrical-join="false" aria-label="two request-head nets; each fans to dispatch and bank select"></g>`)
e.push(`<rect x="35" y="1060" width="1730" height="38" rx="7" fill="#f7f9fb" stroke="${line}"/><text x="55" y="1084" font-family="Arial,sans-serif" font-size="12" fill="${ink}">Indexed bundles group independent Nets for this overview; no electrical join. Net IDs, indexes, widths and exact endpoints are in net-map.json. 66 control Nets are retained in IR and hidden here.</text></svg>`)

const familyIds = plan.interfaces.flatMap((f)=>f.members.map((m)=>m.net_id))
const singletonIds = plan.singleton_nets
const hiddenIds = plan.hidden_semantic_nets
const assigned = [...familyIds,...singletonIds,...hiddenIds]
if(new Set(assigned).size!==module.nets.length || module.nets.some((n)=>!assigned.includes(n.id))) throw new Error('source Net partition failed')
const instanceIds=[...new Set([...e.join('').matchAll(/data-instance-id="([^"]+)"/g)].map((m)=>m[1]))]
if(instanceIds.length!==module.instances.length || module.instances.some((i)=>!instanceIds.includes(i.id))) throw new Error(`resource coverage ${instanceIds.length}/${module.instances.length}`)
const out=`${base}/artifacts/direct-overview-r2`
fs.mkdirSync(out,{recursive:true})
const svg=e.join('\n')
fs.writeFileSync(`${out}/diagram.svg`,svg)
fs.writeFileSync(`${out}/diagram.png`,new Resvg(svg).render().asPng())
const interfaces=plan.interfaces.map((f)=>({id:f.id,electrical_join:false,display:'indexed family shown at array/group boundary; member pin geometry intentionally abstracted in this overview',members:f.members.map(({net_id,index})=>{const n=netById.get(net_id);return {net_id,index,width_bits:n.physical_width_bits??n.width_bits,source:`${n.source.instance_id??'@'}.${n.source.port_id}`,sinks:n.sinks.map((s)=>`${s.instance_id??'@'}.${s.port_id}`)}})}))
const sidecar={status:'PLAN_NET_PARTITION_PASS_ONLY; IMAGE_REVIEW_PENDING',method:'Directly authored group-level SVG, production placement/router bypassed',source:{revision:circuit.revision,sha256:sha(circuitBytes),module:module.id},plan_sha256:sha(planBytes),source_net_partition:{source:module.nets.length,indexed_family_members:familyIds.length,singletons:singletonIds.length,hidden_controls:hiddenIds.length,unique:new Set(assigned).size},resource_coverage:{source:module.instances.length,visible:instanceIds.length,instance_ids:instanceIds},interfaces,singletons:singletonIds.map(id=>{const n=netById.get(id);return {net_id:id,width_bits:n.physical_width_bits??n.width_bits,source:`${n.source.instance_id??'@'}.${n.source.port_id}`,sinks:n.sinks.map(s=>`${s.instance_id??'@'}.${s.port_id}`)}}),hidden_control_net_ids:hiddenIds,limitations:['indexed member nets are represented by one labeled family glyph at functional/array boundaries; no per-member routes or pin geometry are shown','this is an architecture overview, not RTL signoff or a detailed schematic','Net partition check does not prove image paths match source endpoints','visible control relationships are intentionally summarized/omitted; control Nets remain in source IR']}
fs.writeFileSync(`${out}/net-map.json`,JSON.stringify(sidecar,null,2)+'\n')
fs.writeFileSync(`${out}/validation.json`,JSON.stringify({status:'PASS_PLAN_PARTITION_AND_RESOURCE_COVERAGE_ONLY',source_instances:module.instances.length,represented_instances:instanceIds.length,source_nets:module.nets.length,partitioned_nets:assigned.length,unique_nets:new Set(assigned).size,families:plan.interfaces.length,indexed_nets:familyIds.length,singletons:singletonIds.length,hidden_controls:hiddenIds.length,overlap_check:'not implemented',endpoint_geometry:'group-boundary abstraction only',image_review:'PENDING'},null,2)+'\n')
fs.writeFileSync(`${out}/README.md`,`# L2C r4 direct overview R2 — rejected\n\nDirect SVG with hand-authored groups, placements and family connectors, using accepted IR SHA ${sha(circuitBytes)} and plan SHA ${sha(planBytes)}. The production placement/router was bypassed.\n\n- ${instanceIds.length}/${module.instances.length} resource instances shown; ${assigned.length}/${module.nets.length} source Nets preserved in the sidecar partition.\n- Indexed family glyphs terminate at array/group interfaces; the individual member routes and pin geometry are abstracted. This SVG is an architecture overview, not a net-accurate schematic.\n- Independent blind image review: **REJECTED**. The broad groups are recognizable, but dispatch/refill/read/ack paths stop at the array boundary without showing individual bank destinations/sources. Admission routes overlap around the selector/dispatcher; index-specific routes are not traceable.\n- A follow-up image-only review after cleanup still found array-edge routes ambiguous, bank select inputs and dispatch branches difficult to follow, and shared response egress unclear.\n- Mechanical validation is limited to resource coverage and Net partition; no endpoint geometry or overlap check is implemented.\n- Reproduce with \`node samples/astra/l2c-v2-r4/render-direct-overview-r2.mjs\`.\n`)
console.log(JSON.stringify({out,instances:instanceIds.length,nets:assigned.length,families:plan.interfaces.length,indexed:familyIds.length,singletons:singletonIds.length,hidden:hiddenIds.length},null,2))

