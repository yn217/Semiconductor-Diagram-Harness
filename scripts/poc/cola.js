// PoC (P1): libcola/libvpsc (WebCola port) as a graph compaction pass.
// Groups are macro blocks (their members move rigidly); macro blocks and
// free nodes are pulled towards the drawing centre by FACTOR, then VPSC
// removes the overlaps again with the required clearances. The result is
// routed by libavoid (scripts/poc/libavoid.js).
// Usage: node scripts/poc/cola.js EXAMPLE [OUT_DIR] [FACTOR] [BASE_LAYOUT|''] [order|overlap]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import cola from 'webcola'
import { load } from './common.js'
import { width } from '../../harness/layout.js'

const [ex = 'detail', out = 'runs/poc', factor = '0.6', file = ''] = process.argv.slice(2)
const f = Number(factor)
const { top } = load(ex)
const base = JSON.parse(readFileSync(file || 'samples/placement/' + ex + '-auto.layout.json'))
const t0 = performance.now()
const owner = new Map()
for (const g of top.groups) for (const id of g.member_ids) owner.set(id, g.id)
// Clearances: room for an arrow and a bus label between blocks.
const PAD_X = 22,
  PAD_Y = 14
const blocks = []
for (const [g, r] of Object.entries(base.group_rects)) blocks.push({ id: g, group: true, r })
for (const [id, r] of Object.entries(base.node_rects)) if (!owner.has(id) || !base.group_rects[owner.get(id)]) blocks.push({ id, group: false, r })
const cx = blocks.reduce((s, b) => s + b.r.x + b.r.w / 2, 0) / blocks.length
const cy = blocks.reduce((s, b) => s + b.r.y + b.r.h / 2, 0) / blocks.length
// mode 'overlap': cola.removeOverlaps (VPSC with its own generated order).
// mode 'order' (default): VPSC Solver per axis with separation constraints
// that keep the original left/right and above/below relations, i.e. a
// quadratic 1-D compaction towards the scaled positions.
const mode = process.argv[6] ?? 'order'
const desired = blocks.map(({ r }) => [cx + (r.x + r.w / 2 - cx) * f, cy + (r.y + r.h / 2 - cy) * f])
let rects
if (mode === 'overlap') {
  rects = blocks.map(({ r }, i) => new cola.Rectangle(desired[i][0] - r.w / 2 - PAD_X, desired[i][0] + r.w / 2 + PAD_X, desired[i][1] - r.h / 2 - PAD_Y, desired[i][1] + r.h / 2 + PAD_Y))
  cola.removeOverlaps(rects)
} else {
  const solve = (axis) => {
    const vs = blocks.map((_, i) => new cola.Variable(desired[i][axis]))
    const cs = []
    for (let i = 0; i < blocks.length; i++)
      for (let j = 0; j < blocks.length; j++) {
        const a = blocks[i].r,
          b = blocks[j].r
        const [ap, as, bp, bs, aq, aqs, bq, bqs] = axis === 0 ? [a.x, a.w, b.x, b.w, a.y, a.h, b.y, b.h] : [a.y, a.h, b.y, b.h, a.x, a.w, b.x, b.w]
        // Constrain when their projections on the other axis (with the
        // clearance) overlap and a lies before b.
        if (ap + as <= bp && aq - (axis ? PAD_X : PAD_Y) < bq + bqs && bq - (axis ? PAD_X : PAD_Y) < aq + aqs)
          cs.push(new cola.Constraint(vs[i], vs[j], (as + bs) / 2 + 2 * (axis ? PAD_Y : PAD_X)))
      }
    new cola.Solver(vs, cs).solve()
    return vs.map((v) => v.position())
  }
  const X = solve(0),
    Y = solve(1)
  rects = blocks.map(({ r }, i) => new cola.Rectangle(X[i] - r.w / 2 - PAD_X, X[i] + r.w / 2 + PAD_X, Y[i] - r.h / 2 - PAD_Y, Y[i] + r.h / 2 + PAD_Y))
}
const l = structuredClone(base)
const shift = new Map()
blocks.forEach((b, i) => {
  const R = rects[i]
  const dx = Math.round(R.x + PAD_X - b.r.x),
    dy = Math.round(R.y + PAD_Y - b.r.y)
  shift.set(b.id, [dx, dy])
})
const move = (id) => shift.get(owner.has(id) && base.group_rects[owner.get(id)] ? owner.get(id) : id) ?? [0, 0]
for (const [id, r] of Object.entries(l.node_rects)) {
  const [dx, dy] = move(id)
  r.x += dx
  r.y += dy
}
for (const [k, p] of Object.entries(l.port_positions)) {
  const [dx, dy] = move(k.split('.')[0])
  l.port_positions[k] = [p[0] + dx, p[1] + dy]
}
for (const [g, r] of Object.entries(l.group_rects)) {
  const [dx, dy] = shift.get(g)
  r.x += dx
  r.y += dy
  const lab = top.groups.find((x) => x.id === g)?.label ?? g
  l.heading_rects[g] = { x: r.x + 5, y: r.y + 2, w: width(lab, 11) + 2, h: 14 }
}
l.routes = []
const ms = Math.round(performance.now() - t0)
mkdirSync(out, { recursive: true })
writeFileSync(join(out, ex + '-cola-' + mode + '.placement.json'), JSON.stringify(l))
// Order preservation: VPSC keeps the separation constraints it generates,
// but report whether any left/right or above/below relation flipped.
let flips = 0
for (let i = 0; i < blocks.length; i++)
  for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i].r,
      b = blocks[j].r,
      A = rects[i],
      B = rects[j]
    if (a.x + a.w <= b.x && A.X - PAD_X > B.x + PAD_X) flips++
    if (b.x + b.w <= a.x && B.X - PAD_X > A.x + PAD_X) flips++
  }
console.log(JSON.stringify({ library: 'webcola 3.4.0 (libvpsc)', mode, example: ex, factor: f, ms, blocks: blocks.length, order_flips_x: flips }))
