// Direct drawing of Rob (Method B): reorder buffer internals. node rob.mjs -> rob.svg
// v13: same layout concept as the approved review-4 sheet, re-drawn on the set's page budget (1340 x 915 units = 277 x 190 mm, 7.0 pt),
// colours = the same data-path meaning as top / chan (read data green, slot release / ticket olive, flow control grey),
// title / notes / legend in the style of the chan sheets. Old x positions go through X() (gaps without lanes shortened, boxes keep their width).
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas, FILL } from './lib.mjs'
import { legendUsed } from './symbols.mjs'

const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Rob')
const PW = 1340, PH = 915, FX = 10, FR = 1330, FB = 730
const c = canvas(PW, PH); c.useIR(mod); c.autoLabels = true
const PATH = {
  read: 'r rtick entry rbeat pk beat rdone ready slot we rlast rslot re',
  release: 'head tkv oe pop',
  flow: 'stall sfull se spop bv tfull'
}
for (const [p, l] of Object.entries(PATH)) for (const n of l.split(' ')) c.pathMap[n] = p
// old x -> new x (piecewise linear; slope 1 inside blocks, < 1 only in gaps)
const BP = [[20, 10], [140, 80], [310, 250], [420, 340], [620, 540], [740, 640], [940, 840], [1080, 980], [1270, 1170], [1480, 1330]]
const X = x => { for (let i = 0; i + 1 < BP.length; i++) { const [a, A] = BP[i], [b, B] = BP[i + 1]; if (x <= b) return Math.round((A + (x - a) * (B - A) / (b - a)) * 10) / 10 } return BP[BP.length - 1][1] + (x - 1480) }
const L = [8, 4, 'start'], Rr = [-8, 4, 'end'], DN = [0, -8, 'middle']
c.raw(`<rect x="${FX}" y="10" width="${FR - FX}" height="${FB - 10}" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
c.text(24, 34, 'Rob: reorder buffer (internals of the rob block in Chan)', { bold: 1, size: 16 })
{ const gx = X(130), gw = X(950) - X(130); c.group(gx, 270, gw, 380, 'In-order release', 'tl') }

const P = (inst, n, x, y, d, lab, pos) => c.pin(inst, n, X(x), y, d, lab, pos)
for (const [n, y, d] of [['r', 130, 'in'], ['rtick', 545, 'in'], ['tkv', 575, 'in'], ['tfull', 640, 'out']]) P('top', n, 20, y, d)
for (const [n, y, d] of [['beat', 150, 'out'], ['rdone', 420, 'out'], ['bv', 560, 'out'], ['stall', 640, 'in']]) P('top', n, 1480, y, d)
const BODY = { rect: (x, w, y, h, a) => c.rectBody(x, y, w, h, a || undefined), ram: (x, w, y, h) => c.ramBody(x, y, w, h), fifo: (x, w, y, h, a) => c.fifoBody(x, y, w, h, a), ctl: (x, w, y, h) => c.ctlBody(x, y, w, h) }
const blk = (id, sym, x, y, w, h, kind, arg, t, sub, tx) => { const x0 = X(x), w0 = X(x + w) - X(x); let body = BODY[kind](x0, w0, y, h, arg)
  // memory row lines must not run through the text: a plate in the box fill under title and sub-lines (pin labels stay outside it)
  if (kind === 'ram') { const n = sub ? sub.split('|').length : 0, tw = Math.max(...[t, ...(sub ? sub.split('|') : [])].map(s => s.length)) * 6.6 + 12, cx = X(tx[0]); body += `<rect x="${(cx - tw / 2).toFixed(1)}" y="${tx[1] - 14}" width="${tw.toFixed(1)}" height="${18 + n * 15}" fill="${FILL.memory}" stroke="none"/>` }
  c.inst(id, sym, x0, y, w0, h, body, t, sub, [X(tx[0]), tx[1]]) }
blk('rdec', 'compute', 140, 100, 140, 130, 'rect', '#f1f1f1', 'rdec', 'ID -> slot|RLAST flag', [210, 170])
P('rdec', 'r', 140, 130, 'in', 'r', L); for (const [n, y] of [['entry', 120], ['slot', 150], ['we', 180], ['rlast', 210]]) P('rdec', n, 280, y, 'out', n, Rr)
blk('rob', 'memory', 420, 90, 200, 120, 'ram', 0, 'rob', '8 slots x 16 beats|x 128 b', [520, 150])
for (const [n, y] of [['wr', 120], ['wslot', 150], ['we', 180]]) P('rob', n, 420, y, 'in', n, L)
P('rob', 'rslot', 470, 210, 'in', 'rslot', DN); P('rob', 're', 540, 210, 'in', 're', DN); P('rob', 'beat', 620, 150, 'out', 'beat', Rr)
blk('valid', 'memory', 420, 290, 200, 110, 'ram', 0, 'valid', 'complete bits|8 x 1', [520, 340])
P('valid', 'slot', 420, 320, 'in', 'slot', L); P('valid', 'last', 420, 360, 'in', 'last', L); P('valid', 'clr', 470, 400, 'in', 'clr', DN); P('valid', 'clv', 540, 400, 'in', 'clv', DN); P('valid', 'ready', 620, 330, 'out', 'ready', Rr)
blk('pack', 'compute', 780, 110, 110, 80, 'rect', '#f1f1f1', 'pack', 'data + last', [835, 150])
P('pack', 'beat', 780, 150, 'in'); P('pack', 'o', 890, 150, 'out')
blk('skid', 'fifo', 1080, 120, 170, 100, 'fifo', 2, 'skid', '2 x 129 b', [1165, 165])
P('skid', 'in', 1080, 150, 'in'); P('skid', 'push', 1080, 185, 'in'); P('skid', 'pop', 1130, 220, 'in'); P('skid', 'out', 1250, 150, 'out'); P('skid', 'full', 1250, 185, 'out'); P('skid', 'empty', 1250, 205, 'out')
blk('drain', 'control', 740, 300, 200, 170, 'ctl', 0, 'drain', 'head slot complete|and skid not full', [840, 385])
for (const [n, y] of [['ready', 330], ['head', 365], ['oe', 400], ['sfull', 435]]) P('drain', n, 740, y, 'in', n, L)
for (const [n, y] of [['rslot', 330], ['re', 360], ['pop', 390], ['done', 420]]) P('drain', n, 940, y, 'out', n, Rr)
blk('order', 'fifo', 140, 520, 170, 90, 'fifo', 8, 'order', 'issue order Q 8 x 16 b', [225, 560])
P('order', 'in', 140, 545, 'in'); P('order', 'push', 140, 575, 'in'); P('order', 'pop', 250, 610, 'in'); P('order', 'out', 310, 545, 'out'); P('order', 'empty', 310, 570, 'out'); P('order', 'full', 310, 595, 'out')
blk('xfer', 'control', 1100, 480, 170, 120, 'ctl', 0, 'xfer', 'skid -> data buffer', [1185, 530])
P('xfer', 'se', 1100, 510, 'in', 'se', L); P('xfer', 'dfull', 1150, 600, 'in'); P('xfer', 'pop', 1270, 510, 'out'); P('xfer', 'bv', 1270, 560, 'out')

const mapPts = v => (v === null || v === 'skip') ? v : v.map(([x, y]) => [X(x), y])
const W = (id, vias, lab) => c.W(id, vias && vias.map(mapPts), lab && lab.map((e, i) => i === 4 && e ? [X(e[0]), e[1]] : e))
const A = (x, y, a = 'middle') => [null, 0, 0, a, [x, y]]
W('r'); W('rtick'); W('tkv'); W('tfull', [[[330, 595], [330, 640]]])
W('entry'); W('slot', [null, [[350, 150], [350, 320]]], A(343, 235, 'end')); W('we', [], A(305, 172)); W('rlast', [[[380, 210], [380, 360]]], A(387, 285, 'start'))
W('ready')
W('head', [[[680, 545], [680, 365]]]); W('oe', [[[705, 570], [705, 400]]]); W('sfull', [[[1300, 185], [1300, 660], [725, 660], [725, 435]]], A(1100, 652))
W('pop', [[[1010, 390], [1010, 680], [250, 680]], [[975, 390], [975, 705], [540, 705]]])
W('rslot', [[[960, 330], [960, 250], [470, 250]], [[960, 330], [960, 480], [470, 480]]])
W('re', [[[990, 360], [990, 230], [540, 230]], [[990, 360], [990, 185]]])
W('rbeat'); W('pk'); W('se', [[[1280, 205], [1280, 470], [1060, 470], [1060, 510]]], A(1273, 337, 'end'))
W('spop', [[[1340, 510], [1340, 270], [1130, 270]]]); W('beat'); W('bv'); W('rdone')
W('stall', [[[1150, 640]]], A(1400, 632))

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
