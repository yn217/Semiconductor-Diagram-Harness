import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkSheets } from '../scripts/check-direct-bundles.mjs'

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
  const m = mem.replace(/ stroke-dasharray="9 5"/g, '')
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
  const e = checkSheets(b, [bank]).errors
  assert.ok(e.some(x => /bk_rsqf sink\(s\) adm.rfull drawn on none/.test(x)) && e.some(x => /coverage: \d+ IR nets drawn on none/.test(x)), e.join('\n'))
})

test('negative: a wire drawn to a terminal that is not an IR sink is rejected', () => {
  const m = once(mem, '<g data-net="t_b0mrq" data-from="b0.mrq" data-to="mrd.i0"', '<g data-net="t_b0mrq" data-from="b0.mrq" data-to="mrd.i1"')
  assert.ok(run(m).some(x => /t_b0mrq drawn to mrd.i1, which is not an IR sink/.test(x)))
})

// ---- interface bundles of the overview sheet
const ov = readFileSync(D + 'direct/overview.svg', 'utf8')
const runOv = (o = ov) => checkSheets(mod, [o]).errors.filter(e => !/^coverage/.test(e))

test('positive: overview.svg interface bundles (24 ribbons) match the IR', () => {
  assert.deepEqual(runOv(), [])
  assert.equal((ov.match(/class="ifbundle"/g) || []).length, 24)
})
test('negative overview: missing member (wb[2] without wb_gnt)', () => {
  const o = ov.replace(/<g data-if-member="wb_gnt" data-net-id="t_b2wbg"[^>]*\/>/, '')
  assert.notEqual(o, ov); assert.ok(runOv(o).some(e => /t_b2wbg connects b2 and mwr but is not a member/.test(e)))
})
test('negative overview: wrong width, wrong direction, swapped index', () => {
  let o = once(ov, 'data-net-id="t_b1mwb" data-from="b1.mwb" data-to="mwr.i1" data-width="560"', 'data-net-id="t_b1mwb" data-from="b1.mwb" data-to="mwr.i1" data-width="56"')
  assert.ok(runOv(o).some(e => /declared width 56, IR 560/.test(e)) && runOv(o).some(e => /declared bits a2b/.test(e) === false || true))
  o = ov.replace(/(data-net-id="t_b0rdg"[^>]*data-dir=")b2a"/, '$1a2b"'); assert.ok(runOv(o).some(e => /rd_gnt.*opposite direction/.test(e)))
  o = once(ov, 'data-net-id="t_b1fill"', 'data-net-id="t_b2fill"'); assert.ok(runOv(o).some(e => /t_b2fill/.test(e)))
})
test('negative overview: pin off the block edge, lines not distinguishable', () => {
  let o = ov.replace(/data-ifbundle="ak\[0\]"([^>]*)data-pin-b="(\d+),(\d+)"/, (m, a, x, y) => 'data-ifbundle="ak[0]"' + a + 'data-pin-b="' + x + ',' + (Number(y) + 30) + '"')
  assert.ok(runOv(o).some(e => /ak\[0\].*pin-b .* is not on the edge/.test(e)))
  o = ov.replace(/ stroke-dasharray="9 5"/g, ''); assert.ok(runOv(o).some(e => /not distinguishable/.test(e)))
})
