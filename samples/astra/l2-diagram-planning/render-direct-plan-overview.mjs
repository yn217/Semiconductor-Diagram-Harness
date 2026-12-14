import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const plan = JSON.parse(fs.readFileSync('samples/astra/diagram-planning-contract/l2-overview.json', 'utf8'))
const circuitBytes = fs.readFileSync(plan.source.path)
const circuit = JSON.parse(circuitBytes)
const module = circuit.modules.find((m) => m.id === plan.source.module_id)
const nets = new Map(module.nets.map((n) => [n.id, n]))
const output = 'samples/astra/l2-diagram-planning/artifacts/direct-plan-overview'
fs.mkdirSync(output, { recursive: true })
const terminal = (e) => `${e.instance_id ?? '@'}.${e.port_id}`
const bundles = plan.interfaces.map((family) => ({
  id: family.id,
  purpose: family.purpose,
  electrical_join: false,
  members: family.members.map(({ net_id, index }) => {
    const net = nets.get(net_id)
    if (!net) throw new Error(`missing net ${net_id}`)
    const bank = [net.source, ...net.sinks].find((e) => /^b[0-3]$/.test(e.instance_id ?? ''))
    if (!bank || Number(bank.instance_id.slice(1)) !== index) throw new Error(`${net_id} index mismatch`)
    return { index, net_id, width_bits: net.physical_width_bits, source: terminal(net.source), sinks: net.sinks.map(terminal) }
  }),
}))
const covered = new Set([...bundles.flatMap((b) => b.members.map((m) => m.net_id)), ...plan.singleton_nets])
if (covered.size !== module.nets.length || module.nets.some((n) => !covered.has(n.id))) throw new Error('Plan does not cover each source Net exactly once')
const mapping = {
  plan_id: plan.id,
  source_sha256: crypto.createHash('sha256').update(circuitBytes).digest('hex'),
  view_scope: plan.view.scope,
  net_count: module.nets.length,
  visible_bundles: bundles,
  singleton_nets: plan.singleton_nets.map((id) => {
    const net = nets.get(id)
    if (!net) throw new Error(`missing singleton ${id}`)
    return { net_id: id, width_bits: net.physical_width_bits, source: terminal(net.source), sinks: net.sinks.map(terminal) }
  }),
  note: 'Overview aggregation only: every member keeps its independent Net ID and endpoints. No electrical joining is implied.'
}

const C = { ink:'#173450', muted:'#536e88', paper:'#fff', band:'#edf3f9', border:'#8ea6bd', request:'#3970a6', refill:'#248780', command:'#7961a0', response:'#a96d3a', bank:'#e0f1ee', switch:'#fff0d6', queue:'#e9e7f5' }
const esc = (s) => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const E=[]
const rect=(x,y,w,h,fill,rx=10,stroke=C.ink,sw=2)=>E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`)
const txt=(x,y,s,size=18,bold=500,color=C.ink,anchor='middle')=>E.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${bold}" fill="${color}">${esc(s)}</text>`)
const ln=(x1,y1,x2,y2,color,w=2.5,arrow=false)=>E.push(`<path d="M${x1},${y1} L${x2},${y2}" fill="none" stroke="${color}" stroke-width="${w}" ${arrow?`marker-end="url(#arr-${color.slice(1)})"`:''}/>`)
function hBundle(x1,x2,y,color){ for(let d=-9;d<=9;d+=6) ln(x1,y+d,x2,y+d,color,2.1,true) }
function vBundle(x,y1,y2,color,label,width){ for(let d=-9;d<=9;d+=6) ln(x+d,y1,x+d,y2,color,2.1,true); txt(x+78,(y1+y2)/2,`${label} · 4 indexed lanes · ${width} bit each`,14,700,color,'start') }
E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000"><defs>${[C.request,C.refill,C.command,C.response].map(c=>`<marker id="arr-${c.slice(1)}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${c}"/></marker>`).join('')}</defs><rect width="1600" height="1000" fill="${C.paper}"/>`)
rect(0,0,1600,90,C.band,0,'none',0); txt(34,39,'L2 Cache Controller · 4-bank architecture view',29,700,C.ink,'start'); txt(34,68,'4 × 32 KiB · 2 requesters · 1 GHz · bus width in bits',16,500,C.muted,'start'); txt(1565,38,'OVERVIEW',16,700,C.muted,'end'); txt(1565,66,'Bank internals: linked detail view',14,500,C.muted,'end')
// Memory-return input and refill distributor
rect(590,122,420,132,'#f8fafc',14,C.border,2); txt(800,150,'MEMORY RETURN',15,700,C.muted)
rect(615,174,145,56,C.queue,8); txt(687,198,'Return Q',18,700); txt(687,219,'4 × 520',14,500,C.muted)
rect(845,174,140,56,C.switch,8); txt(915,198,'Fill demux',18,700); txt(915,219,'1 → 4',14,500,C.muted)
ln(760,202,845,202,C.refill,3,true); txt(802,190,'520',12,700,C.refill)
// Four repeated resources presented as one array with visible ascending indices
rect(435,328,730,310,'#f8fbfb',16,'#72aaa4',2); txt(800,359,'BANK ARRAY · repeated instances in ascending index',18,700,'#39746f')
const xs=[465,635,805,975]
for(let i=0;i<4;i++){ rect(xs[i],412,150,150,C.bank,12,'#327b76',2); txt(xs[i]+75,450,`Bank ${i}`,22,700); txt(xs[i]+75,480,'32 KiB',16,500,C.muted); txt(xs[i]+75,510,'8 MSHR',15,500,C.muted); txt(xs[i]+75,540,`index ${i}`,13,700,'#39746f') }
// Surrounding functional blocks; symbols indicate arbitration/distribution roles at overview level.
rect(45,377,330,228,'#f8fafc',14,C.border,2); txt(68,407,'ADMISSION',15,700,C.muted,'start')
rect(70,435,100,56,C.queue,8); txt(120,458,'Req 0',16,700); txt(120,479,'4 × 200',13,500,C.muted)
rect(70,511,100,56,C.queue,8); txt(120,534,'Req 1',16,700); txt(120,555,'4 × 200',13,500,C.muted)
rect(210,452,135,98,C.switch,9); txt(277,489,'Dispatch',18,700); txt(277,519,'2 → 4 RR',14,500,C.muted)
ln(170,463,210,478,C.ink,2.5,true); ln(170,539,210,524,C.ink,2.5,true); txt(210,588,'req[0..3] · 4 × 200 bit · indexed to Bank 0..3',12,700,C.request)
rect(1225,377,330,228,'#f8fafc',14,C.border,2); txt(1248,407,'MEMORY COMMAND',15,700,C.muted,'start')
rect(1250,452,145,98,C.switch,9); txt(1322,489,'Memory arb',18,700); txt(1322,519,'4 → 1',14,500,C.muted); txt(1390,588,'cmd[0..3] · 4 × 560 bit · one per Bank',12,700,C.command)
rect(1440,465,88,72,C.queue,8); txt(1484,492,'Mem Q',16,700); txt(1484,516,'4 × 560',13,500,C.muted)
ln(1395,501,1440,501,C.command,3,true); txt(1418,483,'560',12,700,C.command)
rect(565,745,470,155,'#f8fafc',14,C.border,2); txt(800,775,'COMPLETION',15,700,C.muted)
rect(610,805,170,70,C.switch,9); txt(695,834,'Response arb',18,700); txt(695,858,'4 → 2 RR',14,500,C.muted)
rect(845,793,82,48,C.queue,7); txt(886,814,'Rsp 0',15,700); txt(886,832,'4 × 144',11,500,C.muted)
rect(845,851,82,38,C.queue,7); txt(886,869,'Rsp 1',15,700); txt(886,884,'4 × 144',11,500,C.muted)
ln(780,827,845,817,C.ink,2.3,true); ln(780,850,845,868,C.ink,2.3,true)
// Bundle corridors terminate at the array interface boundary. Four strokes make multiplicity visible;
// exact index-to-instance mapping and all underlying Net IDs are in net-mapping.json.
hBundle(345,435,503,C.request)
hBundle(1165,1250,503,C.command)
vBundle(800,254,328,C.refill,'fill[0..3]',520)
vBundle(800,638,745,C.response,'rsp[0..3]',144)
// Width annotations are once per family. Avoid repeating them on each repeated member.
rect(1085,745,470,155,'#fffaf2',12,'#d8b781',1.5); txt(1108,777,'READING AND SCOPE',15,700,'#8b6733','start')
txt(1108,810,'Each family is four independent Net IDs, not a joined bus.',14,500,C.ink,'start')
txt(1108,835,'Index i maps to Bank i; the sidecar lists exact endpoints.',14,500,C.ink,'start')
txt(1108,860,'Bank Array hides internal Tag/Data circuitry.',14,500,C.ink,'start')
txt(1108,885,'Overview only; use detail schematics for implementation.',14,500,C.ink,'start')
txt(800,966,'Direct-authored Diagram Plan probe · synthetic L2C fixture · not RTL verified · exact Net map in companion JSON',13,500,C.muted)
E.push('</svg>')
const svg=E.join('\n')
fs.writeFileSync(path.join(output,'direct-plan-overview.svg'),svg)
fs.writeFileSync(path.join(output,'net-mapping.json'),JSON.stringify(mapping,null,2)+'\n')
fs.writeFileSync(path.join(output,'direct-plan-overview.png'),new Resvg(svg,{fitTo:{mode:'width',value:1600}}).render().asPng())
console.log(JSON.stringify({output,plan:plan.id,nets:module.nets.length,bundled_nets:bundles.reduce((n,b)=>n+b.members.length,0),singleton_nets:mapping.singleton_nets.length},null,2))
