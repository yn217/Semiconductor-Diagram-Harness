import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkSheets, checkNotation, checkPolarity, emptyNetIds } from '../scripts/check-direct-bundles.mjs'

const D = 'examples/l2c-v2-r4/'
const mod = JSON.parse(readFileSync(D + 'circuit.json', 'utf8')).modules.find(m => m.id === 'L2C2')
const front = readFileSync(D + 'direct/front.svg', 'utf8')
const mem = readFileSync(D + 'direct/mem.svg', 'utf8')
const run = (m = mem, f = front) => checkSheets(mod, [f, m]).errors
const once = (s, a, b) => { assert.ok(s.includes(a), 'mutation target not found: ' + a); return s.replace(a, b) }

test('positive: l2c-v2-r4 mem.svg bundles are consistent with the IR and all 110 nets are covered by front+mem', () => {
  assert.deepEqual(run(), [])
})

test('negative: missing member (rd mrq[2] removed)', () => {
  const m = mem.replace(/<g data-member="mrq" data-index="2"[^>]*\/>/, '')
  assert.notEqual(m, mem)
  assert.ok(run(m).some(e => /mrq\[2\] missing/.test(e)))
})

test('negative: swapped index (mwb[1] and mwb[2] exchange their nets)', () => {
  const a = /(<g data-member="mwb" data-index="1" data-net-id=")t_b1mwb(")/, b = /(<g data-member="mwb" data-index="2" data-net-id=")t_b2mwb(")/
  assert.ok(a.test(mem) && b.test(mem))
  const m = mem.replace(a, '$1t_b2mwb$2').replace(b, '$1t_b1mwb$2')
  const e = run(m)
  assert.ok(e.some(x => /mwb\[1\].*declared from b1.mwb, IR source b2.mwb/.test(x)), e.join('\n'))
})

test('negative: swapped terminal (mrq[1] declared to the terminal of index 2)', () => {
  const m = once(mem, 'data-net-id="t_b1mrq" data-from="b1.mrq" data-to="mrd.i1"', 'data-net-id="t_b1mrq" data-from="b1.mrq" data-to="mrd.i2"')
  assert.ok(run(m).some(x => /mrq\[1\].*declared to mrd.i2/.test(x)))
})

test('negative: wrong width (declared member width and label)', () => {
  const m = once(mem, 'data-net-id="t_b3mwb" data-from="b3.mwb" data-to="mwr.i3" data-width="560"', 'data-net-id="t_b3mwb" data-from="b3.mwb" data-to="mwr.i3" data-width="56"')
  assert.ok(run(m).some(x => /mwb\[3\].*declared width 56, IR 560/.test(x)))
  const l = mem.replace('mwb[k]: 4 x 560 bits', 'mwb[k]: 4 x 56 bits')
  assert.notEqual(l, mem)
  assert.ok(run(l).some(x => /label of mwb says 4 x 56, IR gives 4 x 560/.test(x)))
  const c = mem.replace('mwb[k]: 4 x 560 bits', 'mwb[k]: 3 x 560 bits')
  assert.ok(run(c).some(x => /says 3 x 560/.test(x)))
})

test('negative: wrong direction (grant declared bank to block)', () => {
  const m = mem.replace(/(data-net-id="t_b0rdg"[^>]*data-dir=")b2a"/, '$1a2b"')
  assert.notEqual(m, mem)
  assert.ok(run(m).some(x => /rd_gnt\[0\].*declared a2b.*opposite direction/.test(x)))
})

test('negative: opposite directions drawn with the same style are rejected', () => {
  const m = mem.replace(/ stroke-dasharray="7 4"/g, '')
  assert.ok(run(m).some(x => /not distinguishable/.test(x)))
})

test('negative: wire does not end at its declared pin', () => {
  const m = mem.replace(/(<circle class="port" data-port="mrd.i0" data-dir="in" cx="\d+" cy=")(\d+)/, (_, a, y) => a + (Number(y) + 12))
  assert.notEqual(m, mem)
  assert.ok(run(m).some(x => /does not end at the drawn pin mrd.i0/.test(x)))
})

test('negative: sheet coverage (front sheet alone leaves the memory-side nets undrawn)', () => {
  const e = checkSheets(mod, [front]).errors
  assert.ok(e.some(x => /coverage: 5\d IR nets drawn on none/.test(x)), e.join('\n'))
})

test('positive: Bank2 bank.svg + admission.svg cover all nets, including a net split over two sheets by sink (bk_rsqf)', () => {
  const b = JSON.parse(readFileSync(D + 'circuit.json', 'utf8')).modules.find(m => m.id === 'Bank2')
  const bank = readFileSync(D + 'direct/bank.svg', 'utf8'), adm = readFileSync(D + 'direct/admission.svg', 'utf8')
  assert.deepEqual(checkSheets(b, [bank, adm]).errors, [])
  // the omitted declarations of bank.svg make it complete on its own (as in check-direct-svg); without them the lost sink and nets are reported
  assert.deepEqual(checkSheets(b, [bank]).errors, [])
  const e = checkSheets(b, [bank.replace(/<g class="omitted"[^>]*>/, '')]).errors
  assert.ok(e.some(x => /bk_rsqf sink\(s\) adm.rfull drawn on none/.test(x)) && e.some(x => /coverage: \d+ IR nets drawn on none/.test(x)), e.join('\n'))
})

test('negative: a wire drawn to a terminal that is not an IR sink is rejected', () => {
  const m = once(mem, '<g data-net="t_b0mrq" data-from="b0.mrq" data-to="mrd.i0"', '<g data-net="t_b0mrq" data-from="b0.mrq" data-to="mrd.i1"')
  assert.ok(run(m).some(x => /t_b0mrq drawn to mrd.i1, which is not an IR sink/.test(x)))
})

// ---- overview sheet: shared buses with indexed taps (xbus) and checked links
const ov = readFileSync(D + 'direct/overview.svg', 'utf8')
const runOv = (o = ov) => checkSheets(mod, [o]).errors.filter(e => !/^coverage/.test(e))
const bus = (svg, name) => { const i = svg.indexOf('<g class="xbus" data-xbus="' + name + '"'); assert.ok(i >= 0, 'bus ' + name); let j = svg.indexOf('<g class="xbus"', i + 10); if (j < 0) j = svg.length; return [i, j] }
const inBus = (name, fn) => { const [i, j] = bus(ov, name); const part = ov.slice(i, j), mut = fn(part); assert.notEqual(mut, part, 'mutation had no effect'); return ov.slice(0, i) + mut + ov.slice(j) }

test('positive overview: 6 shared buses with taps, front chains and ports are consistent; with front+mem all 110 nets are covered', () => {
  assert.deepEqual(runOv(), [])
  assert.deepEqual(checkSheets(mod, [front, mem, ov]).errors, [])
  assert.ok((ov.match(/class="xbus"/g) || []).length >= 28)
  assert.equal((ov.match(/class="tap" data-end="a"/g) || []).length, 4 * 11)
})
test('negative overview: wrong tap index (tap 2 of rd attached to bank 1 pins)', () => {
  const o = inBus('rd', p => p.replace(/(data-end="a" data-index="2" data-pins=")b2\.mrq,b2\.mrqe/, '$1b1.mrq,b1.mrqe'))
  assert.ok(runOv(o).some(e => /rd.*tap a\[2\]: tap pins b1.mrq,b1.mrqe but IR endpoints of index 2 are b2.mrq,b2.mrqe/.test(e)), runOv(o).join('\n'))
})
test('negative overview: tap label shows the wrong index', () => {
  const o = inBus('wb', p => p.replace(/(data-end="b" data-index="1"[^>]*>.*?<text class="tap-label"[^>]*>)\[1\]/, '$1[2]'))
  assert.ok(runOv(o).some(e => /wb.*tap b\[1\]: tap label does not show index \[1\]/.test(e)))
})
test('negative overview: missing tap', () => {
  const o = inBus('fl', p => p.replace(/<g class="tap" data-end="a" data-index="3"(?:(?!<g class="tap").)*?<\/g>/, ''))
  assert.ok(runOv(o).some(e => /fl.*tap a\[3\]: missing/.test(e)))
})
test('negative overview: missing member and swapped member net', () => {
  let o = inBus('rd', p => p.replace(/<g data-xmember="mrq" data-nrole="\w+" data-index="2"[^>]*\/>/, ''))
  assert.ok(runOv(o).some(e => /mrq\[2\] missing/.test(e)))
  o = inBus('ak', p => p.replace('data-net-id="t_b1ack"', 'data-net-id="t_b2ack"'))
  assert.ok(runOv(o).some(e => /ack\[1\].*declared from/.test(e) || /t_b2ack/.test(e)))
})
test('negative overview: reversed direction (declared dir, and trunk drawn backwards)', () => {
  let o = inBus('rd', p => p.replace('data-role="payload" data-dir="a2b"', 'data-role="payload" data-dir="b2a"'))
  assert.ok(runOv(o).some(e => /declared b2a.*opposite direction/.test(e)))
  o = inBus('rd', p => p.replace(/(<polyline class="trunk" points=")([^"]*)(" fill="none" stroke="#8e44ad" stroke-width="6.5")/, (m, a, pts, c) => a + pts.split(' ').reverse().join(' ') + c))
  const e = runOv(o); assert.ok(e.some(x => /trunk has no arrowhead at its flow end|does not run from the source taps/.test(x)), e.join('\n'))
})
test('negative overview: reversed stub (arrowhead at the wrong end)', () => {
  const o = inBus('ak', p => p.replace(/(<g class="tap" data-end="a" data-index="0"[^>]*>)<polyline class="stub" points="([^"]*)"/, (m, a, pts) => a + '<polyline class="stub" points="' + pts.split(' ').reverse().join(' ') + '"'))
  assert.ok(runOv(o).some(e => /ak.*tap a\[0\]/.test(e)))
})
test('negative overview: payload must be the dominant stroke (companion thicker; widest member on the companion line)', () => {
  let o = inBus('rq', p => p.replace(/stroke="#1f5fa8" stroke-width="1.5"/, 'stroke="#1f5fa8" stroke-width="7.5"'))
  assert.ok(runOv(o).some(e => /rq.*payload stroke \(6.5\) must be thicker than companion stroke \(7.5\)/.test(e)))
  o = inBus('rq', p => p.replace('data-role="payload"', 'data-role="TMP"').replace('data-role="companion"', 'data-role="payload"').replace('data-role="TMP"', 'data-role="companion"'))
  assert.ok(runOv(o).some(e => /widest member \(200 bit\) is on a companion line|must be thicker/.test(e)))
  o = inBus('rq', p => p.replace(/data-size="10"/g, 'data-size="17"'))
  assert.ok(runOv(o).some(e => /payload arrowhead \(15\) must be larger than companion arrowhead \(17\)/.test(e)))
})
test('negative overview: wrong width and width label', () => {
  let o = inBus('wb', p => p.replace('data-net-id="t_b3mwb" data-from="b3.mwb" data-to="mwr.i3" data-width="560"', 'data-net-id="t_b3mwb" data-from="b3.mwb" data-to="mwr.i3" data-width="56"'))
  assert.ok(runOv(o).some(e => /mwb\[3\].*declared width 56, IR 560/.test(e)))
  o = inBus('wb', p => p.replace('>mwb 4 x 560<', '>mwb 4 x 56<'))
  assert.ok(runOv(o).some(e => /width label of mwb/.test(e)))
})
test('negative overview: external port link with a wrong pin, and FIFO link reversed', () => {
  let o = inBus('mrd_o', p => p.replace('data-pins-b="top.mem_rd,top.mem_rd_v"', 'data-pins-b="top.mem_wr,top.mem_rd_v"'))
  assert.ok(runOv(o).some(e => /mrd_o.*pins top.mem_wr,top.mem_rd_v but IR endpoints are top.mem_rd,top.mem_rd_v/.test(e)))
  o = inBus('q0', p => p.replace('data-dir="a2b"', 'data-dir="b2a"'))
  assert.ok(runOv(o).some(e => /q0.*opposite direction/.test(e) || /declared b2a/.test(e)))
})

test('negative overview: arbiter or wide demux drawn with a cut/slanted outline is rejected (docs/38 section 7)', () => {
  let o = ov.replace(/(<g data-inst="mrd" data-symbol="arbiter" data-bbox="[^"]*">)<rect/, '$1<path d="M0 0 L9 9 Z"/><rect')
  assert.notEqual(o, ov); assert.ok(runOv(o).some(e => /instance mrd is an arbiter drawn with a cut or slanted outline/.test(e)))
  o = ov.replace(/(<g data-inst="fdemux" data-symbol="demux" data-bbox="[^"]*">)<rect/, '$1<polygon points="0,0 9,9 0,9"/><rect')
  assert.notEqual(o, ov); assert.ok(runOv(o).some(e => /instance fdemux \(demux\) has a cut or slanted outline but is not slim/.test(e)))
  assert.deepEqual(runOv().filter(e => /outline/.test(e)), [])
})
test('negative overview: bus width label must say N independent nets x width ("4 x 200")', () => {
  let o = inBus('rq', p => p.replace('>req 4 x 200<', '>req 3 x 200<'))
  assert.ok(runOv(o).some(e => /width label of req says 3 x 200, IR gives 4 x 200/.test(e)))
  o = inBus('rq', p => p.replace('>req 4 x 200<', '>req 200<'))
  assert.ok(runOv(o).some(e => /must read "N x W"/.test(e)))
})

// ---- shared notation across sheets (checkNotation)
const nerr = (a = front, b = mem, c = ov) => checkNotation([a, b, c])
test('positive notation: front, mem and overview agree on style and legends', () => { assert.deepEqual(nerr(), []) })
test('negative notation: payload drawn dashed', () => {
  const m = mem.replace(/(<g data-net="t_b0mwb"[^>]*><polyline class="wire"[^>]*?)(\/>)/, '$1 stroke-dasharray="9 5"$2')
  assert.notEqual(m, mem); assert.ok(nerr(front, m).some(e => /t_b0mwb is payload but drawn dashed/.test(e)))
})
test('negative notation: a net has another colour on another sheet', () => {
  const f = front.replace(/(<g data-net="t_b1req"[^>]*><polyline class="wire"[^>]*stroke=")#1f5fa8/, '$1#2a8a4a')
  assert.notEqual(f, front); assert.ok(nerr(f).some(e => /net t_b1req is drawn differently/.test(e)))
})
test('negative notation: back handshake drawn solid', () => {
  const f = front.replace(/(<g data-net="t_b0full"[^>]*><polyline class="wire"[^>]*?) stroke-dasharray="[^"]*"/, '$1')
  assert.notEqual(f, front); assert.ok(nerr(f).some(e => /t_b0full is a back handshake but not dashed/.test(e)))
})
test('negative notation: legend lies about the payload style or lacks an interface', () => {
  let f = front.replace('<g data-legend-role="payload"><line ', '<g data-legend-role="payload"><line stroke-dasharray="7 4" ')
  assert.ok(nerr(f).some(e => /legend shows role "payload" dashed/.test(e)))
  f = front.replace(/<g data-legend-iface="rsp"[^>]*><line [^>]*\/><\/g>/, '')
  assert.ok(nerr(f).some(e => /interface rsp is drawn but has no legend entry|legend entry/.test(e)))
  f = front.replace(/<g data-legend-role="valid">/, '<g data-legend-role="TMP">')
  assert.ok(nerr(f).some(e => /role "valid" is drawn but has no legend entry/.test(e)))
})
test('negative notation: group frame with a dashed outline', () => {
  const f = front.replace('class="group-frame"', 'class="group-frame" stroke-dasharray="7 5"')
  assert.ok(nerr(f).some(e => /group frame has an outline or dash/.test(e)))
})

// ---- text collisions (checkText) ----
import { checkText } from '../scripts/check-direct-bundles.mjs'
const tx = (svg, s) => checkText(svg.replace('</svg>', s + '</svg>'), 't')
test('text: current front/mem sheets have no text collisions', () => {
  assert.deepEqual(checkText(front, 'front'), [])
  assert.deepEqual(checkText(mem, 'mem'), [])
})
test('negative text: text on a box outline is reported', () => {
  const [x, y] = /data-inst="b0" data-symbol="[a-z]+" data-bbox="([\d.]+),([\d.]+)/.exec(mem).slice(1).map(Number)
  assert.ok(tx(mem, `<text x="${x + 20}" y="${y + 4}" font-size="12" text-anchor="start">edge</text>`).some(e => /touches the outline of box b0/.test(e)))
})
test('negative text: two overlapping texts are reported', () => {
  assert.ok(tx(mem, '<text x="400" y="30" font-size="12">abcdef</text><text x="410" y="33" font-size="12">xyzxyz</text>').some(e => /overlaps text/.test(e)))
})
test('negative text: text straddling a panel edge is reported', () => {
  assert.ok(tx(mem, '<text x="600" y="300" font-size="12" text-anchor="start">straddles_panel_edge</text>').some(e => /group-frame/.test(e)))
})
test('negative text: text over a FIFO cell glyph is reported', () => {
  const m = /<g data-inst="[^"]+" data-symbol="fifo"[^>]*>(?:<rect[^>]*>)<rect x="([\d.]+)" y="([\d.]+)"/.exec(front)
  assert.ok(m, 'fifo cell not found')
  assert.ok(tx(front, `<text x="${+m[1] + 2}" y="${+m[2] + 7}" font-size="12" text-anchor="start">cc</text>`).some(e => /FIFO cell/.test(e)))
})
test('text: sheets without the notation marker are not checked', () => {
  assert.deepEqual(checkText(mem.replace(' data-notation="v1"', '').replace('</svg>', '<text x="30" y="170" font-size="12">edge edge edge</text></svg>'), 'x'), [])
})
test('text: a text inside a box, clear of its border, is accepted', () => {
  const [x, y] = /data-inst="b0" data-symbol="[a-z]+" data-bbox="([\d.]+),([\d.]+)/.exec(mem).slice(1).map(Number)
  assert.ok(!tx(mem, `<text x="${x + 8}" y="${y + 16}" font-size="12" text-anchor="start">ok</text>`).some(e => /"ok"/.test(e)))
})

// ---- polarity (N5): empty flags (1 = no data) are a role of their own, never drawn or explained as valid ----
test('polarity: the empty pins of the circuit are exactly the nets drawn with role empty; none is drawn as valid', () => {
  const ids = [...emptyNetIds(mod)].sort()
  assert.deepEqual(ids, ['t_b0mre', 't_b0rse', 't_b1mre', 't_b1rse', 't_b2mre', 't_b2rse', 't_b3mre', 't_b3rse', 't_qe0', 't_qe1', 't_rse0', 't_rse1'])
  const ov = readFileSync(D + 'direct/overview.svg', 'utf8')
  assert.deepEqual(checkPolarity([ov, front, mem], mod), [])
  for (const svg of [ov, front, mem]) assert.ok(/data-legend-role="empty"/.test(svg), 'every sheet that draws an empty net has the empty legend entry')
})
test('negative polarity: an empty net (t_b0mre, mrqe) drawn or explained as valid is reported', () => {
  const m = once(mem, '<g data-net="t_b0mre"', '<g data-net="t_b0mre" data-nrole-was="empty"').replace(/(<g data-net="t_b0mre"[^>]*?) data-nrole="empty"/, '$1 data-nrole="valid"')
  assert.ok(checkPolarity([front, m], mod).some(e => /t_b0mre comes from an empty pin.*"valid"/.test(e)))
})
test('negative polarity: a valid net drawn as empty is reported', () => {
  const m = mem.replace(/(<g data-net="t_b0mwv"[^>]*?) data-nrole="valid"/, '$1 data-nrole="empty"')
  assert.notEqual(m, mem)
  assert.ok(checkPolarity([front, m], mod).some(e => /t_b0mwv is drawn as "empty"/.test(e)))
})
test('negative polarity: an empty net drawn with a solid line, and a legend without the empty entry', () => {
  const m = mem.replace(/(<g data-net="t_b0mre"[^>]*><polyline class="wire"[^>]*?) stroke-dasharray="[^"]*"/, '$1')
  assert.notEqual(m, mem); assert.ok(nerr(front, m).some(e => /t_b0mre is an empty flag but not drawn dotted/.test(e)))
  const l = mem.replace('<g data-legend-role="empty">', '<g data-legend-role="TMP">')
  assert.notEqual(l, mem); assert.ok(nerr(front, l).some(e => /role "empty" is drawn but has no legend entry/.test(e)))
})
test('negative polarity: a back handshake drawn dotted is reported (dotted means empty)', () => {
  const m = mem.replace(/(<g data-net="t_b0rdg"[^>]*><polyline class="wire"[^>]*?) stroke-dasharray="[^"]*"/, '$1 stroke-dasharray="2 3"')
  assert.notEqual(m, mem); assert.ok(nerr(front, m).some(e => /t_b0rdg is a back handshake but drawn dotted/.test(e)))
})

// ---- N6: a stop pin (blk, full, stall, busy, hold: 1 = stop) must not be drawn as "valid" ----
import { readFileSync as rf6 } from 'node:fs'
const bankMod = JSON.parse(rf6(D + 'circuit.json', 'utf8')).modules.find(m => m.id === 'Bank2')
const bank = rf6(D + 'direct/bank.svg', 'utf8'), adm = rf6(D + 'direct/admission.svg', 'utf8')
test('polarity N6: the bank/admission sheets draw no stop pin as valid', () => {
  assert.deepEqual(checkPolarity([bank, adm], bankMod), [])
  assert.deepEqual(checkSheets(bankMod, [bank, adm]).errors, [])
})
test('negative polarity N6: rblk (1 = blocked) drawn as valid is reported', () => {
  const b = bank.replace(/(<g data-net="bk_blk"[^>]*?) data-nrole="back"/, '$1 data-nrole="valid"')
  assert.notEqual(b, bank)
  assert.ok(checkPolarity([b, adm], bankMod).some(e => /bk_blk comes from a stop pin.*"valid"/.test(e)))
})
// ---- omitted control nets are treated like check-direct-svg treats them (docs/39)
const ep = (i, p) => ({ instance_id: i, port_id: p })
const M3 = { id: 'M', instances: [], ports: [], nets: [
  { id: 'n1', kind: 'data', payload_width_bits: 8, source: ep('A', 'o'), sinks: [ep('B', 'i')] },
  { id: 'c1', kind: 'control', payload_width_bits: 1, source: ep('A', 'c'), sinks: [ep('B', 'k'), ep('B', 'k2')] }] }
const sh = (extra = '', c1 = '') => `<svg xmlns="http://www.w3.org/2000/svg"><g data-net="n1" data-from="A.o" data-to="B.i" data-width="8"></g>${c1}${extra}</svg>`
test('omitted control net: declared with a reason it counts as covered; undeclared, reasonless, or a data net still fails', () => {
  assert.ok(checkSheets(M3, [sh()]).errors.some(e => /1 IR nets drawn on none/.test(e)))
  assert.deepEqual(checkSheets(M3, [sh('<g class="omitted" data-items="c1" data-reason="not part of the data path"/>')]).errors, [])
  assert.deepEqual(checkSheets(M3, [sh('<g class="omitted" data-reason="x" data-items="c1"/>')]).errors, [])
  assert.ok(checkSheets(M3, [sh('<g class="omitted" data-items="c1" data-reason=""/>')]).errors.length > 0)
  // data nets cannot be waived
  assert.ok(checkSheets(M3, [`<svg xmlns="http://www.w3.org/2000/svg"><g class="omitted" data-items="n1,c1" data-reason="x"/></svg>`]).errors.some(e => /IR nets drawn on none of the 1 sheet\(s\): n1/.test(e)))
})
test('omitted control sink: a drawn control net with one sink declared omitted is complete; another lost sink still fails', () => {
  const c = '<g data-net="c1" data-from="A.c" data-to="B.k" data-width="1"></g>'
  assert.deepEqual(checkSheets(M3, [sh('<g class="omitted" data-items="c1:B.k2" data-reason="r"/>', c)]).errors, [])
  assert.ok(checkSheets(M3, [sh('', c)]).errors.some(e => /sink\(s\) B\.k2 drawn on none/.test(e)))
})
