// Shared symbol library for direct drawings (docs/38 section 7). Pure drawing: no placement, no routing.
// Symbol names are the checker vocabulary (data-symbol) plus "register" (clocked register mark).
export const SYMBOLS = ['module', 'mux', 'demux', 'arbiter', 'fifo', 'memory', 'compute', 'control', 'register']
export const COLORS = { data: '#1f5fa8', ctl: '#c0662b', box: '#2b2f36', fill: '#f6f8fb', bank: '#eaf1fb', grp: '#9aa5b5', text: '#222' }
export const FONT = 'Meiryo, Noto Sans CJK JP, Arial, sans-serif'
// docs/38 section 7: mux/demux are slim (never a wide trapezoid). Wider than this is reported, not clamped.
export const SLIM_MAX_W = 48

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

// Returns the <g data-inst ...> element. dataInst = IR instance id (several blocks may show one instance).
export function symbolSvg({ symbol, x, y, w, h, fill = COLORS.fill, dataInst }) {
  const sw = 1.8, st = `fill="${fill}" stroke="${COLORS.box}" stroke-width="${sw}"`
  let g = `<g data-inst="${esc(dataInst)}" data-symbol="${symbol}" data-bbox="${x},${y},${w},${h}">`
  if (symbol === 'mux' || symbol === 'demux') {
    const b = 7 // slim chamfered selector, not a trapezoid
    // <polygon>: the checker verifies that every pin lies on this outline
    g += `<polygon points="${x},${y + b} ${x + b},${y} ${x + w - b},${y} ${x + w},${y + b} ${x + w},${y + h - b} ${x + w - b},${y + h} ${x + b},${y + h} ${x},${y + h - b}" ${st}/>`
  } else if (symbol === 'fifo') {
    g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" ${st}/>`
    const n = 4, cw = (w - 16) / n
    for (let i = 0; i < n; i++) g += `<rect x="${x + 8 + i * cw}" y="${y + h - 13}" width="${cw - 3}" height="8" fill="#dbe6f5" stroke="${COLORS.box}" stroke-width="1"/>`
  } else if (symbol === 'memory') {
    g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${st}/>`
    for (let i = 1; i < 4; i++) g += `<line x1="${x}" y1="${y + h - 4 - i * 6}" x2="${x + 18}" y2="${y + h - 4 - i * 6}" stroke="${COLORS.box}" stroke-width="1"/>`
  } else if (symbol === 'register') {
    g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${st}/><path d="M${x} ${y + h - 12} l9 6 l-9 6" fill="none" stroke="${COLORS.box}" stroke-width="1.4"/>`
  } else if (symbol === 'arbiter' || symbol === 'control') {
    g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" ${st}/>`
  } else { // module, compute
    g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" ${st}/>`
  }
  return g + '</g>'
}

// Rule checks that belong to the symbol library (reported by the renderer, never repaired).
export function symbolIssues(b) {
  const out = []
  if (!SYMBOLS.includes(b.symbol)) out.push({ kind: 'symbol', ids: [b.id], msg: `${b.id}: unknown symbol "${b.symbol}"`, accepted: SYMBOLS, fix: 'blocks' })
  if ((b.symbol === 'mux' || b.symbol === 'demux') && b.rect[2] > SLIM_MAX_W) out.push({ kind: 'symbol', ids: [b.id], msg: `${b.id}: ${b.symbol} is ${b.rect[2]} px wide; mux/demux must be slim (<= ${SLIM_MAX_W} px, docs/38 section 7). Use an arbiter/module rectangle for a large functional block`, fix: 'blocks' })
  return out
}
