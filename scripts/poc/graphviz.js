// PoC (P2): Graphviz dot (WASM build) with clusters and orthogonal splines.
// dot's ortho router ignores ports, so sinks/sources attach wherever dot
// puts them; port_positions are taken from the routed end points. Graphviz's
// own SVG is saved next to the converted harness rendering.
// Usage: node scripts/poc/graphviz.js EXAMPLE [OUT_DIR]
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Graphviz } from '@hpcc-js/wasm-graphviz'
import { load, textSize, clean, measure, save, headingRects, key } from './common.js'
import { pen } from '../../harness/layout.js'

const [ex = 'detail', out = 'runs/poc'] = process.argv.slice(2)
const { top, nets } = load(ex)
const gv = await Graphviz.load()
const t0 = performance.now()
const q = (s) => '"' + s + '"'
const owner = new Map()
for (const g of top.groups) for (const id of g.member_ids) owner.set(id, g.id)
const nodeLine = (n) => {
  const { w, h } = textSize(n)
  return `${q(n.id)} [shape=box fixedsize=true width=${w / 72} height=${h / 72} label=""];`
}
const lines = ['digraph G {', 'rankdir=LR; splines=ortho; nodesep=0.33; ranksep=0.6; node [margin=0];']
for (const g of top.groups) {
  lines.push(`subgraph ${q('cluster_' + g.id)} { margin=8;`)
  for (const n of top.instances.filter((n) => owner.get(n.id) === g.id)) lines.push(nodeLine(n))
  lines.push('}')
}
for (const n of top.instances.filter((n) => !owner.has(n.id))) lines.push(nodeLine(n))
for (const n of nets) for (const s of n.sinks) lines.push(`${q(n.source.instance_id)} -> ${q(s.instance_id)} [id=${q(n.id + '#' + key(s))}];`)
lines.push('}')
const json = JSON.parse(gv.layout(lines.join('\n'), 'json', 'dot'))
const gsvg = gv.layout(lines.join('\n'), 'svg', 'dot')
const ms = Math.round(performance.now() - t0)
const H = Number(json.bb.split(',')[3])
const P = (x, y) => [Number(x), H - Number(y)]
const node_rects = {},
  group_rects = {}
for (const o of json.objects ?? []) {
  if (o.name?.startsWith('cluster_')) {
    const [x0, y0, x1, y1] = o.bb.split(',').map(Number)
    group_rects[o.name.slice(8)] = { x: x0, y: H - y1, w: x1 - x0, h: y1 - y0 }
  } else if (o.pos) {
    const [cx, cy] = P(...o.pos.split(','))
    const w = Number(o.width) * 72,
      h = Number(o.height) * 72
    node_rects[o.name] = { x: cx - w / 2, y: cy - h / 2, w, h }
  }
}
// Edge geometry: "e,x,y p0 p1 p2 p3 ..." (cubic segments; ortho output is
// piecewise linear, so the knots are every third point).
const port_positions = {},
  routes = [],
  srcSeen = new Map()
for (const e of json.edges ?? []) {
  const [net_id, sinkKey] = e.id.split('#')
  const net = nets.find((n) => n.id === net_id)
  const parts = e.pos.split(' ')
  const tip = parts[0].startsWith('e,') ? P(...parts.shift().slice(2).split(',')) : null
  const pts = parts.map((p) => P(...p.split(',')))
  const knots = pts.filter((_, i) => i % 3 === 0)
  if (tip) knots.push(tip)
  const path = clean(knots)
  const srcKey = key(net.source)
  if (!srcSeen.has(srcKey)) srcSeen.set(srcKey, path[0])
  port_positions[srcKey] = srcSeen.get(srcKey)
  port_positions[sinkKey] = path.at(-1)
  const r = { net_id, points: path, stroke: pen(net.physical_width_bits), label: { x: path[0][0] + 2, y: path[0][1] - 16, w: 16, h: 14 } }
  if (net.sinks.length > 1) r.sink = net.sinks.find((s) => key(s) === sinkKey)
  routes.push(r)
}
const l = { schema_version: '0.1', id: 'graphviz', circuit_revision: 'poc', units: 'px', view_kind: 'datapath', node_rects, group_rects, heading_rects: headingRects(top, group_rects), port_positions, routes }
const sourcesWithSplitStart = [...new Set(routes.map((r) => r.net_id))].filter((id) => {
  const rs = routes.filter((r) => r.net_id === id)
  return new Set(rs.map((r) => r.points[0].join())).size > 1
}).length
const result = { library: 'graphviz 14 (@hpcc-js/wasm-graphviz 1.32.1)', example: ex, ms, port_constraints: 'ignored by splines=ortho', nets_with_split_source: sourcesWithSplitStart, ...measure(top, l) }
mkdirSync(out, { recursive: true })
writeFileSync(join(out, ex + '-graphviz.native.svg'), gsvg)
save(out, ex + '-graphviz', top, l, result)
console.log(JSON.stringify(result))
