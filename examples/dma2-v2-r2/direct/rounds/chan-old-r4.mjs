// Direct drawing of Chan (Method B), concept v3: TWO SHEETS with identical block positions.
//   chan-data.svg : datapath (data/address nets, 23 of them)  -- control blocks shown as dashed placeholders
//   chan-flow.svg : flow control (valid/grant/hold/stall/select/accept, 35 nets) -- same positions, control blocks drawn
// Run: node chan.mjs. Widths and kinds come from the IR (c.W); coordinates, routes and label positions are mine.
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { slimMux, legend } from './symbols.mjs'
const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Chan')

const RX = 1650            // right frame edge (module pins)
const rM = 370, rB = 620   // top of row M (rob, wr) and row B (issue, ret)
const A = (x, y, a = 'middle') => [null, 0, 0, a, [x, y]]   // absolute label position

function sheet(kind) {
  const D = kind === 'data', F = !D
  const c = canvas(1670, 1250); c.useIR(mod)
  const W = (id, v, l) => c.W(id, v, l)
  const pd = (...a) => { if (D) c.pin(...a) }          // pin only on the datapath sheet
  const pc = (...a) => { if (F) c.pin(...a) }          // pin only on the flow sheet
  const box = (id, sym, x, y, w, h, body, t, sub, tx) => c.inst(id, sym, x, y, w, h, body, t, sub, tx)
  const mdl = (id, x, y, w, h, t, sub, tx) => box(id, 'module', x, y, w, h, c.rectBody(x, y, w, h), t, sub, tx)
  // control block: real box on the flow sheet, dashed placeholder on the datapath sheet (same position)
  const ctl = (id, x, y, w, h, t, sub) => F ? box(id, 'control', x, y, w, h, c.ctlBody(x, y, w, h), t, sub, [x + w / 2, y + h / 2 - (sub ? 4 : -4)]) : c.ghost(id, x, y, w, h, id, 'flow sheet')

  c.raw(`<rect x="20" y="20" width="${RX - 20}" height="900" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
  c.title(D ? 'Chan sheet 1/2: datapath (data and address nets)' : 'Chan sheet 2/2: flow control (valid, grant, hold, stall, select, accept)',
    'One DMA channel (ch0 / ch1 of DMA2V2). Same block positions on both sheets.')

  // ---- groups (IR g_front, g_rd, g_wr)
  c.group(284, 84, 646, 182, 'Descriptor path', 'tr')
  c.group(316, 356, 230, 484, 'Read path', 'br')
  c.group(704, 342, 658, 528, 'Write path', 'br')

  // ---- module pins
  pd('top', 'head', 20, 74, 'in'); pc('top', 'kick', 20, 94, 'in'); pd('top', 'r', 20, rM + 55, 'in')
  pd('top', 'ar', 20, 675, 'out'); pc('top', 'arv', 20, 530, 'out'); pc('top', 'argnt', 20, 835, 'in'); pc('top', 'done', 20, 900, 'out')
  pd('top', 'aw', RX, 415, 'out'); pc('top', 'awv', RX, 265, 'out'); pc('top', 'awgnt', RX, 515, 'in')
  pd('top', 'w', RX, 655, 'out'); pc('top', 'wv', RX, 680, 'out'); pc('top', 'wacc', RX, 800, 'in'); pd('top', 'b', RX, 830, 'in')

  // ---- row T: descriptor path
  mdl('fetch', 300, 110, 180, 150, 'fetch', 'descriptor chain|prefetch to dq', [390, 180])
  pd('fetch', 'head', 340, 110, 'in'); pc('fetch', 'kick', 420, 110, 'in'); pd('fetch', 'r', 300, 150, 'in'); pd('fetch', 'ar', 300, 190, 'out')
  pc('fetch', 'arv', 300, 220, 'out'); pc('fetch', 'gnt', 300, 245, 'in'); pd('fetch', 'desc', 480, 150, 'out'); pc('fetch', 'dv', 480, 180, 'out'); pc('fetch', 'full', 480, 210, 'in')
  box('dq', 'fifo', 570, 120, 120, 110, c.fifoBody(570, 120, 120, 110, 4), 'dq', '4 x 304 b', [630, 185])
  pd('dq', 'in', 570, 150, 'in'); pc('dq', 'push', 570, 180, 'in'); pc('dq', 'full', 570, 210, 'out')
  pd('dq', 'out', 690, 150, 'out'); pc('dq', 'empty', 690, 180, 'out'); pc('dq', 'pop', 690, 210, 'in')
  box('fork', 'compute', 780, 120, 140, 110, c.rectBody(780, 120, 140, 110, '#f1f1f1'), 'fork', 'cmd, meta', [850, 170])
  pd('fork', 'desc', 780, 150, 'in'); pd('fork', 'cmd', 810, 230, 'out'); pd('fork', 'meta', 840, 230, 'out')
  ctl('hor', 1010, 130, 160, 100, 'hor', 'any ticket Q full')
  pc('hor', 'hold', 1010, 175, 'out'); pc('hor', 'rf', 1030, 230, 'in'); pc('hor', 'wf', 1070, 230, 'in'); pc('hor', 'tf', 1130, 230, 'in')

  // ---- row M
  slimMux(c, { id: 'rsplit', kind: 'demux', x: 110, y: rM, h: 110, wide: 'R', wideP: [['od', 30, 'out'], ['or', 80, 'out']], narrowP: [['r', 55, 'in']], title: 'rsplit' })
  mdl('rob', 330, rM, 180, 150, 'rob', 'reorder buffer|(detail: rob sheet)', [420, rM + 70])
  pd('rob', 'r', 330, rM + 80, 'in'); pd('rob', 'rtick', 370, rM + 150, 'in'); pd('rob', 'beat', 510, rM + 20, 'out'); pd('rob', 'rdone', 510, rM + 110, 'out')
  pc('rob', 'tfull', 400, rM, 'out'); pc('rob', 'stall', 470, rM, 'in')
  mdl('wr', 860, rM, 200, 170, 'wr', 'AW + W generator|data buffer', [960, rM + 70])
  pd('wr', 'beat', 860, rM + 20, 'in'); pd('wr', 'wtick', 860, rM + 100, 'in')
  pd('wr', 'aw', 1060, 395, 'out'); pc('wr', 'awv', 1060, 417, 'out'); pd('wr', 'w', 1060, 455, 'out'); pc('wr', 'wv', 1060, 477, 'out')
  pc('wr', 'agn', 1060, 505, 'in'); pc('wr', 'wadv', 1060, 525, 'in'); pc('wr', 'dfull', 930, rM, 'out'); pc('wr', 'tfull', 1000, rM, 'out')

  // ---- row B
  mdl('issue', 330, rB, 200, 190, 'issue', 'burst split, 8 slots|stops at descriptor end', [430, rB + 130])
  pd('issue', 'rtick', 370, rB, 'out'); pd('issue', 'wtick', 470, rB, 'out'); pc('issue', 'hold', 490, rB, 'in')
  pd('issue', 'cmd', 330, 660, 'in'); pd('issue', 'ar', 330, 700, 'out'); pc('issue', 'arv', 330, 725, 'out'); pc('issue', 'gnt', 330, 750, 'in')
  pd('issue', 'ord', 530, 680, 'out'); pc('issue', 'ce', 530, 704, 'in'); pc('issue', 'pop', 530, 728, 'out'); pc('issue', 'release', 530, 752, 'in'); pc('issue', 'rv', 530, 774, 'in'); pc('issue', 'dne', 530, 796, 'in')
  mdl('ret', 720, rB, 340, 220, 'ret', 'scoreboard, slot release|status write-back', [890, rB + 120])
  pd('ret', 'dmeta', 760, rB, 'in'); pc('ret', 'mv', 830, rB, 'in'); pc('ret', 'tfull', 1020, rB, 'out')
  pd('ret', 'rdone', 720, 640, 'in'); pd('ret', 'ord', 720, 680, 'in'); pc('ret', 'release', 720, 752, 'out'); pc('ret', 'rv', 720, 774, 'out'); pc('ret', 'dne', 720, 796, 'out'); pc('ret', 'done', 770, rB + 220, 'out')
  pd('ret', 'wbaw', 1060, 655, 'out'); pc('ret', 'wbawv', 1060, 677, 'out'); pd('ret', 'wbw', 1060, 715, 'out'); pc('ret', 'wbwv', 1060, 737, 'out')
  pc('ret', 'wbsel', 1060, 760, 'out'); pc('ret', 'sgnt', 1020, rB + 220, 'in'); pc('ret', 'swadv', 1060, 806, 'in'); pd('ret', 'b', 1060, 830, 'in')

  // ---- left control column
  slimMux(c, { id: 'armux', kind: 'mux', x: 110, y: 620, h: 110, wide: 'R', wideP: [['i0', 30, 'in'], ['i1', 80, 'in']], narrowP: [['o', 55, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'armux', titleBelow: 1 })
  ctl('arpri', 90, 490, 110, 80, 'arpri', 'desc wins')
  pc('arpri', 'v', 90, 530, 'out'); pc('arpri', 'dv', 200, 510, 'in'); pc('arpri', 'rv', 200, 545, 'in'); pc('arpri', 'sel', 125, 570, 'out')
  ctl('ardec', 90, 790, 110, 90, 'ardec', 'grant to source')
  pc('ardec', 'gnt', 90, 835, 'in'); pc('ardec', 'sel', 110, 790, 'in'); pc('ardec', 'advd', 200, 815, 'out'); pc('ardec', 'advr', 200, 855, 'out')

  // ---- right zone: AW / W muxes and their control
  slimMux(c, { id: 'awmux', kind: 'mux', x: 1280, y: 365, h: 100, wide: 'L', wideP: [['i0', 30, 'in'], ['i1', 80, 'in']], narrowP: [['o', 50, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'awmux', titleBelow: 1 })
  slimMux(c, { id: 'wmux', kind: 'mux', x: 1280, y: 590, h: 130, wide: 'L', wideP: [['i0', 30, 'in'], ['v0', 55, 'in'], ['i1', 85, 'in'], ['v1', 110, 'in']], narrowP: [['o', 65, 'out'], ['vo', 90, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'wmux', titleBelow: 1 })
  ctl('awpri', 1400, 240, 130, 90, 'awpri', 'status wins')
  pc('awpri', 'vd', 1400, 265, 'in'); pc('awpri', 'vs', 1400, 300, 'in'); pc('awpri', 'v', 1530, 265, 'out'); pc('awpri', 'sel', 1500, 330, 'out')
  ctl('awdec', 1400, 480, 130, 90, 'awdec', 'grant to source')
  pc('awdec', 'advd', 1400, 505, 'out'); pc('awdec', 'advs', 1400, 540, 'out'); pc('awdec', 'gnt', 1530, 515, 'in'); pc('awdec', 'sel', 1500, 480, 'in')
  ctl('wdec', 1400, 725, 130, 90, 'wdec', 'accept to source')
  pc('wdec', 'vo', 1400, 742, 'in'); pc('wdec', 'sel', 1400, 760, 'in'); pc('wdec', 'advd', 1400, 785, 'out'); pc('wdec', 'advs', 1400, 806, 'out'); pc('wdec', 'acc', 1530, 800, 'in')

  // ============ nets
  if (D) {
    W('head', [[[340, 74]]], A(180, 91)); W('r'); W('ar'); W('aw'); W('w'); W('b', [], A(1200, 822))
    W('rd', [[[220, rM + 30], [220, 150]]], A(214, 280, 'end')); W('dar', [[[255, 190], [255, 650]]], A(248, 480, 'end')); W('rr', [], A(190, 442)); W('rar')
    W('desc'); W('dout'); W('cmd', [[[810, 290], [280, 290], [280, 660]]]); W('meta', [[[840, 560], [760, 560]]], A(833, 436, 'end'))
    W('rtick'); W('wtick', [[[470, 580], [810, 580], [810, rM + 100]]], A(625, 573)); W('ord'); W('rdone', [[[570, rM + 110], [570, 640]]], A(577, 520, 'start')); W('beat', [], A(590, 383))
    W('daw'); W('sa', [[[1190, 655], [1190, 445]]], A(1197, 560, 'start')); W('dw', [[[1160, 455], [1160, 620]]], A(1153, 540, 'end')); W('sw', [[[1215, 715], [1215, 675]]])
    c.sheetref(36, 945, ['This sheet: datapath = every data/address net (23): head, r, ar, aw, w, b, rd, rr, dar, rar, desc, dout, cmd, meta, rtick, wtick, ord, rdone, beat, daw, sa, dw, sw.',
      'Sheet 2/2 (chan-flow): same block positions; adds the control blocks (placeholders here) and all valid, grant, hold, stall, select, accept nets. Declared omissions are listed there.'])
  } else {
    W('kick', [[[420, 94]]]); W('argnt'); W('arvo'); W('awvo'); W('awgnt'); W('wvo', [null, [[1360, 680], [1360, 742]]]); W('wacc'); W('done', [[[770, 900]]])
    W('dvf', [[[255, 220], [255, 510]]], A(262, 330, 'start')); W('rvf', [[[285, 725], [285, 545]]], A(278, 640, 'end')); W('arsel', [null, [[125, 596], [75, 596], [75, 760], [110, 760]]], A(133, 597, 'start'))
    W('dgnt', [[[215, 815], [215, 245]]], A(208, 330, 'end')); W('rgnt', [[[300, 855], [300, 750]]], A(250, 847))
    W('dv'); W('dfull'); W('dqe', [[[710, 180], [710, 288], [560, 288], [560, 704]], 'skip'], A(635, 281)); W('ldp', [[[580, 728], [580, 316], [735, 316], [735, 210]], [[580, 728], [580, 580], [830, 580]]], A(742, 252, 'start'))
    W('release'); W('rvr'); W('dne')
    W('stall', [[[930, 330], [470, 330]]], A(850, 323)); W('tfr', [[[400, 344], [1030, 344]]], A(655, 357)); W('tfw', [[[1000, 358], [1070, 358]]], A(1077, 300, 'start')); W('tft', [[[1020, 590], [1130, 590]]], A(1123, 380, 'end'))
    W('hold', [[[940, 175], [940, 302], [600, 302], [600, 600], [490, 600]]], A(800, 295))
    W('awvd', [[[1152, 417], [1152, 265]]], A(1275, 257)); W('awvs', [[[1174, 677], [1174, 300]]], A(1290, 292))
    W('awsel', [[[1500, 350], [1295, 350]]], A(1400, 342)); W('agd', [], A(1330, 497)); W('ags', [[[1256, 540], [1256, 880], [1020, 880]]], A(1140, 896))
    W('wvd', [[[1218, 477], [1218, 645]]], A(1092, 469)); W('wvs', [[[1236, 737], [1236, 700]]], A(1100, 729))
    W('wbsel', [[[1295, 760], [1295, 707]], [[1295, 760]]], A(1100, 776)); W('wad', [[[1196, 785], [1196, 525]]], A(1330, 799)); W('was', [], A(1150, 798))
    c.omit('tkv', 'ticket valid strobe of rtick/wtick/ord (3 sinks); travels with the three ticket buses on sheet 1')
    c.omit('bvn', 'beat valid of rob.beat into wr; travels with beat on sheet 1')
    c.omit('cidn,inst:cid', 'constant channel id (parameter chan_id) fan-out to fetch/issue/wr/ret')
    c.omit('fb,rb,busy,dqe:bz.de,inst:bz', 'busy status reduction (fetch busy, queue not empty, retire busy) to top busy; not structural')
    c.sheetref(36, 945, ['This sheet: flow control = every control net except the declared omissions (35 drawn): grants, valid, select, hold, stall, tickets-full, accept, done, kick.',
      'Sheet 1/2 (chan-data): same block positions; all data and address buses (head, r, ar, aw, w, b, rd, rr, dar, rar, desc, dout, cmd, meta, rtick, wtick, ord, rdone, beat, daw, sa, dw, sw).'])
  }
  return c
}

const NOTES = [
  'rsplit: R beats by ID bit isDesc: descriptor beats to fetch (rd), data beats to rob (rr).   armux: arpri picks the descriptor AR over the data AR; ardec returns the grant (dgnt / rgnt).',
  'awmux: awpri picks the status AW over the data AW; awdec returns the grant (agd / ags).   wmux: wbsel (ret) selects status W while write-back runs; wdec returns accepted beats (wad / was).',
  'hor: OR of the three ticket-queue full flags (tfr, tfw, tft) stops issue (hold).   issue stops at the end of a descriptor until ret returns dne (status B seen).   rv strobes a slot release; release carries the slot.'
]
for (const k of ['data', 'flow']) {
  const c = sheet(k)
  const h = legend(c, 36, 1000)
  NOTES.forEach((t, i) => c.text(36, 1000 + h + 34 + i * 20, t, { size: 12.5 }))
  writeFileSync(new URL(`./chan-${k}.svg`, import.meta.url), c.done())
}



