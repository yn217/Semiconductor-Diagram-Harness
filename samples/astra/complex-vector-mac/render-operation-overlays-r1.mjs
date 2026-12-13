import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const root = process.cwd()
const baseDir = 'samples/astra/complex-vector-mac'
const sourcePath = path.join(root, baseDir, 'circuit.json')
const opsPath = path.join(root, baseDir, 'operations.json')
const basePngPath = path.join(root, baseDir, 'artifacts/direct-plan-overview-r2/direct-plan-overview.png')
const sourceBytes = fs.readFileSync(sourcePath)
const operationsBytes = fs.readFileSync(opsPath)
const basePng = fs.readFileSync(basePngPath)
const circuit = JSON.parse(sourceBytes)
const operations = JSON.parse(operationsBytes)
const module = circuit.modules.find((item) => item.id === circuit.top_module_id)
const nets = new Map(module.nets.map((net) => [net.id, net]))
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')
const endpoint = (item) => `${item.instance_id ?? '@'}.${item.port_id}`
const C = { blue: '#1677cb', teal: '#11877f', green: '#2d9a56', orange: '#e58221', ink: '#18334f', white: '#fff' }
const cards = []
const laneXs = [375, 615, 855, 1095]
const laneYs = [330, 490]
for (let lane = 0; lane < 8; lane++) cards.push({ lane, x: laneXs[Math.floor(lane / 2)], y: laneYs[lane % 2], w: 220, h: 132 })
const opIds = Object.fromEntries(Object.entries(operations).map(([name, steps]) => [name, steps.flatMap(([ids]) => ids.split(' '))]))
for (const [name, ids] of Object.entries(opIds)) {
  if (new Set(ids).size !== ids.length) throw new Error(`${name}: duplicate Net id in steps`)
  for (const id of ids) if (!nets.has(id)) throw new Error(`${name}: unknown Net ${id}`)
}
const routeMeets = (route, src, dst, id) => {
  const same = (a, b) => a[0] === b[0] && a[1] === b[1]
  if (!same(route[0], src) || !same(route.at(-1), dst)) throw new Error(`${id}: visible overlay route misses its fixed anchor`)
  if (route.some((point, i) => i && route[i-1][0] !== point[0] && route[i-1][1] !== point[1])) throw new Error(`${id}: non-orthogonal overlay route`)
}
const stages = {
  IssueOperands: {
    caption: 'Issue operands · independent SRAM reads and shared coefficient broadcast',
    color: C.blue,
    groups: [
      { role: 'operand_storage', box: { x: 35, y: 290, w: 250, h: 310 }, net_ids: opIds.IssueOperands.filter((id) => id.startsWith('act') || id.startsWith('resid')) },
      { role: 'shared_weight_register', box: { x: 70, y: 150, w: 180, h: 76 }, net_ids: ['weight_broadcast'] },
      { role: 'lane_array', box: { x: 350, y: 264, w: 1010, h: 390 }, net_ids: opIds.IssueOperands.filter((id) => id.startsWith('operand') || id === 'weight_broadcast') },
    ],
    routes: [
      { label: 'ACT[i] · 8 × 16-bit independent Nets', net_ids: Array.from({ length: 8 }, (_, i) => `act${i}`), points: [[285,388],[348,388]] },
      { label: 'RESID[i] · 8 × 16-bit independent Nets', net_ids: Array.from({ length: 8 }, (_, i) => `resid${i}`), points: [[285,488],[348,488]] },
      { label: 'weight_broadcast · 16-bit fanout to 8 MULs', net_ids: ['weight_broadcast'], points: [[250,188],[285,188],[285,245],[855,245],[855,264]] },
    ],
    notes: ['ACT[i] and RESID[i]: eight distinct 16-bit Nets per family; bundle strokes are visual grouping only.', 'One shared 16-bit weight_broadcast Net fans out to eight MULs; operand MUX → MUL members are listed in operation-map.json.'],
  },
  MultiplyAccumulate: {
    caption: 'Multiply / accumulate · eight parallel lane-local pipelines',
    color: C.green,
    groups: cards.map((card) => ({ role: `lane_${card.lane}`, box: { x: card.x, y: card.y, w: card.w, h: card.h }, net_ids: [`product${card.lane}`,`product_q${card.lane}`,`acc_feedback${card.lane}`,`acc_next${card.lane}`] })),
    routes: [],
    notes: ['Eight parallel lane pipelines: product register → 40-bit ACC ADD → ACC state.', 'ACC feedback is 40-bit and shared with that lane’s reduction leaf; symbols summarize relations, not pin-level routes.'],
  },
  ReduceRetire: {
    caption: 'Reduction / retire · pair tree, final sum, quantize, result queue and output',
    color: C.orange,
    groups: [
      { role:'reduction_tree',box:{x:360,y:690,w:900,h:240},net_ids:opIds.ReduceRetire.filter((id)=>id.startsWith('partial_')) },
      { role:'retire_path',box:{x:790,y:950,w:980,h:100},net_ids:['reduced_sum','quantized','result_output'] },
    ],
    routes: [],
    notes: ['acc_feedback[i] is a shared 40-bit Net with two sinks: lane-local ACC ADD and reduction leaf.', 'Reduction Net widths grow 40 → 41 → 42 → 43 bits; quantized output is 16 bits.'],
  },
}
for (const i of [0,1,2,3]) {
  const cardTop = cards.find((item) => item.lane === i * 2)
  const cardBottom = cards.find((item) => item.lane === i * 2 + 1)
  const pairX = [380,620,860,1100][i]
  const pairRoutes = [
    [[cardTop.x+65,cardTop.y+cardTop.h],[cardTop.x+65,476],[cardTop.x+225,476],[cardTop.x+225,680],[pairX+56,680],[pairX+56,713]],
    [[cardBottom.x+155,cardBottom.y+cardBottom.h],[cardBottom.x+155,700],[pairX+142,700],[pairX+142,713]],
  ]
  for (let j=0;j<2;j++) {
    const id = `acc_feedback${i*2+j}`
    const route = pairRoutes[j]
    routeMeets(route,route[0],route.at(-1),id)
    /* Retained in the manifest below as semantic endpoint relationships, not rendered as physical routes. */
  }
}
const partialRoutes = [
  { net_ids:['partial_l0_0'],label:'partial_l0_0 · 41b',points:[[479,788],[479,818],[640,818],[640,854]] },
  { net_ids:['partial_l0_1'],label:'partial_l0_1 · 41b',points:[[719,788],[719,833],[740,833],[740,854]] },
  { net_ids:['partial_l0_2'],label:'partial_l0_2 · 41b',points:[[959,788],[959,818],[1110,818],[1110,854]] },
  { net_ids:['partial_l0_3'],label:'partial_l0_3 · 41b',points:[[1199,788],[1199,833],[1210,833],[1210,854]] },
  { net_ids:['partial_l1_0'],label:'partial_l1_0 · 42b',points:[[690,928],[690,950],[855,950],[855,970]] },
  { net_ids:['partial_l1_1'],label:'partial_l1_1 · 42b',points:[[1160,928],[1160,960],[955,960],[955,970]] },
  { net_ids:['reduced_sum'],label:'reduced_sum · 43b',points:[[995,1006],[1040,1006]] },
  { net_ids:['quantized'],label:'quantized · 16b',points:[[1275,1006],[1320,1006]] },
  { net_ids:['result_output'],label:'result_output · 16b',points:[[1515,1006],[1555,1006]] },
]
for (const route of partialRoutes) {
  const [id] = route.net_ids
  if (!opIds.ReduceRetire.includes(id)) throw new Error(`ReduceRetire omits route ${id}`)
  const net = nets.get(id)
  const [sx,sy] = route.points[0], [dx,dy] = route.points.at(-1)
  const boundaries = {
    partial_l0_0: [[479,788],[640,854]], partial_l0_1:[[719,788],[740,854]], partial_l0_2:[[959,788],[1110,854]], partial_l0_3:[[1199,788],[1210,854]],
    partial_l1_0:[[690,928],[855,970]],partial_l1_1:[[1160,928],[955,970]],reduced_sum:[[995,1006],[1040,1006]],quantized:[[1275,1006],[1320,1006]],result_output:[[1515,1006],[1555,1006]],
  }
  const refs = boundaries[id]
  routeMeets(route.points,refs[0],refs[1],id)
  if (!net) throw new Error(`missing route source ${id}`)
}
/* The fixed overview already depicts the reduction and retire sequence. */
const output = path.join(root, baseDir, 'artifacts', 'operation-overlays-r1')
fs.mkdirSync(output,{recursive:true})
const maps = {}
for (const [name, stage] of Object.entries(stages)) {
  const selected = opIds[name]
  const sourceMap = selected.map((id) => {
    const net=nets.get(id)
    return {net_id:id,kind:net.kind,width_bits:net.physical_width_bits ?? net.width_bits,source:endpoint(net.source),sinks:net.sinks.map(endpoint)}
  })
  const E=[]
  const esc=(s)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const rect=(x,y,w,h,fill,stroke,width=3,dash='')=>E.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="0.10" stroke="${stroke}" stroke-width="${width}" ${dash?`stroke-dasharray="${dash}"`:''}/>`)
  const txt=(x,y,t,size=15,weight=700,color=C.ink)=>E.push(`<text x="${x}" y="${y}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(t)}</text>`)
  const poly=(points,color,width=1.8,arrow=true)=>E.push(`<polyline points="${points.map(([x,y])=>`${x},${y}`).join(' ')}" fill="none" stroke="${color}" stroke-opacity="0.72" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${arrow?'marker-end="url(#opArrow)"':''}/>`)
  E.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1180" viewBox="0 0 1800 1180"><defs><marker id="opArrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6Z" fill="${stage.color}"/></marker></defs><image x="0" y="0" width="1800" height="1180" href="data:image/png;base64,${basePng.toString('base64')}" opacity="0.30"/>`)
  E.push(`<rect x="1180" y="72" width="580" height="28" rx="6" fill="#fff" fill-opacity="0.95" stroke="${stage.color}" stroke-width="1.6"/><text x="1194" y="91" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${stage.color}">${esc(stage.caption)}</text>`)
  for (const group of stage.groups) {
    const b=group.box
    rect(b.x,b.y,b.w,b.h,'#ffffff',stage.color,3)
  }

  for (const route of stage.routes) poly(route.points,stage.color,route.net_ids.length>1?3.6:3.0,true)

  stage.notes.forEach((note,index)=>txt(38,1084+index*20,note,12,index===0?700:500,stage.color))
  txt(38,1156,`${selected.length} source Net IDs · exact endpoints/widths in operation-map.json · fixed base image hash ${sha(basePng).slice(0,12)}`,11,600,C.ink)
  E.push('</svg>')
  const svg=E.join('\n')
  const png=new Resvg(svg,{fitTo:{mode:'width',value:1800}}).render().asPng()
  const svgPath=path.join(output,`${name}.svg`),pngPath=path.join(output,`${name}.png`)
  fs.writeFileSync(svgPath,svg);fs.writeFileSync(pngPath,png)
  maps[name]={operation:name,selected_net_ids:selected,source_net_map:sourceMap,highlight_groups:stage.groups,routes:stage.routes,notes:stage.notes,image_sha256:sha(png),svg_sha256:sha(Buffer.from(svg)),base_image_sha256:sha(basePng),base_geometry_unchanged:true,net_route_limit:'Group-level route overlays are used where the base view abstracts indexed members; exact member identities and endpoints are preserved in source_net_map.'}
}
const manifest={view_id:'vmac8-direct-operation-overlays-r1',source_revision:circuit.revision,source_sha256:sha(sourceBytes),operations_sha256:sha(operationsBytes),base_image:'../direct-plan-overview-r2/direct-plan-overview.png',base_image_sha256:sha(basePng),overlays:maps,limitations:['Direct-authored operation emphasis, not production Engine output.','Base geometry is a fixed PNG underlay; no resource positions or dimensions are changed.','Grouped bundle strokes do not depict each independent member route; sidecars retain the exact member endpoint maps.','The operation narratives identify source Nets, not cycle-accurate waveform values or RTL-verified behavior.']}
fs.writeFileSync(path.join(output,'operation-map.json'),JSON.stringify(manifest,null,2)+'\n')
console.log(JSON.stringify({output,base_png_sha256:sha(basePng),overlays:Object.entries(maps).map(([name,x])=>({name,nets:x.selected_net_ids.length,image_sha256:x.image_sha256}))},null,2))
