// Direct drawing of Chan sheet 2/2 (flow control), v13 placement. Written for THIS sheet's nets only: block positions and sizes
// differ from chan-data on purpose (ret / wr / issue are sized to the pins drawn here; the ret/wr <-> aw / W link is planned as lanes first).
// All coordinates are explicit. Page budget: 1340 x 915 units = 277 x 190 mm at 7.0 pt for 12-unit text.
import { readFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { slimMux, legendUsed } from './symbols.mjs'
const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Chan')
const PW = 1340, PH = 870, FX = 10, FY = 10, FR = 1330, FB = 775
const PATH = {
  descriptor: 'head kick rd dar dvf dgnt dv desc dfull dout dqe ldp cmd meta arsel',
  read: 'r rr rar rvf rgnt beat rdone ar arvo argnt',
  write: 'daw dw aw w awvd wvd awvo wvo awgnt wacc awsel agd wad',
  status: 'sa sw awvs wvs wbsel ags was b done',
  release: 'ord rtick wtick release rvr dne',
  flow: 'hold stall tfr tfw tft'
}
export const FLOW_NOTES = [
  'Sheet 2/2 (this sheet): every control net except the declared omissions: tkv (ticket valid of rtick/wtick/ord), bvn (beat valid rob to wr), cidn (channel id constant), fb/rb/busy and dqe -> bz.de (busy to top).',
  'Block positions and sizes differ from sheet 1 (placed for these nets). Declared omissions: fork and rsplit have no control net (sheet 1 only). hor: OR of the ticket-queue full flags stops issue; wdec/awdec return grant / accepted beat.'
]
export function flowSheet() {
  const c = canvas(PW, PH); c.useIR(mod); c.arrow = [13, 6.5]; c.stubStyle = { sheet: 1 }; c.labelGap = [5, 14]
  for (const [p, l] of Object.entries(PATH)) for (const n of l.split(' ')) c.pathMap[n] = p
  const W = (id, v, l) => c.W(id, v, l)
  const BL = {}
  const pt = id => { const p = c.ports[id]; if (!p) throw new Error('no pin ' + id); return [p.x, p.y] }
  const x = id => pt(id)[0], y = id => pt(id)[1]
  // pin at an ABSOLUTE coordinate: a = y for L/R sides, x for T/B sides
  const pin = (id, name, side, a, dir) => {
    const b = BL[id]; const [px, py] = side === 'L' ? [b.x, a] : side === 'R' ? [b.x + b.w, a] : side === 'T' ? [a, b.y] : [a, b.y + b.h]
    const lab = side === 'L' ? [7, 4, 'start'] : side === 'R' ? [-7, 4, 'end'] : side === 'T' ? [0, 17, 'middle'] : [0, -7, 'middle']
    c.pin(id, name, px, py, dir, name, lab)
  }
  const TXO = { awdec: 2, wdec: 0, awpri: 0, rob: -15, arpri: -4, ardec: -8, ret: 0, wr: 0 }, TDY = { hor: 16, arpri: 4, ret: 0 }
  const box = (id, sym, bx, by, w, h, t, sub, body) => { BL[id] = { x: bx, y: by, w, h }; const n = sub ? sub.split('|').length : 0; c.inst(id, sym, bx, by, w, h, body || c.rectBody(bx, by, w, h), t, sub, [bx + w / 2 + (TXO[id] || 0), by + h / 2 - (n ? 4 + 7.5 * n : -4) + (TDY[id] || 0)]) }
  const mdl = (id, bx, by, w, h, t, sub) => box(id, 'module', bx, by, w, h, t, sub)
  const ctl = (id, bx, by, w, h, t, sub) => box(id, 'control', bx, by, w, h, t, sub, c.ctlBody(bx, by, w, h))
  c.raw(`<rect x="${FX}" y="${FY}" width="${FR - FX}" height="${FB - FY}" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
  c.text(24, 34, 'Chan 2/2: flow control (valid, grant, hold, stall, select, accept)', { bold: 1, size: 16 })

  // ===== left and top rows (as before)
  slimMux(c, { id: 'armux', kind: 'mux', x: 160, y: 92, h: 110, wide: 'R', wideP: [['i0', 30, 'in'], ['i1', 80, 'in']], narrowP: [['o', 55, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'armux', titleXY: [125, 196, 'middle'] })
  mdl('fetch', 290, 96, 180, 110, 'fetch', 'descriptor chain|prefetch to dq')
  pin('fetch', 'arv', 'L', 142, 'out'); pin('fetch', 'gnt', 'L', 162, 'in'); pin('fetch', 'dv', 'R', 142, 'out'); pin('fetch', 'full', 'R', 162, 'in'); pin('fetch', 'kick', 'T', 430, 'in')
  box('dq', 'fifo', 570, 96, 140, 90, 'dq', '4 x 304 b', c.rectBody(570, 96, 140, 90, '#fffbe8', 3) + [1, 2, 3].map(i => `<line x1="${570 + 35 * i}" y1="96" x2="${570 + 35 * i}" y2="108" stroke="#888"/>`).join(''))
  pin('dq', 'push', 'L', 142, 'in'); pin('dq', 'full', 'L', 162, 'out'); pin('dq', 'empty', 'B', 595, 'out'); pin('dq', 'pop', 'B', 665, 'in')
  mdl('issue', 330, 255, 190, 140, 'issue', 'burst split|8 slots|desc end')
  pin('issue', 'arv', 'L', 294, 'out'); pin('issue', 'gnt', 'L', 372, 'in')
  pin('issue', 'ce', 'R', 273, 'in'); pin('issue', 'pop', 'R', 299, 'out'); pin('issue', 'release', 'R', 325, 'in'); pin('issue', 'rv', 'R', 351, 'in'); pin('issue', 'dne', 'R', 377, 'in'); pin('issue', 'hold', 'B', 415, 'in')
  ctl('arpri', 90, 240, 120, 80, 'arpri', 'desc wins'); ctl('ardec', 90, 330, 120, 110, 'ardec', 'grant|source')
  pin('arpri', 'dv', 'R', 270, 'in'); pin('arpri', 'rv', 'R', 294, 'in'); pin('arpri', 'v', 'L', 280, 'out'); pin('arpri', 'sel', 'T', 175, 'out')
  pin('ardec', 'sel', 'L', 355, 'in'); pin('ardec', 'gnt', 'L', 410, 'in'); pin('ardec', 'advd', 'R', 350, 'out'); pin('ardec', 'advr', 'R', 372, 'out')
  ctl('hor', 360, 450, 150, 80, 'hor', 'any ticket|Q full')
  pin('hor', 'hold', 'T', 415, 'out'); pin('hor', 'rf', 'B', 395, 'in'); pin('hor', 'tf', 'R', 474, 'in'); pin('hor', 'wf', 'R', 496, 'in')
  mdl('rob', 330, 570, 170, 100, 'rob', 'reorder buffer|(see rob sheet)')
  pin('rob', 'tfull', 'T', 395, 'out'); pin('rob', 'stall', 'R', 650, 'in')
  // ===== ret: only the control pins of this sheet
  mdl('ret', 700, 255, 200, 150, 'ret', 'scoreboard|slot release|status write-back')
  pin('ret', 'mv', 'L', 299, 'in'); pin('ret', 'release', 'L', 325, 'out'); pin('ret', 'rv', 'L', 351, 'out'); pin('ret', 'dne', 'L', 377, 'out')
  pin('ret', 'done', 'T', 730, 'out'); pin('ret', 'wbawv', 'R', 272, 'out'); pin('ret', 'sgnt', 'R', 372, 'in')
  pin('ret', 'tfull', 'B', 725, 'out'); pin('ret', 'wbwv', 'B', 765, 'out'); pin('ret', 'wbsel', 'B', 835, 'out'); pin('ret', 'swadv', 'R', 395, 'in')
  // ===== wr
  mdl('wr', 570, 630, 200, 120, 'wr', 'AW + W generator|data buffer')
  pin('wr', 'dfull', 'L', 650, 'out'); pin('wr', 'tfull', 'T', 650, 'out')
  pin('wr', 'wv', 'R', 660, 'out'); pin('wr', 'wadv', 'R', 683, 'in'); pin('wr', 'awv', 'R', 706, 'out'); pin('wr', 'agn', 'R', 729, 'in')
  // ===== W cluster (under ret) and aw cluster (top right)
  slimMux(c, { id: 'wmux', kind: 'mux', x: 820, y: 500, h: 130, wide: 'L', wideP: [['i1', 12, 'in'], ['v1', 32, 'in'], ['i0', 90, 'in'], ['v0', 110, 'in']], narrowP: [['o', 40, 'out'], ['vo', 80, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'wmux', titleXY: [880, 512, 'middle'] })
  ctl('wdec', 950, 490, 110, 104, 'wdec', 'accept|source')
  pin('wdec', 'sel', 'T', 990, 'in'); pin('wdec', 'advs', 'T', 1040, 'out'); pin('wdec', 'vo', 'L', 580, 'in'); pin('wdec', 'advd', 'B', 1000, 'out'); pin('wdec', 'acc', 'R', 580, 'in')
  slimMux(c, { id: 'awmux', kind: 'mux', x: 1255, y: 90, h: 90, wide: 'L', wideP: [['i1', 18, 'in'], ['i0', 68, 'in']], narrowP: [['o', 43, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'awmux', titleXY: [1270, 84, 'middle'] })
  ctl('awpri', 1130, 250, 100, 70, 'awpri', 'status|wins'); ctl('awdec', 1130, 350, 114, 90, 'awdec', 'grant|source')
  pin('awpri', 'vs', 'L', 272, 'in'); pin('awpri', 'vd', 'L', 296, 'in'); pin('awpri', 'v', 'R', 272, 'out'); pin('awpri', 'sel', 'R', 296, 'out')
  pin('awdec', 'advs', 'L', 372, 'out'); pin('awdec', 'advd', 'L', 412, 'out'); pin('awdec', 'sel', 'R', 372, 'in'); pin('awdec', 'gnt', 'R', 404, 'in')
  // ---- module pins
  const T = (n, px, py, d) => c.pin('top', n, px, py, d)
  T('kick', FX, 70, 'in'); T('arv', FX, y('arpri.v'), 'out'); T('argnt', FX, y('ardec.gnt'), 'in'); T('done', x('ret.done'), FY, 'out')
  T('awv', FR, y('awpri.v'), 'out'); T('awgnt', FR, y('awdec.gnt'), 'in'); T('wv', FR, 650, 'out'); T('wacc', FR, y('wdec.acc'), 'in')
  // ---- wires
  W('kick', [[[x('fetch.kick'), 70]]])
  W('dv'); W('dfull')
  W('dvf', [[[230, y('fetch.arv')], [230, y('arpri.dv')]]])
  W('dgnt', [[[250, y('ardec.advd')], [250, y('fetch.gnt')]]])
  W('rvf'); W('rgnt')
  W('arsel', [null, [[x('arpri.sel'), y('arpri.sel') - 14], [76, y('arpri.sel') - 14], [76, y('ardec.sel')]]])
  W('arvo', [], ['arvo', 0, 0, 'middle', [40, 276]]); W('argnt')
  W('dqe', [[[x('dq.empty'), y('issue.ce')]], 'skip']); W('ldp', [[[x('dq.pop'), y('issue.pop')]], null])
  W('release'); W('rvr'); W('dne')
  W('hold'); W('tft', [[[x('ret.tfull'), y('hor.tf')]]]); W('tfr'); W('tfw', [[[x('wr.tfull'), y('hor.wf')]]])
  W('stall'); W('done')
  W('awvs')
  W('ags')
  W('awvd', [[[1090, y('wr.awv')], [1090, y('awpri.vd')]]])
  W('agd', [[[1110, y('awdec.advd')], [1110, y('wr.agn')]]])
  W('awsel', [[[1318, y('awpri.sel')], [1318, 215], [x('awmux.sel'), 215]], [[1318, y('awpri.sel')], [1318, y('awdec.sel')]]], ['awsel', 0, 0, 'end', [1311, 335], true])
  W('awvo'); W('awgnt')
  W('wvs', [[[765, y('wmux.v1')]]], ['wvs', 0, 0, 'end', [757, 515], true])
  W('wvd', [[[790, y('wr.wv')], [790, y('wmux.v0')]]], ['wvd', 0, 0, 'start', [797, 654], true])
  W('wbsel', [[[x('wmux.sel'), y('wmux.sel') - 63]], [[x('wmux.sel'), 450], [x('wdec.sel'), 450]]])
  W('wvo', [[[x('wdec.vo') - 22, y('wmux.vo')], [x('wdec.vo') - 22, 650], [FR, 650]], null])
  W('was', [[[x('wdec.advs'), y('ret.swadv')]]])
  W('wad', [[[x('wdec.advd'), y('wr.wadv')]]])
  W('wacc')
  for (const [p, n, d] of [['armux.o', 'ar', 'l'], ['awmux.o', 'aw', 'r'], ['wmux.o', 'w', 'r']]) c.stub(p, n, d, n === 'ar' ? undefined : false)
  for (const [p, n, d] of [['armux.i0', 'dar', 'r'], ['armux.i1', 'rar', 'r'], ['awmux.i0', 'daw', 'l'], ['awmux.i1', 'sa', 'l'], ['wmux.i0', 'dw', 'l'], ['wmux.i1', 'sw', 'l']]) c.stub(p, n, d, false)
  // 1-bit meanings (circuit.json / understanding.md), written into the empty area left of rob
  { const L = ['1-bit nets, 1 = true:', 'dqe: descriptor queue empty', 'dfull tfr tfw tft stall: full', 'hold: a ticket queue full, issue stops', 'valid: dv dvf rvf arvo awvs awvd', '  awvo wvs wvd wvo', 'grant: dgnt rgnt ags agd argnt awgnt', 'wad was wacc: W beat accepted', 'sel: 1 = descriptor (arsel) or', '  status (awsel wbsel) path', 'dne: status done; rvr: release valid', 'kick: start; ldp: load + pop dq']
    L.forEach((t, i) => c.text(24, 560 + i * 16, t, { size: 12, bold: i === 0, fill: '#333' })) }
  c.omit('tkv', 'ticket valid strobe of rtick/wtick/ord (3 sinks); travels with the three ticket buses on sheet 1')
  c.omit('bvn', 'beat valid of rob.beat into wr; travels with beat on sheet 1')
  c.omit('cidn,inst:cid', 'constant channel id (parameter chan_id) fan-out to fetch/issue/wr/ret')
  c.omit('fb,rb,busy,dqe:bz.de,inst:bz', 'busy status reduction (fetch busy, queue not empty, retire busy) to top busy; not structural')
  return c
}
