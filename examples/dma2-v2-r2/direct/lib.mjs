// Hand-drawing helpers for the direct (Method B) drawings. No harness engine:
// every coordinate is given by the drawing script (top.mjs / chan.mjs); this file only emits SVG text.
// Shared fill palette (also used by the legend in symbols.mjs)
export const FILL = { module: '#ffffff', instance: '#eef3fb', compute: '#f1f1f1', control: '#fdf3d8', fifo: '#fffbe8', memory: '#f3ecff', arbiter: '#fdeee3', mux: '#e9f2e3', group: '#f6f8fb' }
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
// Colour by data path (also named in the legend; the net names listed there make the encoding non-colour-only).
export const PATHS = {
  descriptor: ['#0072B2', '#00436b', 'descriptor fetch'], read: ['#009E73', '#005c43', 'read data'], write: ['#D55E00', '#8a3a00', 'write data'],
  status: ['#CC79A7', '#7d2e5a', 'status write-back'], release: ['#8a7400', '#5a4b00', 'slot release / ticket'], flow: ['#555555', '#222222', 'flow control']
}
export function canvas(W, H) {
  const o = []; const ports = {}
  const C = { data: '#1f5fbf', address: '#1a8a4a', control: '#777' }
  const api = {
    o, ports, pathMap: {}, tb: [], bx: [], gr: [], segs: [], pend: [],
    used: { fills: new Set(), paths: new Set(), dash: false, wide: false, stub: false, group: false },
    raw: s => o.push(s),
    text(x, y, s, o2 = {}) {
      { const fs = o2.size || 13; let w = 0; for (const ch of String(s)) w += (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1 : 0.6) * fs; if (o2.bold) w *= 1.08; const an = o2.anchor || 'start', x0 = an === 'middle' ? x - w / 2 : an === 'end' ? x - w : x; api.tb.push({ x0, x1: x0 + w, y0: y - 0.8 * fs, y1: y + 0.25 * fs }) }
      o.push(`<text x="${x}" y="${y}" font-size="${o2.size || 13}" font-weight="${o2.bold ? 700 : 400}" text-anchor="${o2.anchor || 'start'}" fill="${o2.fill || '#222'}">${esc(s)}</text>`)
    },
    // pos: 'tl' | 'tr' | 'bl' | 'br' (true = 'tr'); the label sits inside the frame corner
    group(x, y, w, h, label, pos = 'tl') {
      api.gr.push({ x, y, w, h }); api.used.group = true; api.used.fills.add(FILL.group)
      if (pos === true) pos = 'tr'
      o.push(`<rect class="group" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${FILL.group}" stroke="#9aa5b5" stroke-dasharray="7 4"/>`)
      const r = pos[1] === 'r', b = pos[0] === 'b'
      api.text(r ? x + w - 8 : x + 8, b ? y + h - 8 : y + 15, label, { size: 13, fill: '#56627a', anchor: r ? 'end' : 'start' })
    },
    // sheet title, always top-left; sub = optional second line (view / sheet role)
    title(text, sub) {
      api.text(36, 44, text, { bold: 1, size: 16 })
      if (sub) api.text(36, 62, sub, { size: 12.5, fill: '#444' })
    },
    // what the other sheets of the same module contain (multi-sheet modules)
    sheetref(x, y, lines) { lines.forEach((l, i) => o.push(`<text class="sheetref" x="${x}" y="${y + i * 18}" font-size="12.5" font-weight="400" text-anchor="start" fill="#7a2d2d">${esc(l)}</text>`)) },
    // placeholder for a block that is drawn on another sheet of the same module (identical position)
    ghost(id, x, y, w, h, title, note) {
      o.push(`<g data-inst="${id}" data-symbol="control" data-bbox="${x},${y},${w},${h}">`)
      o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="none" stroke="#aaa" stroke-width="1.4" stroke-dasharray="4 3"/>`)
      api.text(x + w / 2, y + h / 2 + (note ? -2 : 4), title, { size: 13, anchor: 'middle', fill: '#888' })
      if (note) api.text(x + w / 2, y + h / 2 + 14, note, { size: 12, anchor: 'middle', fill: '#888' })
      o.push('</g>')
    },    pin(inst, name, x, y, dir, label, lab) {
      ports[inst + '.' + name] = { x, y, dir }
      o.push(`<circle class="port" data-port="${inst}.${name}" data-dir="${dir}" cx="${x}" cy="${y}" r="2" fill="none" stroke="none"/>`)
      if (label && lab) { const [dx, dy, anchor] = lab; api.text(x + dx, y + dy, label, { size: 12, anchor, fill: '#444' }) }
    },
    inst(id, symbol, x, y, w, h, body, title, sub, tx) {
      api.bx.push({ x, y, w, h }); { const f = (String(body).match(/<(?:rect|polygon)\b[^>]*\bfill="(#[0-9a-fA-F]+)"/) || [])[1]; if (f) api.used.fills.add(f.toLowerCase()) }
      o.push(`<g data-inst="${id}" data-symbol="${symbol}" data-bbox="${x},${y},${w},${h}">`)
      o.push(body)
      const cx = tx ? tx[0] : x + w / 2, cy = tx ? tx[1] : y + h / 2 - (sub ? 4 : -4)
      api.text(cx, cy, title, { bold: 1, size: 14, anchor: 'middle' })
      if (sub) sub.split('|').forEach((l, i) => api.text(cx, cy + 16 + i * 15, l, { size: 12, anchor: 'middle', fill: '#444' }))
      o.push('</g>')
    },
    rectBody: (x, y, w, h, fill = FILL.module, rx = 6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="#222" stroke-width="1.8"/>`,
    fifoBody(x, y, w, h, cells = 8) { let s = api.rectBody(x, y, w, h, FILL.fifo, 3); for (let i = 1; i < cells; i++) s += `<line x1="${x + w * i / cells}" y1="${y + h - 14}" x2="${x + w * i / cells}" y2="${y + h}" stroke="#888"/>`; return s },
    arbBody(x, y, w, h) { return api.rectBody(x, y, w, h, FILL.arbiter, 4) + `<circle cx="${x + w - 16}" cy="${y + 16}" r="9" fill="none" stroke="#a55"/>` },
    // dir 'R': wide side left, output right (mux). dir 'L': wide side right, input right (demux).
    muxPoly(x, y, w, h, dir) {
      const k = 0.2 * h
      const pts = dir === 'R' ? [[x, y], [x + w, y + k], [x + w, y + h - k], [x, y + h]] : [[x + w, y], [x + w, y + h], [x, y + h - k], [x, y + k]]
      return `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${FILL.mux}" stroke="#222" stroke-width="1.8"/>`
    },
    // tos: array of sink port ids (single route `via` shared) -- or [[sink, via], ...]
    wire(net, from, tos, width, kind, via, label) {
      const f = ports[from]; if (!f) throw new Error('no port ' + from)
      const pth = PATHS[api.pathMap[net]]
      const col = pth ? pth[0] : (C[kind] || C.data), tcol = pth ? pth[1] : col, wide = width >= 8
      const sw = kind === 'control' ? 1.3 : wide ? 3.2 : 1.8
      const dash = kind === 'control' ? ' stroke-dasharray="5 3"' : ''
      api.used.paths.add(pth ? api.pathMap[net] : 'kind-' + kind); if (kind === 'control') api.used.dash = true; if (wide) api.used.wide = true
      const multi = Array.isArray(tos[0])
      const sinks = tos.map(t => (multi ? t[0] : t)), vias = tos.map(t => (multi ? t[1] : via))
      o.push(`<g data-net="${net}" data-from="${from}" data-to="${sinks.join(',')}" data-width="${width}" data-kind="${kind}"${pth ? ` data-path="${api.pathMap[net]}"` : ''}>`)
      let best = null; const allp = []
      sinks.forEach((s, i) => {
        const t = ports[s]; if (!t) throw new Error('no port ' + s)
        let p = [[f.x, f.y], ...(vias[i] || []), [t.x, t.y]]
        p = p.filter((q, j) => j === 0 || q[0] !== p[j - 1][0] || q[1] !== p[j - 1][1])
        p = p.filter((q, j) => j === 0 || j === p.length - 1 || !((p[j - 1][0] === q[0] && q[0] === p[j + 1][0]) || (p[j - 1][1] === q[1] && q[1] === p[j + 1][1])))
        allp.push(p)
        for (let j = 0; j + 1 < p.length; j++) api.segs.push({ net, a: p[j], b: p[j + 1] })
        o.push(`<polyline class="wire" points="${p.map(q => q.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${sw}"${dash} stroke-linejoin="round"/>`)
        const a = p[p.length - 2], b = p[p.length - 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-d[1], d[0]]
        const [A, W] = api.arrow || [11, 5]
        const q1 = [b[0] - A * d[0] + W * n[0], b[1] - A * d[1] + W * n[1]], q2 = [b[0] - A * d[0] - W * n[0], b[1] - A * d[1] - W * n[1]]
        o.push(`<polygon class="arrow" data-tip="${b[0]},${b[1]}" points="${b.join(',')} ${q1.map(v => +v.toFixed(2)).join(',')} ${q2.map(v => +v.toFixed(2)).join(',')}" fill="${col}"/>`)
        for (let j = 0; j + 1 < p.length; j++) { const len = Math.abs(p[j + 1][0] - p[j][0]) + Math.abs(p[j + 1][1] - p[j][1]); if (!best || len > best.len) best = { len, a: p[j], b: p[j + 1] } }
      })
      if (best) {
        const mx = (best.a[0] + best.b[0]) / 2, my = (best.a[1] + best.b[1]) / 2, vert = best.a[0] === best.b[0]
        if (wide) o.push(vert ? `<line x1="${mx - 5}" y1="${my + 5}" x2="${mx + 5}" y2="${my - 5}" stroke="${col}" stroke-width="2"/>` : `<line x1="${mx - 4}" y1="${my + 6}" x2="${mx + 4}" y2="${my - 6}" stroke="${col}" stroke-width="2"/>`)
        const lab = Array.isArray(label) ? label : [label]
        const text = `${lab[0] || net} · ${width}`
        const id = api.pend.length
        api.pend.push({ id, net, text, tcol, forced: (lab[4] && (!api.autoLabels || lab[5])) ? { x: lab[4][0], y: lab[4][1], anchor: lab[3] || (vert ? 'start' : 'middle') } : null })
        o.push(`@@LABEL${id}@@`)
      }
      // junction dots at real branches (not at the source pin)
      const on = (q, w) => { for (let i = 0; i + 1 < w.length; i++) { const [a, b] = [w[i], w[i + 1]], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2)); if (Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy) <= 0.6) return true } return false }
      const seen = new Set()
      for (const w of allp) for (const v of allp) {
        if (w === v) continue
        let last = null, left = false
        for (let i = 0; i + 1 < w.length && !left; i++) { const L = Math.max(1, Math.round(Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1]))); for (let k = 0; k <= L; k++) { const q = [w[i][0] + (w[i + 1][0] - w[i][0]) * k / L, w[i][1] + (w[i + 1][1] - w[i][1]) * k / L]; if (on(q, v)) last = q; else { left = true; break } } }
        if (!left || !last || Math.hypot(last[0] - w[0][0], last[1] - w[0][1]) <= 1.5) continue
        const key = Math.round(last[0]) + ',' + Math.round(last[1]); if (seen.has(key)) continue; seen.add(key)
        o.push(`<circle class="junction" cx="${Math.round(last[0])}" cy="${Math.round(last[1])}" r="3.5" fill="${col}"/>`)
      }
      o.push('</g>')
    },
    // short stub on a mux/demux (or any) pin whose wire is drawn on another sheet: dotted line + net name, italic.
    // dir: 'l' | 'r' | 'u' | 'd' = direction the stub points away from the pin; note = text after the net label
    stub(port, net, dir, note) {
      if (api.stubStyle) return api.stub2(port, net, dir, note)
      const p = ports[port]; if (!p) throw new Error('no port ' + port)
      const n = api.mod.nets.find(x => x.id === net); if (!n) throw new Error('no IR net ' + net)
      const pth = PATHS[api.pathMap[net]], col = pth ? pth[0] : '#777', tcol = pth ? pth[1] : '#333'
      const [dx, dy] = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] }[dir], Ls = 22
      const q = [p.x + dx * Ls, p.y + dy * Ls]
      const anchor = dir === 'l' ? 'end' : dir === 'r' ? 'start' : 'middle'
      const tx = dir === 'l' ? p.x : dir === 'r' ? p.x : q[0], ty = dir === 'u' ? q[1] - 5 : dir === 'd' ? q[1] + 14 : p.y - 6
      o.push(`<g class="stub" data-port="${port}" data-net="${net}"><line x1="${p.x}" y1="${p.y}" x2="${q[0]}" y2="${q[1]}" stroke="${col}" stroke-width="2.2" stroke-dasharray="1.5 3.5" stroke-linecap="round"/>`)
      o.push(`<circle cx="${q[0]}" cy="${q[1]}" r="2.6" fill="#fff" stroke="${col}" stroke-width="1.4"/>`)
      { const tt = `${net} · ${n.payload_width_bits}`, w = tt.length * 7.2, x0 = anchor === 'end' ? tx - w : anchor === 'middle' ? tx - w / 2 : tx; api.tb.push({ x0, x1: x0 + w, y0: ty - 9.6, y1: ty + 3 }) }
      o.push(`<text x="${tx}" y="${ty}" font-size="12" font-style="italic" text-anchor="${anchor}" fill="${tcol}">${esc(net)} · ${n.payload_width_bits}${note ? ' ' + esc(note) : ''}</text></g>`)
    },
    // off-page connector stub: thin solid line in the path colour ending in a small flag that carries the number of the sheet
    // where the wire is drawn; the net label sits beyond the flag (never beside the mux outline).
    stub2(port, net, dir, note) {
      const p = ports[port]; if (!p) throw new Error('no port ' + port)
      const n = api.mod.nets.find(x => x.id === net); if (!n) throw new Error('no IR net ' + net)
      const pth = PATHS[api.pathMap[net]], col = pth ? pth[0] : '#777', tcol = pth ? pth[1] : '#333'
      const [dx, dy] = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] }[dir], Ls = dx ? 8 : 16, FW = 18, FH = 14, hw = FH / 2
      const e = [p.x + dx * Ls, p.y + dy * Ls], f = [e[0] + dx * FW, e[1] + dy * FW], tip = [f[0] + dx * 5, f[1] + dy * 5]
      const pts = dx ? [[e[0], e[1] - hw], [f[0], f[1] - hw], tip, [f[0], f[1] + hw], [e[0], e[1] + hw]] : [[e[0] - hw, e[1]], [f[0] - hw, f[1]], tip, [f[0] + hw, f[1]], [e[0] + hw, e[1]]]
      const lab = note === false ? net : `${net} · ${n.payload_width_bits}${note ? ' ' + note : ''}`, w = lab.length * 7.2
      const mid = [(e[0] + f[0]) / 2, (e[1] + f[1]) / 2]
      let lx, ly, an
      if (dir === 'l') { lx = f[0] + 4; ly = p.y - 9; an = 'end'; lx = p.x - 10 } else if (dir === 'r') { lx = p.x + 10; ly = p.y - 9; an = 'start' } else { lx = p.x + 12; ly = tip[1] + (dir === 'u' ? -2 : 12); an = 'start' }
      const x0 = an === 'end' ? lx - w : lx
      api.tb.push({ x0, x1: x0 + w, y0: ly - 9.6, y1: ly + 3 }); api.used.stub = true
      o.push(`<g class="stub" data-port="${port}" data-net="${net}"><line x1="${p.x}" y1="${p.y}" x2="${e[0]}" y2="${e[1]}" stroke="${col}" stroke-width="2"/>`)
      o.push(`<polygon points="${pts.map(q => q.map(v => +v.toFixed(1)).join(',')).join(' ')}" fill="#fff" stroke="${col}" stroke-width="1.5"/>`)
      o.push(`<text x="${mid[0]}" y="${mid[1] + 4.2}" font-size="12" font-weight="700" text-anchor="middle" fill="${tcol}">${api.stubStyle.sheet}</text>`)
      o.push(`<text x="${lx}" y="${ly}" font-size="12" font-style="italic" text-anchor="${an}" fill="${tcol}">${esc(lab)}</text></g>`)
    },
    useIR(mod) { api.mod = mod },
    // W: wire a net by IR id; vias[i] = route for IR sink i (array of waypoints), 'skip' = sink not drawn
    W(id, vias = [], label) {
      const n = api.mod.nets.find(x => x.id === id); if (!n) throw new Error('no IR net ' + id)
      const ep = e => (e.instance_id || 'top') + '.' + e.port_id
      const tos = []; n.sinks.forEach((s, i) => { if (vias[i] !== 'skip') tos.push([ep(s), vias[i] || null]) })
      api.wire(id, ep(n.source), tos, n.payload_width_bits, n.kind === 'control' ? 'control' : n.kind === 'address' ? 'address' : 'data', null, label)
    },
    omit(items, reason) { o.push(`<g class="omitted" data-items="${items}" data-reason="${esc(reason)}"/>`) },
    ramBody(x, y, w, h) { let s = api.rectBody(x, y, w, h, FILL.memory, 3); for (let i = 1; i < 5; i++) s += `<line x1="${x}" y1="${y + h * i / 5}" x2="${x + w}" y2="${y + h * i / 5}" stroke="#b9a7d6"/>`; return s },
    ctlBody: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${FILL.control}" stroke="#222" stroke-width="1.8"/>`,
    // automatic wire-label placement: candidates along every segment of the net, scored against everything known at the end
    placeLabels() {
      const rd = (b, q) => { const dx = Math.max(q.x0 - b.x1, 0, b.x0 - q.x1), dy = Math.max(q.y0 - b.y1, 0, b.y0 - q.y0 + 0 > 0 ? 0 : 0, q.y0 - b.y1, b.y0 - q.y1); return Math.hypot(dx, Math.max(q.y0 - b.y1, 0, b.y0 - q.y1)) }
      const hit = (a, b, m = 0) => a.x0 < b.x1 + m && b.x0 < a.x1 + m && a.y0 < b.y1 + m && b.y0 < a.y1 + m
      const sbox = s => ({ x0: Math.min(s.a[0], s.b[0]) - 0.5, x1: Math.max(s.a[0], s.b[0]) + 0.5, y0: Math.min(s.a[1], s.b[1]) - 0.5, y1: Math.max(s.a[1], s.b[1]) + 0.5 })
      const placed = [], text = {}
      const tbAll = api.tb.slice()
      const order = api.pend.slice().sort((p, q) => (q.forced ? 1 : 0) - (p.forced ? 1 : 0))
      for (const L of order) {
        const w = L.text.length * 7.2
        const mk = (px, py, an) => { const x0 = an === 'middle' ? px - w / 2 : an === 'end' ? px - w : px; return { x0, x1: x0 + w, y0: py - 9.6, y1: py + 3 } }
        let cands = []
        if (L.forced) cands.push({ px: L.forced.x, py: L.forced.y, an: L.forced.anchor, pen: 0 })
        else for (const s of api.segs.filter(q => q.net === L.net)) {
          const len = Math.abs(s.a[0] - s.b[0]) + Math.abs(s.a[1] - s.b[1]); if (len < 24) continue
          const horz = Math.abs(s.a[1] - s.b[1]) < 0.5
          for (const f of [0.5, 0.35, 0.65, 0.2, 0.8, 0.12, 0.88]) {
            const cx = s.a[0] + (s.b[0] - s.a[0]) * f, cy = s.a[1] + (s.b[1] - s.a[1]) * f
            const pen = Math.abs(f - 0.5) * 12 - Math.min(len, 300) / 25
            const gap = api.labelGap || [7, 16]
            if (horz) { cands.push({ px: cx, py: cy - gap[0], an: 'middle', pen }); cands.push({ px: cx, py: cy + gap[1], an: 'middle', pen: pen + 1 }) }
            else { cands.push({ px: cx + 7, py: cy + 4, an: 'start', pen }); cands.push({ px: cx - 7, py: cy + 4, an: 'end', pen: pen + 1 }) }
          }
        }
        let best = null
        for (const cd of cands) {
          const b = mk(cd.px, cd.py, cd.an); let sc = cd.pen
          for (const t of tbAll) if (hit(b, t, 1)) sc += 1000
          for (const p of placed) if (hit(b, p, 1)) sc += 1000
          for (const q of api.bx) { const r = { x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h }; if (hit(b, r, 1)) sc += 1000 }
          for (const q of api.gr) { const r = { x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h }; const inside = b.x0 >= r.x0 && b.x1 <= r.x1 && b.y0 >= r.y0 && b.y1 <= r.y1, outside = !hit(b, r); if (!inside && !outside) sc += 300 }
          let own = Infinity, fo = Infinity
          for (const s of api.segs) { const d = rd(b, sbox(s)); if (s.net === L.net) own = Math.min(own, d); else { fo = Math.min(fo, d); if (d < 0.5) sc += 1000 } }
          if (fo - own < Math.max(6, 0.7 * own)) sc += 400 + Math.max(0, 8 - (fo - own)) * 20
          if (own > 12) sc += (own - 12) * 4
          if (!best || sc < best.sc) best = { ...cd, sc, b }
        }
        if (!best) best = { px: 0, py: 0, an: 'start', b: mk(0, 0, 'start'), sc: 1e9 }
        placed.push(best.b)
        text[L.id] = `<text class="wlabel" data-for="${L.net}" x="${Math.round(best.px * 10) / 10}" y="${Math.round(best.py * 10) / 10}" font-size="12" text-anchor="${best.an}" fill="${L.tcol}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(L.text)}</text>`
      }
      for (let i = 0; i < o.length; i++) o[i] = o[i].replace(/@@LABEL(\d+)@@/, (m, k) => text[+k])
    },
    done() {
      api.placeLabels()
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>\n${o.join('\n')}\n</svg>\n`
    }
  }
  return api
}



