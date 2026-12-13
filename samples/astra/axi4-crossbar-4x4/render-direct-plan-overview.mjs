import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const root = process.cwd()
const planPath = 'samples/astra/diagram-planning-contract/axi4-overview.json'
const plan = JSON.parse(fs.readFileSync(path.join(root, planPath), 'utf8'))
const circuitBytes = fs.readFileSync(path.join(root, plan.source.path))
const circuit = JSON.parse(circuitBytes)
const mod = circuit.modules.find((item) => item.id === plan.source.module_id)
const netById = new Map(mod.nets.map((net) => [net.id, net]))
const output = path.join(root, 'samples/astra/axi4-crossbar-4x4/artifacts/direct-plan-overview')
fs.mkdirSync(output, { recursive: true })

const end = (terminal) => `${terminal.instance_id ?? '@'}.${terminal.port_id}`
const familyByChannel = new Map()
for (const channel of ['aw', 'ar', 'w', 'b', 'r']) {
  const families = plan.interfaces.filter((family) => family.id.startsWith(`${channel}_`))
  if (families.length !== 4) throw new Error(`${channel}: expected four row/column families, found ${families.length}`)
  familyByChannel.set(channel, families)
}
const visibleIds = plan.interfaces.flatMap((family) => family.members.map((member) => member.net_id))
const allIds = [...visibleIds, ...plan.singleton_nets, ...plan.hidden_semantic_nets]
if (new Set(allIds).size !== allIds.length || allIds.length !== mod.nets.length || mod.nets.some((net) => !allIds.includes(net.id))) throw new Error(`Plan source coverage ${allIds.length}/${mod.nets.length}`)
if (visibleIds.length !== 80 || plan.singleton_nets.length !== 101) throw new Error(`expected 80 indexed + 101 remaining Nets, got ${visibleIds.length}+${plan.singleton_nets.length}`)

const expectedWidth = { aw: 54, ar: 54, w: 145, b: 6, r: 135 }
for (const channel of ['aw', 'ar', 'w', 'b', 'r']) {
  const response = channel === 'b' || channel === 'r'
  for (let owner = 0; owner < 4; owner++) {
    const family = familyByChannel.get(channel).find((item) => item.id === (response ? `${channel}_s${owner}_managers` : `${channel}_m${owner}_targets`))
    if (!family || family.members.length !== 4) throw new Error(`${channel}/${owner}: invalid matrix family`)
    for (let peer = 0; peer < 4; peer++) {
      const member = family.members.find((item) => item.index === peer)
      const netId = response ? `s${owner}_${channel}_to_m${peer}` : `m${owner}_${channel}_to_s${peer}`
      const net = netById.get(netId)
      if (!member || member.net_id !== netId || !net || net.physical_width_bits !== expectedWidth[channel]) throw new Error(`${netId}: invalid matrix cell/width`)
      if (member.endpoint_array_index_map.length !== 2 || member.endpoint_array_index_map.some((mapping) => ![end(net.source), ...net.sinks.map(end)].includes(mapping.endpoint))) throw new Error(`${netId}: endpoint array map does not match Circuit IR`)
    }
  }
}

const mapping = {
  diagram_id: 'axi4-4x4-five-channel-connectivity-overview',
  plan_id: plan.id,
  plan_sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(root, planPath))).digest('hex'),
  source_revision: circuit.revision,
  source_sha256: crypto.createHash('sha256').update(circuitBytes).digest('hex'),
  source_origin: plan.source.origin,
  view_purpose: plan.view.purpose,
  view_scope: plan.view.scope,
  instance_count: mod.instances.length,
  net_count: mod.nets.length,
  indexed_net_count: visibleIds.length,
  singleton_net_count: plan.singleton_nets.length,
  matrix_cells: Object.fromEntries(['aw', 'ar', 'w', 'b', 'r'].map((channel) => [channel, familyByChannel.get(channel).flatMap((family) => family.members.map((member) => {
    const net = netById.get(member.net_id)
    return { net_id: member.net_id, width_bits: net.physical_width_bits, source: end(net.source), sinks: net.sinks.map(end), member_index: member.index, endpoint_array_index_map: member.endpoint_array_index_map }
  }))])),
  singleton_nets: plan.singleton_nets.map((id) => {
    const net = netById.get(id)
    return { net_id: id, width_bits: net.physical_width_bits, kind: net.kind, source: end(net.source), sinks: net.sinks.map(end) }
  }),
  drawing_semantics: {
    each_matrix_dot_is_one_independent_candidate_net_path: true,
    matrix_dots_are_not_electrically_joined: true,
    matrix_is_not_a_claim_of_one_physical_central_crossbar_instance: true,
    only_80_manager_target_channel_nets_are_drawn_as_matrix_cells: true,
    remaining_101_nets_are_indexed_in_sidecar_and_resource_groups_are_summarized: true,
    decerr_resource_group_is_not_a_new_single_box_instance: true,
  },
  limits: [
    'Synthetic AXI4 proposal; not RTL, assertion, or protocol sign-off.',
    'Payload-only Circuit IR omits explicit VALID/READY connectivity.',
    'Overview matrix marks independent candidate Net pairs; it does not depict simultaneous grants, sparse decode policy, or detailed channel arbitration.',
    '101 internal/boundary Nets retain exact endpoints in the sidecar but are not individually routed in this overview.',
    'No cycle-accurate implementation behavior, same-ID ordering mechanism, unaligned width conversion, or performance guarantee is proven.',
  ],
}

const C = { ink: '#173450', muted: '#526c86', paper: '#fff', band: '#edf3f9', frame: '#9aaec2', aw: '#3971a6', ar: '#248780', w: '#c07a2c', b: '#80639b', r: '#a34c4c', manager: '#e9f1fa', target: '#eef4ec', decerr: '#f7edf0', cell: '#fff' }
const E = []
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const rect = (x,y,w,h,fill=C.paper,stroke=C.ink,r=8,sw=1.7,dash='') => E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash?`stroke-dasharray="${dash}"`:''}/>`)
const text = (x,y,s,size=14,weight=500,fill=C.ink,anchor='middle') => E.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`)
const palette = { aw: C.aw, ar: C.ar, w: C.w, b: C.b, r: C.r }
E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1840" height="1330" viewBox="0 0 1840 1330"><rect width="1840" height="1330" fill="${C.paper}"/>`)
rect(0,0,1840,88,C.band,'none',0,0)
text(32,38,'AXI4 crossbar proposal · 4 managers × 4 subordinates',27,700,C.ink,'start')
text(32,67,'Five independent channel relations · 40-bit address · 128-bit managers · target data width: 128 / 128 / 64 / 64 bit',14,500,C.muted,'start')
text(1808,36,'ARCHITECTURE OVERVIEW',14,700,C.muted,'end')
text(1808,62,'78 resources · 181 Nets',12,500,C.muted,'end')

text(920,119,'MANAGER ↔ TARGET CHANNEL MEMBERSHIP · EACH DOT IS ONE DISTINCT NET, NOT A JOIN',13,700,C.muted)
const channels = [
  { id: 'aw', name: 'AW', width: 54, from: 'M', to: 'S', forward: true, color: C.aw, explanation: 'Address decode → target AW arbiter' },
  { id: 'ar', name: 'AR', width: 54, from: 'M', to: 'S', forward: true, color: C.ar, explanation: 'Address decode → target AR arbiter' },
  { id: 'w', name: 'W', width: 145, from: 'M', to: 'S', forward: true, color: C.w, explanation: 'AW-order token W router → target W arbiter' },
  { id: 'b', name: 'B', width: 6, from: 'S', to: 'M', forward: false, color: C.b, explanation: 'Target B ID demux → manager B merge' },
  { id: 'r', name: 'R', width: 135, from: 'S', to: 'M', forward: false, color: C.r, explanation: 'Target R ID demux → manager R merge' },
]
const cardW = 344
for (let ci=0; ci<channels.length; ci++) {
  const ch=channels[ci], x=30+ci*362, y=140
  rect(x,y,cardW,438,'#fbfcfe',C.frame,10,1.5)
  text(x+18,y+29,`${ch.name} · ${ch.width} bit`,18,700,ch.color,'start')
  text(x+18,y+52,`${ch.from} → ${ch.to} · 4 × 4`,12,600,C.muted,'start')
  text(x+18,y+78,ch.explanation,10,500,C.muted,'start')
  const left=x+88, top=y+131, pitch=48
  for(let i=0;i<4;i++){
    text(left-18,top+i*pitch+5,`${ch.from}${i}`,11,700,C.ink,'end')
    text(left+i*pitch,top-22,`${ch.to}${i}`,11,700,C.ink)
  }
  for(let row=0;row<4;row++) for(let col=0;col<4;col++) {
    const cx=left+col*pitch, cy=top+row*pitch
    rect(cx-9,cy-9,18,18,C.cell,ch.color,9,1.5)
    E.push(`<circle cx="${cx}" cy="${cy}" r="3.5" fill="${ch.color}"/>`)
  }
  text(x+cardW/2,y+356,'16 distinct Net IDs',12,700,ch.color)
  text(x+cardW/2,y+379,'independent pair candidates',10,500,C.muted)
  text(x+cardW/2,y+412,'arbitration / ID steering is elsewhere',10,500,C.muted)
}

// Resource arrays are summarized by their real role group; no extra "central crossbar" instance is invented.
text(920,614,'REPEATED RESOURCE ARRAYS · GROUP SUMMARIES, NOT NEW HARDWARE INSTANCES',13,700,C.muted)
for(let i=0;i<4;i++){
  const x=30+i*452
  rect(x,635,432,160,C.manager,'#8da8c4',9,1.5,'7 4')
  text(x+16,660,`MANAGER ${i}`,15,700,C.ink,'start')
  text(x+16,685,'3 ingress queues · AW/AR decode + ID extension',11,500,C.muted,'start')
  text(x+16,707,'AW-order route FIFO · W target router',11,500,C.muted,'start')
  text(x+16,729,'B/R response merge · B/R holding queues',11,500,C.muted,'start')
  text(x+16,765,`11 source resources · manager index ${i}`,10,600,C.ink,'start')
}
for(let i=0;i<4;i++){
  const x=30+i*452
  rect(x,812,432,145,C.target,'#91a986',9,1.5,'7 4')
  text(x+16,838,`SUBORDINATE ${i} · ${i<2?128:64}-bit data`,15,700,C.ink,'start')
  text(x+16,863,'AW/AR/W arbitration · W/R width handling',11,500,C.muted,'start')
  text(x+16,885,'B/R response ID demultiplexing',11,500,C.muted,'start')
  text(x+16,927,`7 source resources · target index ${i}`,10,600,C.ink,'start')
}

rect(30,979,1780,197,C.decerr,'#b9939e',10,1.5,'7 4')
text(50,1007,'UNMAPPED ADDRESS · ONE SHARED DECERR RESOURCE GROUP',14,700,C.ink,'start')
text(50,1035,'Four manager AW / AR / W routes enter separate error arbiters; one responder drains W through WLAST and returns DECERR B / zero-data R through ID demultiplexers.',12,500,C.muted,'start')
const errorLabels=[
  'error_aw_arb · error_ar_arb · error_w_arb',
  'decerr_responder · AW / AR / W handling',
  'error_b_demux · error_r_demux',
]
for(let i=0;i<3;i++){
  const x=60+i*570
  rect(x,1060,530,72,'#fff', '#b9939e',7,1.3)
  text(x+265,1088,errorLabels[i],12,650,C.ink)
  text(x+265,1112,i===0?'4 indexed manager inputs':i===1?'one logical responder; timing is unspecified':'B / R routed by appended manager tag',10,500,C.muted)
}
text(920,1208,'80 matrix Net paths + 20 DECERR Net relations summarized; all 181 exact endpoints are retained in net-mapping.json.',11,500,C.muted)
text(920,1231,'Matrix cells are independent top-level Net relationships, not electrical joins, grants in one cycle, or a single physical crossbar block.',11,500,C.muted)
text(30,1296,'Synthetic architecture evaluation proposal · payload-only IR omits VALID/READY wires · operation detail and 101 non-matrix Nets are not expanded here',11,500,C.muted,'start')
E.push('</svg>')

const svg=E.join('\n')
const svgBytes=Buffer.from(svg)
const png=new Resvg(svg,{fitTo:{mode:'width',value:1840}}).render().asPng()
fs.writeFileSync(path.join(output,'direct-plan-overview.svg'),svgBytes)
fs.writeFileSync(path.join(output,'direct-plan-overview.png'),png)
mapping.diagram_artifacts={svg_sha256:crypto.createHash('sha256').update(svgBytes).digest('hex'),png_sha256:crypto.createHash('sha256').update(png).digest('hex')}
fs.writeFileSync(path.join(output,'net-mapping.json'),JSON.stringify(mapping,null,2)+'\n')
console.log(JSON.stringify({output:path.relative(root,output),instances:mod.instances.length,nets:mod.nets.length,indexedNets:visibleIds.length,singletonNets:plan.singleton_nets.length,matrixCells:80,coverage:`${allIds.length}/${mod.nets.length}`,pngSha256:mapping.diagram_artifacts.png_sha256},null,2))
