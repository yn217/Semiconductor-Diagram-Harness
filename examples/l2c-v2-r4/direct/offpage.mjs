// Off-sheet connector: a home-plate flag (white, outlined, never a line) attached to a pin whose wire is drawn on the other sheet.
// Shape, not dash or colour, so it cannot be read as a back handshake or an interface. Arrow tip touches the pin; dir is the direction of travel (D, U, R, L).
export function offpage(S, x, y, dir, label, net, port) {
  const w = Math.round(label.length * 7.3 + 14), h = 20, t = 9
  let pts, tx, ty
  if (dir === 'D') { pts = [[x - w / 2, y - h - t - 2], [x + w / 2, y - h - t - 2], [x + w / 2, y - t - 2], [x, y], [x - w / 2, y - t - 2]]; tx = x; ty = y - t - 2 - 6 }
  else if (dir === 'U') { pts = [[x - w / 2, y + h + t + 2], [x + w / 2, y + h + t + 2], [x + w / 2, y + t + 2], [x, y], [x - w / 2, y + t + 2]]; tx = x; ty = y + t + 2 + 15 }
  else if (dir === 'R') { pts = [[x - w - t, y - h / 2], [x - t, y - h / 2], [x, y], [x - t, y + h / 2], [x - w - t, y + h / 2]]; tx = x - t - w / 2; ty = y + 4 }
  else { pts = [[x + w + t, y - h / 2], [x + t, y - h / 2], [x, y], [x + t, y + h / 2], [x + w + t, y + h / 2]]; tx = x + t + w / 2; ty = y + 4 }
  S.body.push(`<g class="offpage" data-pin="${port}" data-for="${net}"><polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="#fff" stroke="#2b2f36" stroke-width="1.3"/><text x="${tx}" y="${ty}" font-size="12" text-anchor="middle" fill="#222">${S.esc(label)}</text></g>`)
}
// sample for the legend: pointing right
export function offpageSample(S, x, y, label) {
  S.body.push(`<polygon points="${x},${y - 9} ${x + 22},${y - 9} ${x + 32},${y} ${x + 22},${y + 9} ${x},${y + 9}" fill="#fff" stroke="#2b2f36" stroke-width="1.3"/>`)
  S.text(x + 42, y + 4, label, { size: 13, anchor: 'start', fill: '#222' })
}
