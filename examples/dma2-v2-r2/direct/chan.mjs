// Direct drawing of Chan (Method B). Run: node chan.mjs -> chan.svg
import { writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
const c = canvas(1900, 1050)
const L = [8, 4, 'start'], Rr = [-8, 4, 'end'], T = [0, 16, 'middle'], B = [0, -8, 'middle']
const lane = (net, from, to, width, kind, lx, label) => { const f = c.ports[from], t = c.ports[to]; c.wire(net, from, [to], width, kind, [[lx, f.y], [lx, t.y]], label) }
const w = c.wire

c.raw('<rect x="20" y="20" width="1860" height="1010" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>')
c.text(36, 1020, 'Chan  (one DMA channel; instantiated twice as ch0 / ch1 in DMA2V2)', { bold: 1, size: 15 })
c.group(590, 70, 830, 185, 'descriptor path')
c.group(490, 310, 650, 230, 'read path')
c.group(890, 590, 290, 405, 'write path', true)

for (const [n, y, d] of [['head', 45, 'out'], ['kick', 62, 'out']]) c.pin('top', n, 20, y, 'in')
c.pin('top', 'r', 1880, 130, 'in'); c.pin('top', 'ar', 1880, 310, 'out'); c.pin('top', 'aw', 1880, 650, 'out')
c.pin('top', 'w', 1880, 795, 'out'); c.pin('top', 'b', 1880, 950, 'in'); c.pin('top', 'done', 20, 960, 'out')

// instances
c.inst('fetch', 'module', 1180, 90, 200, 150, c.rectBody(1180, 90, 200, 150), 'fetch', 'descriptor chain|prefetch to queue', [1280, 175])
c.pin('fetch', 'head', 1220, 90, 'in'); c.pin('fetch', 'kick', 1260, 90, 'in'); c.pin('fetch', 'r', 1380, 110, 'in', 'r', Rr); c.pin('fetch', 'ar', 1380, 215, 'out', 'ar', Rr)
c.pin('fetch', 'desc', 1180, 150, 'out', 'desc', L); c.pin('fetch', 'full', 1180, 120, 'in', 'full', L)
c.inst('dq', 'fifo', 900, 100, 140, 100, c.fifoBody(900, 100, 140, 100, 4), 'dq', '4 x 304 b', [970, 150])
c.pin('dq', 'in', 1040, 150, 'in', 'in', Rr); c.pin('dq', 'full', 1040, 120, 'out', 'full', Rr); c.pin('dq', 'out', 900, 150, 'out', 'out', L)
c.inst('fork', 'compute', 600, 100, 200, 100, c.rectBody(600, 100, 200, 100, '#f1f1f1'), 'fork', 'cmd -> issue|meta -> retire', [700, 140])
c.pin('fork', 'desc', 800, 150, 'in', 'desc', Rr); c.pin('fork', 'cmd', 650, 200, 'out', 'cmd', B); c.pin('fork', 'meta', 780, 200, 'out', 'meta', B)
c.inst('issue', 'module', 500, 330, 260, 170, c.rectBody(500, 330, 260, 170), 'issue', 'burst split, slot alloc|8 slots, 16 beats|stops at descriptor end', [620, 395])
c.pin('issue', 'cmd', 650, 330, 'in'); c.pin('issue', 'ar', 760, 345, 'out', 'ar', Rr); c.pin('issue', 'rtick', 760, 400, 'out', 'rtick', Rr); c.pin('issue', 'wtick', 760, 450, 'out', 'wtick', Rr); c.pin('issue', 'ord', 760, 480, 'out', 'ord', Rr)
c.pin('issue', 'dne', 500, 440, 'in', 'dne', L); c.pin('issue', 'release', 500, 470, 'in', 'release', L)
c.inst('rob', 'module', 900, 380, 220, 150, c.rectBody(900, 380, 220, 150), 'rob', 'reorder buffer|in-order drain', [1010, 450])
c.pin('rob', 'r', 1120, 420, 'in', 'r', Rr); c.pin('rob', 'rtick', 900, 420, 'in', 'rtick', L); c.pin('rob', 'beat', 960, 530, 'out'); c.pin('rob', 'rdone', 1080, 530, 'out')
c.inst('wr', 'module', 900, 610, 140, 110, c.rectBody(900, 610, 140, 110), 'wr', 'AW + W gen', [970, 660])
c.pin('wr', 'beat', 960, 610, 'in'); c.pin('wr', 'wtick', 900, 650, 'in', 'wtick', L); c.pin('wr', 'aw', 1040, 640, 'out', 'aw', Rr); c.pin('wr', 'w', 1040, 690, 'out', 'w', Rr)
c.inst('ret', 'module', 900, 790, 260, 200, c.rectBody(900, 790, 260, 200), 'ret', 'scoreboard, slot release|status write-back', [1030, 880])
c.pin('ret', 'rdone', 1080, 790, 'in'); c.pin('ret', 'ord', 900, 830, 'in', 'ord', L); c.pin('ret', 'dmeta', 900, 870, 'in', 'dmeta', L)
c.pin('ret', 'dne', 900, 910, 'out', 'dne', L); c.pin('ret', 'release', 900, 935, 'out', 'release', L); c.pin('ret', 'done', 900, 960, 'out', 'done', L)
c.pin('ret', 'b', 1160, 950, 'in', 'b', Rr); c.pin('ret', 'wbaw', 1160, 830, 'out', 'wbaw', Rr); c.pin('ret', 'wbw', 1160, 880, 'out', 'wbw', Rr); c.pin('ret', 'wbsel', 1160, 920, 'out', 'wbsel', Rr)
// muxes (trapezoids)
c.inst('rsplit', 'demux', 1560, 80, 90, 100, c.muxPoly(1560, 80, 90, 100, 'L'), 'rsplit', 'isDesc', [1612, 138])
c.pin('rsplit', 'r', 1650, 130, 'in'); c.pin('rsplit', 'od', 1560, 110, 'out'); c.pin('rsplit', 'or', 1560, 150, 'out')
c.inst('armux', 'mux', 1560, 260, 90, 100, c.muxPoly(1560, 260, 90, 100, 'R'), 'armux', 'desc wins', [1608, 318])
c.pin('armux', 'i0', 1560, 285, 'in', 'i0', L); c.pin('armux', 'i1', 1560, 335, 'in', 'i1', L); c.pin('armux', 'o', 1650, 310, 'out')
c.inst('awmux', 'mux', 1560, 600, 90, 100, c.muxPoly(1560, 600, 90, 100, 'R'), 'awmux', 'status wins', [1608, 658])
c.pin('awmux', 'i0', 1560, 625, 'in', 'i0', L); c.pin('awmux', 'i1', 1560, 675, 'in', 'i1', L); c.pin('awmux', 'o', 1650, 650, 'out')
const wy = x => +(740 + (x - 1560) * 22 / 90).toFixed(2)
c.inst('wmux', 'mux', 1560, 740, 90, 110, c.muxPoly(1560, 740, 90, 110, 'R'), 'wmux', 'sel = wbsel', [1608, 803])
c.pin('wmux', 'i0', 1560, 765, 'in', 'i0', L); c.pin('wmux', 'i1', 1560, 825, 'in', 'i1', L); c.pin('wmux', 'o', 1650, 795, 'out'); c.pin('wmux', 'sel', 1600, wy(1600), 'in')

// nets
w('head', 'top.head', ['fetch.head'], 48, 'address', [[1220, 45]]); w('kick', 'top.kick', ['fetch.kick'], 1, 'control', [[1260, 62]], ['kick', 300, 22])
w('r', 'top.r', ['rsplit.r'], 136, 'data'); w('rd', 'rsplit.od', ['fetch.r'], 136, 'data')
w('rr', 'rsplit.or', ['rob.r'], 136, 'data', [[1520, 150], [1520, 420]])
w('dar', 'fetch.ar', ['armux.i0'], 66, 'data', [[1450, 215], [1450, 285]]); w('rar', 'issue.ar', ['armux.i1'], 66, 'data', [[1500, 345], [1500, 335]])
w('ar', 'armux.o', ['top.ar'], 66, 'data')
w('desc', 'fetch.desc', ['dq.in'], 304, 'data'); w('dfull', 'dq.full', ['fetch.full'], 1, 'control'); w('dout', 'dq.out', ['fork.desc'], 304, 'data')
w('cmd', 'fork.cmd', ['issue.cmd'], 128, 'data'); w('meta', 'fork.meta', ['ret.dmeta'], 96, 'data', [[780, 290], [470, 290], [470, 870]])
lane('rtick', 'issue.rtick', 'rob.rtick', 16, 'data', 830); lane('wtick', 'issue.wtick', 'wr.wtick', 96, 'data', 850); lane('ord', 'issue.ord', 'ret.ord', 4, 'data', 800)
w('beat', 'rob.beat', ['wr.beat'], 129, 'data'); w('rdone', 'rob.rdone', ['ret.rdone'], 5, 'data')
lane('daw', 'wr.aw', 'awmux.i0', 66, 'data', 1400); lane('dw', 'wr.w', 'wmux.i0', 145, 'data', 1420)
lane('sa', 'ret.wbaw', 'awmux.i1', 66, 'data', 1440); lane('sw', 'ret.wbw', 'wmux.i1', 145, 'data', 1460)
w('aw', 'awmux.o', ['top.aw'], 66, 'data'); w('w', 'wmux.o', ['top.w'], 145, 'data'); w('b', 'top.b', ['ret.b'], 7, 'data')
w('done', 'ret.done', ['top.done'], 4, 'control')
w('dne', 'ret.dne', ['issue.dne'], 1, 'control', [[440, 910], [440, 440]]); w('release', 'ret.release', ['issue.release'], 3, 'control', [[420, 935], [420, 470]])
w('wbsel', 'ret.wbsel', ['wmux.sel'], 1, 'control', [[1520, 920], [1520, 722], [1600, 722]])

// notes
c.text(40, 520, 'Notes', { bold: 1, size: 14 })
;['Not drawn: valid / grant / accept handshakes (arv, awv, wv, argnt,', 'awgnt, wacc, dgnt, rgnt, agd, ags, wad, was), busy (bz), cid.',
  'armux: descriptor fetch AR wins over data AR (arpri).', 'awmux: status write-back AW wins over data AW (awpri).',
  'wmux: wbsel selects status W while write-back is active.', 'rsplit: R beats by ID isDesc bit -> fetch or rob.',
  'issue stops at the end of a descriptor until its status B', 'has returned (dne): status AW/W never interleave with data.',
  'dq full stops descriptor fetch; ticket queue full stops issue', '(hold, not drawn).',
  'meta (96 b) is read by ret at descriptor end; release (3 b)', 'frees one read slot per committed burst.'].forEach((t, i) => c.text(40, 545 + i * 20, t, { size: 12.5 }))
c.raw('<line x1="40" y1="800" x2="90" y2="800" stroke="#1f5fbf" stroke-width="3.2"/>'); c.text(98, 804, 'data bus', { size: 12 })
c.raw('<line x1="40" y1="822" x2="90" y2="822" stroke="#1a8a4a" stroke-width="3.2"/>'); c.text(98, 826, 'address', { size: 12 })
c.raw('<line x1="40" y1="844" x2="90" y2="844" stroke="#777" stroke-width="1.3" stroke-dasharray="5 3"/>'); c.text(98, 848, 'control', { size: 12 })
writeFileSync(new URL('./chan.svg', import.meta.url), c.done())
