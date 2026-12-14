// Small SVG helper for hand-placed direct drawing (method B). No engine code is used.
// All coordinates are chosen by the drawing scripts (gen-top.mjs, gen-bank.mjs).
import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

export const FONT = 'Meiryo, Noto Sans CJK JP, Arial, sans-serif'
export const C = { data: '#1f5fa8', ctl: '#c0662b', box: '#2b2f36', fill: '#f6f8fb', bank: '#eaf1fb', grp: '#9aa5b5' }

export class Scene {
  constructor(W, H) { this.W = W; this.H = H; this.body = []; this.wires = []; this.ports = {}; this.bundles = []; this.junc = []; this.under = []; this.markers = new Set(); this.boxes = {} }
  esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') }
  text(x, y, s, o = {}) {
    let { size = 13, anchor = 'middle', weight = 'normal', fill = '#222', rot = 0, cls = '' } = o
    size = Math.max(12, size)
    const tr = rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''
    this.body.push(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${fill}"${tr}${cls ? ` class="${cls}"` : ''}>${this.esc(s)}</text>`)
  }
  group(label, x, y, w, h, members, right = false) {
    this.under.push(`<g data-group="${label}" data-members="${members.join(',')}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="none" stroke="${C.grp}" stroke-width="1.4" stroke-dasharray="7 5"/><text x="${right ? x + w - 10 : x + 10}" y="${y + h - 8}" text-anchor="${right ? 'end' : 'start'}" font-size="14" fill="#6b7686" font-weight="bold">${this.esc(label)}</text></g>`)
  }
  // inst: id, type (IR type), symbol, rect, lines[], fill
  inst(id, type, symbol, x, y, w, h, lines = [], o = {}) {
    const fill = o.fill || C.fill
    const dsym = { fifo: 'fifo', ram: 'memory', register: 'register', inv: 'compute', cmp: 'compute', arb: 'arbiter', demux: 'demux', mux: 'mux', box: type === 'module' ? 'module' : type === 'control' ? 'control' : 'compute' }[symbol] || symbol
    let g = `<g data-inst="${o.did || id}" data-symbol="${dsym}" data-bbox="${x},${y},${w},${h}">`
    const sw = 1.8
    if (symbol === 'demux' || symbol === 'mux') {
      const b = 7
      g += `<path d="M${x} ${y + b} L${x + b} ${y} L${x + w - b} ${y} L${x + w} ${y + b} L${x + w} ${y + h - b} L${x + w - b} ${y + h} L${x + b} ${y + h} L${x} ${y + h - b} Z" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
    } else if (false) {
      // trapezoid: wide edge on top (many terminals), narrow at bottom
      const ins = 0.18 * w
      g += `<path d="M${x} ${y} L${x + w} ${y} L${x + w - ins} ${y + h} L${x + ins} ${y + h} Z" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
    } else if (symbol === 'muxL' || symbol === 'muxR') {
      const ins = 0.12 * h
      const d = symbol === 'muxL' ? `M${x} ${y} L${x + w} ${y + ins} L${x + w} ${y + h - ins} L${x} ${y + h} Z` : `M${x} ${y + ins} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h - ins} Z`
      g += `<path d="${d}" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
    } else if (symbol === 'inv') {
      const f = o.flip
      const tip = f ? x : x + w - 9, base = f ? x + w - 9 : x
      const pts = f ? `${x + 9} ${y + h / 2} ${x + w} ${y} ${x + w} ${y + h}` : `${x} ${y} ${x} ${y + h} ${x + w - 9} ${y + h / 2}`
      g += `<polygon points="${pts}" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
      const bx = f ? x + 4.5 : x + w - 4.5
      g += `<circle cx="${bx}" cy="${y + h / 2}" r="4.5" fill="#fff" stroke="${C.box}" stroke-width="${sw}"/>`
    } else if (symbol === 'fifo') {
      g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
      const n = 4, cl = o.cells ? o.cells[0] : 8, cr = o.cells ? o.cells[1] : w - 8, cyy = o.cells ? o.cells[2] : h - 13, cw = (cr - cl) / n   // additive: o.cells = [x0, x1, y] relative to the box
      for (let i = 0; i < n; i++) g += `<rect x="${x + cl + i * cw}" y="${y + cyy}" width="${cw - 3}" height="8" fill="#dbe6f5" stroke="${C.box}" stroke-width="1"/>`
    } else if (symbol === 'ram') {
      g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
      for (let i = 1; i < 4; i++) g += `<line x1="${x}" y1="${y + h - 4 - i * 6}" x2="${x + 18}" y2="${y + h - 4 - i * 6}" stroke="${C.box}" stroke-width="1"/>`
    } else if (symbol === 'register') {
      g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/><path d="M${x} ${y + h - 12} l9 6 l-9 6" fill="none" stroke="${C.box}" stroke-width="1.4"/>`
    } else if (symbol === 'cmp') {
      g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
    } else {
      g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 5}" fill="${fill}" stroke="${C.box}" stroke-width="${sw}"/>`
    }
    this.boxes[id] = { x, y, w, h }
    this.body.push(g + '</g>')
    // text lines: first bold
    const cx = x + w / 2, n = lines.length, lh = o.lh || 17
    const top = (o.ty ?? (y + h / 2)) - ((n - 1) * lh) / 2 + 5
    lines.forEach((s, i) => this.text(cx, top + i * lh, s, { size: i === 0 ? (o.size || 15) : (o.size2 || 13), weight: i === 0 ? 'bold' : 'normal', fill: i === 0 ? '#111' : '#444' }))
    return { id, x, y, w, h }
  }
  // port element: key "inst.port"; side L/R/T/B; dir in/out (module-level meaning); label
  port(key, x, y, side, dir, label, o = {}) {
    key = nk(key)
    this.ports[key] = { x, y, side, dir }
    const col = o.ctl ? C.ctl : C.data
    this.body.push(`<circle class="port" data-port="${key}" data-dir="${dir}" cx="${x}" cy="${y}" r="3" fill="none" stroke="none"/>`)
    if (label === false) return
    const lab = label ?? key.split('.')[1]
    const inside = o.inside !== false
    const s = o.size || 12
    if (o.rot) { const d = side === 'B' ? -1 : 1; this.text(x + 4, side === 'T' ? y + 8 : y - 8, lab, { size: s, anchor: side === 'T' ? 'start' : 'start', rot: 90 * 0 - 90 * 0, fill: '#333', cls: 'plab' }); return }
    if (side === 'L') this.text(x + (inside ? 7 : -7), y + 4, lab, { size: s, anchor: inside ? 'start' : 'end', fill: '#333', cls: 'plab' })
    else if (side === 'R') this.text(x + (inside ? -7 : 7), y + 4, lab, { size: s, anchor: inside ? 'end' : 'start', fill: '#333', cls: 'plab' })
    else if (side === 'T') this.text(x, y + (inside ? 17 : -9), lab, { size: s, anchor: 'middle', fill: '#333', cls: 'plab' })
    else this.text(x, y + (inside ? -9 : 18), lab, { size: s, anchor: 'middle', fill: '#333', cls: 'plab' })
  }
  // vertical label inside a box above a bottom port / below a top port (rotated -90)
  vlab(x, y, s, size = 12) { this.text(x, y, s, { size, anchor: 'start', rot: -90, fill: '#333', cls: 'plab' }) }
  // wire: net id, src key, sinks [{to, mode, lane, via}] ; width; ctl flag
  wire(net, width, src, sinks, o = {}) {
    src = nk(src); sinks = sinks.map(k => ({ ...k, to: nk(k.to) }))
    const s = this.ports[src]; if (!s) throw new Error('no port ' + src)
    const ctl = o.ctl ?? width <= 8
    const col = o.col || (ctl ? C.ctl : C.data)
    const sw = o.sw ?? (ctl ? 1.3 : (width > 64 ? 2.8 : 2.2))
    const asz = o.asz ?? (ctl ? 7 : 9)   // additive: notation.mjs passes sw/asz/dash/nrole/niface
    const mid = 'm' + col.slice(1) + (ctl ? 'c' : 'd') + (o.asz ? 's' + o.asz : ''); this.markers.add(mid + '|' + col + '|' + asz)
    const marker = `url(#${mid})`
    let g = `<g data-net="${net}" data-from="${src}" data-to="${sinks.map(k => k.to).join(',')}" data-width="${width}" data-kind="${ctl ? 'control' : 'data'}"${o.nrole ? ` data-nrole="${o.nrole}" data-niface="${o.niface}"` : ''}>`
    const paths = []
    for (const k of sinks) {
      const t = this.ports[k.to]; if (!t) throw new Error('no port ' + k.to)
      const pts = route(s, t, k)
      paths.push(pts)
      g += `<polyline class="wire" data-to="${k.to}" points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round"${o.dash ? ` stroke-dasharray="${o.dashArr || '9 5'}"` : ''}/>`
      const e = pts[pts.length - 1], p0 = pts[pts.length - 2], dx = Math.sign(e[0] - p0[0]), dy = Math.sign(e[1] - p0[1]), L = o.asz ? o.asz : (ctl ? 8 : 10), Wd = o.asz ? L * 0.45 : (ctl ? 3.5 : 4.5)
      const b1 = [e[0] - dx * L - dy * Wd, e[1] - dy * L + dx * Wd], b2 = [e[0] - dx * L + dy * Wd, e[1] - dy * L - dx * Wd]
      g += `<polygon class="arrow" data-tip="${e[0]},${e[1]}" points="${e[0]},${e[1]} ${b1[0]},${b1[1]} ${b2[0]},${b2[1]}" fill="${col}"/>`
    }
    // junctions where a branch leaves a shared trunk
    for (let i = 1; i < paths.length; i++) for (let j = 0; j < i; j++) {
      const a = paths[i], b = paths[j]; let n = 0
      while (n < a.length && n < b.length && a[n][0] === b[n][0] && a[n][1] === b[n][1]) n++
      if (n >= 1) {
        // branch point: last shared point along the shared prefix
        let p = a[n - 1]
        // if segment n-1..n diverges collinearly keep last identical vertex
        const q = a[n] && b[n] ? p : p
        const key = q.join(',')
        if (!this.junc.some(u => u.net === net && u.key === key) && !(q[0] === s.x && q[1] === s.y)) { this.junc.push({ net, key }); g += `<circle class="junction" data-net="${net}" cx="${q[0]}" cy="${q[1]}" r="3.4" fill="${col}"/>` }
      }
    }
    // junctions where a branch vertex lies inside another branch segment (same net trunk)
    for (let i = 0; i < paths.length; i++) for (let k = 1; k < paths[i].length - 1; k++) {
      const v = paths[i][k]
      for (let j = 0; j < paths.length; j++) if (j !== i) for (let m = 0; m < paths[j].length - 1; m++) {
        const p = paths[j][m], q = paths[j][m + 1]
        const on = v[0] >= Math.min(p[0], q[0]) && v[0] <= Math.max(p[0], q[0]) && v[1] >= Math.min(p[1], q[1]) && v[1] <= Math.max(p[1], q[1]) && (p[0] === q[0] ? v[0] === p[0] : v[1] === p[1])
        const isVertexOfJ = paths[j].some(u => u[0] === v[0] && u[1] === v[1])
        const kk = v.join(',')
        if (on && !isVertexOfJ && !this.junc.some(u => u.net === net && u.key === kk)) { this.junc.push({ net, key: kk }); g += `<circle class="junction" data-net="${net}" cx="${v[0]}" cy="${v[1]}" r="3.4" fill="${col}"/>` }
      }
    }
    {
      const lp = o.labelAt || labelPoint(paths[0])
      g += `<text class="wlabel" x="${lp[0]}" y="${lp[1]}" font-size="12" fill="${col}" text-anchor="${lp[2] || 'middle'}" paint-order="stroke" stroke="#fff" stroke-width="3">${o.labelText ?? width}</text>`
    }
    g += '</g>'
    this.wires.push(g)
    return paths
  }
  bundle(id, members, x, y, w, h, label, lx, ly, anchor = 'middle') {
    this.bundles.push(`<g data-bundle="${id}" data-members="${members.join(',')}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#dfe9f7" fill-opacity="0.8" stroke="#7d97c0" stroke-width="1"/><text x="${lx ?? x + w / 2}" y="${ly ?? y - 5}" font-size="12" fill="#35507a" text-anchor="${anchor}">${this.esc(label)}</text></g>`)
  }
  toSvg() {
    const defs = '<defs>' + [...this.markers].map(m => { const [id, col, z] = m.split('|'); const n = +z; return `<marker id="${id}" markerWidth="${n}" markerHeight="${n}" refX="${n - 1}" refY="${n / 2}" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L${n} ${n / 2} L0 ${n} Z" fill="${col}"/></marker>` }).join('') + '</defs>'
    return `<svg ${this.rootAttr || ""} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.W} ${this.H}" width="${this.W}" height="${this.H}" font-family="${FONT}">${defs}<rect width="${this.W}" height="${this.H}" fill="#fff"/>${this.under.join('')}${this.bundles.join('')}${this.body.join('')}${this.wires.join('')}</svg>`
  }
}

const nk = k => k.startsWith('TOP.') ? 'top.' + k.slice(4) : k
function labelPoint(pts) {
  const a = pts[0], b = pts[1]
  if (a[0] === b[0]) { const sy = Math.sign(b[1] - a[1]); return [a[0] + 4, a[1] + sy * Math.min(14, Math.abs(b[1] - a[1]) - 2) + 4, 'start'] }
  const sx = Math.sign(b[0] - a[0]); return [a[0] + sx * Math.min(14, Math.abs(b[0] - a[0]) - 2), a[1] - 5, 'middle']
}

export function route(s, t, k) {
  let pts
  if (k.via) pts = [[s.x, s.y], ...k.via, [t.x, t.y]]
  else switch (k.mode || 'S') {
    case 'S': pts = [[s.x, s.y], [t.x, t.y]]; break
    case 'H': pts = [[s.x, s.y], [k.lane, s.y], [k.lane, t.y], [t.x, t.y]]; break
    case 'V': pts = [[s.x, s.y], [s.x, k.lane], [t.x, k.lane], [t.x, t.y]]; break
    case 'HV': pts = [[s.x, s.y], [t.x, s.y], [t.x, t.y]]; break
    case 'VH': pts = [[s.x, s.y], [s.x, t.y], [t.x, t.y]]; break
    default: throw new Error('mode')
  }
  const out = []
  for (const p of pts) { const l = out[out.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p) }
  return out
}

export function save(scene, dir, name) {
  const svg = scene.toSvg()
  writeFileSync(`${dir}/${name}.svg`, svg)
  const png = new Resvg(svg, { fitTo: { mode: 'zoom', value: 1 }, font: { defaultFontFamily: 'Meiryo' } }).render().asPng()
  writeFileSync(`${dir}/${name}.png`, png)
}

export function loadIR(path, moduleId) {
  const c = JSON.parse(readFileSync(path, 'utf8'))
  return c.modules.find(m => m.id === moduleId)
}

// ---------------- grid auto-router (own tool for direct drawing; orthogonal, obstacle aware) ----------------
export class Router {
  constructor(scene, g = 6) { this.S = scene; this.g = g; this.edge = new Map(); this.node = new Map(); this.W = Math.ceil(scene.W / g); this.H = Math.ceil(scene.H / g) }
  cell(x, y) { return [Math.round(x / this.g), Math.round(y / this.g)] }
  blocked(cx, cy, own) {
    const g = this.g, x = cx * g, y = cy * g
    for (const [id, b] of Object.entries(this.S.boxes)) {
      if (own.has(id)) continue
      if (x >= b.x - 0.1 && x <= b.x + b.w + 0.1 && y >= b.y - 0.1 && y <= b.y + b.h + 0.1) return true
    }
    return false
  }
  reserve(net, key) {
    const sp = this.S.ports[key], d = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }[sp.side]
    const c = this.cell(sp.x, sp.y), t = [c[0] + d[0], c[1] + d[1]]
    this.edge.set(`${Math.min(c[0], t[0])},${Math.min(c[1], t[1])},${d[0] ? 'h' : 'v'}`, net)
    this.node.set(c.join(), { net, k: 'c' }); this.node.set(t.join(), { net, k: 'c' })
  }
  // route one net: src key, sink keys; returns via lists per sink (interior points)
  routeNet(net, src, sinks) {
    const S = this.S, g = this.g
    const outv = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }
    const sp = S.ports[src]
    const own = new Set([src.split('.')[0], ...sinks.map(k => k.split('.')[0])])
    const res = []
    const parent = new Map()
    const used = new Set() // own cells (nodes)
    const mark = (a, b) => { // mark edge a-b
      const hk = a[1] === b[1] ? 'h' : 'v'
      const lo = hk === 'h' ? (a[0] < b[0] ? a : b) : (a[1] < b[1] ? a : b)
      this.edge.set(`${lo[0]},${lo[1]},${hk}`, net)
    }
    const sd = outv[sp.side]; const sc = this.cell(sp.x, sp.y); const ss = [sc[0] + sd[0], sc[1] + sd[1]]
    used.add(sc.join()); used.add(ss.join()); mark(sc, ss); parent.set(sc.join(), null); parent.set(ss.join(), sc.join())
    this.node.set(sc.join(), { net, k: 'c' }); this.node.set(ss.join(), { net, k: sd[0] ? 'h' : 'v' })
    for (const sk of sinks) {
      const tp = S.ports[sk]; const td = outv[tp.side]; const tc = this.cell(tp.x, tp.y); const ts = [tc[0] + td[0], tc[1] + td[1]]
      // A* from every own node (cost 0) to ts
      const key = (x, y, d) => (y * this.W + x) * 5 + d
      const open = [], best = new Map(), prev = new Map()
      const push = (x, y, d, c, from) => { const k = key(x, y, d); if (best.has(k) && best.get(k) <= c) return; best.set(k, c); prev.set(k, from); hpush(open, [c + Math.abs(x - ts[0]) + Math.abs(y - ts[1]), c, x, y, d]) }
      for (const u of used) { const [x, y] = u.split(',').map(Number); push(x, y, 4, 0, null) }
      let goal = null
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      while (open.length) {
        const [, c, x, y, d] = hpop(open)
        if (best.get(key(x, y, d)) < c) continue
        if (x === ts[0] && y === ts[1]) { goal = [x, y, d]; break }
        for (let nd = 0; nd < 4; nd++) {
          if (d !== 4 && ((d ^ 1) === nd)) continue
          const nx = x + dirs[nd][0], ny = y + dirs[nd][1]
          if (nx < 0 || ny < 0 || nx >= this.W || ny >= this.H) continue
          if (this.minX && nx * g < this.minX && !(nx === ts[0] && ny === ts[1])) continue
          if (this.bnd && !(nx === ts[0] && ny === ts[1]) && (ny * g < this.bnd.y0 || ny * g > this.bnd.y1 || nx * g < this.bnd.x0 || nx * g > this.bnd.x1)) continue
          const isGoal = nx === ts[0] && ny === ts[1]
          if (!isGoal && this.blocked(nx, ny, new Set())) continue
          const curN = this.node.get(x + ',' + y); if (curN && curN.net !== net && d !== 4 && nd !== d) continue
          const hk = nd < 2 ? 'h' : 'v'
          const lo = nd === 0 || nd === 2 ? [x, y] : [nx, ny]
          const ek = `${lo[0]},${lo[1]},${hk}`
          const eo = this.edge.get(ek); if (eo && eo !== net) continue
          const nn = this.node.get(nx + ',' + ny)
          let add = 1
          if (nn && nn.net !== net) { if (nn.k === 'c' || nn.k === hk) continue; add += 8 }
          if (d !== 4 && d !== nd) add += 3
          if (isGoal && false) add = 1
          push(nx, ny, nd, c + add, key(x, y, d))
        }
      }
      if (!goal) throw new Error(`no route ${net} ${src}->${sk}`)
      // reconstruct
      const pts = []; let k = key(goal[0], goal[1], goal[2])
      while (k !== null && k !== undefined) { const d = k % 5, r = (k - d) / 5, x = r % this.W, y = (r - x) / this.W; pts.push([x, y]); k = prev.get(k) }
      pts.reverse()
      const path = [...pts, tc]
      for (let i = 1; i < path.length; i++) { const kk = path[i].join(); if (!parent.has(kk)) parent.set(kk, path[i - 1].join()) }
      for (let i = 0; i < path.length - 1; i++) { mark(path[i], path[i + 1]); used.add(path[i].join()) }
      used.add(tc.join()); used.add(ts.join())
      for (let i = 0; i < path.length; i++) {
        const a = path[i], pre = path[i - 1], nx = path[i + 1]
        const h = (pre && pre[1] === a[1]) || (nx && nx[1] === a[1]), v = (pre && pre[0] === a[0]) || (nx && nx[0] === a[0])
        const old = this.node.get(a.join())
        if (!old) this.node.set(a.join(), { net, k: h && v ? 'c' : h ? 'h' : 'v' })
        else if (old.net === net && old.k !== 'c' && ((h && v) || (old.k === 'h' && v) || (old.k === 'v' && h))) old.k = 'c'
      }
      const chain = []; let ck = tc.join()
      while (ck) { chain.push(ck.split(',').map(Number)); ck = parent.get(ck) }
      chain.reverse()
      const xy = chain.map(c => [c[0] * g, c[1] * g])
      const clean = xy.filter((p, i) => i === 0 || i === xy.length - 1 || !((xy[i - 1][0] === p[0] && p[0] === xy[i + 1][0]) || (xy[i - 1][1] === p[1] && p[1] === xy[i + 1][1])))
      res.push({ sink: sk, via: clean.slice(1, -1) })
    }
    return res
  }
}

function hpush(h, v) { h.push(v); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p } }
function hpop(h) { const t = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { let m = i; const a = 2 * i + 1, b = a + 1; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m } } return t }

// ---- additive (round 5): filled functional band, visually distinct from signal lines (no dashes, no stroke)
Scene.prototype.band = function (label, x, y, w, h, members, o = {}) {
  const fill = o.fill || '#f1f3f7'
  this.under.push(`<g data-group="${label}" data-members="${members.join(',')}"><rect class="group" x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="none"/><text x="${o.right ? x + w - 10 : x + 10}" y="${o.top ? y + 18 : y + h - 8}" text-anchor="${o.right ? 'end' : 'start'}" font-size="13" fill="#4a5568" font-weight="bold">${this.esc(label)}</text></g>`)
}
// stub for a pin whose other end is drawn on another sheet: short arrow plus text, not a net
Scene.prototype.stub = function (x, y, dir, label, o = {}) {
  const L = o.len || 26, col = o.col || '#555'
  const [dx, dy] = { R: [1, 0], L: [-1, 0], D: [0, 1], U: [0, -1] }[dir]
  const x0 = x - dx * L, y0 = y - dy * L
  this.body.push(`<polyline points="${x0},${y0} ${x},${y}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="4 3"/><polygon points="${x},${y} ${x - dx * 8 - dy * 3.5},${y - dy * 8 + dx * 3.5} ${x - dx * 8 + dy * 3.5},${y - dy * 8 - dx * 3.5}" fill="${col}"/>`)
  const [tx, ty, an] = dir === 'R' ? [x0, y0 - 6, 'start'] : dir === 'L' ? [x0, y0 - 6, 'end'] : dir === 'D' ? [x0 + 6, y0 + 4, 'start'] : [x0 + 6, y0 + 4, 'start']
  this.text(tx, ty, label, { size: 12, anchor: an, fill: col })
}
