// Direct drawing of Chan (Method B), cold restart (plan C: issue/ret row under the descriptor row, rob/wr row below).
// TWO SHEETS with identical block positions and sizes:
//   chan-data.svg : datapath; mux/demux control pins carry stubs "(flow sheet)"
//   chan-flow.svg : flow control with all blocks; mux/demux data pins carry stubs "(sheet 1)"
// Run: node chan.mjs [--out=suffix]. Widths/kinds from the IR. Block table -> pins by side and offset -> nets by waypoints.
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas, PATHS } from './lib.mjs'
import { slimMux, legend } from './symbols.mjs'
const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Chan')
const OUT = (process.argv.find(a => a.startsWith('--out=')) || '--out=').slice(6)

const PATH = {
  descriptor: 'head kick rd dar dvf dgnt dv desc dfull dout dqe ldp cmd meta arsel',
  read: 'r rr rar rvf rgnt rtick wtick beat rdone ar arvo argnt',
  write: 'daw dw aw w awvd wvd awvo wvo awgnt wacc awsel agd wad',
  status: 'sa sw awvs wvs wbsel ags was b done',
  release: 'ord release rvr dne',
  flow: 'hold stall tfr tfw tft'
}
const A = (x, y, a = 'middle') => [null, 0, 0, a, [x, y]]
const RX = 1230, FH = 880           // frame right edge, frame height (from y=20)
const TY = 110, MY = 300, BY = 620   // top of row T (descriptor), row M (issue, ret), row B (rob, wr)

function sheet(kind) {
  const D = kind === 'data', F = !D
  const c = canvas(RX + 20, FH + 330); c.useIR(mod)
  for (const [p, l] of Object.entries(PATH)) for (const n of l.split(' ')) c.pathMap[n] = p
  const W = (id, v, l) => c.W(id, v, l)
  const BL = {}
  const pt = id => { const p = c.ports[id]; if (!p) throw new Error('no pin ' + id); return [p.x, p.y] }
  const pin = (id, name, side, off, dir, only, label = true) => {
    if ((only === 'd' && !D) || (only === 'f' && !F)) return
    const b = BL[id]; const [x, y] = side === 'L' ? [b.x, b.y + off] : side === 'R' ? [b.x + b.w, b.y + off] : side === 'T' ? [b.x + off, b.y] : [b.x + off, b.y + b.h]
    const lab = side === 'L' ? [7, 4, 'start'] : side === 'R' ? [-7, 4, 'end'] : side === 'T' ? [0, 17, 'middle'] : [0, -7, 'middle']
    c.pin(id, name, x, y, dir, label ? name : null, label ? lab : null)
  }
  const box = (id, sym, x, y, w, h, t, sub, body) => { BL[id] = { x, y, w, h }; c.inst(id, sym, x, y, w, h, body || c.rectBody(x, y, w, h), t, sub, [x + w / 2, y + h / 2 - (sub ? 6 + 7 * (sub.split('|').length - 1) : -4)]) }
  const mdl = (id, x, y, w, h, t, sub) => box(id, 'module', x, y, w, h, t, sub)
  const ctl = (id, x, y, w, h, t, sub) => { BL[id] = { x, y, w, h }; if (F) box(id, 'control', x, y, w, h, t, sub, c.ctlBody(x, y, w, h)) }
  c.raw(`<rect x="20" y="20" width="${RX - 20}" height="${FH}" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
  c.title(D ? 'Chan sheet 1/2: datapath (data and address nets)' : 'Chan sheet 2/2: flow control (valid, grant, hold, stall, select, accept)',
    'One DMA channel (ch0 / ch1 of DMA2V2). Same block positions on both sheets.')

  // ===== row T: descriptor path (straight lanes: desc/dv/full, dout)
  mdl('fetch', 260, TY, 150, 128, 'fetch', 'descriptor chain|prefetch to dq')
  pin('fetch', 'ar', 'L', 24, 'out', 'd'); pin('fetch', 'arv', 'L', 50, 'out', 'f'); pin('fetch', 'gnt', 'L', 76, 'in', 'f'); pin('fetch', 'r', 'L', 102, 'in', 'd')
  pin('fetch', 'desc', 'R', 24, 'out', 'd'); pin('fetch', 'dv', 'R', 50, 'out', 'f'); pin('fetch', 'full', 'R', 76, 'in', 'f')
  pin('fetch', 'head', 'T', 40, 'in', 'd'); pin('fetch', 'kick', 'T', 100, 'in', 'f')
  box('dq', 'fifo', 500, TY, 110, 100, 'dq', '4 x 304 b', c.fifoBody(500, TY, 110, 100, 4))
  pin('dq', 'in', 'L', 24, 'in', 'd'); pin('dq', 'push', 'L', 50, 'in', 'f'); pin('dq', 'full', 'L', 76, 'out', 'f'); pin('dq', 'out', 'R', 24, 'out', 'd')
  pin('dq', 'empty', 'B', 30, 'out', 'f'); pin('dq', 'pop', 'B', 85, 'in', 'f')
  box('fork', 'compute', 700, TY, 120, 76, 'fork', 'cmd, meta', c.rectBody(700, TY, 120, 76, '#f1f1f1'))
  pin('fork', 'desc', 'L', 24, 'in', 'd'); pin('fork', 'cmd', 'B', 25, 'out', 'd'); pin('fork', 'meta', 'B', 100, 'out', 'd')
  ctl('hor', 850, TY, 150, 90, 'hor', 'any ticket Q full')
  pin('hor', 'tf', 'B', 25, 'in', 'f'); pin('hor', 'wf', 'B', 75, 'in', 'f'); pin('hor', 'rf', 'B', 125, 'in', 'f'); pin('hor', 'hold', 'L', 45, 'out', 'f')
  // ===== row M: issue | ret   (ord, release, rv, dne, ldp-mv straight, 22 px pitch)
  mdl('issue', 300, MY, 170, 184, 'issue', 'burst split, 8 slots|stops at descriptor end')
  pin('issue', 'ar', 'L', 44, 'out', 'd'); pin('issue', 'arv', 'L', 88, 'out', 'f'); pin('issue', 'gnt', 'L', 132, 'in', 'f')
  pin('issue', 'ce', 'R', 22, 'in', 'f'); pin('issue', 'pop', 'R', 44, 'out', 'f'); pin('issue', 'ord', 'R', 74, 'out', 'd'); pin('issue', 'release', 'R', 102, 'in', 'f'); pin('issue', 'rv', 'R', 130, 'in', 'f'); pin('issue', 'dne', 'R', 158, 'in', 'f')
  pin('issue', 'cmd', 'T', 40, 'in', 'd'); pin('issue', 'hold', 'T', 120, 'in', 'f'); pin('issue', 'rtick', 'B', 40, 'out', 'd'); pin('issue', 'wtick', 'B', 160, 'out', 'd')
  mdl('ret', 660, MY, 230, 240, 'ret', 'scoreboard, slot release|status write-back')
  pin('ret', 'mv', 'L', 44, 'in', 'f'); pin('ret', 'ord', 'L', 74, 'in', 'd'); pin('ret', 'release', 'L', 102, 'out', 'f'); pin('ret', 'rv', 'L', 130, 'out', 'f'); pin('ret', 'dne', 'L', 158, 'out', 'f')
  pin('ret', 'b', 'R', 22, 'in', 'd'); pin('ret', 'wbawv', 'R', 50, 'out', 'f'); pin('ret', 'wbaw', 'R', 78, 'out', 'd'); pin('ret', 'wbwv', 'R', 106, 'out', 'f'); pin('ret', 'wbsel', 'R', 134, 'out', 'f'); pin('ret', 'wbw', 'R', 162, 'out', 'd')
  pin('ret', 'sgnt', 'R', 200, 'in', 'f'); pin('ret', 'swadv', 'R', 226, 'in', 'f')
  pin('ret', 'dmeta', 'T', 140, 'in', 'd'); pin('ret', 'tfull', 'T', 215, 'out', 'f'); pin('ret', 'rdone', 'B', 35, 'in', 'd'); pin('ret', 'done', 'B', 100, 'out', 'f')
  // ===== row B: rob -> wr (beat straight)
  mdl('rob', 250, BY, 180, 120, 'rob', 'reorder buffer|(see rob sheet)')
  pin('rob', 'r', 'L', 80, 'in', 'd'); pin('rob', 'rdone', 'R', 28, 'out', 'd'); pin('rob', 'beat', 'R', 80, 'out', 'd'); pin('rob', 'rtick', 'T', 100, 'in', 'd')
  pin('rob', 'tfull', 'T', 30, 'out', 'f'); pin('rob', 'stall', 'T', 140, 'in', 'f')
  mdl('wr', 560, BY, 170, 200, 'wr', 'AW + W generator|data buffer')
  pin('wr', 'wtick', 'L', 30, 'in', 'd'); pin('wr', 'beat', 'L', 80, 'in', 'd')
  pin('wr', 'aw', 'R', 22, 'out', 'd'); pin('wr', 'awv', 'R', 48, 'out', 'f'); pin('wr', 'w', 'R', 88, 'out', 'd'); pin('wr', 'wv', 'R', 118, 'out', 'f'); pin('wr', 'agn', 'R', 150, 'in', 'f'); pin('wr', 'wadv', 'R', 178, 'in', 'f')
  pin('wr', 'dfull', 'T', 40, 'out', 'f'); pin('wr', 'tfull', 'T', 130, 'out', 'f')

  // ===== left column
  slimMux(c, { id: 'rsplit', kind: 'demux', x: 90, y: BY + 5, h: 100, wide: 'R', wideP: [['od', 25, 'out'], ['or', 75, 'out']], narrowP: [['r', 50, 'in']], title: 'rsplit' })
  slimMux(c, { id: 'armux', kind: 'mux', x: 150, y: TY - 6, h: 110, wide: 'R', wideP: [['i0', 30, 'in'], ['i1', 80, 'in']], narrowP: [['o', 55, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'armux', titleBelow: 1 })
  ctl('arpri', 70, 250, 110, 66, 'arpri', 'desc wins')
  ctl('ardec', 70, 360, 110, 80, 'ardec', 'grant to source')
  if (F) {
    pin('arpri', 'dv', 'R', 20, 'in', 'f'); pin('arpri', 'rv', 'R', 46, 'in', 'f'); pin('arpri', 'v', 'L', 33, 'out', 'f'); pin('arpri', 'sel', 'B', 55, 'out', 'f')
    pin('ardec', 'gnt', 'L', 40, 'in', 'f'); pin('ardec', 'sel', 'T', 55, 'in', 'f'); pin('ardec', 'advd', 'R', 20, 'out', 'f'); pin('ardec', 'advr', 'R', 56, 'out', 'f')
  }
  // ===== right zone
  slimMux(c, { id: 'awmux', kind: 'mux', x: 960, y: 370, h: 100, wide: 'L', wideP: [['i1', 8, 'in'], ['i0', 74, 'in']], narrowP: [['o', 50, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'awmux', titleBelow: 1 })
  slimMux(c, { id: 'wmux', kind: 'mux', x: 960, y: 590, h: 170, wide: 'L', wideP: [['i1', 12, 'in'], ['v1', 38, 'in'], ['i0', 118, 'in'], ['v0', 148, 'in']], narrowP: [['o', 80, 'out'], ['vo', 108, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'wmux', titleBelow: 1 })
  ctl('awpri', 1070, 230, 130, 70, 'awpri', 'status wins')
  ctl('awdec', 1070, 478, 130, 76, 'awdec', 'grant to source')
  ctl('wdec', 1070, 725, 130, 120, 'wdec', 'accept to source')
  if (F) {
    pin('awpri', 'vs', 'L', 22, 'in', 'f'); pin('awpri', 'vd', 'L', 48, 'in', 'f'); pin('awpri', 'v', 'R', 22, 'out', 'f'); pin('awpri', 'sel', 'B', 65, 'out', 'f')
    pin('awdec', 'sel', 'T', 30, 'in', 'f'); pin('awdec', 'advs', 'L', 22, 'out', 'f'); pin('awdec', 'advd', 'L', 50, 'out', 'f'); pin('awdec', 'gnt', 'R', 38, 'in', 'f')
    pin('wdec', 'vo', 'L', 22, 'in', 'f'); pin('wdec', 'sel', 'L', 48, 'in', 'f'); pin('wdec', 'advd', 'L', 76, 'out', 'f'); pin('wdec', 'advs', 'L', 102, 'out', 'f'); pin('wdec', 'acc', 'R', 48, 'in', 'f')
  }
  // ===== module pins (aligned with their partners so the wire is straight)
  const T = (n, x, y, d, only) => { if ((only === 'd' && !D) || (only === 'f' && !F)) return; c.pin('top', n, x, y, d) }
  const g = id => pt(id)

  const x = id => pt(id)[0], y = id => pt(id)[1]
  // ---- module pins aligned with partners
  if (D) {
    T('head', 20, 76, 'in'); T('r', 20, y('rsplit.r'), 'in'); T('ar', 20, y('armux.o'), 'out'); T('aw', RX, y('awmux.o'), 'out'); T('w', RX, y('wmux.o'), 'out'); T('b', RX, y('ret.b'), 'in')
  } else {
    T('kick', 20, 94, 'in'); T('arv', 20, y('arpri.v'), 'out'); T('argnt', 20, y('ardec.gnt'), 'in'); T('done', x('ret.done'), 20 + FH, 'out')
    T('awv', RX, y('awpri.v'), 'out'); T('awgnt', RX, y('awdec.gnt'), 'in'); T('wv', RX, y('wmux.vo'), 'out'); T('wacc', RX, y('wdec.acc'), 'in')
  }
  const mid = (a, b) => [(a + b) / 2]
  const L = (px, py, an = 'middle') => A(px, py, an)
  if (D) {
    W('head', [[[x('fetch.head'), 76]]], L(150, 70)); W('r'); W('ar'); W('aw'); W('w'); W('b')
    W('rd', [[[236, y('rsplit.od')], [236, y('fetch.r')]]], L(229, 480, 'end')); W('rr'); W('dar'); W('desc'); W('dout')
    W('rar', [[[250, y('issue.ar')], [250, y('armux.i1')]]], L(243, 300, 'end'))
    W('cmd', [[[x('fork.cmd'), 262], [x('issue.cmd'), 262]]], L(560, 255))
    W('meta', [], L(808, 245, 'start'))
    W('rtick', [], L(x('issue.rtick') + 8, 540, 'start')); W('wtick', [[[x('issue.wtick'), y('wr.wtick')]]], L(x('issue.wtick') + 8, 580, 'start'))
    W('ord'); W('beat'); W('rdone', [[[x('issue.wtick') - 22, y('rob.rdone')], [x('issue.wtick') - 22, 560], [x('ret.rdone'), 560]]], L(x('issue.wtick') - 28, 600, 'end'))
    W('sa'); W('sw', [[[945, y('ret.wbw')], [945, y('wmux.i1')]]], L(917, 455, 'end')); W('daw', [[[920, y('wr.aw')], [920, y('awmux.i0')]]], L(927, 570, 'start')); W('dw')
    for (const [p, n] of [['armux.sel', 'arsel'], ['awmux.sel', 'awsel'], ['wmux.sel', 'wbsel'], ['wmux.v0', 'wvd'], ['wmux.v1', 'wvs'], ['wmux.vo', 'wvo']]) c.stub(p, n, p.startsWith('wmux.v') ? (p.endsWith('o') ? 'r' : 'l') : p === 'wmux.sel' ? 'd' : 'u')
    c.sheetref(36, 20 + FH + 30, ['This sheet: datapath = every data/address net (23). Selects and valids of the muxes are drawn as stubs here; their wires are on sheet 2/2 (chan-flow).',
      'Sheet 2/2 (chan-flow): same block positions; all valid, grant, hold, stall, select, accept nets and the control blocks.'])
  } else {
    W('kick', [[[x('fetch.kick'), 94]]], L(150, 88))
    W('dv'); W('dfull'); W('dvf', [[[200, y('fetch.arv')], [200, y('arpri.dv')]]]); W('dgnt', [[[218, y('ardec.advd')], [218, y('fetch.gnt')]]])
    W('rvf', [[[275, y('issue.arv')], [275, y('arpri.rv')]]]); W('rgnt', [[[290, y('ardec.advr')], [290, y('issue.gnt')]]])
    W('arsel', [[[125, y('arpri.sel') + 12], [48, y('arpri.sel') + 12], [48, 90], [x('armux.sel'), 90]], null], L(80, 84))
    W('arvo'); W('argnt')
    W('dqe', [[[x('dq.empty'), y('issue.ce')]], 'skip']); W('ldp', [[[585, y('issue.pop')]], null])
    W('release'); W('rvr'); W('dne')
    const hx = x('hor.hold') - 24
    W('hold', [[[hx, y('hor.hold')], [hx, 255], [x('issue.hold'), 255]]])
    W('tft', [[[x('ret.tfull'), 262], [x('hor.tf'), 262]]])
    W('tfr', [[[x('rob.tfull'), 585], [x('hor.rf'), 585]]]); W('tfw', [[[x('wr.tfull'), 600], [x('hor.wf'), 600]]])
    W('stall', [[[x('wr.dfull'), 608], [x('rob.stall'), 608]]])
    W('done', [[[x('ret.done'), 20 + FH]]])
    // right zone lanes: awvs 905, awvd 925, agd 1040, wad 1058
    W('awvs', [[[905, y('ret.wbawv')], [905, y('awpri.vs')]]]); W('awvd', [[[925, y('wr.awv')], [925, y('awpri.vd')]]])
    W('awsel', [[[x('awpri.sel'), 330], [x('awmux.sel'), 330]], [[x('awpri.sel'), 330], [x('awdec.sel'), 330]]])
    W('awvo'); W('awgnt'); W('ags'); W('agd', [[[1040, y('awdec.advd')], [1040, y('wr.agn')]]])
    W('wvd'); W('wvs', [[[940, y('ret.wbwv')], [940, y('wmux.v1')]]])
    W('wvo', [null, [[1030, y('wmux.vo')], [1030, y('wdec.vo')]]])
    W('wbsel', [[[905 + 0, y('ret.wbsel')], [905, 840], [x('wmux.sel'), 840]], [[1010, y('ret.wbsel')], [1010, y('wdec.sel')]]])
    W('wad', [[[1058, y('wdec.advd')], [1058, y('wr.wadv')]]]); W('was', [[[1070 - 30, y('wdec.advs')], [1070 - 30, y('ret.swadv') + 0]]]); W('wacc')
    for (const [p, n, d] of [['rsplit.r', 'r', 'l'], ['rsplit.od', 'rd', 'r'], ['rsplit.or', 'rr', 'r'], ['armux.i0', 'dar', 'r'], ['armux.i1', 'rar', 'r'], ['armux.o', 'ar', 'l'],
      ['awmux.i0', 'daw', 'l'], ['awmux.i1', 'sa', 'l'], ['awmux.o', 'aw', 'r'], ['wmux.i0', 'dw', 'l'], ['wmux.i1', 'sw', 'l'], ['wmux.o', 'w', 'r']]) c.stub(p, n, d)
    c.omit('tkv', 'ticket valid strobe of rtick/wtick/ord (3 sinks); travels with the three ticket buses on sheet 1')
    c.omit('bvn', 'beat valid of rob.beat into wr; travels with beat on sheet 1')
    c.omit('cidn,inst:cid', 'constant channel id (parameter chan_id) fan-out to fetch/issue/wr/ret')
    c.omit('fb,rb,busy,dqe:bz.de,inst:bz', 'busy status reduction (fetch busy, queue not empty, retire busy) to top busy; not structural')
    c.sheetref(36, 20 + FH + 30, ['This sheet: flow control = every control net except the declared omissions: grants, valid, select, hold, stall, tickets-full, accept, done, kick. Data pins of the muxes are stubs (wires on sheet 1/2).',
      'Sheet 1/2 (chan-data): same block positions; all data and address buses.'])
  }
  return { c, FH }
}

const PATH_LEG = Object.fromEntries(Object.entries(PATH).map(([k, v]) => [k, v]))
const NOTES = [
  'rsplit: R beats by ID bit isDesc: descriptor beats to fetch (rd), data beats to rob (rr).   armux: arpri picks the descriptor AR over the data AR; ardec returns the grant (dgnt / rgnt).',
  'awmux: awpri picks the status AW over the data AW; awdec returns the grant (agd / ags).   wmux: wbsel (ret) selects status W while write-back runs; wdec returns accepted beats (wad / was).',
  'hor: OR of the three ticket-queue full flags (tfr, tfw, tft) stops issue (hold).   issue stops at the end of a descriptor until ret returns dne (status B seen).   rv strobes a slot release; release carries the slot.'
]
for (const k of ['data', 'flow']) {
  const { c, FH: fh } = sheet(k)
  const ly = 20 + FH + 90
  const h = legend(c, 36, ly, PATH_LEG)
  NOTES.forEach((t, i) => c.text(36, ly + h + 34 + i * 20, t, { size: 12.5 }))
  writeFileSync(new URL(`./chan-${k}${OUT}.svg`, import.meta.url), c.done())
}
