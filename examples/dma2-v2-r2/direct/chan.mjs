// Direct drawing of Chan (Method B), v12 compact floorplan. Two sheets, identical block positions and sizes:
//   chan-data.svg : datapath (data and address nets); mux/demux control pins carry flag stubs (wire on sheet 2)
//   chan-flow.svg : flow control (every control net but the declared omissions) and the control blocks; mux data pins carry flag stubs (sheet 1)
// PAGE BUDGET: the whole sheet incl. title, notes and legend is 1345 x 925 units = 277 x 190 mm at 7.0 pt for 12-unit text.
// Floorplan "rows, compact": descriptor row (armux, fetch, dq, fork) / issue + ret row / rob + wr row; the aw cluster (awpri awdec awmux)
// and the W cluster (wmux, wdec) sit right of ret and wr. Run: node chan.mjs [--out=suffix]
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { slimMux, legendUsed } from './symbols.mjs'
const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Chan')
const OUT = (process.argv.find(a => a.startsWith('--out=')) || '--out=').slice(6)
const PW = 1340, FX = 10, FY = 10, FR = 1330
const FBk = k => k === 'data' ? 735 : 820, PHk = k => k === 'data' ? 830 : 915   // data sheet has no empty band at the bottom (width, not height, sets the pt)
const PATH = {
  descriptor: 'head kick rd dar dvf dgnt dv desc dfull dout dqe ldp cmd meta arsel',
  read: 'r rr rar rvf rgnt rtick wtick beat rdone ar arvo argnt',
  write: 'daw dw aw w awvd wvd awvo wvo awgnt wacc awsel agd wad',
  status: 'sa sw awvs wvs wbsel ags was b done',
  release: 'ord release rvr dne',
  flow: 'hold stall tfr tfw tft'
}
function sheet(kind) {
  const D = kind === 'data', F = !D
  const FB = FBk(kind); const c = canvas(PW, PHk(kind)); c.useIR(mod); c.stubStyle = { sheet: D ? 2 : 1 }; c.labelGap = [5, 14]
  for (const [p, l] of Object.entries(PATH)) for (const n of l.split(' ')) c.pathMap[n] = p
  const W = (id, v, l) => c.W(id, v, l)
  const BL = {}
  const pt = id => { const p = c.ports[id]; if (!p) throw new Error('no pin ' + id); return [p.x, p.y] }
  const x = id => pt(id)[0], y = id => pt(id)[1]
  const pin = (id, name, side, off, dir, only) => {
    if ((only === 'd' && !D) || (only === 'f' && !F)) return
    const b = BL[id]; const [px, py] = side === 'L' ? [b.x, b.y + off] : side === 'R' ? [b.x + b.w, b.y + off] : side === 'T' ? [b.x + off, b.y] : [b.x + off, b.y + b.h]
    const lab = side === 'L' ? [7, 4, 'start'] : side === 'R' ? [-7, 4, 'end'] : side === 'T' ? [0, 17, 'middle'] : [0, -7, 'middle']
    c.pin(id, name, px, py, dir, name, lab)
  }
  const TXO = { awdec: 2, wdec: 16, awpri: 0, rob: -15, arpri: -4, ardec: -8, fork: 8 }, TDY = { hor: 16, arpri: 4 }   // title centre shift (clear of the pin names on the box sides)
  const box = (id, sym, bx, by, w, h, t, sub, body) => { BL[id] = { x: bx, y: by, w, h }; const n = sub ? sub.split('|').length : 0; c.inst(id, sym, bx, by, w, h, body || c.rectBody(bx, by, w, h), t, sub, [bx + w / 2 + (TXO[id] || 0), by + h / 2 - (n ? 4 + 7.5 * n : -4) + (TDY[id] || 0)]) }
  const mdl = (id, bx, by, w, h, t, sub) => box(id, 'module', bx, by, w, h, t, sub)
  const ctl = (id, bx, by, w, h, t, sub) => { BL[id] = { x: bx, y: by, w, h }; if (F) box(id, 'control', bx, by, w, h, t, sub, c.ctlBody(bx, by, w, h)) }
  c.raw(`<rect x="${FX}" y="${FY}" width="${FR - FX}" height="${FB - FY}" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
  c.text(24, 34, D ? 'Chan 1/2: datapath (data and address nets)' : 'Chan 2/2: flow control (valid, grant, hold, stall, select, accept)', { bold: 1, size: 16 })

  // ===== row A (y 96): armux | fetch -> dq -> fork
  slimMux(c, { id: 'armux', kind: 'mux', x: 160, y: 92, h: 110, wide: 'R', wideP: [['i0', 30, 'in'], ['i1', 80, 'in']], narrowP: [['o', 55, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'armux', titleXY: [125, 196, 'middle'] })
  mdl('fetch', 290, 96, 180, 110, 'fetch', 'descriptor chain|prefetch to dq')
  pin('fetch', 'ar', 'L', 26, 'out', 'd'); pin('fetch', 'arv', 'L', 46, 'out', 'f'); pin('fetch', 'gnt', 'L', 66, 'in', 'f')
  pin('fetch', 'desc', 'R', 26, 'out', 'd'); pin('fetch', 'dv', 'R', 46, 'out', 'f'); pin('fetch', 'full', 'R', 66, 'in', 'f')
  pin('fetch', 'head', 'T', 40, 'in', 'd'); pin('fetch', 'kick', 'T', 140, 'in', 'f'); pin('fetch', 'r', 'B', 16, 'in', 'd')
  box('dq', 'fifo', 570, 96, 140, 90, 'dq', '4 x 304 b', c.rectBody(570, 96, 140, 90, '#fffbe8', 3) + [1, 2, 3].map(i => `<line x1="${570 + 35 * i}" y1="96" x2="${570 + 35 * i}" y2="108" stroke="#888"/>`).join(''))
  pin('dq', 'in', 'L', 26, 'in', 'd'); pin('dq', 'push', 'L', 46, 'in', 'f'); pin('dq', 'full', 'L', 66, 'out', 'f'); pin('dq', 'out', 'R', 26, 'out', 'd')
  pin('dq', 'empty', 'B', 25, 'out', 'f'); pin('dq', 'pop', 'B', 95, 'in', 'f')
  if (D) box('fork', 'compute', 800, 96, 130, 66, 'fork', 'cmd, meta', c.rectBody(800, 96, 130, 66, '#f1f1f1'))
  if (D) { BL.fork = { x: 800, y: 96, w: 130, h: 66 }; pin('fork', 'desc', 'L', 26, 'in', 'd'); pin('fork', 'cmd', 'B', 25, 'out', 'd'); pin('fork', 'meta', 'B', 70, 'out', 'd') }
  // ===== row B (y 255): issue | ret
  mdl('issue', 330, 255, 200, 150, 'issue', 'burst split|8 slots|desc end')
  pin('issue', 'ar', 'L', 30, 'out', 'd'); pin('issue', 'arv', 'L', 60, 'out', 'f'); pin('issue', 'gnt', 'L', 90, 'in', 'f')
  pin('issue', 'ce', 'R', 22, 'in', 'f'); pin('issue', 'pop', 'R', 44, 'out', 'f'); pin('issue', 'ord', 'R', 66, 'out', 'd'); pin('issue', 'release', 'R', 88, 'in', 'f'); pin('issue', 'rv', 'R', 112, 'in', 'f'); pin('issue', 'dne', 'R', 136, 'in', 'f')
  pin('issue', 'cmd', 'T', 25, 'in', 'd'); pin('issue', 'rtick', 'B', 25, 'out', 'd'); pin('issue', 'hold', 'B', 85, 'in', 'f'); pin('issue', 'wtick', 'B', 180, 'out', 'd')
  mdl('ret', 710, 255, 220, 215, 'ret', 'scoreboard|slot release|status write-back')
  pin('ret', 'mv', 'L', 44, 'in', 'f'); pin('ret', 'ord', 'L', 66, 'in', 'd'); pin('ret', 'release', 'L', 88, 'out', 'f'); pin('ret', 'rv', 'L', 112, 'out', 'f'); pin('ret', 'dne', 'L', 136, 'out', 'f'); pin('ret', 'rdone', 'L', 176, 'in', 'd')
  pin('ret', 'b', 'R', 22, 'in', 'd'); pin('ret', 'wbawv', 'R', 44, 'out', 'f'); pin('ret', 'wbaw', 'R', 88, 'out', 'd'); pin('ret', 'wbwv', 'R', 108, 'out', 'f'); pin('ret', 'wbsel', 'R', 128, 'out', 'f'); pin('ret', 'wbw', 'R', 148, 'out', 'd')
  pin('ret', 'sgnt', 'R', 176, 'in', 'f'); pin('ret', 'swadv', 'R', 196, 'in', 'f')
  pin('ret', 'dmeta', 'T', 160, 'in', 'd'); pin('ret', 'tfull', 'B', 30, 'out', 'f'); pin('ret', 'done', 'T', 50, 'out', 'f')
  // ===== hor, rob, wr
  ctl('hor', 360, 450, 150, 80, 'hor', 'any ticket|Q full')
  pin('hor', 'hold', 'T', 55, 'out', 'f'); pin('hor', 'rf', 'B', 35, 'in', 'f'); pin('hor', 'tf', 'R', 24, 'in', 'f'); pin('hor', 'wf', 'R', 46, 'in', 'f')
  mdl('rob', 330, 560, 170, 100, 'rob', 'reorder buffer|(see rob sheet)')
  pin('rob', 'r', 'L', 56, 'in', 'd'); pin('rob', 'rdone', 'R', 24, 'out', 'd'); pin('rob', 'beat', 'R', 56, 'out', 'd'); pin('rob', 'stall', 'R', 80, 'in', 'f')
  pin('rob', 'rtick', 'T', 25, 'in', 'd'); pin('rob', 'tfull', 'T', 65, 'out', 'f')
  mdl('wr', 590, 540, 200, 160, 'wr', 'AW + W generator|data buffer')
  pin('wr', 'wtick', 'L', 30, 'in', 'd'); pin('wr', 'beat', 'L', 76, 'in', 'd'); pin('wr', 'dfull', 'L', 100, 'out', 'f')
  pin('wr', 'aw', 'R', 20, 'out', 'd'); pin('wr', 'awv', 'R', 40, 'out', 'f'); pin('wr', 'w', 'R', 80, 'out', 'd'); pin('wr', 'wv', 'R', 100, 'out', 'f'); pin('wr', 'agn', 'R', 126, 'in', 'f'); pin('wr', 'wadv', 'R', 146, 'in', 'f')
  pin('wr', 'tfull', 'T', 170, 'out', 'f')
  // ===== left column
  if (D) slimMux(c, { id: 'rsplit', kind: 'demux', x: 100, y: 560, h: 100, wide: 'R', wideP: [['od', 25, 'out'], ['or', 56, 'out']], narrowP: [['r', 50, 'in']], title: 'rsplit', titleXY: [115, 552, 'middle'] })
  ctl('arpri', 100, 240, 120, 80, 'arpri', 'desc wins')
  ctl('ardec', 100, 360, 120, 100, 'ardec', 'grant|source')
  if (F) {
    pin('arpri', 'dv', 'R', 30, 'in', 'f'); pin('arpri', 'rv', 'R', 54, 'in', 'f'); pin('arpri', 'v', 'L', 40, 'out', 'f'); pin('arpri', 'sel', 'T', 75, 'out', 'f')
    pin('ardec', 'sel', 'L', 25, 'in', 'f'); pin('ardec', 'gnt', 'L', 70, 'in', 'f'); pin('ardec', 'advd', 'R', 35, 'out', 'f'); pin('ardec', 'advr', 'R', 60, 'out', 'f')
  }
  // ===== right zone
  slimMux(c, { id: 'awmux', kind: 'mux', x: 1250, y: 325, h: 90, wide: 'L', wideP: [['i1', 18, 'in'], ['i0', 68, 'in']], narrowP: [['o', 43, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'awmux', titleXY: [1265, 429, 'middle'] })
  slimMux(c, { id: 'wmux', kind: 'mux', x: 1230, y: 530, h: 130, wide: 'L', wideP: [['i1', 12, 'in'], ['v1', 32, 'in'], ['i0', 90, 'in'], ['v0', 110, 'in']], narrowP: [['o', 40, 'out'], ['vo', 80, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'wmux', titleXY: [1245, 522, 'middle'] })
  ctl('awpri', 1090, 240, 110, 70, 'awpri', 'status|wins')
  ctl('awdec', 1090, 409, 114, 90, 'awdec', 'grant|source')
  ctl('wdec', 1175, 684, 150, 104, 'wdec', 'accept|source')
  if (F) {
    pin('awpri', 'vs', 'L', 22, 'in', 'f'); pin('awpri', 'vd', 'L', 46, 'in', 'f'); pin('awpri', 'v', 'R', 22, 'out', 'f'); pin('awpri', 'sel', 'R', 46, 'out', 'f')
    pin('awdec', 'advs', 'L', 22, 'out', 'f'); pin('awdec', 'advd', 'L', 62, 'out', 'f'); pin('awdec', 'sel', 'R', 22, 'in', 'f'); pin('awdec', 'gnt', 'R', 54, 'in', 'f')
    pin('wdec', 'sel', 'L', 20, 'in', 'f'); pin('wdec', 'advs', 'L', 40, 'out', 'f'); pin('wdec', 'advd', 'L', 60, 'out', 'f'); pin('wdec', 'vo', 'T', 135, 'in', 'f'); pin('wdec', 'acc', 'B', 110, 'in', 'f')
  }
  // ---- module pins
  const T = (n, px, py, d) => c.pin('top', n, px, py, d)
  if (D) {
    T('head', FX, 84, 'in'); T('r', FX, y('rsplit.r'), 'in'); T('ar', FX, y('armux.o'), 'out'); T('aw', FR, y('awmux.o'), 'out'); T('w', FR, y('wmux.o'), 'out'); T('b', FR, y('ret.b'), 'in')
  } else {
    T('kick', FX, 70, 'in'); T('arv', FX, y('arpri.v'), 'out'); T('argnt', FX, y('ardec.gnt'), 'in'); T('done', x('ret.done'), FY, 'out')
    T('awv', FR, y('awpri.v'), 'out'); T('awgnt', FR, y('awdec.gnt'), 'in'); T('wv', FR, y('wmux.vo'), 'out'); T('wacc', x('wdec.acc'), FB, 'in')
  }
  if (D) {
    W('head', [[[x('fetch.head'), 84]]]); W('r'); W('ar'); W('aw'); W('w'); W('b')
    W('rd', [[[x('fetch.r'), y('rsplit.od')]]]); W('rr'); W('dar'); W('desc'); W('dout')
    W('rar', [[[262, y('issue.ar')], [262, y('armux.i1')]]])
    W('cmd', [[[x('fork.cmd'), 225], [x('issue.cmd'), 225]]])
    W('meta', [])
    W('rtick'); W('wtick', [[[x('issue.wtick'), y('wr.wtick')]]]); W('ord'); W('beat')
    W('rdone', [[[560, y('rob.rdone')], [560, y('ret.rdone')]]])
    W('sa'); W('sw', [[[960, y('ret.wbw')], [960, y('wmux.i1')]]]); W('daw', [[[980, y('wr.aw')], [980, y('awmux.i0')]]]); W('dw')
    for (const [p, n, d] of [['armux.sel', 'arsel', 'd'], ['awmux.sel', 'awsel', 'u'], ['wmux.sel', 'wbsel', 'd'], ['wmux.v0', 'wvd', 'l'], ['wmux.v1', 'wvs', 'l'], ['wmux.vo', 'wvo', 'r']]) c.stub(p, n, d)
  } else {
    W('kick', [[[x('fetch.kick'), 70]]])
    W('dv'); W('dfull')
    W('dvf', [[[238, y('fetch.arv')], [238, y('arpri.dv')]]])
    W('dgnt', [[[254, y('ardec.advd')], [254, y('fetch.gnt')]]])
    W('rvf', [[[270, y('issue.arv')], [270, y('arpri.rv')]]]); W('rgnt', [[[270, y('ardec.advr')], [270, y('issue.gnt')]]])
    W('arsel', [null, [[x('arpri.sel'), y('arpri.sel') - 14], [80, y('arpri.sel') - 14], [80, y('ardec.sel')]]])
    W('arvo'); W('argnt')
    W('dqe', [[[x('dq.empty'), y('issue.ce')]], 'skip']); W('ldp', [[[x('dq.pop'), y('issue.pop')]], null])
    W('release'); W('rvr'); W('dne')
    W('hold'); W('tft', [[[x('ret.tfull'), y('hor.tf')]]]); W('tfr'); W('tfw', [[[x('wr.tfull'), y('hor.wf')]]])
    W('stall'); W('done')
    W('awvs', [[[945, y('ret.wbawv')], [945, y('awpri.vs')]]]); W('awvd', [[[959, y('wr.awv')], [959, y('awpri.vd')]]])
    W('awsel', [[[x('awmux.sel'), y('awpri.sel')]], [[1216, y('awpri.sel')], [1216, y('awdec.sel')]]])
    W('awvo'); W('awgnt'); W('ags', [], [null, 0, 0, 'middle', [1063, y('awdec.advs') - 4]]); W('agd', [[[973, y('awdec.advd')], [973, y('wr.agn')]]])
    W('wvd'); W('wvs', [[[1029, y('ret.wbwv')], [1029, y('wmux.v1')]]])
    W('wvo', [null, [[x('wdec.vo'), y('wmux.vo')]]], ['wvo', 0, 0, 'start', [x('wmux.vo') + 8, y('wmux.vo') - 6], true])
    W('wbsel', [[[1015, y('ret.wbsel')], [1015, 672], [x('wmux.sel'), 672]], [[1015, y('ret.wbsel')], [1015, y('wdec.sel')]]])
    W('wad', [[[987, y('wdec.advd')], [987, y('wr.wadv')]]]); W('was', [[[1001, y('wdec.advs')], [1001, y('ret.swadv')]]], [null, 0, 0, 'middle', [1100, y('wdec.advs') - 3]]); W('wacc', [], [null, 0, 0, 'end', [x('wdec.acc') - 7, FB - 12]])
    for (const [p, n, d] of [['armux.o', 'ar', 'l'], ['awmux.o', 'aw', 'r'], ['wmux.o', 'w', 'r']]) c.stub(p, n, d, n === 'ar' ? undefined : false)
    for (const [p, n, d] of [['armux.i0', 'dar', 'r'], ['armux.i1', 'rar', 'r'], ['awmux.i0', 'daw', 'l'], ['awmux.i1', 'sa', 'l'], ['wmux.i0', 'dw', 'l'], ['wmux.i1', 'sw', 'l']]) c.stub(p, n, d, false)
    c.omit('tkv', 'ticket valid strobe of rtick/wtick/ord (3 sinks); travels with the three ticket buses on sheet 1')
    c.omit('bvn', 'beat valid of rob.beat into wr; travels with beat on sheet 1')
    c.omit('cidn,inst:cid', 'constant channel id (parameter chan_id) fan-out to fetch/issue/wr/ret')
    c.omit('fb,rb,busy,dqe:bz.de,inst:bz', 'busy status reduction (fetch busy, queue not empty, retire busy) to top busy; not structural')
  }
  return { c }
}
export { sheet, PATH }

const NOTES = {
  data: [
    'Sheet 1/2 (this sheet): all 23 data and address nets. Selects and valids of the muxes are flag stubs (wires on sheet 2); on sheet 2 every mux data pin carries a flag to sheet 1. Block positions are identical on both sheets.',
    'rsplit: R beats by ID bit isDesc, descriptor beats to fetch (rd), data beats to rob (rr).   armux / awmux / wmux: descriptor or status path wins over the data path (select on sheet 2).'
  ],
  flow: [
    'Sheet 2/2 (this sheet): every control net except the declared omissions: tkv (ticket valid of rtick/wtick/ord), bvn (beat valid rob to wr), cidn (channel id constant), fb/rb/busy (busy to top).',
    'Declared omissions: blocks without control nets (fork, rsplit) are on sheet 1 only.   hor: OR of the ticket-queue full flags stops issue; wdec/awdec return grant / accepted beat.'
  ]
}
for (const k of ['data', 'flow']) {
  const { c } = sheet(k)
  const ly = FBk(k) + 22
  c.sheetref(24, ly, [NOTES[k][0]]); c.text(24, ly + 16, NOTES[k][1], { size: 12 })
  legendUsed(c, 24, ly + 16 + 26, 1290)
  writeFileSync(new URL(`./chan-${k}${OUT}.svg`, import.meta.url), c.done())
}
