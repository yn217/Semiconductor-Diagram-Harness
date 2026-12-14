// Shared generic symbol module: slim mux / demux. Width is fixed (never grows with text or routing);
// height follows the pin count. Title is written beside the symbol, not inside.
import { FILL, PATHS } from './lib.mjs'
export const MUX_W = 30
// o: {id, kind:'mux'|'demux', x, y, h, wide:'L'|'R' (face with the many ports), wideP:[[name,dy,dir]], narrowP:[[name,dy,dir]],
//     edgeP:[[name,dx,'top'|'bottom',dir]] (dx from x), title}
export function slimMux(c, o) {
  const { id, x, y, h } = o, w = MUX_W, k = Math.round(0.2 * h)
  const xw = o.wide === 'L' ? x : x + w, xn = o.wide === 'L' ? x + w : x
  const pts = [[xw, y], [xn, y + k], [xn, y + h - k], [xw, y + h]]
  const body = `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${FILL.mux}" stroke="#222" stroke-width="1.8"/>`
  c.inst(id, o.kind, x, y, w, h, body, o.title || id, '', o.titleXY ? [o.titleXY[0], o.titleXY[1]] : [o.titleBelow ? x + w + 22 : x + w / 2, o.titleBelow ? y + h + 16 : y - 8])
  for (const [n, dy, d] of o.wideP) c.pin(id, n, xw, y + dy, d)
  for (const [n, dy, d] of o.narrowP) c.pin(id, n, xn, y + dy, d)
  for (const [n, dx, side, d] of o.edgeP || []) {
    const off = k * Math.abs(x + dx - xw) / w
    c.pin(id, n, x + dx, +(side === 'top' ? y + off : y + h - off).toFixed(2), d)
  }
}

// Shared legend (identical on every sheet): box colours / symbols, wire styles. Returns the height used.
// Placed by the drawing script at the bottom-left, below the frame.
export function legend(c, x, y, paths) {
  c.text(x, y, 'Legend', { bold: 1, size: 14 })
  const sw = (cx, cy, fill, label, extra = '') => {
    c.raw(`<rect x="${cx}" y="${cy}" width="30" height="16" rx="4" fill="${fill}" stroke="#222" stroke-width="1.3"${extra}/>`)
    c.text(cx + 38, cy + 13, label, { size: 12 })
  }
  const r1 = y + 14, r2 = y + 38, X = [0, 215, 470, 700, 960].map(v => x + v)
  sw(X[0], r1, FILL.module, 'module / sub-module')
  sw(X[1], r1, FILL.instance, 'expanded instance')
  sw(X[2], r1, FILL.compute, 'compute / logic block')
  sw(X[3], r1, FILL.control, 'control logic')
  sw(X[4], r1, FILL.fifo, 'FIFO / queue')
  sw(X[0], r2, FILL.memory, 'memory / RAM')
  sw(X[1], r2, FILL.arbiter, 'arbiter (round-robin glyph)')
  c.raw(`<polygon points="${X[2]},${r2} ${X[2] + 20},${r2 + 4} ${X[2] + 20},${r2 + 12} ${X[2]},${r2 + 16}" fill="${FILL.mux}" stroke="#222" stroke-width="1.3"/>`)
  c.text(X[2] + 38, r2 + 13, 'mux / demux (slim)', { size: 12 })
  c.raw(`<rect x="${X[3]}" y="${r2}" width="30" height="16" rx="8" fill="none" stroke="#aaa" stroke-width="1.3" stroke-dasharray="4 3"/>`)
  c.text(X[3] + 38, r2 + 13, 'drawn on other sheet', { size: 12 })
  c.raw(`<rect x="${X[4]}" y="${r2}" width="30" height="16" rx="6" fill="${FILL.group}" stroke="#9aa5b5" stroke-dasharray="5 3"/>`)
  c.text(X[4] + 38, r2 + 13, 'functional group', { size: 12 })
  const r3 = y + 72
  const ln = (cx, color, w, dash, label, tick) => {
    c.raw(`<line x1="${cx}" y1="${r3}" x2="${cx + 40}" y2="${r3}" stroke="${color}" stroke-width="${w}"${dash ? ' stroke-dasharray="5 3"' : ''}/>`)
    if (tick) c.raw(`<line x1="${cx + 16}" y1="${r3 + 6}" x2="${cx + 24}" y2="${r3 - 6}" stroke="${color}" stroke-width="2"/>`)
    c.text(cx + 48, r3 + 4, label, { size: 12 })
  }
  ln(X[0], '#1f5fbf', 3.2, 0, 'data bus >= 8 bit', 1)
  ln(X[1], '#1f5fbf', 1.8, 0, 'data signal < 8 bit')
  ln(X[2], '#1a8a4a', 3.2, 0, 'address', 1)
  ln(X[3], '#777', 1.3, 1, 'control / flow signal')
  c.text(X[4], r3 + 4, 'label = net . bits; crossing without dot = no connection', { size: 12 })
  // dotted stub = wire drawn on the other sheet
  c.raw(`<line x1="${X[4]}" y1="${r3 + 22}" x2="${X[4] + 22}" y2="${r3 + 22}" stroke="#555" stroke-width="2.2" stroke-dasharray="1.5 3.5" stroke-linecap="round"/><circle cx="${X[4] + 22}" cy="${r3 + 22}" r="2.6" fill="#fff" stroke="#555" stroke-width="1.4"/>`)
  c.text(X[4] + 32, r3 + 26, 'stub: wire is on the other sheet', { size: 12 })
  let h = 88
  if (paths) {
    // colour = data path; the net names make the code readable without colour
    c.text(x, y + 104, 'Wire colour = data path (nets of the path in the same colour; solid = data, dashed = control)', { size: 12, bold: 1 })
    Object.entries(paths).forEach(([p, nets], i) => {
      const yy = y + 124 + i * 18, col = PATHS[p]
      c.raw(`<line x1="${x}" y1="${yy - 4}" x2="${x + 34}" y2="${yy - 4}" stroke="${col[0]}" stroke-width="3.2"/>`)
      c.text(x + 44, yy, `${col[2]}: ${nets}`, { size: 12, fill: col[1] })
    })
    h = 124 + Object.keys(paths).length * 18
  }
  return h
}



// Compact legend generated from what the sheet really uses (c.used), one table, machine-checkable (<g class="legend">).
// names: fill hex -> label; paths: path id -> (PATHS entry); width = available width. Returns the height used.
export const FILL_NAMES = { '#ffffff': 'module / block', '#eef3fb': 'expanded instance', '#f1f1f1': 'compute / logic', '#fdf3d8': 'control logic', '#fffbe8': 'FIFO / queue', '#f3ecff': 'memory / RAM', '#fdeee3': 'arbiter', '#e9f2e3': 'mux / demux', '#f6f8fb': 'functional group' }
export function legendUsed(c, x, y, width = 1280, opts = {}) {
  const u = c.used, items = []
  const ent = (kind, attrs, draw, label, w) => items.push({ kind, attrs, draw, label, w })
  for (const f of ['#ffffff', '#eef3fb', '#f1f1f1', '#fdf3d8', '#fffbe8', '#f3ecff', '#fdeee3', '#e9f2e3', '#f6f8fb']) if (u.fills.has(f)) ent('fill', `data-fill="${f}"`, (cx, cy) => f === '#e9f2e3' ? `<polygon points="${cx},${cy} ${cx + 22},${cy + 3} ${cx + 22},${cy + 11} ${cx},${cy + 14}" fill="${f}" stroke="#222" stroke-width="1.3"/>` : `<rect x="${cx}" y="${cy}" width="26" height="14" rx="3" fill="${f}" stroke="${f === '#f6f8fb' ? '#9aa5b5' : '#222'}" stroke-width="1.3"${f === '#f6f8fb' ? ' stroke-dasharray="4 3"' : ''}/>`, FILL_NAMES[f], 26)
  for (const p of Object.keys(PATHS)) if (u.paths.has(p)) ent('path', `data-path="${p}" data-stroke="${PATHS[p][0]}"`, (cx, cy) => `<line x1="${cx}" y1="${cy + 7}" x2="${cx + 30}" y2="${cy + 7}" stroke="${PATHS[p][0]}" stroke-width="3"/>`, PATHS[p][2], 30)
  if (u.dash) ent('dash', '', (cx, cy) => `<line x1="${cx}" y1="${cy + 7}" x2="${cx + 30}" y2="${cy + 7}" stroke="#555" stroke-width="1.4" stroke-dasharray="5 3"/>`, 'dashed = control', 30)
  if (u.wide) ent('wide', '', (cx, cy) => `<line x1="${cx}" y1="${cy + 7}" x2="${cx + 30}" y2="${cy + 7}" stroke="#555" stroke-width="3.2"/><line x1="${cx + 11}" y1="${cy + 12}" x2="${cx + 19}" y2="${cy + 2}" stroke="#555" stroke-width="2"/>`, 'thick + slash = bus >= 8 bit', 30)
  if (u.stub) ent('stub', '', (cx, cy) => `<line x1="${cx}" y1="${cy + 7}" x2="${cx + 8}" y2="${cy + 7}" stroke="#555" stroke-width="2"/><polygon points="${cx + 8},${cy} ${cx + 22},${cy} ${cx + 28},${cy + 7} ${cx + 22},${cy + 14} ${cx + 8},${cy + 14}" fill="#fff" stroke="#555" stroke-width="1.4"/>`, 'flag N = wire continues on sheet N', 30)
  if (opts.crossNote) ent('note', '', (cx, cy) => `<line x1="${cx}" y1="${cy + 7}" x2="${cx + 30}" y2="${cy + 7}" stroke="#555" stroke-width="1.4"/><line x1="${cx + 15}" y1="${cy - 1}" x2="${cx + 15}" y2="${cy + 15}" stroke="#555" stroke-width="1.4"/>`, 'crossing without dot = no connection', 30)
  c.raw('<g class="legend">')
  c.text(x, y, 'Legend', { bold: 1, size: 12 })
  let cx = x + 58, cy = y - 11
  for (const it of items) {
    const w = it.w + 8 + it.label.length * 7.2 + 26
    if (cx + w > x + width) { cx = x + 58; cy += 22 }
    c.raw(`<g class="legend-entry" data-kind="${it.kind}" ${it.attrs} data-label="${it.label}">${it.draw(cx, cy)}`)
    c.text(cx + it.w + 8, cy + 11.5, it.label, { size: 12 })
    c.raw('</g>')
    cx += w
  }
  c.raw('</g><!--/legend-->')
  return cy - y + 24
}
