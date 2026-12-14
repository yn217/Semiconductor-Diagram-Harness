import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const root=process.cwd(),base=path.join(root,'samples/astra/l2-diagram-planning'),plan=JSON.parse(fs.readFileSync(path.join(base,'plan-v2.json'))),raw=fs.readFileSync(path.join(root,plan.source)),circuit=JSON.parse(raw),top=circuit.modules.find(m=>m.id===circuit.top_module_id)
if(!top||top.id!=='L2C'||circuit.revision!=='L2C-1')throw Error('unexpected source module/revision')
const endpoint=e=>`${e.instance_id}.${e.port_id}`,nets=new Map(top.nets.map(n=>[n.id,n])),memberMap=[]
for(const family of plan.bundle_families){if(!family.not_electrically_joined||family.count!==4||family.net_ids.length!==4)throw Error(`${family.id}: invalid bundle policy`);for(let i=0;i<4;i++){const n=nets.get(family.net_ids[i]);if(!n||n.physical_width_bits!==family.width_bits_each||n.kind!=='data')throw Error(`${family.id}[${i}]: source mismatch`);const port={request:'req',refill:'fill',memory_command:'cmd',bank_response:'rsp'}[family.id],bank=`b${i}`,p=`${bank}.${port}`;if(![n.source,...n.sinks].map(endpoint).includes(p))throw Error(`${family.id}[${i}] maps to wrong Bank`);memberMap.push({family:family.id,index:i,net_id:n.id,width_bits:n.physical_width_bits,source:endpoint(n.source),sinks:n.sinks.map(endpoint)})}}
for(const id of plan.singleton_nets)if(!nets.has(id))throw Error(`missing singleton ${id}`)
const all=[...memberMap.map(m=>m.net_id),...plan.singleton_nets];if(new Set(all).size!==all.length||all.length!==top.nets.length||top.nets.some(n=>!all.includes(n.id)))throw Error(`topology mapping ${all.length}/${top.nets.length}`)

const C={ink:'#243b53',muted:'#526b83',grid:'#d8e1e9',paper:'#fff',panel:'#f6f9fc',blue:'#376b9b',teal:'#278579',purple:'#795b91',rust:'#a45e37',gold:'#ffe9c4',fifo:'#e8e0f5',bank:'#e1f2ef'}
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const rect=(x,y,w,h,fill,stroke=C.ink,rx=9,dash='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2" ${dash?`stroke-dasharray="${dash}"`:''}/>`
const txt=(x,y,t,size=18,anchor='middle',weight=400,color=C.ink)=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}">${esc(t)}</text>`
const arrow=(d,color,width=3)=>`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#a-${color.slice(1)})"/>`
const bundle=(d,color)=>arrow(d,color,3.2)+`<path d="M786 0"/>`
let s=`<svg xmlns="http://www.w3.org/2000/svg" width="1680" height="1120" viewBox="0 0 1680 1120"><defs>${[C.ink,C.blue,C.teal,C.purple,C.rust].map(v=>`<marker id="a-${v.slice(1)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="${v}"/></marker>`).join('')}</defs><rect width="1680" height="1120" fill="#fff"/>`
s+=`<rect x="0" y="0" width="1680" height="104" fill="#edf3f8"/>${txt(38,43,'L2 Cache Controller · four-Bank interface',30,'start',700)}${txt(40,76,'L2C-1 · 4 × 32 KiB · 8 MSHR per Bank · 2 requesters · 1 GHz',17,'start',400,C.muted)}${txt(1640,42,'ARCHITECTURE OVERVIEW',16,'end',700)}${txt(1640,70,'Top level only · use detail view for leaf wiring',14,'end',400,C.muted)}`
// Compact legend: no width annotations repeated on the routes.
const legend=[['Bank request · 4 independent Nets · 200 bit each',C.blue],['Refill · 4 independent Nets · 520 bit each',C.teal],['Memory command · 4 independent Nets · 560 bit each',C.purple],['Bank response · 4 independent Nets · 144 bit each',C.rust]]
legend.forEach(([l,col],i)=>{const x=40+i*390;s+=`<path d="M${x} 140h35" stroke="${col}" stroke-width="4"/>${txt(x+45,145,l,13,'start',600,col)}`})
s+=txt(40,177,'Each indexed glyph is a visual group of independent wires, not a shared conductor. Index-to-Net mapping is shown in the table.',13,'start',400,C.muted)

// Function-group backgrounds are placed under routes, so every bundle and singleton enters visibly.
s+=rect(35,270,355,440,C.panel,'#91a7bb',12,'7 5')+txt(55,298,'ADMISSION',15,'start',700,C.muted)
s+=rect(440,270,750,480,'#f5faf9','#69958f',14,'7 5')+txt(462,300,'BANK ARRAY · 4 generated instances',17,'start',700,'#2c6e65')+txt(462,325,'2 × 2 array · same Bank module · index 0 → 3',13,'start',400,C.muted)
s+=rect(1265,270,375,440,C.panel,'#91a7bb',12,'7 5')+txt(1285,298,'MEMORY INTERFACE',15,'start',700,C.muted)
s+=rect(440,785,820,180,C.panel,'#91a7bb',12,'7 5')+txt(462,813,'COMPLETION',15,'start',700,C.muted)

// Draw signal paths first. Bundle paths stop at the Bank Array boundary; local member mapping is explicit below.
s+=arrow('M320 520H430',C.blue,3)
s+=arrow('M852 248V260',C.teal,3)
s+=arrow('M1190 485H1290',C.purple,3)
s+=arrow('M852 750V827',C.rust,3)
// Singletons, routed in reserved channels away from the indexed bundle labels.
s+=arrow('M520 216H628',C.ink,2.8)+txt(574,204,'response',11,'middle',600,C.ink)
s+=arrow('M1445 482H1540',C.ink,2.8)+txt(1492,466,'memory',11,'middle',600,C.ink)
s+=arrow('M170 457H195',C.ink,2.8)+txt(181,447,'in0',11,'middle',600,C.ink)
s+=arrow('M170 567H195',C.ink,2.8)+txt(181,557,'in1',11,'middle',600,C.ink)
s+=arrow('M1065 855H1150',C.ink,2.8)+txt(1108,844,'out0',12,'middle',600,C.ink)
s+=arrow('M1065 915H1150',C.ink,2.8)+txt(1108,905,'out1',12,'middle',600,C.ink)

// Resource symbols are placed over paths after the group backgrounds and connectors.
// FIFO and arbitration symbols.
for(const [x,y,label,sub] of [[60,420,'Req 0 Q','4 × 200 bit'],[60,530,'Req 1 Q','4 × 200 bit'],[1150,830,'Rsp 0 Q','4 × 144 bit'],[1150,890,'Rsp 1 Q','4 × 144 bit'],[410,180,'Return Q','4 × 520 bit'],[1540,445,'Mem Q','4 × 560 bit']]){s+=rect(x,y,110,72,C.fifo,C.ink,5);s+=`<path d="M${x+8} ${y+2}v68M${x+14} ${y+2}v68" stroke="${C.ink}" stroke-width="1.3"/>`;s+=txt(x+60,y+30,label,16,'middle',700)+txt(x+60,y+54,sub,12,'middle',400,C.muted)}
s+=rect(195,430,125,150,C.gold,'#946b3b',8)+txt(257,474,'Bank',18,'middle',700)+txt(257,498,'Dispatch',18,'middle',700)+txt(257,526,'2 → 4 RR',14,'middle',400,C.muted)+txt(257,550,'arbiter',13,'middle',400,C.muted)
// Bank cell repetition is obvious, without sizing blocks to arbitrary port count.
for(const [i,x,y]of [[0,500,365],[1,850,365],[2,500,565],[3,850,565]]){s+=rect(x,y,250,125,C.bank,'#278579',7);s+=txt(x+125,y+46,`Bank ${i}`,21,'middle',700);s+=txt(x+125,y+78,'32 KiB SRAM',15,'middle',400,C.muted);s+=txt(x+125,y+102,'8 MSHR',13,'middle',400,C.muted)}
// DEMUX symbol is a tapered hardware symbol. Memory arbiter internals are unknown; retain a resource box with explicit name and policy.
s+=`<path d="M628 185H970L945 248H653Z" fill="${C.gold}" stroke="#946b3b" stroke-width="2"/>${txt(799,212,'Fill DEMUX',18,'middle',700)}${txt(799,235,'1 input → 4 indexed Bank outputs',13,'middle',400,C.muted)}`
s+=`<path d="M1290 420H1445V555H1290Z" fill="${C.gold}" stroke="#946b3b" stroke-width="2"/><path d="M1303 439v97M1310 439v97" stroke="#946b3b" stroke-width="1.4"/>${txt(1370,474,'Memory',17,'middle',700)}${txt(1370,499,'arbiter',17,'middle',700)}${txt(1370,527,'4 → 1 · policy TBD',12,'middle',400,C.muted)}`
s+=rect(700,835,365,95,C.gold,'#946b3b',8)+txt(882,874,'Response arbiter',19,'middle',700)+txt(882,903,'4 → 2 round-robin',14,'middle',400,C.muted)
// Labels sit beside their paths, never on top of route intersections.
s+=rect(340,482,84,31,'#fff','none',0)+txt(382,498,'4× indexed',10,'middle',700,C.blue)
s+=rect(974,249,104,23,'#fff','none',0)+txt(1026,266,'4× indexed',10,'middle',700,C.teal)
s+=rect(1145,460,52,42,'#fff','none',0)+txt(1171,478,'4×',11,'middle',700,C.purple)+txt(1171,493,'index',8,'middle',600,C.purple)
s+=rect(870,775,78,27,'#fff','none',0)+txt(909,794,'4× indexed',11,'middle',700,C.rust)

// Exact net-to-bank map is co-located in a separate, high-contrast table.
s+=txt(40,1010,'INDEXED MEMBER MAP · every row is a distinct Net',15,'start',700)
const cols=[{x:40,w:210,title:'Bank'},{x:250,w:290,title:'Request · 200b'},{x:540,w:290,title:'Refill · 520b'},{x:830,w:330,title:'Memory command · 560b'},{x:1160,w:300,title:'Response · 144b'}]
for(const col of cols){s+=rect(col.x,1025,col.w,28,'#e8eef4','#b7c6d3',0)+txt(col.x+8,1044,col.title,12,'start',700,C.muted)}
for(let i=0;i<4;i++){const y=1053+i*17;const vals=[`Bank ${i}`,`req${i} → b${i}.req`,`fill${i} → b${i}.fill`,`b${i}.cmd → cmd${i}`,`b${i}.rsp → rsp${i}`];cols.forEach((col,j)=>{s+=txt(col.x+8,y+12,vals[j],11,'start',j===0?700:500,j===1?C.blue:j===2?C.teal:j===3?C.purple:j===4?C.rust:C.ink)})}
s+='</svg>'
const out=path.join(base,'artifacts/direct-overview-v2');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'diagram.svg'),s);fs.writeFileSync(path.join(out,'diagram.png'),new Resvg(s,{fitTo:{mode:'width',value:1600}}).render().asPng())
const viewMap={source_revision:circuit.revision,source_sha256:crypto.createHash('sha256').update(raw).digest('hex'),module:top.id,plan_revision:plan.revision,purpose:plan.purpose,abstraction:plan.abstraction,bundle_members:memberMap,singletons:plan.singleton_nets.map(id=>{const n=nets.get(id);return{net_id:id,width_bits:n.physical_width_bits,source:endpoint(n.source),sinks:n.sinks.map(endpoint)}}),mapped_nets:all.length,source_nets:top.nets.length,bijection:true,display_scope:'14 top-level resources; Bank member paths are represented at the array boundary and expanded in the endpoint table.'}
fs.writeFileSync(path.join(out,'view-map.json'),JSON.stringify(viewMap,null,2)+'\n');fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify({status:'PASS_TOPOLOGY_MAPPING_ONLY',mapped_nets:all.length,source_nets:top.nets.length,bijection:true,limitations:['does not prove all geometry constraints or visual readability','grouped bundle glyphs are not electrical joins','Bank-internal detail is not shown','no RTL or protocol proof']},null,2)+'\n');console.log(JSON.stringify({status:'PASS_TOPOLOGY_MAPPING_ONLY',source_sha256:viewMap.source_sha256,mapped_nets:all.length,output:out},null,2))
