// Hand-drawing helpers for the direct (Method B) drawings. No harness engine:
// every coordinate is given by the drawing script (top.mjs / chan.mjs); this file only emits SVG text.
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
export function canvas(W, H) {
  const o = []; const ports = {}
  const C = { data: '#1f5fbf', address: '#1a8a4a', control: '#777' }
  const api = {
    o, ports,
    raw: s => o.push(s),
    text(x, y, s, o2 = {}) {
      o.push(`<text x="${x}" y="${y}" font-size="${o2.size || 13}" font-weight="${o2.bold ? 700 : 400}" text-anchor="${o2.anchor || 'start'}" fill="${o2.fill || '#222'}">${esc(s)}</text>`)
    },
    group(x, y, w, h, label, right) {
      o.push(`<rect class="group" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#f6f8fb" stroke="#9aa5b5" stroke-dasharray="7 4"/>`)
      if (right) api.text(x + w - 8, y + 15, label, { size: 13, fill: '#56627a', anchor: 'end' }); else api.text(x + 8, y + 15, label, { size: 13, fill: '#56627a' })
    },
    pin(inst, name, x, y, dir, label, lab) {
      ports[inst + '.' + name] = { x, y, dir }
      o.push(`<circle class="port" data-port="${inst}.${name}" data-dir="${dir}" cx="${x}" cy="${y}" r="2" fill="none" stroke="none"/>`)
      if (label && lab) { const [dx, dy, anchor] = lab; api.text(x + dx, y + dy, label, { size: 12, anchor, fill: '#444' }) }
    },
    inst(id, symbol, x, y, w, h, body, title, sub, tx) {
      o.push(`<g data-inst="${id}" data-symbol="${symbol}" data-bbox="${x},${y},${w},${h}">`)
      o.push(body)
      const cx = tx ? tx[0] : x + w / 2, cy = tx ? tx[1] : y + h / 2 - (sub ? 4 : -4)
      api.text(cx, cy, title, { bold: 1, size: 14, anchor: 'middle' })
      if (sub) sub.split('|').forEach((l, i) => api.text(cx, cy + 16 + i * 15, l, { size: 12, anchor: 'middle', fill: '#444' }))
      o.push('</g>')
    },
    rectBody: (x, y, w, h, fill = '#fff', rx = 6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="#222" stroke-width="1.8"/>`,
    fifoBody(x, y, w, h, cells = 8) { let s = api.rectBody(x, y, w, h, '#fffbe8', 3); for (let i = 1; i < cells; i++) s += `<line x1="${x + w * i / cells}" y1="${y + h - 14}" x2="${x + w * i / cells}" y2="${y + h}" stroke="#888"/>`; return s },
    arbBody(x, y, w, h) { return api.rectBody(x, y, w, h, '#fdeee3', 4) + `<circle cx="${x + w - 16}" cy="${y + 16}" r="9" fill="none" stroke="#a55"/>` },
    // dir 'R': wide side left, output right (mux). dir 'L': wide side right, input right (demux).
    muxPoly(x, y, w, h, dir) {
      const k = 0.2 * h
      const pts = dir === 'R' ? [[x, y], [x + w, y + k], [x + w, y + h - k], [x, y + h]] : [[x + w, y], [x + w, y + h], [x, y + h - k], [x, y + k]]
      return `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="#e9f2e3" stroke="#222" stroke-width="1.8"/>`
    },
    // tos: array of sink port ids (single route `via` shared) -- or [[sink, via], ...]
    wire(net, from, tos, width, kind, via, label) {
      const f = ports[from]; if (!f) throw new Error('no port ' + from)
      const col = C[kind] || C.data, wide = width >= 8
      const sw = kind === 'control' ? 1.3 : wide ? 3.2 : 1.8
      const dash = kind === 'control' ? ' stroke-dasharray="5 3"' : ''
      const multi = Array.isArray(tos[0])
      const sinks = tos.map(t => (multi ? t[0] : t)), vias = tos.map(t => (multi ? t[1] : via))
      o.push(`<g data-net="${net}" data-from="${from}" data-to="${sinks.join(',')}" data-width="${width}" data-kind="${kind}">`)
      let best = null
      sinks.forEach((s, i) => {
        const t = ports[s]; if (!t) throw new Error('no port ' + s)
        let p = [[f.x, f.y], ...(vias[i] || []), [t.x, t.y]]
        p = p.filter((q, j) => j === 0 || q[0] !== p[j - 1][0] || q[1] !== p[j - 1][1])
        p = p.filter((q, j) => j === 0 || j === p.length - 1 || !((p[j - 1][0] === q[0] && q[0] === p[j + 1][0]) || (p[j - 1][1] === q[1] && q[1] === p[j + 1][1])))
        o.push(`<polyline class="wire" points="${p.map(q => q.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${sw}"${dash} stroke-linejoin="round"/>`)
        const a = p[p.length - 2], b = p[p.length - 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-d[1], d[0]]
        const A = 11, W = 5
        const q1 = [b[0] - A * d[0] + W * n[0], b[1] - A * d[1] + W * n[1]], q2 = [b[0] - A * d[0] - W * n[0], b[1] - A * d[1] - W * n[1]]
        o.push(`<polygon class="arrow" data-tip="${b[0]},${b[1]}" points="${b.join(',')} ${q1.map(v => +v.toFixed(2)).join(',')} ${q2.map(v => +v.toFixed(2)).join(',')}" fill="${col}"/>`)
        for (let j = 0; j + 1 < p.length; j++) { const len = Math.abs(p[j + 1][0] - p[j][0]) + Math.abs(p[j + 1][1] - p[j][1]); if (!best || len > best.len) best = { len, a: p[j], b: p[j + 1] } }
      })
      if (best) {
        const mx = (best.a[0] + best.b[0]) / 2, my = (best.a[1] + best.b[1]) / 2, vert = best.a[0] === best.b[0]
        if (wide) o.push(vert ? `<line x1="${mx - 5}" y1="${my + 5}" x2="${mx + 5}" y2="${my - 5}" stroke="${col}" stroke-width="2"/>` : `<line x1="${mx - 4}" y1="${my + 6}" x2="${mx + 4}" y2="${my - 6}" stroke="${col}" stroke-width="2"/>`)
        const lab = Array.isArray(label) ? label : [label]
        const lx = (vert ? mx + 7 : mx) + (lab[1] || 0), ly = (vert ? my + 4 : my - 8) + (lab[2] || 0)
        o.push(`<text class="wlabel" data-for="${net}" x="${lx}" y="${ly}" font-size="12" text-anchor="${lab[3] || (vert ? 'start' : 'middle')}" fill="${col}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(lab[0] || net)} · ${width}</text>`)
      }
      o.push('</g>')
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
    ramBody(x, y, w, h) { let s = api.rectBody(x, y, w, h, '#f3ecff', 3); for (let i = 1; i < 5; i++) s += `<line x1="${x}" y1="${y + h * i / 5}" x2="${x + w}" y2="${y + h * i / 5}" stroke="#b9a7d6"/>`; return s },
    ctlBody: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="#fdf3d8" stroke="#222" stroke-width="1.8"/>`,
    done() {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>\n${o.join('\n')}\n</svg>\n`
    }
  }
  return api
}
