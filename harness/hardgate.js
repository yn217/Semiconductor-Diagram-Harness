// Hard gate (v0.11 image review): the drawing itself must state the circuit
// of the Circuit IR. Nothing here trusts the IR or the router: connectivity
// is rebuilt from the persisted layout geometry and from the rendered SVG,
// and text collisions are measured on the SVG's real text extents.
//
// HG-001 resources and connections present (no omission, nothing extra)
// HG-002 orthogonal, non-degenerate wire segments only
// HG-003 every wire ends on its own port, from outside, one net per port
// HG-004 no wire, junction or arrow head inside a symbol
// HG-005 different nets never touch (overlap, T contact, shared point, dot)
// HG-006 connectivity rebuilt from the layout equals the Circuit IR
// HG-007 rendered SVG wires, arrows and dots equal the layout
// HG-008 no text collision on the rendered SVG
//
// Every check collects violations instead of throwing, so external layouts
// and library outputs are reported in full.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { visible, key } from './model.js'
import { segments, overlaps } from './geometry.js'
import { font } from './layout.js'
import { render, svg as toSvg } from './render.js'
import { arrowPolicy } from './view.js'

const EPS = 1e-6
const same = (p, q) => Math.abs(p[0] - q[0]) < EPS && Math.abs(p[1] - q[1]) < EPS
const horizontal = ([[, y], [, v]]) => Math.abs(y - v) < EPS
const vertical = ([[x], [u]]) => Math.abs(x - u) < EPS
// Point on segment, end points included.
function onSegment([x, y], [[a, b], [u, v]]) {
  if (vertical([[a, b], [u, v]])) return Math.abs(x - a) < EPS && y >= Math.min(b, v) - EPS && y <= Math.max(b, v) + EPS
  if (horizontal([[a, b], [u, v]])) return Math.abs(y - b) < EPS && x >= Math.min(a, u) - EPS && x <= Math.max(a, u) + EPS
  return false
}
// Length of the collinear overlap of two axis-parallel segments.
function collinear(s, t) {
  if (vertical(s) && vertical(t) && Math.abs(s[0][0] - t[0][0]) < EPS) {
    const lo = Math.max(Math.min(s[0][1], s[1][1]), Math.min(t[0][1], t[1][1]))
    const hi = Math.min(Math.max(s[0][1], s[1][1]), Math.max(t[0][1], t[1][1]))
    return hi - lo
  }
  if (horizontal(s) && horizontal(t) && Math.abs(s[0][1] - t[0][1]) < EPS) {
    const lo = Math.max(Math.min(s[0][0], s[1][0]), Math.min(t[0][0], t[1][0]))
    const hi = Math.min(Math.max(s[0][0], s[1][0]), Math.max(t[0][0], t[1][0]))
    return hi - lo
  }
  return -1
}
// Does an axis-parallel segment enter the open interior of a rectangle?
function pierces([[x, y], [u, v]], r, m = 0.5) {
  const x0 = r.x + m,
    x1 = r.x + r.w - m,
    y0 = r.y + m,
    y1 = r.y + r.h - m
  if (x0 >= x1 || y0 >= y1) return false
  return Math.max(x, u) > x0 && Math.min(x, u) < x1 && Math.max(y, v) > y0 && Math.min(y, v) < y1
}
function onBoundary([x, y], r) {
  const inX = x >= r.x - EPS && x <= r.x + r.w + EPS,
    inY = y >= r.y - EPS && y <= r.y + r.h + EPS
  return (inX && inY && (Math.abs(x - r.x) < EPS || Math.abs(x - r.x - r.w) < EPS)) || (inX && inY && (Math.abs(y - r.y) < EPS || Math.abs(y - r.y - r.h) < EPS))
}
// The segment end p leaves the rectangle through the side it sits on.
function outward(p, next, r) {
  return (
    (Math.abs(p[0] - r.x) < EPS && next[0] < p[0] - EPS) ||
    (Math.abs(p[0] - r.x - r.w) < EPS && next[0] > p[0] + EPS) ||
    (Math.abs(p[1] - r.y) < EPS && next[1] < p[1] - EPS) ||
    (Math.abs(p[1] - r.y - r.h) < EPS && next[1] > p[1] + EPS)
  )
}
const fmt = (p) => '(' + p.map((v) => Math.round(v * 10) / 10).join(',') + ')'

class Sets {
  constructor() {
    this.p = new Map()
  }
  find(a) {
    if (!this.p.has(a)) this.p.set(a, a)
    let r = a
    while (this.p.get(r) !== r) r = this.p.get(r)
    this.p.set(a, r)
    return r
  }
  join(a, b) {
    this.p.set(this.find(a), this.find(b))
  }
}

// ---------------------------------------------------------------- layout
export function layoutGate(top, l) {
  const v = []
  const add = (rule, id, message) => v.push({ rule, id, message })
  const nets = top.nets.filter(visible)
  const netById = new Map(nets.map((n) => [n.id, n]))
  const rects = l.node_rects ?? {}
  const routes = (l.routes ?? []).filter((r) => Array.isArray(r.points))

  // HG-001: resources and connections.
  for (const n of top.instances) if (!rects[n.id]) add('HG-001', n.id, '回路資源が描かれていない')
  for (const id of Object.keys(rects)) if (!top.instances.some((n) => n.id === id)) add('HG-001', id, 'IR にない資源が描かれている')
  const sinkOf = (r) => r.sink ?? (netById.get(r.net_id)?.sinks.length === 1 ? netById.get(r.net_id).sinks[0] : null)
  const routed = new Map()
  for (const r of routes) {
    const n = netById.get(r.net_id)
    if (!n) {
      add('HG-001', r.net_id, 'IR にない（または非表示の）Net の配線')
      continue
    }
    const s = sinkOf(r)
    if (!s || !n.sinks.some((x) => key(x) === key(s))) {
      add('HG-001', r.net_id, 'Sink が特定できない配線')
      continue
    }
    const k = r.net_id + '>' + key(s)
    if (routed.has(k)) add('HG-001', k, '同じ Sink への配線が重複')
    routed.set(k, r)
  }
  for (const n of nets) for (const s of n.sinks) if (!routed.has(n.id + '>' + key(s))) add('HG-001', n.id + '>' + key(s), '接続の欠落（Sink への配線がない）')

  // HG-002: orthogonal, non-degenerate.
  for (const r of routes) {
    if (r.points.length < 2 || r.points.flat().some((x) => !Number.isFinite(x))) {
      add('HG-002', r.net_id, '配線の点列が不正')
      continue
    }
    for (const s of segments(r.points)) {
      if (same(s[0], s[1])) add('HG-002', r.net_id, '長さ 0 の線分 ' + fmt(s[0]))
      else if (!horizontal(s) && !vertical(s)) add('HG-002', r.net_id, '斜め配線 ' + fmt(s[0]) + '-' + fmt(s[1]))
    }
  }
  const ok = (r) => r.points.length >= 2 && segments(r.points).every((s) => !same(s[0], s[1]) && (horizontal(s) || vertical(s)))

  // HG-003: ports.
  const portOwner = new Map()
  for (const [k, p] of Object.entries(l.port_positions ?? {})) {
    const id = k.split('.')[0]
    if (!rects[id]) continue
    if (!onBoundary(p, rects[id])) add('HG-003', k, 'Port が記号の外周上にない ' + fmt(p))
    const at = p.join(',')
    if (portOwner.has(at) && portOwner.get(at) !== k) add('HG-003', k, '別の Port と同じ位置 ' + portOwner.get(at))
    portOwner.set(at, k)
  }
  const byNet = new Map()
  for (const r of routes) {
    if (!byNet.has(r.net_id)) byNet.set(r.net_id, [])
    byNet.get(r.net_id).push(r)
  }
  const endsAt = new Map() // point -> net ids whose arrow ends there
  for (const r of routes.filter(ok)) {
    const n = netById.get(r.net_id),
      s = sinkOf(r)
    if (!n || !s) continue
    const end = r.points.at(-1),
      rect = rects[s.instance_id],
      port = l.port_positions?.[key(s)]
    if (!port || !same(end, port)) add('HG-003', r.net_id + '>' + key(s), '配線の終点が Sink Port にない ' + fmt(end))
    else if (rect && !outward(end, r.points.at(-2), rect)) add('HG-003', r.net_id + '>' + key(s), 'Sink Port に外側から入っていない')
    const at = end.join(',')
    endsAt.set(at, new Set([...(endsAt.get(at) ?? []), r.net_id]))
  }
  for (const [at, ids] of endsAt) if (ids.size > 1) add('HG-003', [...ids].join('/'), '1 つの入力点に複数の Net ' + at)
  // Source: the first route of each net starts on the source port; every
  // other route starts on a junction of an earlier route of the same net.
  for (const [id, rs] of byNet) {
    const n = netById.get(id)
    if (!n) continue
    const src = l.port_positions?.[key(n.source)],
      rect = rects[n.source.instance_id]
    const okRoutes = rs.filter(ok)
    okRoutes.forEach((r, i) => {
      const start = r.points[0]
      if (src && same(start, src)) {
        if (rect && !outward(start, r.points[1], rect)) add('HG-003', id, 'Source Port から外側へ出ていない')
        return
      }
      const earlier = okRoutes.slice(0, i).flatMap((x) => segments(x.points))
      const j = r.junction
      if (!j || !same(j, start) || !earlier.some((s) => onSegment(start, s))) add('HG-003', id, '配線の始点が Source Port にも同じ Net の分岐点にもない ' + fmt(start))
    })
  }

  // HG-004: symbol piercing (wires, junction dots, arrow heads).
  const rectList = Object.entries(rects)
  const heads = arrowPolicy(top) !== 'none'
  for (const r of routes.filter(ok)) {
    const s = sinkOf(r)
    const sinkId = s?.instance_id
    for (const seg of segments(r.points))
      for (const [id, rect] of rectList)
        if (pierces(seg, rect)) add('HG-004', r.net_id, '配線が記号内部を通過 ' + id)
    if (r.junction) for (const [id, rect] of rectList) if (pierces([r.junction, r.junction], rect, -0.01) && !onBoundary(r.junction, rect)) add('HG-004', r.net_id, '接続点が記号内部 ' + id)
    // Arrow head: 9 px back from the tip, 10 px wide (none in gate-level views).
    if (!heads) continue
    const [tip, prev] = [r.points.at(-1), r.points.at(-2)]
    const dx = Math.sign(prev[0] - tip[0]),
      dy = Math.sign(prev[1] - tip[1])
    const head = { x: Math.min(tip[0], tip[0] + dx * 9) - (dx ? 0 : 5), y: Math.min(tip[1], tip[1] + dy * 9) - (dy ? 0 : 5), w: dx ? 9 : 10, h: dy ? 9 : 10 }
    for (const [id, rect] of rectList) {
      const inner = { x: rect.x + 0.5, y: rect.y + 0.5, w: rect.w - 1, h: rect.h - 1 }
      if (overlaps(head, inner)) add('HG-004', r.net_id, '矢印が記号に食い込む ' + id + (id === sinkId ? '（自 Sink）' : ''))
    }
  }

  // HG-005: different nets in contact. A plain perpendicular crossing of two
  // segment interiors is a non-connection and stays legal.
  const segs = routes.filter(ok).flatMap((r) => segments(r.points).map((s) => ({ id: r.net_id, s })))
  const feats = routes.filter(ok).flatMap((r) => [...r.points.map((p) => ({ id: r.net_id, p, dot: false })), ...(r.junction ? [{ id: r.net_id, p: r.junction, dot: true }] : [])])
  const contacts = new Sets()
  const seenPair = new Set()
  const report = (a, b, message) => {
    const k = [a, b].sort().join('|') + message.split(' ')[0]
    contacts.join('net:' + a, 'net:' + b)
    if (seenPair.has(k)) return
    seenPair.add(k)
    add('HG-005', a + '/' + b, message)
  }
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      if (segs[i].id === segs[j].id) continue
      const o = collinear(segs[i].s, segs[j].s)
      if (o > EPS) report(segs[i].id, segs[j].id, '異なる Net の線分重複 ' + fmt(segs[i].s[0]))
      else if (o > -EPS && o <= EPS) report(segs[i].id, segs[j].id, '異なる Net の端点接触 ' + fmt(segs[i].s[0]))
    }
  for (const f of feats)
    for (const g of segs)
      if (g.id !== f.id && onSegment(f.p, g.s)) report(f.id, g.id, (f.dot ? '別 Net 上の接続点 ' : '異なる Net の T 字・点接触 ') + fmt(f.p))

  // HG-006: rebuild connectivity and compare with the IR. Same-net routes
  // join at their junctions; different nets join wherever HG-005 found a
  // contact (that is what a reader of the drawing would assume).
  const sets = contacts
  for (const [id, rs] of byNet) for (const r of rs.filter(ok)) sets.join('net:' + id, 'route:' + id)
  const reached = new Map()
  for (const r of routes.filter(ok)) {
    const root = sets.find('net:' + r.net_id)
    if (!reached.has(root)) reached.set(root, new Set())
    for (const [k, p] of Object.entries(l.port_positions ?? {})) if (same(p, r.points[0]) || same(p, r.points.at(-1))) reached.get(root).add(k)
  }
  for (const [root, ports] of reached) {
    const members = nets.filter((n) => sets.find('net:' + n.id) === root)
    const expected = new Set(members.length === 1 ? [key(members[0].source), ...members[0].sinks.map(key)] : [])
    const same = members.length === 1 && expected.size === ports.size && [...expected].every((k) => ports.has(k))
    if (!same)
      add(
        'HG-006',
        members.map((n) => n.id).join('+'),
        members.length > 1 ? '描画上 ' + members.length + ' 本の Net が 1 つに接続されて見える（短絡）' : '描画上の接続先が IR と異なる: ' + [...ports].sort().join(','),
      )
  }
  return v
}

// ------------------------------------------------------------------- SVG
const canvas = createCanvas(8, 8)
const ctx = canvas.getContext('2d')
function textBox(s, x, y, size, anchor) {
  ctx.font = size + 'px "' + font + '", "Meiryo", "Noto Sans CJK JP"'
  ctx.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left'
  const m = ctx.measureText(s)
  ctx.textAlign = 'left'
  return { x: x - m.actualBoundingBoxLeft, y: y - m.actualBoundingBoxAscent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent }
}
const unesc = (s) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
const attr = (tag, name) => tag.match(new RegExp('\\s' + name + '="([^"]*)"'))?.[1]

// Minimal parser for the harness's own SVG (and SVGs of the same subset).
export function parseSvg(src) {
  const out = { texts: [], polylines: [], paths: [], circles: [], rects: [] }
  const stack = [{ dx: 0, dy: 0, owner: 'base', title: null }]
  const re = /<(\/?)(g|text|polyline|path|circle|rect|title|style|svg)\b([^>]*?)(\/?)>|([^<]+)/g
  let m,
    pendingText = null
  while ((m = re.exec(src))) {
    const [, close, tag, attrs, selfClose, chars] = m
    const top = stack.at(-1)
    if (chars !== undefined) {
      if (pendingText) pendingText.s += chars
      continue
    }
    if (tag === 'g') {
      if (close) stack.pop()
      else {
        const t = attr(attrs, 'transform') ?? ''
        const tr = t.match(/translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/)
        const id = attr(attrs, 'id') ?? ''
        const owner = id.startsWith('node-') ? 'node:' + id.slice(5) : id.startsWith('net-') ? 'net:' + id.slice(4) : top.owner
        stack.push({ dx: top.dx + (tr ? Number(tr[1]) : 0), dy: top.dy + (tr ? Number(tr[2]) : 0), owner, rotate: /rotate/.test(t) })
      }
      continue
    }
    if (tag === 'text') {
      if (close) {
        if (pendingText) out.texts.push({ ...pendingText, s: unesc(pendingText.s) })
        pendingText = null
      } else
        pendingText = {
          x: Number(attr(attrs, 'x')) + top.dx,
          y: Number(attr(attrs, 'y')) + top.dy,
          size: Number(attr(attrs, 'font-size') ?? 12),
          anchor: attr(attrs, 'text-anchor') ?? 'start',
          owner: top.owner,
          s: '',
        }
      continue
    }
    if (close || tag === 'title' || tag === 'style' || tag === 'svg') continue
    const sw = Number(attr(attrs, 'stroke-width') ?? (attr(attrs, 'stroke') && attr(attrs, 'stroke') !== 'none' ? 1 : 0))
    if (tag === 'polyline') {
      // The white core of a hollow bundle line lies inside its outer stroke.
      if (attr(attrs, 'data-inner') || attr(attrs, 'data-halo')) continue
      const nums = (attr(attrs, 'points') ?? '').split(/[ ,]+/).filter(Boolean).map(Number)
      const pts = []
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i] + top.dx, nums[i + 1] + top.dy])
      out.polylines.push({ pts, sw, owner: top.owner })
    } else if (tag === 'path') {
      const t = attr(attrs, 'transform') ?? ''
      const tr = t.match(/translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)\s*rotate\(\s*([-\d.e]+)/)
      out.paths.push({ d: attr(attrs, 'd'), owner: top.owner, arrow: tr ? { x: Number(tr[1]) + top.dx, y: Number(tr[2]) + top.dy, deg: Number(tr[3]) } : null, sw })
    } else if (tag === 'circle') {
      out.circles.push({ x: Number(attr(attrs, 'cx')) + top.dx, y: Number(attr(attrs, 'cy')) + top.dy, r: Number(attr(attrs, 'r')), owner: top.owner, junction: attr(attrs, 'data-junction') ?? null })
    } else if (tag === 'rect') {
      out.rects.push({ x: Number(attr(attrs, 'x')) + top.dx, y: Number(attr(attrs, 'y')) + top.dy, w: Number(attr(attrs, 'width')), h: Number(attr(attrs, 'height')), sw, dashed: !!attr(attrs, 'stroke-dasharray'), owner: top.owner })
    }
    void selfClose
  }
  return out
}

function stripBox([[x, y], [u, v]], half) {
  return { x: Math.min(x, u) - half, y: Math.min(y, v) - half, w: Math.abs(x - u) + 2 * half, h: Math.abs(y - v) + 2 * half }
}
const inside = (a, b, tol = 0.5) => a.x >= b.x - tol && a.y >= b.y - tol && a.x + a.w <= b.x + b.w + tol && a.y + a.h <= b.y + b.h + tol
// Strict overlap with a small tolerance against rounding noise.
const hit = (a, b, tol = 0.25) => a.x + tol < b.x + b.w && b.x + tol < a.x + a.w && a.y + tol < b.y + b.h && b.y + tol < a.y + a.h

export function svgGate(top, l, src) {
  const v = []
  const add = (rule, id, message) => v.push({ rule, id, message })
  const svg = parseSvg(src)
  const routes = l.routes ?? []
  const rects = l.node_rects ?? {}

  // HG-007: wires, arrows and dots equal the layout.
  const withHeads = arrowPolicy(top) !== 'none'
  const wires = svg.polylines.filter((p) => p.owner.startsWith('net:'))
  const arrows = svg.paths.filter((p) => p.owner.startsWith('net:') && p.arrow)
  const netOf_ = new Map(top.nets.map((n) => [n.id, n]))
  for (const r0 of routes) {
    // IFB-007: a reverse indexed bundle is drawn from the hub; its root route
    // is reversed (head into the hub) and its taps have no head.
    const n0 = netOf_.get(r0.net_id)
    const rev = n0?.indexed && n0.flow === 'reverse'
    const r = rev && !r0.junction ? { ...r0, points: [...r0.points].reverse() } : r0
    const head = withHeads && !(rev && r0.junction)
    const tag = 'net:' + r.net_id + (r.sink ? '.' + r.sink.instance_id + '.' + r.sink.port_id : '')
    const w = wires.filter((x) => x.owner === tag)
    const a = arrows.filter((x) => x.owner === tag)
    if (w.length !== 1) {
      add('HG-007', tag, 'SVG の配線数 ' + w.length + '（Layout は 1）')
      continue
    }
    const pts = w[0].pts,
      lp = r.points
    const body = pts.length === lp.length && pts.slice(0, -1).every((p, i) => same(p, lp[i]))
    // The last point is pulled back 8 px for the arrow head, if any.
    const [x, y] = lp.at(-1),
      [u, vv] = lp.at(-2)
    const back = head ? [x - Math.sign(x - u) * 8, y - Math.sign(y - vv) * 8] : [x, y]
    if (!body || !same(pts.at(-1), back)) add('HG-007', tag, 'SVG の配線経路が Layout と異なる')
    if (Math.abs(w[0].sw - r.stroke) > EPS) add('HG-007', tag, 'SVG の線幅が Layout と異なる')
    if (!head) {
      if (a.length) add('HG-007', tag, withHeads ? '逆向き Indexed Bundle の Tap に矢印がある' : '矢印なしの図（GL-007）に矢印がある')
      continue
    }
    if (a.length !== 1 || !same([a[0].arrow.x, a[0].arrow.y], [x, y])) add('HG-007', tag, 'SVG の矢印が Layout の終点にない')
    else {
      const deg = (Math.atan2(y - vv, x - u) * 180) / Math.PI
      if (Math.abs(((a[0].arrow.deg - deg + 540) % 360) - 180) > 0.5) add('HG-007', tag, 'SVG の矢印の向きが配線と異なる')
    }
  }
  const tags = new Set(routes.map((r) => 'net:' + r.net_id + (r.sink ? '.' + r.sink.instance_id + '.' + r.sink.port_id : '')))
  for (const w of wires) if (!tags.has(w.owner)) add('HG-007', w.owner, 'Layout にない配線が SVG にある')
  const dots = svg.circles.filter((c) => !c.owner.startsWith('node:'))
  // Indexed bundle taps are not electrical branches: no dot (IFB-007).
  const junctions = routes.filter((r) => r.junction && !netOf_.get(r.net_id)?.indexed)
  for (const c of dots) {
    const r = junctions.find((r) => same(r.junction, [c.x, c.y]) && c.junction === r.net_id)
    if (!r) add('HG-007', c.junction ?? c.owner, 'Layout にない接続ドット ' + fmt([c.x, c.y]))
  }
  for (const r of junctions) if (!dots.some((c) => same([c.x, c.y], r.junction))) add('HG-007', r.net_id, '分岐点の接続ドットが SVG にない ' + fmt(r.junction))

  // HG-008: text collisions on the rendered extents.
  const texts = svg.texts.map((t, i) => ({ i, ...t, box: textBox(t.s, t.x, t.y, t.size, t.anchor) }))
  const owner = (t) => t.owner
  const groupFrames = svg.rects.filter((r) => r.dashed)
  const frameEdges = groupFrames.flatMap((r) => {
    const h = (r.sw || 1) / 2
    return [
      { x: r.x - h, y: r.y - h, w: r.w + 2 * h, h: 2 * h },
      { x: r.x - h, y: r.y + r.h - h, w: r.w + 2 * h, h: 2 * h },
      { x: r.x - h, y: r.y - h, w: 2 * h, h: r.h + 2 * h },
      { x: r.x + r.w - h, y: r.y - h, w: 2 * h, h: r.h + 2 * h },
    ]
  })
  const strokes = svg.polylines.flatMap((p) => segments(p.pts).map((s) => ({ owner: p.owner, box: stripBox(s, p.sw / 2) })))
  const heads = arrows.map((p) => {
    const { x, y, deg } = p.arrow
    const c = Math.cos((deg * Math.PI) / 180),
      s = Math.sin((deg * Math.PI) / 180)
    const pts = [
      [0, 0],
      [-9, -5],
      [-9, 5],
    ].map(([a, b]) => [x + a * c - b * s, y + a * s + b * c])
    const xs = pts.map((q) => q[0]),
      ys = pts.map((q) => q[1])
    return { owner: p.owner, box: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } }
  })
  // An arrow head or a junction dot touching another net's wire reads as a
  // connection: HG-005 on the rendered extents.
  const netOf = (o) => o.replace(/^net:/, '').split('.')[0]
  const netStrokes = strokes.filter((x) => x.owner.startsWith('net:'))
  for (const h of heads)
    for (const x of netStrokes)
      if (netOf(x.owner) !== netOf(h.owner) && hit(h.box, x.box, 0.01)) add('HG-005', netOf(h.owner) + '/' + netOf(x.owner), '矢印が別 Net の配線に接触')
  for (const [i, h] of heads.entries())
    for (const g of heads.slice(i + 1))
      if (netOf(g.owner) !== netOf(h.owner) && hit(h.box, g.box, 0.01)) add('HG-005', netOf(h.owner) + '/' + netOf(g.owner), '異なる Net の矢印同士が接触')
  for (const c of svg.circles.filter((c) => c.junction))
    for (const x of netStrokes) {
      const b = { x: c.x - c.r, y: c.y - c.r, w: 2 * c.r, h: 2 * c.r }
      if (netOf(x.owner) !== c.junction && hit(b, x.box, 0.01)) add('HG-005', c.junction + '/' + netOf(x.owner), '接続ドットが別 Net の配線に接触')
    }
  const dotBoxes = svg.circles.map((c) => ({ owner: c.owner, box: { x: c.x - c.r, y: c.y - c.r, w: 2 * c.r, h: 2 * c.r } }))
  const label = (t) => (t.owner.startsWith('net:') ? 'バス幅ラベル「' + t.s + '」' : t.owner.startsWith('node:') ? '記号内文字「' + t.s + '」' : '文字「' + t.s + '」')
  for (const [i, a] of texts.entries()) {
    for (const b of texts.slice(i + 1)) if (hit(a.box, b.box)) add('HG-008', owner(a) + '/' + owner(b), label(a) + 'と' + label(b) + 'の衝突')
    for (const s of strokes) {
      // A symbol's own drawing (e.g. the FF clock mark) may sit next to its
      // text; any wire, and any other symbol, may not touch it.
      if (s.owner === a.owner && a.owner.startsWith('node:')) continue
      if (hit(a.box, s.box)) add('HG-008', owner(a), label(a) + 'と配線の衝突 ' + s.owner.replace(/^net:/, ''))
    }
    for (const h of heads) if (hit(a.box, h.box)) add('HG-008', owner(a), label(a) + 'と矢印の衝突 ' + h.owner.replace(/^net:/, ''))
    for (const d of dotBoxes) if (d.owner !== a.owner && hit(a.box, d.box)) add('HG-008', owner(a), label(a) + 'と接続点・記号の衝突 ' + d.owner)
    for (const [id, r] of Object.entries(rects)) {
      const own = a.owner === 'node:' + id
      if (own) {
        if (!inside(a.box, r)) add('HG-008', owner(a), label(a) + 'が記号からはみ出す')
      } else if (hit(a.box, r)) add('HG-008', owner(a), label(a) + 'と記号 ' + id + ' の衝突')
    }
    for (const e of frameEdges) if (hit(a.box, e)) add('HG-008', owner(a), label(a) + 'と機能グループ枠の衝突')
  }
  return v
}

export function hardGate(top, l, svgSource) {
  const violations = [...layoutGate(top, l), ...(svgSource ? svgGate(top, l, svgSource) : [])]
  const counts = {}
  for (const x of violations) counts[x.rule] = (counts[x.rule] ?? 0) + 1
  return { legal: violations.length === 0, counts, violations }
}
// Render with the harness renderer and gate layout + SVG together. A render
// failure is itself a violation (the drawing cannot be shown as specified).
export function drawingGate(top, l) {
  let source = null,
    error = null
  try {
    source = toSvg(render(top, l))
  } catch (e) {
    error = e.message
  }
  const r = hardGate(top, l, source)
  if (error) {
    r.violations.push({ rule: 'HG-007', id: top.id, message: '描画できない: ' + error })
    r.counts['HG-007'] = (r.counts['HG-007'] ?? 0) + 1
    r.legal = false
  }
  return r
}
void GlobalFonts
