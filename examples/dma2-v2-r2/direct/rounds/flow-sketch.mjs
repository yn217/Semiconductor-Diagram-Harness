// Sketch tool for the chan-flow placement comparison (v13). Same canvas/lib as the real sheet, but pins are placed automatically
// (sorted along each side by the position of the other end) and nets get an automatic orthogonal route (min length + bends + box hits).
// Numbers are indicative (crude router, no lane separation); the chosen plan is then hand-routed in chan.mjs.
// node rounds/flow-sketch.mjs  -> rounds/flow-sketch-<variant>.svg/png + metrics line
import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { canvas } from '../lib.mjs'
import { measure, parseSheet } from '../../../../scripts/measure-direct-svg.mjs'
const ir = JSON.parse(readFileSync(new URL('../../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Chan')
const PATH = { descriptor: 'kick dvf dgnt dv dfull dqe ldp arsel', read: 'rvf rgnt arvo argnt', write: 'awvd wvd awvo wvo awgnt wacc awsel agd wad', status: 'awvs wvs wbsel ags was done', release: 'release rvr dne', flow: 'hold stall tfr tfw tft' }
const FLOW = [...Object.values(PATH).join(' ').split(' ')]
// block pin table: id -> [pin, side, dir]  (default sides; variants override)
const D = {
  fetch: [['arv', 'L', 'out'], ['gnt', 'L', 'in'], ['dv', 'R', 'out'], ['full', 'R', 'in'], ['kick', 'T', 'in']],
  dq: [['push', 'L', 'in'], ['full', 'L', 'out'], ['empty', 'B', 'out'], ['pop', 'B', 'in']],
  issue: [['arv', 'L', 'out'], ['gnt', 'L', 'in'], ['ce', 'R', 'in'], ['pop', 'R', 'out'], ['release', 'R', 'in'], ['rv', 'R', 'in'], ['dne', 'R', 'in'], ['hold', 'B', 'in']],
  ret: [['mv', 'L', 'in'], ['release', 'L', 'out'], ['rv', 'L', 'out'], ['dne', 'L', 'out'], ['wbawv', 'R', 'out'], ['wbwv', 'R', 'out'], ['wbsel', 'R', 'out'], ['sgnt', 'R', 'in'], ['swadv', 'R', 'in'], ['done', 'T', 'out'], ['tfull', 'B', 'out']],
  hor: [['hold', 'T', 'out'], ['rf', 'B', 'in'], ['tf', 'R', 'in'], ['wf', 'R', 'in']],
  rob: [['tfull', 'T', 'out'], ['stall', 'R', 'in']],
  wr: [['dfull', 'L', 'out'], ['awv', 'R', 'out'], ['wv', 'R', 'out'], ['agn', 'R', 'in'], ['wadv', 'R', 'in'], ['tfull', 'T', 'out']],
  arpri: [['dv', 'R', 'in'], ['rv', 'R', 'in'], ['v', 'L', 'out'], ['sel', 'T', 'out']],
  ardec: [['sel', 'L', 'in'], ['gnt', 'L', 'in'], ['advd', 'R', 'out'], ['advr', 'R', 'out']],
  awpri: [['vs', 'L', 'in'], ['vd', 'L', 'in'], ['v', 'R', 'out'], ['sel', 'R', 'out']],
  awdec: [['advs', 'L', 'out'], ['advd', 'L', 'out'], ['sel', 'R', 'in'], ['gnt', 'R', 'in']],
  wdec: [['sel', 'L', 'in'], ['advs', 'L', 'out'], ['advd', 'L', 'out'], ['vo', 'T', 'in'], ['acc', 'B', 'in']],
  armux: [['sel', 'B', 'in']], awmux: [['sel', 'T', 'in']],
  wmux: [['v1', 'L', 'in'], ['v0', 'L', 'in'], ['sel', 'B', 'in'], ['vo', 'R', 'out']]
}
const TOP = { kick: ['kick', 'L', 'in'], arvo: ['arv', 'L', 'out'], argnt: ['argnt', 'L', 'in'], done: ['done', 'T', 'out'], awvo: ['awv', 'R', 'out'], awgnt: ['awgnt', 'R', 'in'], wvo: ['wv', 'R', 'out'], wacc: ['wacc', 'B', 'in'] }
const NET = id => mod.nets.find(n => n.id === id)
function build(name, P, S = {}) {
  const c = canvas(1340, 830); c.useIR(mod); c.labelGap = [5, 14]
  for (const [p, l] of Object.entries(PATH)) for (const n of l.split(' ')) c.pathMap[n] = p
  c.raw('<rect x="10" y="10" width="1320" height="810" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>'); c.text(24, 34, 'sketch ' + name, { bold: 1, size: 16 })
  const sides = {}; for (const [id, l] of Object.entries(D)) sides[id] = l.map(p => ({ n: p[0], s: p[1], d: p[2] }))
  for (const [id, ov] of Object.entries(S)) if (id !== "ports") for (const [n, s] of Object.entries(ov)) sides[id].find(p => p.n === n).s = s
  const ctr = id => P[id] ? [P[id][0] + P[id][2] / 2, P[id][1] + P[id][3] / 2] : null
  // other-end centre per (block,pin)
  const other = {}
  const ep = e => (e.instance_id || 'top') + '.' + e.port_id
  for (const n of mod.nets) { if (!FLOW.includes(n.id)) continue; const src = n.source, sk = n.sinks.filter(s => s.instance_id)
    const all = [src, ...n.sinks]; for (const a of all) { if (!a.instance_id) continue; const oth = all.filter(b => b !== a).map(b => b.instance_id ? ctr(b.instance_id) : null).filter(Boolean); if (oth.length) other[a.instance_id + '.' + a.port_id] = [oth.reduce((t, q) => t + q[0], 0) / oth.length, oth.reduce((t, q) => t + q[1], 0) / oth.length] } }
  const boxes = []
  const pinPos = {}
  for (const [id, b] of Object.entries(P)) {
    const [x, y, w, h] = b; boxes.push({ id, x, y, w, h })
    const sd = sides[id] || []
    c.inst(id, id.endsWith('mux') ? 'mux' : 'module', x, y, w, h, c.rectBody(x, y, w, h, id.endsWith('mux') ? '#e9f2e3' : '#fff'), id, '', [x + w / 2, y + h / 2 + 4])
    for (const side of 'LRTB') {
      const ps = sd.filter(p => p.s === side); if (!ps.length) continue
      ps.sort((a, b) => { const oa = other[id + '.' + a.n] || [0, 0], ob = other[id + '.' + b.n] || [0, 0]; return (side === 'L' || side === 'R') ? oa[1] - ob[1] : oa[0] - ob[0] })
      const len = (side === 'L' || side === 'R') ? h : w, pitch = Math.min(22, len / (ps.length + 1)), st = (len - pitch * (ps.length - 1)) / 2
      ps.forEach((p, i) => { const off = st + i * pitch; const px = side === 'L' ? x : side === 'R' ? x + w : x + off, py = side === 'T' ? y : side === 'B' ? y + h : y + off
        pinPos[id + '.' + p.n] = { x: px, y: py, side }; c.pin(id, p.n, px, py, p.d) })
    }
  }
  // top ports
  const tp = {}
  for (const [n, [pn, side, dir]] of Object.entries(TOP)) { const o = S.top && S.top[n] ? S.top[n] : null; tp[n] = o }
  const T = (n, x, y, side, dir) => { c.pin('top', n, x, y, dir); pinPos['top.' + n] = { x, y, side } }
  for (const [n, v] of Object.entries(S.ports || {})) T(TOP[n][0], v[0], v[1], v[2], TOP[n][2])
  const hit = (a, b, p, q) => { const x0 = Math.min(a, p), x1 = Math.max(a, p), y0 = Math.min(b, q), y1 = Math.max(b, q); return boxes.filter(r => x0 < r.x + r.w - 1 && x1 > r.x + 1 && y0 < r.y + r.h - 1 && y1 > r.y + 1).length }
  const dirv = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }
  const inward = { L: 'R', R: 'L', T: 'B', B: 'T' }
  function route(sp, dp, dsrc) {
    const ds = sp.top ? dirv[inward[sp.side]] : dirv[sp.side], de = dp.top ? dirv[inward[dp.side]] : dirv[dp.side]
    const s1 = [sp.x + ds[0] * 18, sp.y + ds[1] * 18], e1 = [dp.x + de[0] * 18, dp.y + de[1] * 18]
    const cands = []
    const mx = (s1[0] + e1[0]) / 2, my = (s1[1] + e1[1]) / 2
    for (const mid of [[[e1[0], s1[1]]], [[s1[0], e1[1]]], [[mx, s1[1]], [mx, e1[1]]], [[s1[0], my], [e1[0], my]]]) cands.push([[sp.x, sp.y], s1, ...mid, e1, [dp.x, dp.y]])
    let best = null
    for (let p of cands) {
      p = p.filter((q, j) => j === 0 || q[0] !== p[j - 1][0] || q[1] !== p[j - 1][1]); p = p.filter((q, j) => j === 0 || j === p.length - 1 || !((p[j - 1][0] === q[0] && q[0] === p[j + 1][0]) || (p[j - 1][1] === q[1] && q[1] === p[j + 1][1])))
      let len = 0, hits = 0; for (let j = 0; j + 1 < p.length; j++) { len += Math.abs(p[j + 1][0] - p[j][0]) + Math.abs(p[j + 1][1] - p[j][1]); if (j > 0 && j + 2 < p.length) hits += hit(p[j][0], p[j][1], p[j + 1][0], p[j + 1][1]) }
      const sc = len + 40 * hits + 15 * (p.length - 2)
      if (!best || sc < best.sc) best = { sc, p }
    }
    return best.p.slice(1, -1)
  }
  const skipped = []
  for (const n of mod.nets) {
    if (!FLOW.includes(n.id)) continue
    const f = ep(n.source); if (!pinPos[f]) { skipped.push(n.id + ' src ' + f); continue }
    const vias = n.sinks.map(s => { const t = ep(s); if (!pinPos[t]) return 'skip'; return route(pinPos[f], pinPos[t]) })
    try { c.W(n.id, vias) } catch (e) { skipped.push(n.id + ': ' + e.message) }
  }
  const svg = c.done(); return { svg, skipped }
}
export { build }
if (process.argv[1] && process.argv[1].endsWith('flow-sketch.mjs')) {
  const V = JSON.parse(readFileSync(new URL(process.argv[2] || './flow-variants.json', import.meta.url), 'utf8'))
  for (const [name, v] of Object.entries(V)) {
    const { svg, skipped } = build(name, v.P, v.S)
    writeFileSync(new URL(`./flow-sketch-${name}.svg`, import.meta.url), svg)
    writeFileSync(new URL(`./flow-sketch-${name}.png`, import.meta.url), new Resvg(svg, { fitTo: { mode: 'original' }, font: { loadSystemFonts: true } }).render().asPng())
    const m = measure(parseSheet(svg))
    console.log(name.padEnd(10), 'cross', m.crossings, 'bends', m.bends, 'len', m.wireLength, 'straight', m.straightShare, 'minLane', m.minLaneGap, skipped.length ? 'SKIP ' + skipped.join('; ') : '')
  }
}
