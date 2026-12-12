// PoC: libavoid (libavoid-js, orthogonal connector routing) as a drop-in
// router for the harness placement. Node rectangles and pin positions are
// taken from an existing layout (default: the own engine's automatic layout
// in samples/placement), only the wires are re-routed.
// Usage: node scripts/poc/libavoid.js EXAMPLE [OUT_DIR] [LAYOUT_JSON|''] [hyperedge|pins]
// 'pins' reproduces the first attempt (one connector per sink, a fresh pin
// class per use): libavoid falls back to straight diagonal lines for the
// connectors it cannot attach, which is the defect seen in the review.
import { readFileSync } from 'node:fs'
import { AvoidLib } from 'libavoid-js'
import { load, clean, toRoutes, measure, save, labelSize, key } from './common.js'
import { pen } from '../../harness/layout.js'
import { segments, overlaps } from '../../harness/geometry.js'

const [ex = 'detail', out = 'runs/poc', file = '', variant = 'hyperedge'] = process.argv.slice(2)
const { top, nets } = load(ex)
const base = JSON.parse(readFileSync(file || 'samples/placement/' + ex + '-auto.layout.json'))
await AvoidLib.load()
const A = AvoidLib.getInstance()
const t0 = performance.now()
const router = new A.Router(A.RouterFlag.OrthogonalRouting)
router.setRoutingParameter(A.RoutingParameter.shapeBufferDistance, 14)
router.setRoutingParameter(A.RoutingParameter.idealNudgingDistance, 10)
router.setRoutingParameter(A.RoutingParameter.segmentPenalty, 50)
router.setRoutingParameter(A.RoutingParameter.crossingPenalty, 200)
router.setRoutingOption(A.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes, true)
router.setRoutingOption(A.RoutingOption.nudgeSharedPathsWithCommonEndPoint, false)
router.setRoutingOption(A.RoutingOption.improveHyperedgeRoutesMovingJunctions, true)

const shapes = new Map()
let cls = 1
const pinOf = new Map()
for (const [id, r] of Object.entries(base.node_rects)) shapes.set(id, router.addShape({ x: r.x, y: r.y, width: r.w, height: r.h }))
function pin(endKey) {
  // libavoid pins are exclusive (one connector each): a fresh class per use.
  if (false && pinOf.has(endKey)) return pinOf.get(endKey)
  const id = endKey.split('.')[0]
  const r = base.node_rects[id]
  const [px, py] = base.port_positions[endKey]
  const fx = (px - r.x) / r.w,
    fy = (py - r.y) / r.h
  const dir =
    Math.abs(fx) < 1e-6 ? A.ConnDirFlag.ConnDirLeft : Math.abs(fx - 1) < 1e-6 ? A.ConnDirFlag.ConnDirRight : Math.abs(fy) < 1e-6 ? A.ConnDirFlag.ConnDirUp : A.ConnDirFlag.ConnDirDown
  const c = cls++
  shapes.get(id).addPin({ classId: c, x: Math.min(1, Math.max(0, fx)), y: Math.min(1, Math.max(0, fy)), directions: dir })
  pinOf.set(endKey, c)
  return c
}
// Multi-sink nets are hyperedges: source -> junction -> each sink, and
// libavoid may move the junction (improveHyperedgeRoutesMovingJunctions).
const conns = []
for (const n of nets) {
  const src = { shape: shapes.get(n.source.instance_id), pin: pin(key(n.source)) }
  if (n.sinks.length === 1 || variant === 'pins') {
    if (variant === 'pins') {
      conns.push({ net: n, parts: n.sinks.map((s) => ({ sink: s, c: router.addConnector({ shape: shapes.get(n.source.instance_id), pin: pin(key(n.source)) }, { shape: shapes.get(s.instance_id), pin: pin(key(s)) }) })) })
      continue
    }
    const s = n.sinks[0]
    conns.push({ net: n, parts: [{ sink: s, c: router.addConnector(src, { shape: shapes.get(s.instance_id), pin: pin(key(s)) }) }] })
    continue
  }
  const [px, py] = base.port_positions[key(n.source)]
  const r = base.node_rects[n.source.instance_id]
  const j = router.addJunction({ x: px + (px === r.x + r.w ? 14 : 0), y: py + (py === r.y + r.h ? 14 : 0) })
  const trunk = router.addConnector(src, { junction: j })
  conns.push({ net: n, trunk, parts: n.sinks.map((s) => ({ sink: s, c: router.addConnector({ junction: j }, { shape: shapes.get(s.instance_id), pin: pin(key(s)) }) })) })
}
router.processTransaction()
const pts = (c) => c.displayRoute().map((p) => [p.x, p.y])
const perSink = conns.flatMap(({ net, trunk, parts }) =>
  parts.map(({ sink, c }) => ({
    net_id: net.id,
    sink,
    points: clean(trunk ? [...pts(trunk), ...pts(c)] : pts(c)),
    stroke: pen(net.physical_width_bits),
  })),
)
const ms = Math.round(performance.now() - t0)
router.delete()
const routes = toRoutes(top, perSink)
// Labels: longest free segment, either side (same rule family as layout.js).
const placed = [...Object.values(base.node_rects)]
for (const r of routes) {
  const net = nets.find((n) => n.id === r.net_id)
  const { w, h } = labelSize(net)
  const segs = segments(r.points).sort((a, b) => Math.abs(b[1][0] - b[0][0]) + Math.abs(b[1][1] - b[0][1]) - (Math.abs(a[1][0] - a[0][0]) + Math.abs(a[1][1] - a[0][1])))
  const cands = segs.flatMap(([[x, y], [u, v]]) =>
    [0.5, 0.35, 0.65].flatMap((f) =>
      [-1, 1].map((sg) => {
        const cx = x + (u - x) * f,
          cy = y + (v - y) * f
        return { x: cx - w / 2 + (x === u ? sg * (w / 2 + 6) : 0), y: cy - h / 2 + (y === v ? sg * (h / 2 + 5) : 0), w, h }
      }),
    ),
  )
  r.label = cands.find((c) => !placed.some((o) => overlaps(o, c))) ?? cands[0]
  placed.push(r.label)
}
const l = { ...base, id: 'libavoid', routes, port_positions: base.port_positions }
const result = { library: 'libavoid-js 0.5.0', variant, placement: 'own engine (auto)', example: ex, ms, ...measure(top, l) }
save(out, ex + '-libavoid' + (variant === 'pins' ? '-pins' : ''), top, l, result)
console.log(JSON.stringify(result))
