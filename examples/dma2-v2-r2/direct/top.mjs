// Direct drawing of DMA2V2 top (Method B), concept "mirrored channels around a shared AXI band".
// Run: node top.mjs -> top.svg.   ch0 above, ch1 below (mirrored), shared AXI blocks staggered in between.
import { writeFileSync } from 'node:fs'
import { canvas } from './lib.mjs'
import { slimMux } from './symbols.mjs'
const c = canvas(1330, 1260)
const L = [8, 4, 'start'], Rr = [-8, 4, 'end'], DN = [0, -8, 'middle'], UP = [0, 17, 'middle']
const w = c.wire

c.raw('<rect x="20" y="20" width="1280" height="960" rx="12" fill="#fff" stroke="#333" stroke-width="2.2"/>')
c.text(36, 44, 'DMA2V2: 2-channel scatter/gather DMA with one shared AXI master', { bold: 1, size: 16 })
c.group(368, 262, 770, 545, 'shared AXI port', true)

// boundary pins (labels come from wire labels)
for (const [n, y, d] of [['csr_req', 440, 'in'], ['csr_rsp', 490, 'out'], ['irq', 540, 'out']]) c.pin('top', n, 20, y, d)
for (const [n, y, d] of [['m_ar', 335, 'out'], ['m_aw', 415, 'out'], ['m_r', 500, 'in'], ['m_w', 630, 'out'], ['m_b', 730, 'in']]) c.pin('top', n, 1300, y, d)

// CSR
c.inst('csr', 'module', 140, 400, 130, 200, c.rectBody(140, 400, 130, 200), 'csr', 'doorbell, HEAD|status, IRQ', [205, 500])
c.pin('csr', 'req', 140, 440, 'in', 'req', L); c.pin('csr', 'rsp', 140, 490, 'out', 'rsp', L); c.pin('csr', 'irq', 140, 540, 'out', 'irq', L)
for (const [n, y, d] of [['hd0', 420, 'out'], ['k0', 440, 'out'], ['dn0', 460, 'in'], ['hd1', 540, 'out'], ['k1', 560, 'out'], ['dn1', 580, 'in']]) c.pin('csr', n, 270, y, d, n, Rr)

// channels (array of two identical Chan, mirrored about the AXI band)
const PX = { ar: 400, argnt: 445, aw: 520, awgnt: 565, w: 640, b: 910, r: 1010 }
const PD = { ar: 'out', argnt: 'in', aw: 'out', awgnt: 'in', w: 'out', b: 'in', r: 'in' }
for (const [id, y0, k] of [['ch0', 130, 0], ['ch1', 820, 1]]) {
  c.inst(id, 'module', 360, y0, 700, 110, c.rectBody(360, y0, 700, 110, '#eef3fb'), id + '  [Chan x2]', 'fetch, split, ROB, retire|chan_id = ' + k + '   8 read slots', [700, y0 + 50])
  c.pin(id, 'head', 360, y0 + 25, 'in', 'head', L); c.pin(id, 'kick', 360, y0 + 50, 'in', 'kick', L); c.pin(id, 'done', 360, y0 + 90, 'out', 'done', L)
  const yy = k ? y0 : y0 + 110
  for (const n of Object.keys(PX)) c.pin(id, n, PX[n], yy, PD[n], n, k ? UP : DN)
}
// shared blocks
c.inst('ar_arb', 'arbiter', 380, 300, 100, 70, c.arbBody(380, 300, 100, 70), 'ar_arb', 'RR', [425, 340])
c.pin('ar_arb', 'i0', 400, 300, 'in'); c.pin('ar_arb', 'g0', 445, 300, 'out'); c.pin('ar_arb', 'i1', 400, 370, 'in'); c.pin('ar_arb', 'g1', 445, 370, 'out'); c.pin('ar_arb', 'o', 480, 335, 'out')
c.inst('aw_arb', 'arbiter', 500, 400, 100, 110, c.arbBody(500, 400, 100, 110), 'aw_arb', 'RR', [550, 458])
c.pin('aw_arb', 'i0', 520, 400, 'in'); c.pin('aw_arb', 'g0', 565, 400, 'out'); c.pin('aw_arb', 'i1', 520, 510, 'in'); c.pin('aw_arb', 'g1', 565, 510, 'out')
c.pin('aw_arb', 'o', 600, 415, 'out'); c.pin('aw_arb', 'hold', 600, 445, 'in'); c.pin('aw_arb', 'push', 600, 470, 'out'); c.pin('aw_arb', 'gch', 600, 495, 'out')
c.inst('w_ord', 'fifo', 660, 430, 150, 80, c.fifoBody(660, 430, 170, 80, 8), 'w_ord', 'W order Q|16 x 1 b', [745, 465])
c.pin('w_ord', 'full', 660, 445, 'out'); c.pin('w_ord', 'push', 660, 470, 'in'); c.pin('w_ord', 'in', 660, 495, 'in')
c.pin('w_ord', 'out', 676, 510, 'out'); c.pin('w_ord', 'empty', 692, 510, 'out'); c.pin('w_ord', 'pop', 800, 510, 'in')
slimMux(c, { id: 'w_mux', kind: 'mux', x: 670, y: 570, h: 120, wide: 'L', wideP: [['i0', 25, 'in'], ['i1', 95, 'in']], narrowP: [['o', 60, 'out'], ['wlast', 90, 'out']], edgeP: [['sel', 6, 'top', 'in'], ['emp', 22, 'top', 'in']], title: 'w_mux', titleBelow: 1 })
slimMux(c, { id: 'r_dmx', kind: 'demux', x: 1040, y: 450, h: 100, wide: 'L', wideP: [['o0', 30, 'out'], ['o1', 70, 'out']], narrowP: [['r', 50, 'in']], title: 'r_dmx' })
slimMux(c, { id: 'b_dmx', kind: 'demux', x: 1040, y: 690, h: 80, wide: 'L', wideP: [['o0', 25, 'out'], ['o1', 55, 'out']], narrowP: [['b', 40, 'in']], title: 'b_dmx', titleBelow: 1 })

// nets: boundary
w('csr_req', 'top.csr_req', ['csr.req'], 64, 'data'); w('csr_rsp', 'csr.rsp', ['top.csr_rsp'], 32, 'data'); w('irq', 'csr.irq', ['top.irq'], 1, 'control')
for (const k of [0, 1]) {
  const y0 = k ? 820 : 130
  w('hd' + k, 'csr.hd' + k, [`ch${k}.head`], 48, 'address', [[295, k ? 540 : 420], [295, y0 + 25]])
  w('k' + k, 'csr.k' + k, [`ch${k}.kick`], 1, 'control', [[315, k ? 560 : 440], [315, y0 + 50]])
  w('dn' + k, `ch${k}.done`, ['csr.dn' + k], 4, 'control', [[335, y0 + 90], [335, k ? 580 : 460]])
}
// channel <-> shared blocks: straight verticals
const LF = (t) => [t, -14, 0, 'end']
w('ar0', 'ch0.ar', ['ar_arb.i0'], 66, 'data', null, LF('ar0')); w('ar1', 'ch1.ar', ['ar_arb.i1'], 66, 'data', null, LF('ar1'))
w('arg0', 'ar_arb.g0', ['ch0.argnt'], 1, 'control'); w('arg1', 'ar_arb.g1', ['ch1.argnt'], 1, 'control')
w('aw0', 'ch0.aw', ['aw_arb.i0'], 66, 'data', null, ['aw0', -14, 62, 'end']); w('aw1', 'ch1.aw', ['aw_arb.i1'], 66, 'data', null, LF('aw1'))
w('awg0', 'aw_arb.g0', ['ch0.awgnt'], 1, 'control'); w('awg1', 'aw_arb.g1', ['ch1.awgnt'], 1, 'control')
w('w0', 'ch0.w', ['w_mux.i0'], 145, 'data', [[640, 595]], ['w0', -14, -120, 'end']); w('w1', 'ch1.w', ['w_mux.i1'], 145, 'data', [[640, 665]], ['w1', -14, 45, 'end'])
w('r0', 'r_dmx.o0', ['ch0.r'], 136, 'data', [[1010, 480]]); w('r1', 'r_dmx.o1', ['ch1.r'], 136, 'data', [[1010, 520]])
w('b0', 'b_dmx.o0', ['ch0.b'], 7, 'data', [[910, 715]]); w('b1', 'b_dmx.o1', ['ch1.b'], 7, 'data', [[910, 745]])
// external
w('m_ar', 'ar_arb.o', ['top.m_ar'], 66, 'data'); w('m_aw', 'aw_arb.o', ['top.m_aw'], 66, 'data'); w('m_w', 'w_mux.o', ['top.m_w'], 145, 'data')
w('m_r', 'top.m_r', ['r_dmx.r'], 136, 'data'); w('m_b', 'top.m_b', ['b_dmx.b'], 7, 'data')
// W order loop (control dependency)
w('awhold', 'w_ord.full', ['aw_arb.hold'], 1, 'control', null, ['hold', -4, 0, 'end']); w('awpush', 'aw_arb.push', ['w_ord.push'], 1, 'control', null, ['push', -4, 0, 'end']); w('gch', 'aw_arb.gch', ['w_ord.in'], 1, 'data', null, ['gch', -4, 0, 'end'])
w('wsel', 'w_ord.out', ['w_mux.sel'], 1, 'data', null, ['wsel', -8, 0, 'end']); w('wemp', 'w_ord.empty', ['w_mux.emp'], 1, 'control', null, ['emp']); w('wlast', 'w_mux.wlast', ['w_ord.pop'], 1, 'control', [[760, 660], [760, 540], [800, 540]])
c.raw('<rect class="annot" x="640" y="412" width="235" height="290" rx="8" fill="none" stroke="#c44" stroke-dasharray="3 3"/>')
c.text(650, 725, 'control: W of a channel passes only', { size: 12, fill: '#c44' }); c.text(650, 741, 'when it is at the head of W order Q', { size: 12, fill: '#c44' })

c.omit('arv0,arv1,awv0,awv1,wv0,wv1,wa0,wa1', 'AXI valid/accept handshake of each channel; same direction as the data bus it qualifies, drawn only in chan.svg (arvo/awvo/wvo/wacc)')
c.omit('bz0,bz1', 'busy status of each channel to CSR; not a structural path of interest here; shown in chan.svg as busy')
// legend + notes
c.text(36, 1010, 'Legend', { bold: 1, size: 14 })
c.raw('<line x1="36" y1="1030" x2="86" y2="1030" stroke="#1f5fbf" stroke-width="3.2"/>'); c.text(94, 1034, 'data bus (label: net, width in bits)', { size: 12 })
c.raw('<line x1="36" y1="1050" x2="86" y2="1050" stroke="#1a8a4a" stroke-width="3.2"/>'); c.text(94, 1054, 'address', { size: 12 })
c.raw('<line x1="36" y1="1070" x2="86" y2="1070" stroke="#777" stroke-width="1.3" stroke-dasharray="5 3"/>'); c.text(94, 1074, 'control (thin dashed)', { size: 12 })
;['Notes (detail not in boxes)',
  'ch0 / ch1: two identical Chan instances (chan_id 0 / 1), drawn mirrored around the shared AXI band; internals in chan.svg.',
  'ar_arb, aw_arb: round-robin. The channel that loses keeps its AR/AW in its output FF until its grant (arg/awg).',
  'aw_arb.hold = w_ord full: no AW is granted while the W order queue is full. w_ord records the channel of every granted AW.',
  'W has no ID: w_mux passes the W beats of the channel at the head of w_ord only; the last W beat (wlast) pops the entry.',
  'r_dmx, b_dmx: responses are routed to the channel by ID bit 4. Widths: AR/AW 66, R 136, W 145, B 7.',
  'Not drawn (control, in the IR): arv0/1, awv0/1, wv0/1 (valid), wa0/1 (W accepted), bz0/1 (busy).'].forEach((t, i) => c.text(36, 1110 + i * 20, t, { size: 12.5, bold: i === 0 }))
writeFileSync(new URL('./top.svg', import.meta.url), c.done())
