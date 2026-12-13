import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const planPath = 'samples/astra/diagram-planning-contract/dma-overview.json'
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'))
const circuitBytes = fs.readFileSync(plan.source.path)
const circuit = JSON.parse(circuitBytes)
const mod = circuit.modules.find((item) => item.id === plan.source.module_id)
const netById = new Map(mod.nets.map((net) => [net.id, net]))
const output = 'samples/astra/dma2-7db6dc7/artifacts/direct-plan-overview-r2'
fs.mkdirSync(output, { recursive: true })

const indexed = plan.interfaces.map((family) => ({
  id: family.id,
  display: family.display,
  electrical_join: family.electrical_join,
  members: family.members.map(({ net_id, index }) => {
    const net = netById.get(net_id)
    if (!net) throw new Error(`missing ${net_id}`)
    const end = (endpoint) => `${endpoint.instance_id ?? '@'}.${endpoint.port_id}`
    return { net_id, index, width_bits: net.physical_width_bits, source: end(net.source), sinks: net.sinks.map(end) }
  }),
}))
const singleton = plan.singleton_nets.map((id) => {
  const net = netById.get(id)
  if (!net) throw new Error(`missing singleton ${id}`)
  const end = (endpoint) => `${endpoint.instance_id ?? '@'}.${endpoint.port_id}`
  return { net_id: id, width_bits: net.physical_width_bits, source: end(net.source), sinks: net.sinks.map(end) }
})
const hidden = plan.hidden_semantic_nets.map((id) => {
  const net = netById.get(id)
  if (!net || net.kind !== 'control') throw new Error(`invalid hidden control net ${id}`)
  const end = (endpoint) => `${endpoint.instance_id ?? '@'}.${endpoint.port_id}`
  return { net_id: id, width_bits: net.physical_width_bits, source: end(net.source), sinks: net.sinks.map(end) }
})
const memberIds = [...indexed.flatMap((family) => family.members.map((item) => item.net_id)), ...singleton.map((item) => item.net_id), ...hidden.map((item) => item.net_id)]
if (new Set(memberIds).size !== memberIds.length || memberIds.length !== mod.nets.length || mod.nets.some((net) => !memberIds.includes(net.id))) throw new Error(`exact net coverage failed: ${memberIds.length}/${mod.nets.length}`)
const endpoint = (id, port) => `${id}.${port}`
for (let i = 0; i < 2; i++) {
  const d = String(i)
  const net = (id) => netById.get(id)
  const assertNet = (id, src, sinks) => {
    const n = net(id)
    const fmt = (e) => endpoint(e.instance_id, e.port_id)
    const got = { source: fmt(n.source), sinks: n.sinks.map(fmt).sort() }
    if (got.source !== src || JSON.stringify(got.sinks) !== JSON.stringify([...sinks].sort())) throw new Error(`${id}: expected ${src} -> ${sinks}; got ${JSON.stringify(got)}`)
  }
  assertNet(`desc${d}`, `desc${d}.desc${d}`, [`a${d}.desc`])
  assertNet(`read${d}`, `a${d}.read`, ['ar.read' + d])
  assertNet(`ticket${d}`, `a${d}.ticket`, [`s${d}.ticket`, `c${d}.ticket`])
  assertNet(`data${d}`, `rd.data${d}`, [`s${d}.data`])
  assertNet(`beat${d}`, `s${d}.beat`, [`wa.beat${d}`])
  assertNet(`ack${d}`, `bd.ack${d}`, [`c${d}.ack`])
  assertNet(`done${d}`, `c${d}.done`, [`done${d}.done${d}`])
  assertNet(`release${d}`, `c${d}.release`, [`a${d}.release`])
  const release = net(`release${d}`)
  if (release.kind !== 'control' || release.physical_width_bits !== 3) throw new Error(`release${d}: expected 3-bit control Net`)
  for (const [ep, direction] of [[release.source, 'out'], ...release.sinks.map((sink) => [sink, 'in'])]) {
    const port = mod.instances.find((instance) => instance.id === ep.instance_id)?.ports.find((item) => item.id === ep.port_id)
    if (!port || port.direction !== direction || port.kind !== 'control' || port.width_bits !== 3) throw new Error(`release${d}: endpoint mismatch ${endpoint(ep.instance_id, ep.port_id)}`)
  }
}

const mapping = {
  diagram_id: 'dma2-parallel-channels-shared-fabrics-direct',
  plan_id: plan.id,
  plan_sha256: crypto.createHash('sha256').update(fs.readFileSync(planPath)).digest('hex'),
  source_revision: circuit.revision,
  source_sha256: crypto.createHash('sha256').update(circuitBytes).digest('hex'),
  source_origin: plan.source.origin,
  source_assumptions: circuit.assumptions,
  view_purpose: plan.view.purpose,
  view_scope: plan.view.scope,
  instance_count: mod.instances.length,
  net_count: mod.nets.length,
  indexed_families: indexed,
  singleton_nets: singleton,
  hidden_control_nets: hidden,
  visible_control_relations: ['release0', 'release1'].map((net_id, i) => ({ net_id, source: `c${i}.release`, sink: `a${i}.release`, width_bits: 3, glyph_type: 'semantic_relation_not_physical_route' })),
  drawing_semantics: {
    channel_rows_preserve_index_and_are_not_electrically_joined: true,
    read_and_write_fabrics_are_distinct_shared_resources: true,
    round_robin_and_id_steering_are_labeled_by_ir_role_not_assumed_mux_symbols: true,
    ticket_fanout_to_stream_and_retire_is_summarized_as_an_indexed_relation_annotation: true,
    release_controls_are_drawn_as_indexed_semantic_relations_not_physical_routes: true,
  },
  limits: [
    'Synthetic DMA2 top-level fixture; not RTL/protocol sign-off.',
    'View shows the saved top Circuit IR only; child Issue, Stream, and Retire internals are not expanded.',
    'AXI boundary pins are absent from this source top module; this drawing does not invent them.',
    'Release controls are shown as source-mapped semantic relation glyphs; the glyphs are not pin-level physical routes.',
  ],
}

const C = { ink: '#173450', muted: '#536e88', paper: '#fff', band: '#edf3f9', frame: '#8ea6bd', data: '#3971a6', request: '#3971a6', returning: '#248780', write: '#c07a2c', ack: '#80639b', channel0: '#e8f1fa', channel1: '#eff5ed', read: '#e8eff8', writeBand: '#f4ecdf', control: '#7a6595', queue: '#e7eef8' }
const E = []
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const rect = (x, y, w, h, fill=C.paper, stroke=C.ink, radius=7, sw=2, dash='') => E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`)
const text = (x, y, s, size=15, weight=500, fill=C.ink, anchor='middle') => E.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`)
const poly = (pts, color=C.ink, width=2.4, arrow=true, dash='') => E.push(`<polyline points="${pts.map(([x,y])=>`${x},${y}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${dash?`stroke-dasharray="${dash}"`:''} ${arrow?`marker-end="url(#a-${color.slice(1)})"`:''}/>`)
const block = (x,y,w,h,title,sub,fill,stroke=C.ink) => { rect(x,y,w,h,fill,stroke,7,1.8); text(x+w/2,y+25,title,15,700); text(x+w/2,y+45,sub,11,500,C.muted) }
const queue = (x,y,w,h,title,sub) => { block(x,y,w,h,title,sub,C.queue); E.push(`<line x1="${x+8}" y1="${y+4}" x2="${x+8}" y2="${y+h-4}" stroke="${C.ink}" stroke-width="1.3"/><line x1="${x+13}" y1="${y+4}" x2="${x+13}" y2="${y+h-4}" stroke="${C.ink}" stroke-width="1.3"/>`) }
const defs = [C.ink,C.data,C.control].map(color=>`<marker id="a-${color.slice(1)}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8Z" fill="${color}"/></marker>`).join('')
E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1680" height="1160" viewBox="0 0 1680 1160"><defs>${defs}</defs><rect width="1680" height="1160" fill="${C.paper}"/>`)
rect(0,0,1680,90,C.band,'none',0,0)
text(34,39,'Dual-channel scatter/gather DMA · shared read/write fabrics',27,700,C.ink,'start')
text(34,69,'DMA2 top overview · synthetic fixture · 2 independent channels',14,500,C.muted,'start')
text(1648,37,'ARCHITECTURE OVERVIEW',14,700,C.muted,'end')
text(1648,63,'18 instances · 20 Nets (18 data, 2 control)',12,500,C.muted,'end')

// Two independent channel rows: same resource sequence and index, with shared fabrics called out separately.
const laneY = [360, 620]
const laneFill = [C.channel0,C.channel1]
for (let i=0;i<2;i++) {
  const y=laneY[i]
  rect(36,y-76,1600,218,laneFill[i],i===0?'#8da8c4':'#93aa8b',12,1.7,'8 5')
  text(54,y-50,`CHANNEL ${i} · INDEX ${i}`,13,700,C.muted,'start')
  text(800,y-50,`ticket${i}: AGU ${i} → Stream ${i} + Retire ${i} · 64 bit fanout`,10,600,C.control)
  queue(66,y-15,145,72,`Desc ${i}`,'4 × 128 bit')
  block(275,y-15,165,72,`AGU ${i}`,'8 slots · Issue','#fff1d9')
  block(500,y-15,180,72,`Stream ${i}`,'256 → 128 · Stream','#e7f2ef')
  block(1010,y-15,170,72,`Retire ${i}`,'ticket + write ack','#fff1d9')
  queue(1234,y-15,145,72,`Done ${i}`,'4 × 16 bit')
  poly([[211,y+21],[275,y+21]],C.data,2.4,true)
  poly([[440,y+21],[500,y+21]],C.data,2.4,true)
  poly([[1180,y+21],[1234,y+21]],C.data,2.4,true)
  text(244,y+8,'128',11,700,C.data)
  text(470,y+8,'ticket: 64',10,700,C.data)
  text(1207,y+8,'done: 16',10,700,C.data)
}

// Read fabric, placed above both channels; arbitration is a distinct resource from the command queue and ID steering.
rect(240,112,1190,145,C.read,'#839bb5',10,1.5,'7 4')
text(260,137,'SHARED READ FABRIC',13,700,C.muted,'start')
block(315,157,195,64,'Read RR','2 requesters · arbitration','#e9e4f2')
queue(590,157,160,64,'Read cmd Q','4 × 48 bit')
queue(835,157,160,64,'R beat Q','4 × 264 bit')
block(1080,157,205,64,'R ID steering','1 → 2 · ID-directed','#e9e4f2')
poly([[510,189],[590,189]],C.data,2.4,true); text(550,177,'48',11,700,C.data)
poly([[995,189],[1080,189]],C.data,2.4,true); text(1038,147,'264',10,700,C.data)
// Requests rise from each channel to arbitration; returned data fans out by ID to matching Stream.
poly([[440,laneY[0]+21],[470,laneY[0]+21],[470,232],[380,232],[380,221]],C.request,2.2,true)
poly([[440,laneY[1]+21],[490,laneY[1]+21],[490,240],[455,240],[455,221]],C.request,2.2,true)
text(270,248,'read0 / read1 · 48 bit',10,700,C.request,'start')
// Response paths from ID steering to stream lanes remain independent.
poly([[1180,221],[1180,470],[590,470],[590,laneY[0]+57]],C.returning,2.2,true)
poly([[1215,221],[1215,485],[640,485],[640,laneY[1]+57]],C.returning,2.2,true)
text(825,464,'data0 / data1 · 264 bit · ID-steered',10,700,C.returning)

// Write fabric, below channels; per-channel beat paths converge at arbitration, while ID acknowledgements return separately.
rect(240,828,1190,145,C.writeBand,'#b29d7f',10,1.5,'7 4')
text(260,853,'SHARED WRITE FABRIC',13,700,C.muted,'start')
block(315,873,195,64,'Write RR','beat arbitration · lock pair','#ece5f8')
queue(590,873,160,64,'Write cmd Q','4 × 176 bit')
queue(835,873,160,64,'B status Q','4 × 8 bit')
block(1080,873,205,64,'B ID steering','1 → 2 · ID-directed','#ece5f8')
poly([[510,905],[590,905]],C.write,2.4,true); text(550,893,'176',11,700,C.write)
poly([[995,905],[1080,905]],C.data,2.4,true); text(1038,893,'8',11,700,C.data)
poly([[590,laneY[0]+57],[590,748],[411,748],[411,873]],C.write,2.2,true)
poly([[640,laneY[1]+57],[640,765],[455,765],[455,873]],C.write,2.2,true)
text(520,760,'beat0 / beat1 · 176 bit',10,700,C.write)
poly([[1180,937],[1180,1008],[960,1008],[960,laneY[0]+57],[1010,laneY[0]+57]],C.ack,2.2,true)
poly([[1215,937],[1215,1025],[985,1025],[985,laneY[1]+57],[1010,laneY[1]+57]],C.ack,2.2,true)
text(1335,1008,'ack0 / ack1 · 8 bit',10,700,C.ack,'start')

// Control relation glyphs expose the checked endpoint pairs without pretending to be physical routes.
rect(36,1040,1600,82,'#faf8fc','#9c8caf',10,1.3,'7 4')
text(56,1064,'CONTROL RELATION · SEMANTIC LINKS, NOT PHYSICAL ROUTES',12,700,C.muted,'start')
const relationBoxes = []
for (let i=0;i<2;i++) {
  const x = 260 + i * 360
  rect(x,1072,112,34,'#fff',C.control,5,1.3)
  text(x+56,1094,`Retire ${i}`,12,600,C.ink)
  rect(x+180,1072,96,34,'#fff',C.control,5,1.3)
  text(x+228,1094,`AGU ${i}`,12,600,C.ink)
  poly([[x+112,1089],[x+180,1089]],C.control,1.8,true,'5 4')
  text(x+146,1080,`release${i} · 3b`,9,600,C.control)
  relationBoxes.push({net_id:`release${i}`,source_box:{x,y:1072,w:112,h:34},sink_box:{x:x+180,y:1072,w:96,h:34},route:[[x+112,1089],[x+180,1089]],physical_route:false})
}
for (const relation of relationBoxes) {
  const [start,end] = relation.route
  if (start[0] !== relation.source_box.x + relation.source_box.w || start[1] !== relation.source_box.y + relation.source_box.h/2 || end[0] !== relation.sink_box.x || end[1] !== relation.sink_box.y + relation.sink_box.h/2) throw new Error(`${relation.net_id}: semantic glyph does not meet its labeled endpoint boxes`)
}
mapping.visible_control_relation_geometry = relationBoxes
text(56,1142,'Read request · 48 bit',11,600,C.request,'start')
text(340,1142,'Read data · 264 bit',11,600,C.returning,'start')
text(625,1142,'Write beat · 176 bit',11,600,C.write,'start')
text(910,1142,'Write ack · 8 bit',11,600,C.ack,'start')
text(1615,1142,'Widths in bits · dashed borders group channels',11,500,C.muted,'end')
E.push('</svg>')
const svg=E.join('\n')
const svgBytes=Buffer.from(svg)
const png=new Resvg(svg,{fitTo:{mode:'width',value:1680}}).render().asPng()
fs.writeFileSync(path.join(output,'direct-plan-overview.svg'),svgBytes)
fs.writeFileSync(path.join(output,'direct-plan-overview.png'),png)
mapping.diagram_artifacts={svg_sha256:crypto.createHash('sha256').update(svgBytes).digest('hex'),png_sha256:crypto.createHash('sha256').update(png).digest('hex')}
fs.writeFileSync(path.join(output,'net-mapping.json'),JSON.stringify(mapping,null,2)+'\n')
console.log(JSON.stringify({output,plan:plan.id,instances:mod.instances.length,nets:mod.nets.length,data:memberIds.length-hidden.length,hiddenControl:hidden.length,coverage:`${memberIds.length}/${mod.nets.length}`},null,2))
