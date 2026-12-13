// Direct drawing of Chan, concept v2 (cold restart after review-1).
// Concept: read side (AR/R) on the left, write side (AW/W/B) on the right, descriptor row on top,
// issue and ret side by side (their 4 nets are short horizontals), rob/wr stacked on the right of ret.
// All control blocks (pri/dec/hold-OR) are drawn. Widths and kinds come from the IR (c.W); routes are mine.
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { slimMux } from './symbols.mjs'
const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const c = canvas(2100, 1260); c.useIR(ir.modules.find(m => m.id === 'Chan'))
const L = [8, 4, 'start'], Rr = [-8, 4, 'end']
const W = (id, v, l) => c.W(id, v, l)

c.raw('<rect x="20" y="20" width="2040" height="1100" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>')
c.text(36, 1110, 'Chan: one DMA channel (ch0 / ch1 in DMA2V2). Read side left, write side right.', { bold: 1, size: 15 })

// module pins
for (const [n, y, d] of [['head', 50, 'in'], ['kick', 68, 'in'], ['r', 215, 'in'], ['ar', 385, 'out'], ['arv', 510, 'out'], ['argnt', 640, 'in'], ['done', 880, 'out']]) c.pin('top', n, 20, y, d)
for (const [n, y, d] of [['awgnt', 390, 'in'], ['awv', 495, 'out'], ['aw', 650, 'out'], ['b', 760, 'in'], ['w', 865, 'out'], ['wv', 890, 'out'], ['wacc', 1060, 'in']]) c.pin('top', n, 2060, y, d)

const box = (id, sym, x, y, w, h, body, t, sub, tx) => c.inst(id, sym, x, y, w, h, body, t, sub, tx)
const mod = (id, x, y, w, h, t, sub, tx) => box(id, 'module', x, y, w, h, c.rectBody(x, y, w, h), t, sub, tx)
const ctl = (id, x, y, w, h, t, sub, tx) => box(id, 'control', x, y, w, h, c.ctlBody(x, y, w, h), t, sub, tx)
const P = (i, n, x, y, d, lab, side) => c.pin(i, n, x, y, d, lab, side === 'R' ? Rr : side === 'L' ? L : null)

// ---- left cluster: AR / R side
slimMux(c, { id: 'rsplit', kind: 'demux', x: 110, y: 160, h: 110, wide: 'R', wideP: [['od', 30, 'out'], ['or', 80, 'out']], narrowP: [['r', 55, 'in']], title: 'rsplit' })
slimMux(c, { id: 'armux', kind: 'mux', x: 110, y: 330, h: 110, wide: 'R', wideP: [['i0', 25, 'in'], ['i1', 85, 'in']], narrowP: [['o', 55, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'armux' })
ctl('arpri', 110, 480, 110, 80, 'arpri', 'desc wins', [165, 525])
P('arpri', 'v', 110, 510, 'out'); P('arpri', 'dv', 220, 500, 'in'); P('arpri', 'rv', 220, 525, 'in'); P('arpri', 'sel', 125, 480, 'out')
ctl('ardec', 110, 600, 110, 90, 'ardec', 'grant to source', [165, 650])
P('ardec', 'gnt', 110, 640, 'in'); P('ardec', 'sel', 220, 620, 'in'); P('ardec', 'advd', 220, 650, 'out'); P('ardec', 'advr', 220, 672, 'out')

// ---- descriptor row
mod('fetch', 360, 90, 200, 190, 'fetch', 'descriptor chain|prefetch to dq', [460, 180])
P('fetch', 'head', 400, 90, 'in'); P('fetch', 'kick', 450, 90, 'in'); P('fetch', 'r', 360, 130, 'in', 'r', 'L'); P('fetch', 'ar', 360, 170, 'out', 'ar', 'L'); P('fetch', 'arv', 360, 210, 'out', 'arv', 'L'); P('fetch', 'gnt', 360, 250, 'in', 'gnt', 'L')
P('fetch', 'desc', 560, 130, 'out', 'desc', 'R'); P('fetch', 'dv', 560, 160, 'out', 'dv', 'R'); P('fetch', 'full', 560, 190, 'in', 'full', 'R')
box('dq', 'fifo', 650, 100, 130, 120, c.fifoBody(650, 100, 130, 120, 4), 'dq', '4 x 304 b', [715, 175])
P('dq', 'in', 650, 130, 'in'); P('dq', 'push', 650, 160, 'in'); P('dq', 'full', 650, 190, 'out'); P('dq', 'out', 780, 130, 'out'); P('dq', 'empty', 780, 160, 'out'); P('dq', 'pop', 780, 190, 'in')
box('fork', 'compute', 880, 100, 170, 120, c.rectBody(880, 100, 170, 120, '#f1f1f1'), 'fork', 'cmd, meta', [965, 150])
P('fork', 'desc', 880, 130, 'in'); P('fork', 'cmd', 900, 220, 'out'); P('fork', 'meta', 1000, 220, 'out')

// ---- issue and ret side by side
mod('issue', 620, 360, 240, 170, 'issue', 'burst split, 8 slots|stops at descriptor end', [740, 450])
for (const [n, x] of [['ce', 640], ['cmd', 675]]) P('issue', n, x, 360, 'in'); P('issue', 'pop', 710, 360, 'out'); P('issue', 'rtick', 745, 360, 'out'); P('issue', 'wtick', 780, 360, 'out'); P('issue', 'hold', 815, 360, 'in')
P('issue', 'ar', 620, 390, 'out', 'ar', 'L'); P('issue', 'arv', 620, 420, 'out', 'arv', 'L'); P('issue', 'gnt', 620, 450, 'in', 'gnt', 'L')
P('issue', 'ord', 860, 400, 'out', 'ord', 'R'); P('issue', 'release', 860, 440, 'in', 'rel', 'R'); P('issue', 'rv', 860, 470, 'in', 'rv', 'R'); P('issue', 'dne', 860, 500, 'in', 'dne', 'R')
mod('ret', 960, 360, 280, 600, 'ret', 'scoreboard, slot release|status write-back', [1100, 640])
P('ret', 'dmeta', 1000, 360, 'in'); P('ret', 'mv', 1100, 360, 'in'); P('ret', 'tfull', 1200, 360, 'out')
P('ret', 'ord', 960, 400, 'in', 'ord', 'L'); P('ret', 'release', 960, 440, 'out', 'rel', 'L'); P('ret', 'rv', 960, 470, 'out', 'rv', 'L'); P('ret', 'dne', 960, 500, 'out', 'dne', 'L'); P('ret', 'done', 960, 880, 'out', 'done', 'L')
P('ret', 'rdone', 1240, 460, 'in', 'rdone', 'R'); P('ret', 'b', 1240, 760, 'in', 'b', 'R'); P('ret', 'wbaw', 1240, 790, 'out', 'wbaw', 'R'); P('ret', 'wbawv', 1240, 812, 'out', 'wbawv', 'R')
P('ret', 'wbw', 1240, 885, 'out', 'wbw', 'R'); P('ret', 'wbwv', 1240, 910, 'out', 'wbwv', 'R'); P('ret', 'wbsel', 1240, 945, 'out', 'wbsel', 'R')
P('ret', 'sgnt', 1100, 960, 'in'); P('ret', 'swadv', 1160, 960, 'in')

// ---- rob (opaque here; see rob.svg) and wr
mod('rob', 1360, 360, 220, 180, 'rob', 'reorder buffer|(see rob.svg)', [1470, 450])
P('rob', 'r', 1360, 380, 'in', 'r', 'L'); P('rob', 'rtick', 1360, 420, 'in', 'rtick', 'L'); P('rob', 'rdone', 1360, 460, 'out', 'rdone', 'L')
P('rob', 'tfull', 1450, 360, 'out'); P('rob', 'beat', 1420, 540, 'out'); P('rob', 'stall', 1500, 540, 'in')
mod('wr', 1360, 620, 200, 130, 'wr', 'AW + W generator|data buffer', [1450, 690])
P('wr', 'beat', 1420, 620, 'in'); P('wr', 'dfull', 1500, 620, 'out'); P('wr', 'tfull', 1540, 620, 'out'); P('wr', 'wtick', 1360, 660, 'in', 'wtick', 'L')
for (const [n, y, d] of [['agn', 640, 'in'], ['aw', 660, 'out'], ['awv', 680, 'out'], ['w', 700, 'out'], ['wv', 720, 'out'], ['wadv', 740, 'in']]) P('wr', n, 1560, y, d, n, 'R')
// hold OR
ctl('hor', 1560, 200, 120, 100, 'hor', 'any ticket Q full', [1620, 255])
P('hor', 'rf', 1560, 230, 'in'); P('hor', 'tf', 1560, 255, 'in'); P('hor', 'wf', 1600, 300, 'in'); P('hor', 'hold', 1620, 200, 'out')

// ---- right cluster: AW / W side
ctl('awdec', 1760, 360, 110, 90, 'awdec', 'grant to source', [1810, 410])
P('awdec', 'gnt', 1870, 390, 'in'); P('awdec', 'sel', 1830, 450, 'in'); P('awdec', 'advd', 1760, 400, 'out'); P('awdec', 'advs', 1760, 430, 'out')
ctl('awpri', 1760, 470, 110, 80, 'awpri', 'status wins', [1815, 515])
P('awpri', 'vd', 1760, 490, 'in'); P('awpri', 'vs', 1760, 520, 'in'); P('awpri', 'v', 1870, 495, 'out'); P('awpri', 'sel', 1870, 525, 'out')
slimMux(c, { id: 'awmux', kind: 'mux', x: 1760, y: 600, h: 100, wide: 'L', wideP: [['i0', 25, 'in'], ['i1', 75, 'in']], narrowP: [['o', 50, 'out']], edgeP: [['sel', 15, 'top', 'in']], title: 'awmux' })
slimMux(c, { id: 'wmux', kind: 'mux', x: 1760, y: 800, h: 130, wide: 'L', wideP: [['i0', 30, 'in'], ['v0', 55, 'in'], ['i1', 85, 'in'], ['v1', 110, 'in']], narrowP: [['o', 65, 'out'], ['vo', 90, 'out']], edgeP: [['sel', 15, 'bottom', 'in']], title: 'wmux', titleBelow: 1 })
ctl('wdec', 1760, 975, 110, 100, 'wdec', 'accept to source', [1815, 1025])
P('wdec', 'sel', 1760, 1000, 'in'); P('wdec', 'advd', 1760, 1030, 'out'); P('wdec', 'advs', 1760, 1055, 'out'); P('wdec', 'vo', 1870, 1020, 'in'); P('wdec', 'acc', 1870, 1060, 'in')

// ---- nets: boundary
W('head', [[[400, 50]]]); W('kick', [[[450, 68]]]); W('r'); W('ar'); W('arvo'); W('argnt'); W('done'); W('awgnt'); W('awvo'); W('aw'); W('b'); W('w'); W('wvo', [null, [[1900, 890], [1900, 1020]]]); W('wacc')
// ---- AR side
W('rd', [[[280, 190], [280, 130]]]); W('dar', [[[310, 170], [310, 355]]]); W('rar', [[[560, 390], [560, 415]]])
W('dvf', [[[290, 210], [290, 500]]]); W('rvf', [[[540, 420], [540, 525]]])
W('arsel', [null, [[125, 462], [250, 462], [250, 620]]])
W('dgnt', [[[270, 650], [270, 250]]]); W('rgnt', [[[330, 672], [330, 450]]])
// ---- descriptor row
W('desc'); W('dv'); W('dfull'); W('dout'); W('cmd', [[[900, 240], [675, 240]]]); W('meta')
W('dqe', [[[795, 160], [795, 265], [640, 265]], 'skip'])
W('ldp', [[[710, 255], [830, 255], [830, 190]], [[710, 345], [1100, 345]]])
W('rr', [[[230, 240], [230, 295], [1330, 295], [1330, 380]]])
W('hold', [[[1620, 75], [815, 75]]])
// ---- issue / ret / rob / wr
W('ord'); W('release'); W('rvr'); W('dne')
W('rtick', [[[745, 329], [1345, 329], [1345, 420]]]); W('wtick', [[[780, 312], [1315, 312], [1315, 660]]])
W('rdone'); W('beat'); W('stall')
W('tfr', [[[1450, 230]]]); W('tfw', [[[1540, 580], [1600, 580]]]); W('tft', [[[1200, 255]]])
// ---- write side
W('daw', [[[1700, 660], [1700, 625]]]); W('sa', [[[1690, 790], [1690, 675]]])
W('awvd', [[[1625, 680], [1625, 490]]]); W('awvs', [[[1670, 812], [1670, 520]]])
W('awsel', [[[1895, 525], [1895, 580], [1775, 580]], [[1895, 525], [1895, 462], [1830, 462]]])
W('agd', [[[1640, 400], [1640, 640]]]); W('ags', [[[1660, 430], [1660, 1000], [1100, 1000]]])
W('dw', [[[1720, 700], [1720, 830]]]); W('sw'); W('wvd', [[[1710, 720], [1710, 855]]]); W('wvs')
W('wbsel', [[[1775, 945]], [[1700, 945], [1700, 1000]]])
W('wad', [[[1650, 1030], [1650, 740]]]); W('was', [[[1160, 1055]]])

c.omit('tkv', 'ticket valid strobe of rtick/wtick/ord (3 sinks); travels with the three ticket buses')
c.omit('bvn', 'beat valid of rob.beat into wr; travels with beat')
c.omit('cidn,inst:cid', 'constant channel id (parameter chan_id) fan-out to fetch/issue/wr/ret')
c.omit('fb,rb,busy,dqe:bz.de,inst:bz', 'busy status reduction (fetch busy, queue not empty, retire busy) to top busy; not structural')

c.text(40, 1135, 'Notes', { bold: 1, size: 14 })
;['rsplit: R beats by ID bit isDesc: descriptor beats to fetch (rd), data beats to rob (rr).   armux: arpri picks descriptor AR over data AR; ardec returns the grant (dgnt / rgnt).',
  'awmux: awpri picks status AW over data AW; awdec returns the grant (agd / ags).   wmux: wbsel (ret) selects status W while write-back runs; wdec returns accepted beats (wad / was).',
  'hor: OR of the three ticket-queue full flags (tfr, tfw, tft) stops issue (hold).   issue stops at the end of a descriptor until ret returns dne (status B seen).   rv strobes a slot release; release carries the slot.',
  'Omitted (declared in the SVG): ticket valid tkv, beat valid bvn, constant channel id cidn, busy chain.'].forEach((t, i) => c.text(40, 1158 + i * 20, t, { size: 12.5 }))
writeFileSync(new URL('./chan.svg', import.meta.url), c.done())
