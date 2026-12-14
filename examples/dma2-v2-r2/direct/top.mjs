// Direct drawing of DMA2V2 top (Method B), v12 landscape floorplan: CSR | two channels (top / bottom) | shared AXI band | dmx + AXI pins.
// PAGE BUDGET: whole sheet 1340 x 915 units = 277 x 190 mm at 7.0 pt for 12-unit text. Run: node top.mjs -> top.svg
// Colour = data path, identical to the two Chan sheets (read, write, status write-back, descriptor, flow); dashed = control.
import { readFileSync, writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { slimMux, legendUsed } from './symbols.mjs'
const ir = JSON.parse(readFileSync(new URL('../circuit.json', import.meta.url), 'utf8'))
const c = canvas(1340, 915); c.useIR(ir.modules.find(m => m.id === 'DMA2V2')); c.autoLabels = true; c.labelGap = [5, 14]
const PATH = {
  descriptor: 'hd0 hd1 k0 k1', read: 'ar0 ar1 arg0 arg1 m_ar m_r r0 r1', write: 'aw0 aw1 awg0 awg1 w0 w1 wa0 wa1 m_aw m_w awhold awpush gch wsel wemp wlast',
  status: 'b0 b1 m_b dn0 dn1', flow: 'csr_req csr_rsp irq'
}
for (const [p, l] of Object.entries(PATH)) for (const n of l.split(' ')) c.pathMap[n] = p
const L = [8, 4, 'start'], Rr = [-8, 4, 'end'], DN = [0, -8, 'middle'], UP = [0, 17, 'middle']
const w = c.wire
const A = (x, y, a = 'middle', t = null) => [t, 0, 0, a, [x, y]]
const AF = (...a) => { const r = A(...a); r[5] = true; return r }
const FR = 1330, FB = 790
c.raw(`<rect x="10" y="10" width="${FR - 10}" height="${FB - 10}" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>`)
c.text(24, 34, 'DMA2V2: 2-channel scatter/gather DMA with one shared AXI master (top view)', { bold: 1, size: 16 })
c.group(300, 205, 680, 440, 'shared AXI port', 'tr')

for (const [n, y, d] of [['csr_req', 335, 'in'], ['csr_rsp', 365, 'out'], ['irq', 395, 'out']]) c.pin('top', n, 10, y, d)
for (const [n, y, d] of [['m_ar', 265, 'out'], ['m_aw', 335, 'out'], ['m_r', 415, 'in'], ['m_w', 544, 'out'], ['m_b', 630, 'in']]) c.pin('top', n, FR, y, d)

c.inst('csr', 'module', 90, 300, 130, 140, c.rectBody(90, 300, 130, 140), 'csr', 'doorbell|HEAD, status|IRQ', [160, 322])
c.pin('csr', 'req', 90, 335, 'in', 'req', L); c.pin('csr', 'rsp', 90, 365, 'out', 'rsp', L); c.pin('csr', 'irq', 90, 395, 'out', 'irq', L)
for (const [n, y, d] of [['hd0', 315, 'out'], ['k0', 335, 'out'], ['dn0', 355, 'in'], ['hd1', 385, 'out'], ['k1', 405, 'out'], ['dn1', 425, 'in']]) c.pin('csr', n, 220, y, d)
const PX = { ar: 345, argnt: 435, aw: 530, awgnt: 580, w: 658 }, PD = { ar: 'out', argnt: 'in', aw: 'out', awgnt: 'in', w: 'out' }
for (const [id, y0, k] of [['ch0', 80, 0], ['ch1', 650, 1]]) {
  c.inst(id, 'module', 330, y0, 350, 100, c.rectBody(330, y0, 350, 100, '#eef3fb'), id + '  [Chan x2]', 'fetch, split, ROB, retire|chan_id = ' + k, [505, y0 + (k ? 50 : 40)])
  const ly = k ? [38, 61, 84] : [22, 45, 68]
  c.pin(id, 'head', 330, y0 + ly[0], 'in', 'head', L); c.pin(id, 'kick', 330, y0 + ly[1], 'in', 'kick', L); c.pin(id, 'done', 330, y0 + ly[2], 'out', 'done', L)
  const ry = k ? { r: 35, b: 60, wacc: 85 } : { wacc: 15, b: 40, r: 65 }
  c.pin(id, 'wacc', 680, y0 + ry.wacc, 'in', 'wacc', Rr); c.pin(id, 'b', 680, y0 + ry.b, 'in', 'b', Rr); c.pin(id, 'r', 680, y0 + ry.r, 'in', 'r', Rr)
  for (const n of Object.keys(PX)) c.pin(id, n, PX[n], k ? y0 : y0 + 100, PD[n], n, k ? UP : DN)
}
c.inst('ar_arb', 'arbiter', 325, 240, 135, 70, c.arbBody(325, 240, 135, 70), 'ar_arb', 'RR', [392, 275])
c.pin('ar_arb', 'i0', 345, 240, 'in'); c.pin('ar_arb', 'g0', 435, 240, 'out'); c.pin('ar_arb', 'i1', 345, 310, 'in'); c.pin('ar_arb', 'g1', 435, 310, 'out'); c.pin('ar_arb', 'o', 460, 265, 'out')
c.inst('aw_arb', 'arbiter', 515, 320, 100, 110, c.arbBody(515, 320, 100, 110), 'aw_arb', 'RR', [565, 376])
c.pin('aw_arb', 'i0', 530, 320, 'in'); c.pin('aw_arb', 'g0', 580, 320, 'out'); c.pin('aw_arb', 'i1', 530, 430, 'in'); c.pin('aw_arb', 'g1', 580, 430, 'out')
c.pin('aw_arb', 'o', 615, 335, 'out'); c.pin('aw_arb', 'hold', 615, 365, 'in'); c.pin('aw_arb', 'push', 615, 395, 'out'); c.pin('aw_arb', 'gch', 615, 420, 'out')
const WX = 770
c.inst('w_ord', 'fifo', WX, 350, 160, 90, c.rectBody(WX, 350, 160, 90, '#fffbe8', 3) + [1, 2, 3, 4].map(i => `<line x1="${WX + 32 * i}" y1="350" x2="${WX + 32 * i}" y2="362" stroke="#888"/>`).join(''), 'w_ord', 'W order Q|16 x 1 b', [WX + 82, 394])
c.pin('w_ord', 'full', WX, 365, 'out'); c.pin('w_ord', 'push', WX, 395, 'in'); c.pin('w_ord', 'in', WX, 420, 'in')
c.pin('w_ord', 'out', WX + 6, 440, 'out'); c.pin('w_ord', 'empty', WX + 26, 440, 'out'); c.pin('w_ord', 'pop', WX + 140, 440, 'in')
slimMux(c, { id: 'w_mux', kind: 'mux', x: WX, y: 480, h: 120, wide: 'L', wideP: [['i0', 25, 'in'], ['i1', 95, 'in']], narrowP: [['wlast', 28, 'out'], ['a0', 46, 'out'], ['o', 64, 'out'], ['a1', 82, 'out']], edgeP: [['sel', 6, 'top', 'in'], ['emp', 26, 'top', 'in']], title: 'w_mux', titleXY: [WX + 15, 618, 'middle'] })
slimMux(c, { id: 'r_dmx', kind: 'demux', x: 1090, y: 365, h: 100, wide: 'L', wideP: [['o0', 30, 'out'], ['o1', 70, 'out']], narrowP: [['r', 50, 'in']], title: 'r_dmx', titleXY: [1105, 357, 'middle'] })
slimMux(c, { id: 'b_dmx', kind: 'demux', x: 1090, y: 590, h: 80, wide: 'L', wideP: [['o0', 20, 'out'], ['o1', 60, 'out']], narrowP: [['b', 40, 'in']], title: 'b_dmx', titleXY: [1105, 582, 'middle'] })

w('csr_req', 'top.csr_req', ['csr.req'], 64, 'data', null, ['req']); w('csr_rsp', 'csr.rsp', ['top.csr_rsp'], 32, 'data', null, ['rsp']); w('irq', 'csr.irq', ['top.irq'], 1, 'control')
w('hd0', 'csr.hd0', ['ch0.head'], 48, 'address', [[240, 315], [240, 102]], A(285, 96)); w('k0', 'csr.k0', ['ch0.kick'], 1, 'control', [[260, 335], [260, 125]], A(295, 119)); w('dn0', 'ch0.done', ['csr.dn0'], 4, 'control', [[280, 148], [280, 355]], A(305, 142))
w('hd1', 'csr.hd1', ['ch1.head'], 48, 'address', [[280, 385], [280, 688]], AF(222, 379, 'start')); w('k1', 'csr.k1', ['ch1.kick'], 1, 'control', [[260, 405], [260, 711]], A(295, 705)); w('dn1', 'ch1.done', ['csr.dn1'], 4, 'control', [[240, 734], [240, 425]], A(285, 728))
const AS = (x, y) => A(x, y, 'start'), AE = (x, y) => A(x, y, 'end')
w('ar0', 'ch0.ar', ['ar_arb.i0'], 66, 'data', null, AS(353, 225)); w('ar1', 'ch1.ar', ['ar_arb.i1'], 66, 'data', null, AS(353, 560))
w('arg0', 'ar_arb.g0', ['ch0.argnt'], 1, 'control', null, AS(443, 225)); w('arg1', 'ar_arb.g1', ['ch1.argnt'], 1, 'control', null, AS(443, 560))
w('aw0', 'ch0.aw', ['aw_arb.i0'], 66, 'data', null, AE(522, 275)); w('aw1', 'ch1.aw', ['aw_arb.i1'], 66, 'data', null, AE(522, 560))
w('awg0', 'aw_arb.g0', ['ch0.awgnt'], 1, 'control', null, AS(588, 275)); w('awg1', 'aw_arb.g1', ['ch1.awgnt'], 1, 'control', null, AS(588, 560))
w('w0', 'ch0.w', ['w_mux.i0'], 145, 'data', [[658, 505]], AS(666, 270)); w('w1', 'ch1.w', ['w_mux.i1'], 145, 'data', [[658, 575]], AS(666, 620))
w('r0', 'r_dmx.o0', ['ch0.r'], 136, 'data', [[1010, 395], [1010, 145]]); w('r1', 'r_dmx.o1', ['ch1.r'], 136, 'data', [[1010, 435], [1010, 685]])
w('b0', 'b_dmx.o0', ['ch0.b'], 7, 'data', [[1035, 610], [1035, 120]]); w('b1', 'b_dmx.o1', ['ch1.b'], 7, 'data', [[1035, 650], [1035, 710]])
w('m_ar', 'ar_arb.o', ['top.m_ar'], 66, 'data', null, A(800, 259, 'middle', 'm_ar')); w('m_aw', 'aw_arb.o', ['top.m_aw'], 66, 'data', null, A(900, 329, 'middle', 'm_aw')); w('m_w', 'w_mux.o', ['top.m_w'], 145, 'data', null, A(1200, 538, 'middle', 'm_w'))
w('m_r', 'top.m_r', ['r_dmx.r'], 136, 'data'); w('m_b', 'top.m_b', ['b_dmx.b'], 7, 'data')
w('awhold', 'w_ord.full', ['aw_arb.hold'], 1, 'control', null, AF(688, 359, 'start')); w('awpush', 'aw_arb.push', ['w_ord.push'], 1, 'control', null, AF(690, 390, 'start')); w('gch', 'aw_arb.gch', ['w_ord.in'], 1, 'data', null, AF(690, 414, 'start'))
w('wsel', 'w_ord.out', ['w_mux.sel'], 1, 'data', null, AE(WX + 2, 462)); w('wemp', 'w_ord.empty', ['w_mux.emp'], 1, 'control', null, AS(WX + 30, 462)); w('wlast', 'w_mux.wlast', ['w_ord.pop'], 1, 'control', [[WX + 140, 508]])
w('wa0', 'w_mux.a0', ['ch0.wacc'], 1, 'control', [[1060, 526], [1060, 95]]); w('wa1', 'w_mux.a1', ['ch1.wacc'], 1, 'control', [[1060, 562], [1060, 735]])

c.omit('arv0,arv1,awv0,awv1,wv0,wv1,pin:w_mux.v0,pin:w_mux.v1', 'AXI valid handshake of each channel; same direction as the data bus it qualifies, drawn only on the chan flow sheet (arvo/awvo/wvo)')
c.omit('bz0,bz1', 'busy status of each channel to CSR; not a structural path of interest here; omitted in chan as well')
const ly = FB + 22
c.text(24, ly, 'ch0 / ch1: two identical Chan instances (chan_id 0 / 1), internals on the chan sheets. ar_arb, aw_arb: round-robin; the loser keeps its request in the output FF until its grant (arg / awg).', { size: 12 })
c.text(24, ly + 16, 'aw_arb.hold = w_ord full: no AW is granted while the W order queue is full. W has no ID: w_mux passes the W beats of the channel at the head of w_ord; wlast pops the entry, wa0 / wa1 return the accepted beat.', { size: 12 })
c.text(24, ly + 32, 'r_dmx, b_dmx: responses are routed to the channel by ID bit 4. Not drawn (control, in the IR): arv0/1, awv0/1, wv0/1 (valid; on the chan flow sheet), bz0/1 (busy); w_mux pins v0/v1 are declared omissions.', { size: 12 })
legendUsed(c, 24, ly + 32 + 26, 1290)
writeFileSync(new URL('./top.svg', import.meta.url), c.done())
