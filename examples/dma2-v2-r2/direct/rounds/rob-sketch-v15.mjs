// Quick sketch of 3 arrangements of {drain, skid, xfer, pack} for rob (L-routes only: straight = 0 bends, else 1 bend). node rob-sketch-v15.mjs
import { writeFileSync } from 'node:fs'
const A = { // skid above drain, xfer right of drain, stall/bv straight from the right frame
  name: 'A skid above drain, xfer right', skid: [820, 120, 210, 100], drain: [700, 300, 200, 170], xfer: [940, 300, 170, 110],
  p: { sfull: [[850, 220], [850, 300]], re_push: [[780, 300], [820, 185]], spop: [[960, 300], [960, 220]], se: [[1010, 220], [1010, 300]], stall: [[1330, 380], [1110, 380]], bv: [[1110, 340], [1330, 340]], done: [[900, 440], [1330, 440]] } }
const B = { name: 'B skid above drain, xfer below drain', skid: [820, 120, 210, 100], drain: [700, 300, 200, 170], xfer: [940, 520, 170, 110],
  p: { sfull: [[850, 220], [850, 300]], re_push: [[780, 300], [820, 185]], spop: [[1020, 520], [1020, 220]], se: [[975, 220], [975, 520]], stall: [[1330, 600], [1110, 600]], bv: [[1110, 560], [1330, 560]], done: [[900, 440], [1330, 440]] } }
const C = { name: 'C current (skid top right, xfer lower right, drain left)', skid: [980, 120, 170, 100], drain: [640, 300, 200, 170], xfer: [1000, 480, 170, 120],
  p: { sfull: [[1010, 220], [640, 435]], re_push: [[840, 360], [980, 185]], spop: [[1130, 480], [1130, 220]], se: [[1100, 220], [1000, 510]], stall: [[1330, 640], [1050, 600]], bv: [[1170, 560], [1330, 560]], done: [[840, 420], [1330, 420]] } }
const out = []; let y0 = 0
for (const s of [A, B, C]) {
  let len = 0, bends = 0, o = [`<g transform="translate(0,${y0})"><text x="20" y="20" font-size="16">${s.name}</text>`]
  for (const k of ['skid', 'drain', 'xfer']) { const [x, y, w, h] = s[k]; o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fdf3d8" stroke="#222"/><text x="${x + 6}" y="${y + 16}" font-size="13">${k}</text>`) }
  for (const [k, [a, b]] of Object.entries(s.p)) { const st = a[0] === b[0] || a[1] === b[1]; len += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); bends += st ? 0 : 1; o.push(`<polyline points="${a} ${st ? '' : b[0] + ',' + a[1] + ' '}${b}" fill="none" stroke="#c33"/><text x="${(a[0] + b[0]) / 2 + 4}" y="${(a[1] + b[1]) / 2}" font-size="11">${k}</text>`) }
  o.push(`<text x="20" y="40" font-size="13">length ${len}, bends ${bends}</text></g>`); console.log(s.name, 'length', len, 'bends', bends); out.push(o.join('')); y0 += 680
}
writeFileSync(new URL('./rob-sketch-v15.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" width="1340" height="${y0}"><rect width="1340" height="${y0}" fill="#fff"/>${out.join('')}</svg>`)
