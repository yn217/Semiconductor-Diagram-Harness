// Direct drawing of DMA2V2 top (Method B), concept "mirrored channels around a shared AXI band".
// Run: node top.mjs -> top.svg.   ch0 above, ch1 below (mirrored), shared AXI blocks staggered in between.
// Title, legend, symbols: shared modules (lib.mjs, symbols.mjs).
import { writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { slimMux, legend } from './symbols.mjs'
const c = canvas(1330, 1340); c.autoLabels = true
const L = [8, 4, 'start'], Rr = [-8, 4, 'end'], DN = [0, -8, 'middle'], UP = [0, 17, 'middle']
const w = c.wire
const A = (x, y, a = 'middle', t = null) => [t, 0, 0, a, [x, y]]   // absolute label position (kept even with auto labels)
const AF = (...a) => { const r = A(...a); r[5] = true; return r }

c.raw('<rect x="20" y="20" width="1280" height="960" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>')
c.title('DMA2V2: 2-channel scatter/gather DMA with one shared AXI master', 'Top view: CSR, two Chan instances (internals on the chan sheets) and the shared AXI port blocks.')
c.group(322, 262, 816, 545, 'shared AXI port', 'tr')

// boundary pins (labels come from wire labels)
for (const [n, y, d] of [['csr_req', 440, 'in'], ['csr_rsp', 490, 'out'], ['irq', 540, 'out']]) c.pin('top', n, 20, y, d)
for (const [n, y, d] of [['m_ar', 335, 'out'], ['m_aw', 415, 'out'], ['m_r', 500, 'in'], ['m_w', 634, 'out'], ['m_b', 730, 'in']]) c.pin('top', n, 1300, y, d)

// CSR
c.inst('csr', 'module', 100, 400, 110, 200, c.rectBody(100, 400, 110, 200), 'csr', 'doorbell, HEAD|status, IRQ', [155, 500])
c.pin('csr', 'req', 100, 440, 'in', 'req', L); c.pin('csr', 'rsp', 100, 490, 'out', 'rsp', L); c.pin('csr', 'irq', 100, 540, 'out', 'irq', L)
for (const [n, y, d] of [['hd0', 420, 'out'], ['k0', 440, 'out'], ['dn0', 460, 'in'], ['hd1', 540, 'out'], ['k1', 560, 'out'], ['dn1', 580, 'in']]) c.pin('csr', n, 210, y, d)

// channels (array of two identical Chan, mirrored about the AXI band)
const PX = { ar: 400, argnt: 445, aw: 520, awgnt: 565, w: [640, 672], wacc: 935, b: 960, r: 1010 }
const PD = { ar: 'out', argnt: 'in', aw: 'out', awgnt: 'in', w: 'out', wacc: 'in', b: 'in', r: 'in' }
for (const [id, y0, k] of [['ch0', 130, 0], ['ch1', 820, 1]]) {
  c.inst(id, 'module', 360, y0, 700, 124, c.rectBody(360, y0, 700, 124, '#eef3fb'), id + '  [Chan x2]', 'fetch, split, ROB, retire|chan_id = ' + k + '   8 read slots', [700, y0 + 50])
  c.pin(id, 'head', 360, y0 + 25, 'in', 'head', L); c.pin(id, 'kick', 360, y0 + 59, 'in', 'kick', L); c.pin(id, 'done', 360, y0 + 93, 'out', 'done', L)
  const yy = k ? y0 : y0 + 124
  for (const n of Object.keys(PX)) c.pin(id, n, Array.isArray(PX[n]) ? PX[n][k] : PX[n], yy, PD[n], n, k ? UP : DN)
}
// shared blocks
c.inst('ar_arb', 'arbiter', 380, 300, 100, 70, c.arbBody(380, 300, 100, 70), 'ar_arb', 'RR', [425, 340])
c.pin('ar_arb', 'i0', 400, 300, 'in'); c.pin('ar_arb', 'g0', 445, 300, 'out'); c.pin('ar_arb', 'i1', 400, 370, 'in'); c.pin('ar_arb', 'g1', 445, 370, 'out'); c.pin('ar_arb', 'o', 480, 335, 'out')
c.inst('aw_arb', 'arbiter', 500, 400, 100, 110, c.arbBody(500, 400, 100, 110), 'aw_arb', 'RR', [550, 458])
c.pin('aw_arb', 'i0', 520, 400, 'in'); c.pin('aw_arb', 'g0', 565, 400, 'out'); c.pin('aw_arb', 'i1', 520, 510, 'in'); c.pin('aw_arb', 'g1', 565, 510, 'out')
c.pin('aw_arb', 'o', 600, 415, 'out'); c.pin('aw_arb', 'hold', 600, 440, 'in'); c.pin('aw_arb', 'push', 600, 470, 'out'); c.pin('aw_arb', 'gch', 600, 500, 'out')
c.inst('w_ord', 'fifo', 740, 430, 170, 90, c.fifoBody(740, 430, 170, 90, 8), 'w_ord', 'W order Q|16 x 1 b', [825, 470])
c.pin('w_ord', 'full', 740, 440, 'out'); c.pin('w_ord', 'push', 740, 470, 'in'); c.pin('w_ord', 'in', 740, 500, 'in')
c.pin('w_ord', 'out', 756, 520, 'out'); c.pin('w_ord', 'empty', 776, 520, 'out'); c.pin('w_ord', 'pop', 880, 520, 'in')
slimMux(c, { id: 'w_mux', kind: 'mux', x: 750, y: 570, h: 120, wide: 'L', wideP: [['i0', 25, 'in'], ['i1', 95, 'in']], narrowP: [['wlast', 28, 'out'], ['a0', 46, 'out'], ['o', 64, 'out'], ['a1', 82, 'out']], edgeP: [['sel', 6, 'top', 'in'], ['emp', 26, 'top', 'in']], title: 'w_mux', titleBelow: 1 })
slimMux(c, { id: 'r_dmx', kind: 'demux', x: 1040, y: 450, h: 100, wide: 'L', wideP: [['o0', 30, 'out'], ['o1', 70, 'out']], narrowP: [['r', 50, 'in']], title: 'r_dmx' })
slimMux(c, { id: 'b_dmx', kind: 'demux', x: 1040, y: 690, h: 80, wide: 'L', wideP: [['o0', 25, 'out'], ['o1', 55, 'out']], narrowP: [['b', 40, 'in']], title: 'b_dmx', titleBelow: 1 })

// nets: boundary (csr lanes at x 240 / 268 / 296; labels sit beside the channel ends, not on the lanes)
w('csr_req', 'top.csr_req', ['csr.req'], 64, 'data', null, ['req']); w('csr_rsp', 'csr.rsp', ['top.csr_rsp'], 32, 'data', null, ['rsp']); w('irq', 'csr.irq', ['top.irq'], 1, 'control')
w('hd0', 'csr.hd0', ['ch0.head'], 48, 'address', [[240, 420], [240, 155]], A(300, 147))
w('k0', 'csr.k0', ['ch0.kick'], 1, 'control', [[268, 440], [268, 189]], AF(314, 181))
w('dn0', 'ch0.done', ['csr.dn0'], 4, 'control', [[296, 223], [296, 460]])
w('hd1', 'csr.hd1', ['ch1.head'], 48, 'address', [[240, 540], [240, 845]], A(247, 556, 'start'))
w('k1', 'csr.k1', ['ch1.kick'], 1, 'control', [[268, 560], [268, 879]], AF(314, 871, 'start'))
w('dn1', 'ch1.done', ['csr.dn1'], 4, 'control', [[296, 913], [296, 580]])
// channel <-> shared blocks: straight verticals
const LF = (t) => [t, -14, 0, 'end']
w('ar0', 'ch0.ar', ['ar_arb.i0'], 66, 'data', null, LF('ar0')); w('ar1', 'ch1.ar', ['ar_arb.i1'], 66, 'data', null, LF('ar1'))
w('arg0', 'ar_arb.g0', ['ch0.argnt'], 1, 'control', null, AF(450, 278, 'start')); w('arg1', 'ar_arb.g1', ['ch1.argnt'], 1, 'control', null, AF(450, 600, 'start'))
w('aw0', 'ch0.aw', ['aw_arb.i0'], 66, 'data', null, AF(515, 387, 'end')); w('aw1', 'ch1.aw', ['aw_arb.i1'], 66, 'data', null, AF(515, 700, 'end'))
w('awg0', 'aw_arb.g0', ['ch0.awgnt'], 1, 'control', null, AF(570, 300, 'start')); w('awg1', 'aw_arb.g1', ['ch1.awgnt'], 1, 'control', null, AF(570, 650, 'start'))
// W: two separate verticals (x 625 into i0 from above, x 655 into i1 from below)
w('w0', 'ch0.w', ['w_mux.i0'], 145, 'data', [[640, 595]], A(647, 290, 'start', 'w0')); w('w1', 'ch1.w', ['w_mux.i1'], 145, 'data', [[672, 665]], A(679, 760, 'start', 'w1'))
w('r0', 'r_dmx.o0', ['ch0.r'], 136, 'data', [[1010, 480]]); w('r1', 'r_dmx.o1', ['ch1.r'], 136, 'data', [[1010, 520]])
w('b0', 'b_dmx.o0', ['ch0.b'], 7, 'data', [[960, 715]]); w('b1', 'b_dmx.o1', ['ch1.b'], 7, 'data', [[960, 745]], A(985, 737, 'middle', 'b1'))
// external
w('m_ar', 'ar_arb.o', ['top.m_ar'], 66, 'data', null, A(700, 327, 'middle', 'm_ar')); w('m_aw', 'aw_arb.o', ['top.m_aw'], 66, 'data', null, A(780, 407, 'middle', 'm_aw')); w('m_w', 'w_mux.o', ['top.m_w'], 145, 'data', null, A(905, 614, 'middle', 'm_w'))
w('m_r', 'top.m_r', ['r_dmx.r'], 136, 'data'); w('m_b', 'top.m_b', ['b_dmx.b'], 7, 'data')
// W order loop (control dependency)
const RE = (t, y) => A(738, y, 'end', t)
w('awhold', 'w_ord.full', ['aw_arb.hold'], 1, 'control', null, AF(692, 435, 'middle', 'hold')); w('awpush', 'aw_arb.push', ['w_ord.push'], 1, 'control', null, AF(692, 465, 'middle', 'push')); w('gch', 'aw_arb.gch', ['w_ord.in'], 1, 'data', null, AF(692, 495, 'middle', 'gch'))
w('wsel', 'w_ord.out', ['w_mux.sel'], 1, 'data', null, ['wsel', -14, 0, 'end']); w('wemp', 'w_ord.empty', ['w_mux.emp'], 1, 'control', null, ['emp']); w('wlast', 'w_mux.wlast', ['w_ord.pop'], 1, 'control', [[880, 598]])
// W accept return (w_mux decides which channel's W beat was accepted)
w('wa0', 'w_mux.a0', ['ch0.wacc'], 1, 'control', [[935, 616]], A(928, 380, 'end')); w('wa1', 'w_mux.a1', ['ch1.wacc'], 1, 'control', [[935, 652]], A(928, 780, 'end'))
c.raw('<rect class="annot" x="656" y="412" width="272" height="340" rx="8" fill="none" stroke="#c44" stroke-dasharray="3 3"/>')
c.text(684, 722, 'control: W of a channel passes', { size: 12, fill: '#c44' }); c.text(684, 738, 'only at the head of W order Q', { size: 12, fill: '#c44' })

c.omit('arv0,arv1,awv0,awv1,wv0,wv1,pin:w_mux.v0,pin:w_mux.v1', 'AXI valid handshake of each channel; same direction as the data bus it qualifies, drawn only on the chan flow sheet (arvo/awvo/wvo)')
c.omit('bz0,bz1', 'busy status of each channel to CSR; not a structural path of interest here; omitted in chan as well')
const lh = legend(c, 36, 1010)
;['Notes (detail not in boxes)',
  'ch0 / ch1: two identical Chan instances (chan_id 0 / 1), drawn mirrored around the shared AXI band; internals on the two chan sheets.',
  'ar_arb, aw_arb: round-robin. The channel that loses keeps its AR/AW in its output FF until its grant (arg/awg).',
  'aw_arb.hold = w_ord full: no AW is granted while the W order queue is full. w_ord records the channel of every granted AW.',
  'W has no ID: w_mux passes the W beats of the channel at the head of w_ord only; the last W beat (wlast) pops the entry. wa0/wa1 return the accepted W beat to that channel.',
  'w0 and w1 are two separate lines: w0 comes from ch0 above and enters w_mux at x 640; w1 comes from ch1 below and enters at x 672.',
  'r_dmx, b_dmx: responses are routed to the channel by ID bit 4. Widths: AR/AW 66, R 136, W 145, B 7.',
  'Not drawn (control, in the IR): arv0/1, awv0/1, wv0/1 (valid), bz0/1 (busy); see the declared omissions in the SVG.'].forEach((t, i) => c.text(36, 1010 + lh + 34 + i * 20, t, { size: 12.5, bold: i === 0 }))
writeFileSync(new URL('./top.svg', import.meta.url), c.done())



