import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const root='samples/astra/gate-simd8'
const artifact=path.join(root,'artifacts/direct-schematic-v1')
const operationsBytes=fs.readFileSync(path.join(root,'operations.json'))
const operations=JSON.parse(operationsBytes)
const map=JSON.parse(fs.readFileSync(path.join(artifact,'net-map.json'),'utf8'))
const base=fs.readFileSync(path.join(artifact,'diagram.svg'),'utf8')
if(!base.endsWith('</svg>'))throw new Error('Base SVG is incomplete')
const svgHash=crypto.createHash('sha256').update(base).digest('hex')
const operationsHash=crypto.createHash('sha256').update(operationsBytes).digest('hex')
const color='#d64a36'
const esc=(s)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const slug=(s)=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
const outputs=[]
let step=0
for(const [name,[idText,description]] of Object.entries(operations)){
  step++
  const ids=String(idText).trim().split(/\s+/).filter(Boolean)
  if(!ids.length)throw new Error(`Operation phase has no Net IDs: ${name}`)
  const unknown=ids.filter(id=>!map.net_routes[id])
  if(unknown.length)throw new Error(`${name}: unknown Net IDs ${unknown.join(', ')}`)
  const selected=[...new Set(ids)]
  const segments=[]
  for(const id of selected){
    const route=map.net_routes[id]
    if(route.rendering==='shared_named_net_aliases')throw new Error(`${name}: operation lists control Net ${id}; explicit control overlay needed`)
    if(route.rendering==='fanout_trunk')segments.push(...route.segments)
    else segments.push(route.points)
  }
  const marks=segments.map((pts)=>`<path d="${pts.map((p,i)=>`${i?'L':'M'}${p[0]},${p[1]}`).join(' ')}" fill="none" stroke="${color}" stroke-width="6" opacity="0.56" stroke-linecap="round" stroke-linejoin="round"/>`).join('\n')
  const badgeText=name==='Select operation'?'MUX selection · all candidates shown; no single op active':`${name} — ${description}`
  const badge=`<g><rect x="970" y="11" width="490" height="31" rx="5" fill="#fff2ef" stroke="#dba59a"/><text x="984" y="31" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#8e3024">PHASE ${step} · ${esc(badgeText)}</text></g>`
  const svg=base.slice(0,-6)+`<g aria-label="Highlighted Nets for ${esc(name)}">${marks}</g>${badge}</svg>`
  const file=`${String(step).padStart(2,'0')}-${slug(name)}`
  const png=new Resvg(svg,{fitTo:{mode:'width',value:1600}}).render().asPng()
  fs.writeFileSync(path.join(artifact,`${file}.svg`),svg)
  fs.writeFileSync(path.join(artifact,`${file}.png`),png)
  const record={step,name,description,source_svg_sha256:svgHash,operations_sha256:operationsHash,png_sha256:crypto.createHash('sha256').update(png).digest('hex'),net_ids:selected,segment_count:segments.length,selected_net_count:selected.length,overlay_color:color,base_geometry_unchanged:true,source_hash:map.source_sha256}
  fs.writeFileSync(path.join(artifact,`${file}.json`),JSON.stringify(record,null,2)+'\n')
  outputs.push({file,name,nets:selected.length,segments:segments.length,png_sha256:record.png_sha256})
}
if(step!==5)throw new Error(`Expected the five declared operation phases, got ${step}`)
const index={status:'PASS_OPERATION_NET_SELECTION_AND_FIXED_BASE_GEOMETRY',fixture:map.fixture_revision,source_sha256:map.source_sha256,base_svg_sha256:svgHash,operations_sha256:operationsHash,phases:outputs}
fs.writeFileSync(path.join(artifact,'overlay-index.json'),JSON.stringify(index,null,2)+'\n')
console.log(JSON.stringify(index,null,2))
