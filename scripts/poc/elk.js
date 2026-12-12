// PoC: ELK (elkjs, layered + orthogonal routing) on a harness Circuit IR.
// Usage: node scripts/poc/elk.js EXAMPLE [OUT_DIR]
import ELK from 'elkjs/lib/elk.bundled.js'
import { load, textSize, labelSize, clean, toRoutes, measure, save, headingRects, key } from './common.js'
import { pen } from '../../harness/layout.js'
import { gatePins } from '../../harness/gates.js'

// variant 'base': ELK defaults (port sides only). 'tuned': gate symbol pins
// fixed (FIXED_POS, SEL 0/1 kept), feedback edges declared last and broken
// by model order, post compaction.
const [ex = 'detail', out = 'runs/poc', variant = 'base'] = process.argv.slice(2)
const tuned = variant === 'tuned'
const { top, nets, structure } = load(ex)
const feedback = new Set(structure.feedback.nets)
const t0 = performance.now()

const owner = new Map()
for (const g of top.groups) for (const id of g.member_ids) owner.set(id, g.id)
const used = new Set(nets.flatMap((n) => [key(n.source), ...n.sinks.map(key)]))
function node(n) {
  const { w, h } = textSize(n)
  const ports = n.ports
    .filter((p) => used.has(n.id + '.' + p.id))
    .map((p) => {
      const k = n.id + '.' + p.id
      const fb = nets.some((x) => x.sinks.some((s) => key(s) === k && feedback.has(x.id + '>' + k)))
      const port = {
        id: k,
        width: 0,
        height: 0,
        layoutOptions: { 'elk.port.side': p.direction === 'out' ? 'EAST' : fb ? 'SOUTH' : 'WEST' },
      }
      const g = tuned && n.gate ? gatePins(n, top.nets)[k] : null
      if (g) Object.assign(port, { x: g.side === 'left' ? 0 : w, y: h / 2 + g.offset })
      return port
    })
  return {
    id: n.id,
    width: w,
    height: h,
    ports,
    layoutOptions: {
      'elk.portConstraints': tuned && n.gate ? 'FIXED_POS' : 'FIXED_SIDE',
      'elk.nodeSize.constraints': 'PORTS MINIMUM_SIZE',
      'elk.nodeSize.minimum': '(' + w + ',' + h + ')',
      'elk.spacing.portPort': '16',
    },
  }
}
const children = top.groups.map((g) => ({
  id: 'group:' + g.id,
  children: top.instances.filter((n) => owner.get(n.id) === g.id).map(node),
  layoutOptions: { 'elk.padding': '[top=22,left=7,bottom=7,right=7]' },
}))
children.push(...top.instances.filter((n) => !owner.has(n.id)).map(node))
const ordered = tuned ? [...nets].sort((a, b) => Number(a.sinks.some((s) => feedback.has(a.id + '>' + key(s)))) - Number(b.sinks.some((s) => feedback.has(b.id + '>' + key(s))))) : nets
const edges = ordered.flatMap((n) =>
  n.sinks.map((s, i) => ({
    id: n.id + '#' + i,
    sources: [key(n.source)],
    targets: [key(s)],
    labels: [{ text: String(n.physical_width_bits), width: labelSize(n).w, height: 14 }],
  })),
)
const graph = {
  id: 'root',
  layoutOptions: {
    'elk.algorithm': 'layered',
    'elk.direction': 'RIGHT',
    'elk.edgeRouting': 'ORTHOGONAL',
    'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    'elk.layered.spacing.nodeNodeBetweenLayers': '44',
    'elk.spacing.nodeNode': '24',
    'elk.spacing.edgeNode': '14',
    'elk.spacing.edgeEdge': '10',
    'elk.layered.feedbackEdges': 'true',
    'elk.edgeLabels.placement': 'CENTER',
    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    ...(tuned
      ? {
          'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER',
          'elk.layered.compaction.postCompaction.strategy': 'EDGE_LENGTH',
          'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
        }
      : {}),
  },
  children,
  edges,
}
const elk = new ELK()
const res = await elk.layout(graph)
const ms = Math.round(performance.now() - t0)

// Absolute coordinates.
const node_rects = {},
  group_rects = {},
  port_positions = {},
  abs = new Map([['root', [0, 0]]])
function walk(n, ox, oy) {
  for (const c of n.children ?? []) {
    const x = ox + c.x,
      y = oy + c.y
    abs.set(c.id, [x, y])
    if (c.id.startsWith('group:')) group_rects[c.id.slice(6)] = { x, y, w: c.width, h: c.height }
    else {
      node_rects[c.id] = { x, y, w: c.width, h: c.height }
      for (const p of c.ports ?? []) port_positions[p.id] = [x + p.x, y + p.y]
    }
    walk(c, x, y)
  }
}
walk(res, 0, 0)
// Same 0.5 px grid as the routes (clean() in common.js).
const half = (v) => Math.round(v * 2) / 2
for (const r of [...Object.values(node_rects), ...Object.values(group_rects)]) for (const k of ['x', 'y', 'w', 'h']) r[k] = half(r[k])
for (const k of Object.keys(port_positions)) port_positions[k] = port_positions[k].map(half)
const perSink = []
function edgesOf(n, ox, oy) {
  for (const e of n.edges ?? []) {
    const [base, i] = e.id.split('#')
    const net = nets.find((x) => x.id === base)
    // elkjs reports sections relative to the edge's container.
    const c = e.container && abs.has(e.container) ? abs.get(e.container) : [ox, oy]
    const s = e.sections[0]
    const pts = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map((p) => [c[0] + p.x, c[1] + p.y])
    const lab = e.labels?.[0]
    perSink.push({
      net_id: base,
      sink: net.sinks[Number(i)],
      points: clean(pts),
      stroke: pen(net.physical_width_bits),
      label: lab ? { x: c[0] + lab.x, y: c[1] + lab.y, w: lab.width, h: lab.height } : null,
    })
  }
  for (const ch of n.children ?? []) edgesOf(ch, ...abs.get(ch.id))
}
edgesOf(res, 0, 0)
const routes = toRoutes(top, perSink)
routes.forEach((r) => (r.label = perSink.find((p) => p.net_id === r.net_id && (!r.sink || p.sink === r.sink))?.label ?? { x: r.points[0][0], y: r.points[0][1] - 16, w: 16, h: 14 }))
const l = {
  schema_version: '0.1',
  id: 'elk',
  circuit_revision: 'poc',
  units: 'px',
  view_kind: 'datapath',
  node_rects,
  group_rects,
  heading_rects: headingRects(top, group_rects),
  port_positions,
  routes,
}
const result = { library: 'elkjs 0.12.2', variant, example: ex, ms, ...measure(top, l) }
save(out, ex + '-elk-' + variant, top, l, result)
console.log(JSON.stringify(result))
