// Shared generic symbol module: slim mux / demux. Width is fixed (never grows with text or routing);
// height follows the pin count. Title is written beside the symbol, not inside.
export const MUX_W = 30
// o: {id, kind:'mux'|'demux', x, y, h, wide:'L'|'R' (face with the many ports), wideP:[[name,dy,dir]], narrowP:[[name,dy,dir]],
//     edgeP:[[name,dx,'top'|'bottom',dir]] (dx from x), title}
export function slimMux(c, o) {
  const { id, x, y, h } = o, w = MUX_W, k = Math.round(0.2 * h)
  const xw = o.wide === 'L' ? x : x + w, xn = o.wide === 'L' ? x + w : x
  const pts = [[xw, y], [xn, y + k], [xn, y + h - k], [xw, y + h]]
  const body = `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="#e9f2e3" stroke="#222" stroke-width="1.8"/>`
  c.inst(id, o.kind, x, y, w, h, body, o.title || id, '', [o.titleBelow ? x + w + 22 : x + w / 2, o.titleBelow ? y + h + 16 : y - 8])
  for (const [n, dy, d] of o.wideP) c.pin(id, n, xw, y + dy, d)
  for (const [n, dy, d] of o.narrowP) c.pin(id, n, xn, y + dy, d)
  for (const [n, dx, side, d] of o.edgeP || []) {
    const off = k * Math.abs(x + dx - xw) / w
    c.pin(id, n, x + dx, +(side === 'top' ? y + off : y + h - off).toFixed(2), d)
  }
}
