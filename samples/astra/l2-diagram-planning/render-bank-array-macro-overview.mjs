import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const root = 'samples/astra/l2-diagram-planning'
const plan = JSON.parse(fs.readFileSync('samples/astra/diagram-planning-contract/l2-overview.json', 'utf8'))
const circuitBytes = fs.readFileSync(plan.source.path)
const circuit = JSON.parse(circuitBytes)
const mod = circuit.modules.find((m) => m.id === plan.source.module_id)
const nets = new Map(mod.nets.map((n) => [n.id, n]))
const terminal = (e) => `${e.instance_id ?? '@'}.${e.port_id}`
const families = plan.interfaces.map((family) => ({
  id: family.id,
  purpose: family.purpose,
  members: family.members.map(({ net_id, index }) => {
    const net = nets.get(net_id)
    if (!net) throw new Error(`Missing Net ${net_id}`)
    const bank = [net.source, ...net.sinks].find((e) => /^b[0-3]$/.test(e.instance_id ?? ''))
    if (!bank || Number(bank.instance_id.slice(1)) !== index) throw new Error(`${net_id}: Bank index mismatch`)
    return { index, net_id, width_bits: net.physical_width_bits, source: terminal(net.source), sinks: net.sinks.map(terminal) }
  }),
}))
const singletons = plan.singleton_nets.map((id) => {
  const net = nets.get(id)
  if (!net) throw new Error(`Missing singleton ${id}`)
  return { net_id: id, width_bits: net.physical_width_bits, source: terminal(net.source), sinks: net.sinks.map(terminal) }
})
const all = [...families.flatMap((f) => f.members.map((m) => m.net_id)), ...singletons.map((m) => m.net_id)]
if (new Set(all).size !== mod.nets.length || mod.nets.some((n) => !all.includes(n.id))) throw new Error('Net map is not a bijection')

const C = { ink:'#173450', muted:'#536e88', paper:'#fff', band:'#edf3f9', border:'#8ea6bd', request:'#3970a6', refill:'#248780', command:'#7961a0', response:'#a96d3a', bank:'#e0f1ee', switch:'#fff0d6', queue:'#e9e7f5' }
const out = `${root}/artifacts/direct-array-macro-overview-v1`
fs.mkdirSync(out, { recursive: true })
const esc = (s) => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const E=[]
const rect=(x,y,w,h,fill,rx=8,stroke=C.ink,sw=2)=>E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`)
const txt=(x,y,s,size=18,bold=500,color=C.ink,anchor='middle')=>E.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${bold}" fill="${color}">${esc(s)}</text>`)
const line=(d,color,w=2.5,arrow=false)=>E.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" ${arrow?`marker-end="url(#a-${color.slice(1)})"`:''}/>`)
const group=(x1,y1,x2,y2,color,dir,label,lx,ly,anchor='middle')=>{
  if(dir==='h') for(const dy of [-6,-2,2,6]) line(`M${x1},${y1+dy} H${x2}`,color,1.7,true)
  else for(const dx of [-6,-2,2,6]) line(`M${x1+dx},${y1} V${y2}`,color,1.7,true)
  const width=Math.max(72,label.length*7.1+14), left=anchor==='end'?lx-width:anchor==='start'?lx:lx-width/2
  E.push(`<rect x="${left}" y="${ly-17}" width="${width}" height="22" rx="4" fill="#fff"/>`)
  txt(lx,ly,label,12,700,color,anchor)
}
E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><defs>${[C.request,C.refill,C.command,C.response].map(c=>`<marker id="a-${c.slice(1)}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${c}"/></marker>`).join('')}</defs><rect width="1600" height="900" fill="${C.paper}"/>`)
rect(0,0,1600,86,C.band,0,'none',0); txt(36,38,'L2 Cache Controller · Bank Array view',29,700,C.ink,'start'); txt(36,66,'Architecture overview · 4 × 32 KiB · two requester ports',16,500,C.muted,'start'); txt(1560,38,'OVERVIEW',15,700,C.muted,'end'); txt(1560,64,'Array macro; open linked Bank detail for internals',13,500,C.muted,'end')

// Endpoints and real shared resources use the source IR names/roles. Bundles below are
// graphical sets only; their exact independent Net membership remains in the sidecar.
rect(54,224,142,62,C.queue); txt(125,249,'Req 0',18,700); txt(125,273,'4 × 200',14,500,C.muted)
rect(54,318,142,62,C.queue); txt(125,343,'Req 1',18,700); txt(125,367,'4 × 200',14,500,C.muted)
rect(260,256,180,92,C.switch); txt(350,293,'Bank dispatch',18,700); txt(350,322,'2 → 4 RR',15,500,C.muted)
line('M196 255 H260',C.ink,2.5,true); line('M196 349 H232 V322 H260',C.ink,2.5,true)

rect(512,128,260,76,'#f8fafc',10,C.border); txt(642,157,'Return Q',18,700); txt(642,184,'4 × 520',14,500,C.muted)
rect(842,128,190,76,C.switch); txt(937,157,'Fill DEMUX',18,700); txt(937,184,'1 → 4',15,500,C.muted)
line('M772 166 H842',C.refill,3,true); txt(807,150,'520 bit',13,700,C.refill)

// One repeated-resource glyph instead of four independent boxes. Four indexed rows
// communicate regularity without pretending the member Net lanes are electrically joined.
rect(510,288,580,326,'#f7fbfa',14,'#57978f',2.5); txt(800,327,'BANK ARRAY  [0..3]',24,700,'#286b65'); txt(800,359,'4 × Bank instance · 32 KiB each · 8 MSHR per Bank',16,500,C.muted)
for(let i=0;i<4;i++){
  const y=388+i*48
  E.push(`<rect x="548" y="${y}" width="18" height="32" rx="2" fill="#b8ddd7" stroke="#327b76" stroke-width="1.5"/>`)
  txt(588,y+22,`Bank ${i}`,16,700,C.ink,'start')
  txt(1050,y+22,`index ${i}`,13,600,'#39746f','end')
  if(i<3) line(`M580 ${y+39} H1060`,'#d1e5e1',1)
}
txt(800,598,'Tag / Data / MSHR details are in the expanded Bank view',13,500,C.muted)

rect(1170,288,206,92,C.switch); txt(1273,326,'Memory arbiter',18,700); txt(1273,353,'4 → 1 · policy unspecified',12,500,C.muted)
rect(1420,302,126,62,C.queue); txt(1483,328,'Mem Q',18,700); txt(1483,352,'4 × 560',14,500,C.muted)
line('M1376 334 H1420',C.command,3,true); txt(1398,316,'560',13,700,C.command)

rect(720,708,220,88,C.switch); txt(830,742,'Response arbiter',18,700); txt(830,770,'4 → 2 RR',15,500,C.muted)
rect(1050,706,128,58,C.queue); txt(1114,730,'Rsp 0',17,700); txt(1114,751,'4 × 144',13,500,C.muted)
rect(1050,780,128,58,C.queue); txt(1114,804,'Rsp 1',17,700); txt(1114,825,'4 × 144',13,500,C.muted)
line('M940 738 H1050',C.ink,2.4,true); line('M940 766 H1000 V809 H1050',C.ink,2.4,true)

// Indexed family glyphs. Three strokes mean grouped independent lanes, never one joined net.
group(440,302,510,302,C.request,'h','req[0..3] · 4×200',475,238)
group(937,204,937,288,C.refill,'v','fill[0..3] · 4×520',1055,251,'end')
group(1090,334,1170,334,C.command,'h','cmd[0..3] · 4×560',1130,278)
group(800,614,800,708,C.response,'v','rsp[0..3] · 4×144',680,662,'end')

rect(54,664,500,176,'#fffaf2',10,'#d8b781',1.5); txt(78,695,'READING THIS VIEW',15,700,'#8b6733','start')
txt(78,725,'A bundle glyph groups indexed Net members for display only.',14,500,C.ink,'start')
txt(78,750,'Net IDs, endpoints, widths and Bank index are in the sidecar map.',14,500,C.ink,'start')
txt(78,775,'It does not show per-port wiring or internal arbitration logic.',14,500,C.ink,'start')
txt(78,800,'Use the linked expanded schematic for implementation detail.',14,500,C.ink,'start')
txt(800,876,'Direct Plan rendering probe · same L2C-1 source IR · synthetic, not RTL-verified',13,500,C.muted)
E.push('</svg>')
const svg=E.join('\n')
fs.writeFileSync(path.join(out,'diagram.svg'),svg)
fs.writeFileSync(path.join(out,'net-mapping.json'),JSON.stringify({plan_id:plan.id,source_sha256:crypto.createHash('sha256').update(circuitBytes).digest('hex'),view_purpose:'architecture overview using a single repeated-resource Bank Array glyph',source_net_count:mod.nets.length,array_member_order:['b0','b1','b2','b3'],bundle_families:families,singleton_nets:singletons,electrical_note:'Every bundle member remains an independent Net. The aggregate array glyph is not a connection/junction.'},null,2)+'\n')
fs.writeFileSync(path.join(out,'diagram.png'),new Resvg(svg,{fitTo:{mode:'width',value:1600}}).render().asPng())
fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify({status:'PASS_NET_COVERAGE_AND_INDEX_MAPPING_ONLY',source_revision:plan.source.revision,source_sha256:crypto.createHash('sha256').update(circuitBytes).digest('hex'),source_net_count:mod.nets.length,mapped_net_count:all.length,unique_mapped_net_count:new Set(all).size,indexed_family_count:families.length,indexed_member_net_count:families.reduce((a,f)=>a+f.members.length,0),singleton_net_count:singletons.length,bank_index_check:'PASS',limitations:['Synthetic L2C fixture; not RTL or protocol verified','The graphically aggregated bundle is not an electrical join','The image does not show per-Net ports/branches or internal Tag/Data/arbiter logic','This is an architecture overview, not a complete implementation schematic']},null,2)+'\n')
console.log(JSON.stringify({output:out,sourceNetCount:mod.nets.length,bundleNets:families.reduce((a,f)=>a+f.members.length,0),singletons:singletons.length},null,2))
