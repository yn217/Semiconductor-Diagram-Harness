// Direct drawing of Rob (Method B): reorder buffer internals. node rob.mjs -> rob.svg
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { legend } from './symbols.mjs'
const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const mod = ir.modules.find(m => m.id === 'Rob')
const c = canvas(1500, 1010); c.useIR(mod)
const L = [8, 4, 'start'], Rr = [-8, 4, 'end'], DN = [0, -8, 'middle']
c.raw('<rect x="20" y="20" width="1460" height="730" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>')
c.title('Rob: reorder buffer (internals of the rob block in Chan)', 'R beats are stored by slot; complete bits and an issue-order queue let the drain emit whole bursts in issue order.')
c.group(130, 270, 830, 380, 'In-order release', 'tl')

for (const [n, y, d] of [['r', 130, 'in'], ['rtick', 545, 'in'], ['tkv', 575, 'in'], ['tfull', 640, 'out']]) c.pin('top', n, 20, y, d)
for (const [n, y, d] of [['beat', 150, 'out'], ['rdone', 420, 'out'], ['bv', 560, 'out'], ['stall', 640, 'in']]) c.pin('top', n, 1480, y, d)

const box = (id, sym, x, y, w, h, body, t, sub, tx) => c.inst(id, sym, x, y, w, h, body, t, sub, tx)
box('rdec', 'compute', 140, 100, 140, 130, c.rectBody(140, 100, 140, 130, '#f1f1f1'), 'rdec', 'ID -> slot|RLAST flag', [210, 170])
c.pin('rdec', 'r', 140, 130, 'in', 'r', L); for (const [n, y] of [['entry', 120], ['slot', 150], ['we', 180], ['rlast', 210]]) c.pin('rdec', n, 280, y, 'out', n, Rr)
box('rob', 'memory', 420, 90, 200, 120, c.ramBody(420, 90, 200, 120), 'rob', '8 slots x 16 beats|x 128 b', [520, 150])
for (const [n, y] of [['wr', 120], ['wslot', 150], ['we', 180]]) c.pin('rob', n, 420, y, 'in', n, L)
c.pin('rob', 'rslot', 470, 210, 'in', 'rslot', DN); c.pin('rob', 're', 540, 210, 'in', 're', DN); c.pin('rob', 'beat', 620, 150, 'out', 'beat', Rr)
box('valid', 'memory', 420, 290, 200, 110, c.ramBody(420, 290, 200, 110), 'valid', 'complete bits|8 x 1', [520, 340])
c.pin('valid', 'slot', 420, 320, 'in', 'slot', L); c.pin('valid', 'last', 420, 360, 'in', 'last', L); c.pin('valid', 'clr', 470, 400, 'in', 'clr', DN); c.pin('valid', 'clv', 540, 400, 'in', 'clv', DN); c.pin('valid', 'ready', 620, 330, 'out', 'ready', Rr)
box('pack', 'compute', 780, 110, 110, 80, c.rectBody(780, 110, 110, 80, '#f1f1f1'), 'pack', 'data + last', [835, 150])
c.pin('pack', 'beat', 780, 150, 'in'); c.pin('pack', 'o', 890, 150, 'out')
box('skid', 'fifo', 1080, 120, 170, 100, c.fifoBody(1080, 120, 170, 100, 2), 'skid', '2 x 129 b', [1165, 165])
c.pin('skid', 'in', 1080, 150, 'in'); c.pin('skid', 'push', 1080, 185, 'in'); c.pin('skid', 'pop', 1130, 220, 'in'); c.pin('skid', 'out', 1250, 150, 'out'); c.pin('skid', 'full', 1250, 185, 'out'); c.pin('skid', 'empty', 1250, 205, 'out')
box('drain', 'control', 740, 300, 200, 170, c.ctlBody(740, 300, 200, 170), 'drain', 'head slot complete|and skid not full', [840, 385])
for (const [n, y] of [['head', 340], ['ready', 375], ['oe', 410], ['sfull', 445]]) c.pin('drain', n, 740, y, 'in', n, L)
for (const [n, y] of [['rslot', 330], ['re', 360], ['pop', 390], ['done', 420]]) c.pin('drain', n, 940, y, 'out', n, Rr)
box('order', 'fifo', 140, 520, 170, 90, c.fifoBody(140, 520, 170, 90, 8), 'order', 'issue order Q 8 x 16 b', [225, 560])
c.pin('order', 'in', 140, 545, 'in'); c.pin('order', 'push', 140, 575, 'in'); c.pin('order', 'pop', 250, 610, 'in'); c.pin('order', 'out', 310, 545, 'out'); c.pin('order', 'empty', 310, 570, 'out'); c.pin('order', 'full', 310, 595, 'out')
box('xfer', 'control', 1100, 480, 170, 120, c.ctlBody(1100, 480, 170, 120), 'xfer', 'skid -> data buffer', [1185, 530])
c.pin('xfer', 'se', 1100, 510, 'in', 'se', L); c.pin('xfer', 'dfull', 1150, 600, 'in'); c.pin('xfer', 'pop', 1270, 510, 'out'); c.pin('xfer', 'bv', 1270, 560, 'out')

const W = c.W
const A = (x, y, a = 'middle') => [null, 0, 0, a, [x, y]]
W('r'); W('rtick'); W('tkv'); W('tfull', [[[330, 595], [330, 640]]])
W('entry'); W('slot', [null, [[350, 150], [350, 320]]], A(343, 235, 'end')); W('we', [], A(305, 172)); W('rlast', [[[380, 210], [380, 360]]], A(387, 285, 'start'))
W('ready', [[[650, 330], [650, 375]]], A(655, 322, 'start'))
W('head', [[[680, 545], [680, 340]]]); W('oe', [[[705, 570], [705, 410]]]); W('sfull', [[[1300, 185], [1300, 660], [725, 660], [725, 445]]], A(1100, 652))
W('pop', [[[1010, 390], [1010, 680], [250, 680]], [[975, 390], [975, 705], [540, 705]]])
c.raw('<circle class="junction" cx="975" cy="390" r="3.5" fill="#777"/>')
W('rslot', [[[960, 330], [960, 250], [470, 250]], [[960, 330], [960, 480], [470, 480]]])
W('re', [[[990, 360], [990, 230], [540, 230]], [[990, 360], [990, 185]]])
W('rbeat'); W('pk'); W('se', [[[1280, 205], [1280, 470], [1060, 470], [1060, 510]]], A(1273, 337, 'end'))
W('spop', [[[1340, 510], [1340, 270], [1130, 270]]]); W('beat'); W('bv'); W('rdone')
W('stall', [[[1150, 640]]], A(1400, 632))
const lh = legend(c, 36, 785)
c.text(36, 785 + lh + 34, 'Notes', { bold: 1, size: 14 })
;['rdec: strips the slot from the R ID, flags the last beat (RLAST); beats go into rob at (slot, beat) and RLAST sets the burst-complete bit of that slot.',
  'drain: serves the head of the issue-order queue (order) when its complete bit is set and skid is not full. Per beat: re (read rob, push skid).',
  'At the last beat: pop removes the order entry (order.pop) and, on a separate wire, clears the complete bit (valid.clv); rslot selects the slot (valid.clr, rob.rslot); done = {valid, err, slot} goes to retire (rdone).',
  'xfer moves skid output to the data buffer in WrGen unless it is full (stall); bv = beat valid. Net widths: entry 131, beat 129, head 16, done 5.'].forEach((t, i) => c.text(36, 785 + lh + 60 + i * 20, t, { size: 12.5 }))
writeFileSync(new URL('./rob.svg', import.meta.url), c.done())


