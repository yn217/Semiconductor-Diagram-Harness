// Direct drawing of Chan (Method B), cold restart v2 (plan C): issue/ret row under the descriptor row, rob/wr row below,
// hor in the corridor between them (centroid of its four partners), control blocks between the sources and the muxes.
// TWO SHEETS with identical block positions and sizes:
//   chan-data.svg : datapath; mux/demux control pins carry dotted stubs
//   chan-flow.svg : flow control with all blocks; mux/demux data pins carry dotted stubs
// Run: node chan.mjs [--out=suffix]. Widths/kinds from the IR (c.W). Block table -> pins by side and offset -> nets by waypoints.
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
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
const SX = 70   // shift of everything right of the left selector column
const FH = 920
const TY = 110, MY = 300, BY = 680
// box size from content: pin-name labels on both sides + widest text line + gaps (0.60 em per char, like the checker)
const CH = 7.2, CB = 9.1
const fit = (sub, title, ln = [], rn = []) => {
  const tw = Math.max(title.length * CB, ...sub.split('|').map(s => s.length * CH))
  const lw = Math.max(0, ...ln.map(s => s.length * CH)), rw = Math.max(0, ...rn.map(s => s.length * CH))
  return Math.ceil((lw + tw + rw + 22) / 10) * 10
}

const wF0 = fit('descriptor chain|prefetch to dq', 'fetch', ['arv'], ['desc', 'full'])
const wI0 = fit('burst split|8 slots|stops at|descriptor end', 'issue', ['arv'], ['release'])
const wR0 = fit('scoreboard|slot release|status write-back', 'ret', ['release'], ['wbawv'])
const dqx0 = 265 + SX + wF0 + 95
const retx0 = Math.max(300 + SX + wI0 + 200, dqx0 + 90 + 70)
const LANE = retx0 + wR0 + 25, DX = LANE + 20 * 5 + 85, MXX = DX + 130 + 110, RX = MXX + 60 + 130 + 60

function sheet(kind) {
  const D = kind === 'data', F = !D
  const c = canvas(RX + 20, FH + 330); c.useIR(mod)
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
  const box = (id, sym, bx, by, w, h, t, sub, body) => { BL[id] = { x: bx, y: by, w, h }; const n = sub ? sub.split('|').length : 0; c.inst(id, sym, bx, by, w, h, body || c.rectBody(bx, by, w, h), t, sub, [bx + w / 2, by + h / 2 - (n ? 4 + 7.5 * n : -4)]) }
  const mdl = (id, bx, by, w, h, t, sub) => box(id, 'module', bx, by, w, h, t, sub)
  const ctl = (id, bx, by, w, h, t, sub) => { BL[id] = { x: bx, y: by, w, h }; if (F) box(id, 'control', bx, by, w, h, t, sub, c.ctlBody(bx, by, w, h)) }
  c.raw(`<rect x="20" y="20" width="${RX - 20}" height="${FH}" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
  c.title(D ? 'Chan sheet 1/2: datapath (data and address nets)' : 'Chan sheet 2/2: flow control (valid, grant, hold, stall, select, accept)',
    'One DMA channel (ch0 / ch1 of DMA2V2). Same block positions on both sheets.')

  // ===== row T: descriptor path; desc/dv/full and dout are straight lanes
  const wF = fit('descriptor chain|prefetch to dq', 'fetch', ['arv'], ['desc', 'full'])
  mdl('fetch', 265 + SX, TY, wF, 128, 'fetch', 'descriptor chain|prefetch to dq')
  pin('fetch', 'ar', 'L', 24, 'out', 'd'); pin('fetch', 'arv', 'L', 50, 'out', 'f'); pin('fetch', 'gnt', 'L', 76, 'in', 'f'); pin('fetch', 'r', 'L', 102, 'in', 'd')
  pin('fetch', 'desc', 'R', 24, 'out', 'd'); pin('fetch', 'dv', 'R', 50, 'out', 'f'); pin('fetch', 'full', 'R', 76, 'in', 'f')
  pin('fetch', 'head', 'T', 40, 'in', 'd'); pin('fetch', 'kick', 'T', 110, 'in', 'f')
  const dqx = 265 + SX + wF + 95
  box('dq', 'fifo', dqx, TY, 140, 100, 'dq', '4 x 304 b', c.fifoBody(dqx, TY, 140, 100, 4))
  pin('dq', 'in', 'L', 24, 'in', 'd'); pin('dq', 'push', 'L', 50, 'in', 'f'); pin('dq', 'full', 'L', 76, 'out', 'f'); pin('dq', 'out', 'R', 24, 'out', 'd')
  // ce lane x = dqx+28, ldp lane x = dqx+90 (they fall straight into the gap between issue and ret)
  pin('dq', 'empty', 'B', 28, 'out', 'f'); pin('dq', 'pop', 'B', 90, 'in', 'f')
  const fkx = dqx + 140 + 95
  box('fork', 'compute', fkx, TY, 130, 76, 'fork', 'cmd, meta', c.rectBody(fkx, TY, 130, 76, '#f1f1f1'))
  pin('fork', 'desc', 'L', 24, 'in', 'd'); pin('fork', 'cmd', 'B', 25, 'out', 'd'); pin('fork', 'meta', 'B', 105, 'out', 'd')
  // ===== row M: issue | ret
  const wI = fit('burst split|8 slots|stops at|descriptor end', 'issue', ['arv'], ['release'])
  const IX = 300 + SX, ISSUE_R = IX + wI
  mdl('issue', IX, MY, wI, 184, 'issue', 'burst split|8 slots|stops at|descriptor end')
  pin('issue', 'ar', 'L', 44, 'out', 'd'); pin('issue', 'arv', 'L', 88, 'out', 'f'); pin('issue', 'gnt', 'L', 132, 'in', 'f')
  pin('issue', 'ce', 'R', 22, 'in', 'f'); pin('issue', 'pop', 'R', 44, 'out', 'f'); pin('issue', 'ord', 'R', 74, 'out', 'd'); pin('issue', 'release', 'R', 102, 'in', 'f'); pin('issue', 'rv', 'R', 130, 'in', 'f'); pin('issue', 'dne', 'R', 158, 'in', 'f')
  pin('issue', 'cmd', 'T', 40, 'in', 'd'); pin('issue', 'rtick', 'B', 40, 'out', 'd'); pin('issue', 'wtick', 'B', wI - 25, 'out', 'd'); pin('issue', 'hold', 'B', 262 + SX + 100 - IX, 'in', 'f')
  const wR = fit('scoreboard|slot release|status write-back', 'ret', ['release'], ['wbawv'])
  const RTX = dqx + 28 - 28 + 0 + 0   // placeholder
  const retx = Math.max(ISSUE_R + 200, dqx + 90 + 70)
  mdl('ret', retx, MY, wR, 240, 'ret', 'scoreboard|slot release|status write-back')
  pin('ret', 'mv', 'L', 44, 'in', 'f'); pin('ret', 'ord', 'L', 74, 'in', 'd'); pin('ret', 'release', 'L', 102, 'out', 'f'); pin('ret', 'rv', 'L', 130, 'out', 'f'); pin('ret', 'dne', 'L', 158, 'out', 'f')
  pin('ret', 'b', 'R', 22, 'in', 'd'); pin('ret', 'wbawv', 'R', 50, 'out', 'f'); pin('ret', 'wbaw', 'R', 78, 'out', 'd'); pin('ret', 'wbwv', 'R', 106, 'out', 'f'); pin('ret', 'wbsel', 'R', 134, 'out', 'f'); pin('ret', 'wbw', 'R', 162, 'out', 'd')
  pin('ret', 'sgnt', 'R', 200, 'in', 'f'); pin('ret', 'swadv', 'R', 226, 'in', 'f')
  pin('ret', 'dmeta', 'T', fkx + 105 - retx, 'in', 'd'); pin('ret', 'tfull', 'B', 40, 'out', 'f'); pin('ret', 'rdone', 'B', 80, 'in', 'd'); pin('ret', 'done', 'B', 135, 'out', 'f')
  // ===== hor: between row M and row B, above rob/wr
  ctl('hor', 262 + SX, 546, 170, 90, 'hor', 'any ticket Q full')
  pin('hor', 'hold', 'T', 100, 'out', 'f'); pin('hor', 'rf', 'B', 18, 'in', 'f'); pin('hor', 'tf', 'R', 22, 'in', 'f'); pin('hor', 'wf', 'R', 50, 'in', 'f')
  // ===== row B: rob -> wr (beat straight)
  const wRob = fit('reorder buffer|(see rob sheet)', 'rob', ['r'], ['rdone'])
  mdl('rob', 250 + SX, BY, wRob, 120, 'rob', 'reorder buffer|(see rob sheet)')
  pin('rob', 'r', 'L', 80, 'in', 'd'); pin('rob', 'rdone', 'R', 28, 'out', 'd'); pin('rob', 'beat', 'R', 80, 'out', 'd'); pin('rob', 'rtick', 'T', IX + 40 - (250 + SX), 'in', 'd')
  pin('rob', 'tfull', 'T', 18 + 12, 'out', 'f'); pin('rob', 'stall', 'T', wRob - 25, 'in', 'f')
  const wxx = 250 + SX + wRob + 130
  const wWr = fit('AW + W generator|data buffer', 'wr', ['wtick'], ['wadv'])
  mdl('wr', wxx, BY, wWr, 200, 'wr', 'AW + W generator|data buffer')
  pin('wr', 'wtick', 'L', 30, 'in', 'd'); pin('wr', 'beat', 'L', 80, 'in', 'd')
  pin('wr', 'aw', 'R', 22, 'out', 'd'); pin('wr', 'awv', 'R', 48, 'out', 'f'); pin('wr', 'w', 'R', 88, 'out', 'd'); pin('wr', 'wv', 'R', 118, 'out', 'f'); pin('wr', 'agn', 'R', 146, 'in', 'f'); pin('wr', 'wadv', 'R', 178, 'in', 'f')
  pin('wr', 'dfull', 'T', 30, 'out', 'f'); pin('wr', 'tfull', 'T', wWr - 30, 'out', 'f')

  // ===== left column: pri -> mux -> dec stacked (sel is a short drop), rsplit beside rob.r
  slimMux(c, { id: 'rsplit', kind: 'demux', x: 90, y: BY + 5, h: 100, wide: 'R', wideP: [['od', 25, 'out'], ['or', 75, 'out']], narrowP: [['r', 50, 'in']], title: 'rsplit' })
  slimMux(c, { id: 'armux', kind: 'mux', x: 150, y: TY - 6, h: 110, wide: 'R', wideP: [['i0', 30, 'in'], ['i1', 80, 'in']], narrowP: [['o', 55, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'armux', titleXY: [100, 128, 'middle'] })
  ctl('arpri', 110, 244, 110, 96, 'arpri', 'desc wins')
  ctl('ardec', 90, 376, 130, 110, 'ardec', 'grant to|source')
  if (F) {
    pin('arpri', 'dv', 'R', 52, 'in', 'f'); pin('arpri', 'rv', 'R', 74, 'in', 'f'); pin('arpri', 'v', 'L', 58, 'out', 'f'); pin('arpri', 'sel', 'T', 55, 'out', 'f')
    pin('ardec', 'gnt', 'L', 40, 'in', 'f'); pin('ardec', 'sel', 'T', 75, 'in', 'f'); pin('ardec', 'advd', 'R', 36, 'out', 'f'); pin('ardec', 'advr', 'R', 56, 'out', 'f')
  }
  // ===== right zone: decoders between the sources and the muxes, muxes at the right
  slimMux(c, { id: 'awmux', kind: 'mux', x: MXX, y: 370, h: 100, wide: 'L', wideP: [['i1', 8, 'in'], ['i0', 74, 'in']], narrowP: [['o', 50, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'awmux', titleBelow: 1 })
  slimMux(c, { id: 'wmux', kind: 'mux', x: MXX, y: 650, h: 170, wide: 'L', wideP: [['i1', 12, 'in'], ['v1', 38, 'in'], ['i0', 118, 'in'], ['v0', 148, 'in']], narrowP: [['o', 70, 'out'], ['vo', 108, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'wmux', titleXY: [MXX + 15, 642, 'middle'] })
  ctl('awpri', DX, 232, 130, 70, 'awpri', 'status wins')
  ctl('awdec', DX, 478, 130, 76, 'awdec', 'grant to|source')
  ctl('wdec', MXX + 60, 740, 130, 170, 'wdec', 'accept to|source')
  if (F) {
    pin('awpri', 'vs', 'L', 22, 'in', 'f'); pin('awpri', 'vd', 'L', 48, 'in', 'f'); pin('awpri', 'v', 'R', 22, 'out', 'f'); pin('awpri', 'sel', 'R', 50, 'out', 'f')
    pin('awdec', 'sel', 'R', 22, 'in', 'f'); pin('awdec', 'advs', 'L', 22, 'out', 'f'); pin('awdec', 'advd', 'L', 50, 'out', 'f'); pin('awdec', 'gnt', 'R', 54, 'in', 'f')
    pin('wdec', 'vo', 'L', 18, 'in', 'f'); pin('wdec', 'sel', 'L', 100, 'in', 'f'); pin('wdec', 'advd', 'L', 118, 'out', 'f'); pin('wdec', 'advs', 'L', 140, 'out', 'f'); pin('wdec', 'acc', 'R', 40, 'in', 'f')
  }

  // ---- module pins aligned with partners
  const T = (n, px, py, d) => c.pin('top', n, px, py, d)
  if (D) {
    T('head', 20, 76, 'in'); T('r', 20, y('rsplit.r'), 'in'); T('ar', 20, y('armux.o'), 'out'); T('aw', RX, y('awmux.o'), 'out'); T('w', RX, y('wmux.o'), 'out'); T('b', RX, y('ret.b'), 'in')
  } else {
    T('kick', 20, 94, 'in'); T('arv', 20, y('arpri.v'), 'out'); T('argnt', 20, y('ardec.gnt'), 'in'); T('done', x('ret.done'), 20 + FH, 'out')
    T('awv', RX, y('awpri.v'), 'out'); T('awgnt', RX, y('awdec.gnt'), 'in'); T('wv', x('wmux.vo') + 15, 20 + FH, 'out'); T('wacc', RX, y('wdec.acc'), 'in')
  }
  const L = (px, py, an = 'middle') => A(px, py, an)
  if (D) {
    W('head', [[[x('fetch.head'), 76]]]); W('r'); W('ar'); W('aw'); W('w'); W('b')
    W('rd', [[[290, y('rsplit.od')], [290, y('fetch.r')]]]); W('rr'); W('dar'); W('desc'); W('dout')
    W('rar', [[[312, y('issue.ar')], [312, y('armux.i1')]]])
    W('cmd', [[[x('fork.cmd'), 262], [x('issue.cmd'), 262]]])
    W('meta', [])
    W('rtick'); W('wtick', [[[x('issue.wtick'), y('wr.wtick')]]])
    W('ord'); W('beat')
    W('rdone', [[[x('rob.rdone') + 22, y('rob.rdone')], [x('rob.rdone') + 22, 560], [x('ret.rdone'), 560]]])
    W('sa'); W('sw', [[[LANE + 25, y('ret.wbw')], [LANE + 25, y('wmux.i1')]]]); W('daw', [[[LANE, y('wr.aw')], [LANE, y('awmux.i0')]]]); W('dw')
    for (const [p, n, d] of [['armux.sel', 'arsel', 'd'], ['awmux.sel', 'awsel', 'u'], ['wmux.sel', 'wbsel', 'd'], ['wmux.v0', 'wvd', 'l'], ['wmux.v1', 'wvs', 'l'], ['wmux.vo', 'wvo', 'r']]) c.stub(p, n, d)
    c.sheetref(36, 20 + FH + 30, ['This sheet: datapath = every data/address net (23). Selects and valids of the muxes are dotted stubs here; their wires are on sheet 2/2 (chan-flow).',
      'Sheet 2/2 (chan-flow): same block positions; all valid, grant, hold, stall, select, accept nets and the control blocks.'])
  } else {
    W('kick', [[[x('fetch.kick'), 94]]])
    W('dv'); W('dfull'); W('dvf', [[[245, y('fetch.arv')], [245, y('arpri.dv')]]]); W('dgnt', [[[265, y('ardec.advd')], [265, y('fetch.gnt')]]])
    W('rvf', [[[352, y('issue.arv')], [352, y('arpri.rv')]]]); W('rgnt')
    W('arsel', [null, [[165, y('arpri.sel') - 18], [30, y('arpri.sel') - 18], [30, y('ardec.sel') - 26], [165, y('ardec.sel') - 26]]])
    W('arvo'); W('argnt')
    W('dqe', [[[x('dq.empty'), y('issue.ce')]], 'skip']); W('ldp', [[[x('dq.pop'), y('issue.pop')]], null])
    W('release'); W('rvr'); W('dne')
    W('hold'); W('tft', [[[x('ret.tfull'), y('hor.tf')]]]); W('tfr'); W('tfw', [[[x('wr.tfull'), y('hor.wf')]]])
    W('stall', [[[x('wr.dfull'), 652], [x('rob.stall'), 652]]])
    W('done')
    W('awvs', [[[LANE, y('ret.wbawv')], [LANE, y('awpri.vs')]]]); W('awvd', [[[LANE + 20, y('wr.awv')], [LANE + 20, y('awpri.vd')]]])
    W('awsel', [[[x('awmux.sel'), y('awpri.sel')]], [[x('awpri.sel') + 16, y('awpri.sel')], [x('awpri.sel') + 16, y('awdec.sel')]]])
    W('awvo'); W('awgnt'); W('ags'); W('agd', [[[LANE + 80, y('awdec.advd')], [LANE + 80, y('wr.agn')]]])
    W('wvd'); W('wvs', [[[LANE + 100, y('ret.wbwv')], [LANE + 100, y('wmux.v1')]]])
    W('wvo', [[[x('wmux.vo') + 15, y('wmux.vo')], [x('wmux.vo') + 15, 20 + FH]], null])
    W('wbsel', [[[LANE + 60, y('ret.wbsel')], [LANE + 60, 842], [x('wmux.sel'), 842]], [[LANE + 60, y('ret.wbsel')], [LANE + 60, 842], [x('wdec.sel') - 20, 842], [x('wdec.sel') - 20, y('wdec.sel')]]])
    W('wad'); W('was', [[[LANE + 40, y('wdec.advs')], [LANE + 40, y('ret.swadv')]]]); W('wacc')
    for (const [p, n, d] of [['rsplit.r', 'r', 'l'], ['rsplit.od', 'rd', 'r'], ['rsplit.or', 'rr', 'r'], ['armux.i0', 'dar', 'r'], ['armux.i1', 'rar', 'r'], ['armux.o', 'ar', 'l'],
      ['awmux.i0', 'daw', 'l'], ['awmux.i1', 'sa', 'l'], ['awmux.o', 'aw', 'r'], ['wmux.i0', 'dw', 'l'], ['wmux.i1', 'sw', 'l'], ['wmux.o', 'w', 'r']]) c.stub(p, n, d)
    c.omit('tkv', 'ticket valid strobe of rtick/wtick/ord (3 sinks); travels with the three ticket buses on sheet 1')
    c.omit('bvn', 'beat valid of rob.beat into wr; travels with beat on sheet 1')
    c.omit('cidn,inst:cid', 'constant channel id (parameter chan_id) fan-out to fetch/issue/wr/ret')
    c.omit('fb,rb,busy,dqe:bz.de,inst:bz', 'busy status reduction (fetch busy, queue not empty, retire busy) to top busy; not structural')
    c.sheetref(36, 20 + FH + 30, ['This sheet: flow control = every control net except the declared omissions: grants, valid, select, hold, stall, tickets-full, accept, done, kick. Data pins of the muxes are dotted stubs (wires on sheet 1/2).',
      'Sheet 1/2 (chan-data): same block positions; all data and address buses.'])
  }
  return { c }
}
export { sheet, PATH }

const NOTES = [
  'rsplit: R beats by ID bit isDesc: descriptor beats to fetch (rd), data beats to rob (rr).   armux: arpri picks the descriptor AR over the data AR; ardec returns the grant (dgnt / rgnt).',
  'awmux: awpri picks the status AW over the data AW; awdec returns the grant (agd / ags).   wmux: wbsel (ret) selects status W while write-back runs; wdec returns accepted beats (wad / was).',
  'hor: OR of the three ticket-queue full flags (tfr, tfw, tft) stops issue (hold).   issue stops at the end of a descriptor until ret returns dne (status B seen).   rv strobes a slot release; release carries the slot.'
]
for (const k of ['data', 'flow']) {
  const { c } = sheet(k)
  const ly = 20 + FH + 90
  const h = legend(c, 36, ly, PATH)
  NOTES.forEach((t, i) => c.text(36, ly + h + 34 + i * 20, t, { size: 12.5 }))
  writeFileSync(new URL(`./chan-${k}${OUT}.svg`, import.meta.url), c.done())
}
