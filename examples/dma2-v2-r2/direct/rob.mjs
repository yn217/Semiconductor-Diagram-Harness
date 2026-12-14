// Direct drawing of Rob (Method B): reorder buffer internals. node rob.mjs -> rob.svg
// v13: same layout concept as the approved review-4 sheet, re-drawn on the set's page budget (1340 x 915 units = 277 x 190 mm, 7.0 pt),
// colours = the same data-path meaning as top / chan (read data green, slot release / ticket olive, flow control grey),
// title / notes / legend in the style of the chan sheets. Old x positions go through X() (gaps without lanes shortened, boxes keep their width).
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas, FILL } from './lib.mjs'
import { legendUsed } from './symbols.mjs'

const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Rob')
const PW = 1340, PH = 880, FX = 10, FR = 1330, FB = 690
const c = canvas(PW, PH); c.useIR(mod); c.autoLabels = true
const PATH = {
  read: 'r entry rbeat pk beat rdone ready slot we rlast rslot re',
  release: 'rtick head tkv oe pop',
  flow: 'stall sfull se spop bv tfull'
}
for (const [p, l] of Object.entries(PATH)) for (const n of l.split(' ')) c.pathMap[n] = p
// old x -> new x (piecewise linear; slope 1 inside blocks, < 1 only in gaps)
const L = [8, 4, 'start'], Rr = [-8, 4, 'end'], DN = [0, -8, 'middle'], UP = [0, 17, 'middle']
c.arrow = [13, 6.5]   // larger arrowheads (effective >= 2.5 mm on A4 landscape)
c.raw(`<rect x="${FX}" y="10" width="${FR - FX}" height="${FB - 10}" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
c.text(24, 34, 'Rob: reorder buffer (internals of the rob block in Chan)', { bold: 1, size: 16 })
c.group(74, 270, 841, 380, 'In-order release', 'tl')

const P = (inst, n, x, y, d, lab, pos) => c.pin(inst, n, x, y, d, lab, pos)
for (const [n, y, d] of [['r', 130, 'in'], ['rtick', 545, 'in'], ['tkv', 575, 'in'], ['tfull', 640, 'out']]) P('top', n, 10, y, d)
for (const [n, y, d] of [['beat', 150, 'out'], ['rdone', 440, 'out'], ['bv', 340, 'out'], ['stall', 380, 'in']]) P('top', n, 1330, y, d)
const BODY = { rect: (x, w, y, h, a) => c.rectBody(x, y, w, h, a || undefined), ram: (x, w, y, h) => c.ramBody(x, y, w, h), fifo: (x, w, y, h, a) => c.fifoBody(x, y, w, h, a), ctl: (x, w, y, h) => c.ctlBody(x, y, w, h) }
const blk = (id, sym, x, y, w, h, kind, arg, t, sub, tx) => { let body = BODY[kind](x, w, y, h, arg)
  // memory row lines must not run through the text: a plate in the box fill under title and sub-lines (pin labels stay outside it)
  if (kind === 'ram') { const n = sub ? sub.split('|').length : 0, tw = Math.max(...[t, ...(sub ? sub.split('|') : [])].map(s => s.length)) * 6.6 + 12; body += `<rect x="${(tx[0] - tw / 2).toFixed(1)}" y="${tx[1] - 14}" width="${tw.toFixed(1)}" height="${18 + n * 15}" fill="${FILL.memory}" stroke="none"/>` }
  c.inst(id, sym, x, y, w, h, body, t, sub, tx) }
blk('rdec', 'compute', 80, 100, 140, 130, 'rect', '#f1f1f1', 'rdec', 'ID -> slot|RLAST flag', [150, 170])
P('rdec', 'r', 80, 130, 'in', 'r', L); for (const [n, y] of [['entry', 120], ['slot', 150], ['we', 180], ['rlast', 210]]) P('rdec', n, 220, y, 'out', n, Rr)
blk('rob', 'memory', 340, 90, 200, 120, 'ram', 0, 'rob', '8 slots x 16 beats|x 128 b', [440, 150])
for (const [n, y] of [['wr', 120], ['wslot', 150], ['we', 180]]) P('rob', n, 340, y, 'in', n, L)
P('rob', 'rslot', 390, 210, 'in', 'rslot', DN); P('rob', 're', 460, 210, 'in', 're', DN); P('rob', 'beat', 540, 150, 'out', 'beat', Rr)
blk('valid', 'memory', 340, 290, 200, 110, 'ram', 0, 'valid', 'complete bits|8 x 1', [440, 340])
P('valid', 'slot', 340, 320, 'in', 'slot', L); P('valid', 'last', 340, 360, 'in', 'last', L); P('valid', 'clr', 390, 290, 'in', 'clr', UP); P('valid', 'clv', 460, 400, 'in', 'clv', DN); P('valid', 'ready', 540, 330, 'out', 'ready', Rr)
blk('pack', 'compute', 640, 110, 100, 80, 'rect', '#f1f1f1', 'pack', 'data + last', [690, 150])
P('pack', 'beat', 640, 150, 'in'); P('pack', 'o', 740, 150, 'out')
blk('skid', 'fifo', 820, 120, 210, 100, 'fifo', 2, 'skid', '2 x 129 b', [925, 165])
P('skid', 'in', 820, 150, 'in'); P('skid', 'push', 820, 185, 'in'); P('skid', 'out', 1030, 150, 'out'); P('skid', 'full', 850, 220, 'out', 'full', DN); P('skid', 'pop', 960, 220, 'in', 'pop', DN); P('skid', 'empty', 1010, 220, 'out', 'empty', DN)
blk('drain', 'control', 700, 300, 200, 170, 'ctl', 0, 'drain', 'head slot complete|and skid not full', [800, 385])
for (const [n, y] of [['ready', 330], ['head', 365], ['oe', 400]]) P('drain', n, 700, y, 'in', n, L)
P('drain', 'rslot', 735, 300, 'out', 'rslot', UP); P('drain', 're', 780, 300, 'out', 're', UP); P('drain', 'sfull', 850, 300, 'in', 'sfull', UP)
P('drain', 'pop', 800, 470, 'out', 'pop', DN); P('drain', 'done', 900, 440, 'out', 'done', Rr)
blk('order', 'fifo', 80, 520, 170, 90, 'fifo', 8, 'order', 'issue order Q 8 x 16 b', [165, 560])
P('order', 'in', 80, 545, 'in'); P('order', 'push', 80, 575, 'in'); P('order', 'pop', 200, 520, 'in'); P('order', 'out', 250, 545, 'out'); P('order', 'empty', 250, 570, 'out'); P('order', 'full', 250, 595, 'out')
blk('xfer', 'control', 940, 300, 170, 110, 'ctl', 0, 'xfer', 'skid -> data buffer', [1025, 345])
P('xfer', 'se', 1010, 300, 'in', 'se', UP); P('xfer', 'pop', 960, 300, 'out', 'pop', UP); P('xfer', 'dfull', 1110, 380, 'in', 'dfull', Rr); P('xfer', 'bv', 1110, 340, 'out', 'bv', Rr)

const A = (x, y, a = 'middle') => [null, 0, 0, a, [x, y]]
const W = (id, vias, lab) => c.W(id, vias, lab)
W('r'); W('rtick'); W('tkv'); W('tfull', [[[265, 595], [265, 640]]])
W('entry'); W('slot', [null, [[290, 150], [290, 320]]]); W('we'); W('rlast', [[[315, 210], [315, 360]]])
W('ready')
W('head', [[[590, 545], [590, 365]]]); W('oe', [[[610, 570], [610, 400]]])
W('sfull'); W('pop', [[[800, 500], [200, 500]], [[800, 500], [460, 500]]])
W('rslot', [[[735, 250], [390, 250]], [[735, 250], [390, 250]]])
W('re', [[[780, 235], [460, 235]], [[780, 185]]])
W('rbeat'); W('pk'); W('se'); W('spop'); W('beat'); W('bv'); W('rdone'); W('stall')

const NOTES = [
  'Rob (this sheet): internals of the rob block of Chan. R beats are stored by slot; complete bits and an issue-order queue let the drain emit whole bursts in issue order.',
  'rdec: strips the slot from the R ID, flags the last beat (RLAST); beats go into rob at (slot, beat) and RLAST sets the burst-complete bit of that slot.',
  'drain: serves the head of the issue-order queue (order) when its complete bit is set and skid is not full. Per beat: re (read rob, push skid).',
  'At the last beat: pop removes the order entry (order.pop) and, on a separate wire, clears the complete bit (valid.clv); rslot selects the slot (valid.clr, rob.rslot);',
  'done = {valid, err, slot} goes to retire (rdone). xfer moves skid output to the data buffer in WrGen unless it is full (stall); bv = beat valid. Net widths: entry 131, beat 129, head 16, done 5.',
  '1-bit nets, 1 = true: oe = order queue empty (nothing to drain); se = skid empty (nothing to move); sfull = skid full; stall = data buffer full; tfull = order queue full; we / re = beat write / read; spop, pop = pop strobe.'
]
const ly = FB + 22
c.sheetref(24, ly, [NOTES[0]]); NOTES.slice(1).forEach((t, i) => c.text(24, ly + 16 + i * 16, t, { size: 12 }))
legendUsed(c, 24, ly + 16 + 5 * 16 + 26, 1290, { crossNote: true })
writeFileSync(new URL('./rob.svg', import.meta.url), c.done())
