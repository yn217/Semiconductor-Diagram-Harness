import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drawApply } from '../harness/draw/index.js'

const XB = 'examples/axi-xbar-r2'
const tmp = () => mkdtempSync(join(tmpdir(), 'ops-'))
const base = (sheet) => ({ schema: 'drawing-spec/0.1', module: 'axi_xbar', candidate_id: 't', sheets: [{ id: 's', size: [1000, 700], ...sheet }] })
const geom = (out) => readFileSync(join(out, 'sheets', 's.svg'), 'utf8')
const pinAt = (svg, id) => { const m = svg.match(new RegExp('data-port="' + id.replace('.', '\\.') + '"[^>]*cx="([^"]+)" cy="([^"]+)"')); return m && [+m[1], +m[2]] }

test('pinlists: even spacing, partner selector, align, repetition, unlisted ports reported', () => {
  const out = tmp()
  const spec = base({
    blocks: [{ id: 'dm0', rect: [200, 60, 120, 380] }, { id: 'dm1', rect: [200, 460, 120, 200] }, { id: 'mx0', rect: [600, 60, 120, 260] }],
    pinlists: [
      { id: 'dmR', blocks: ['dm0'], side: 'R', ports: [{ to: 'mx0' }], pitch: 14, start: 30 },
      { id: 'mxL', block: 'mx0', side: 'L', ports: [{ to: 'dm0' }], align: ['dm0'], pitch: 14, start: 99 },
      { id: 'ev', blocks: ['dm0', 'dm1'], side: 'L', ports: ['aw', 'w', 'ar'] },
    ],
  })
  const r = drawApply(XB, spec, out)
  const svg = geom(out)
  const a = pinAt(svg, 'dm0.aw_o0'), b = pinAt(svg, 'mx0.aw_i0')
  assert.equal(a[1], 90); assert.equal(a[1], b[1]) // aligned: straight wire possible
  assert.equal(pinAt(svg, 'dm0.w')[1] - pinAt(svg, 'dm0.aw')[1], 95) // 380/4 even
  assert.ok(pinAt(svg, 'dm1.ar')) // repeated in one statement
  assert.ok(r.reports.some((x) => x.kind === 'unlisted_ports' && x.ports.includes('dm0.rules')))
})

const nets8 = ['m0_aw_s0', 'm0_ar_s0', 'm0_w_s0', 'aw_g_s0_m0', 'ar_g_s0_m0', 'w_g_s0_m0', 'b_s0_m0', 'r_s0_m0']
const pair = (rectB) => base({ blocks: [{ id: 'dm0', rect: [100, 40, 110, 440] }, { id: 'mx0', rect: rectB }], pinlists: [{ id: 'a', block: 'dm0', side: 'R', ports: [{ to: 'mx0' }], pitch: 20, start: 30 }, { id: 'b', block: 'mx0', side: 'L', ports: [{ to: 'dm0' }], pitch: 20, start: 30 }], wires: nets8.map((net) => ({ net })) })

test('auto paths: wires without waypoints are orthogonal with separate lanes, reported as auto', () => {
  const r = drawApply(XB, pair([640, 120, 110, 250]), tmp())
  assert.ok(!r.errors.some((e) => /non-orthogonal|overlap collinearly|near-parallel|passes through|foreign pin/.test(e.msg)), r.errors.map((e) => e.msg).join('\n'))
  assert.ok(r.reports.some((x) => x.kind === 'auto_paths' && x['H-V-H'] === 8))
})
test('auto paths: no clean simple path is reported, not drawn diagonally by the tool', () => {
  const r = drawApply(XB, pair([30, 120, 60, 250]), tmp()) // sink block left of the source: pins face away
  assert.ok(r.errors.some((e) => /no clean simple path/.test(e.msg)))
})

test('boundary names sit outside the line end; clipped text and the page budget are reported; labels pass the checker', () => {
  const sp = base({ blocks: [{ id: 'dm0', rect: [200, 60, 120, 200] }], pinlists: [{ id: 'bd', side: 'L', at: [5, 100], pitch: 40, ports: ['top.m0_aw', 'top.m0_w'], align: ['dm0'] }, { id: 'dl', block: 'dm0', side: 'L', ports: ['aw', 'w'] }], wires: [{ net: 'm0_aw' }, { net: 'm0_w' }] })
  sp.sheets[0].size = [1500, 900]
  const out = tmp(), r = drawApply(XB, sp, out)
  assert.ok(r.warnings.some((w) => /clipped by the sheet/.test(w.msg)))
  assert.ok(r.warnings.some((w) => /page budget/.test(w.msg)))
  const t = readFileSync(join(out, 'sheets', 's.svg'), 'utf8').match(/<text x="([^"]+)"[^>]*text-anchor="end"[^>]*class="plab">m0_aw/)
  assert.ok(t && +t[1] < 5) // left of the pin at x=5, wire runs right
  assert.ok(!r.errors.some((e) => /label|non-orthogonal/.test(e.msg)), r.errors.map((e) => e.msg).join('|'))
})

const ribSpec = (rib) => base({ blocks: [{ id: 'dm0', rect: [100, 40, 110, 440] }, { id: 'mx0', rect: [640, 200, 110, 250] }], pinlists: [{ id: 'a', block: 'dm0', side: 'R', ports: [{ to: 'mx0' }], pitch: 16, start: 30 }, { id: 'b', block: 'mx0', side: 'L', ports: [{ to: 'dm0' }], pitch: 16, start: 40 }], ribbons: [rib] })
test('ribbon: all nets between two blocks, one data-ifbundle, members keep data-net, both checkers satisfied, opposite directions distinct', () => {
  const out = tmp(), r = drawApply(XB, ribSpec({ id: 'r0', a: 'dm0', b: 'mx0', via: [[400, null]] }), out)
  const svg = geom(out)
  assert.match(svg, /data-ifbundle="r0"[^>]*data-bits-a2b="203" data-bits-b2a="80"/)
  assert.equal((svg.match(/<g data-net="/g) ?? []).length, 8)
  assert.ok(/ifline-rev/.test(svg) || /ifline/.test(svg))
  const mine = r.errors.filter((e) => !/^missing net|neither drawn|IR nets drawn|coverage/.test(e.msg))
  assert.deepEqual(mine.map((e) => e.msg), [])
  assert.ok(/stroke-dasharray/.test(svg.match(/data-net="b_s0_m0"[^>]*>(.*?)<\/g>/)[1])) // reverse member dashed
})
test('ribbon: a partial net list is drawn but not declared as ifbundle (checker needs all members); unknown block refused', () => {
  const out = tmp(), r = drawApply(XB, ribSpec({ id: 'r0', a: 'dm0', b: 'mx0', nets: ['m0_aw_s0', 'm0_w_s0'], via: [[400, null]] }), out)
  assert.ok(!/data-ifbundle/.test(geom(out)))
  assert.ok(r.reports.some((x) => x.kind === 'ribbon_partial'))
  const r2 = drawApply(XB, ribSpec({ id: 'r1', a: 'dm0', b: 'nope' }), tmp())
  assert.ok(r2.errors.some((e) => /ribbon r1: block "nope"/.test(e.msg)))
})

import { groupErrors } from '../harness/draw/index.js'
test('errors are grouped by cause, worst first, with a level; systemic causes say so', () => {
  const ir = JSON.parse(readFileSync(join(XB, 'circuit.json'), 'utf8')).modules[0]
  const list = [...Array(30)].map((_, i) => ({ kind: 'pins', msg: `m0_aw_s0: non-orthogonal segment ${i},1 -> 5,${i}`, fix: 'x' })).concat([{ kind: 'blocks', msg: 'boxes overlap: dm0 and dm1', fix: 'y' }])
  const g = groupErrors(list, { nets: ir.nets.map((n) => n.id), insts: ir.instances.map((i) => i.id) })
  assert.equal(g.length, 2); assert.equal(g[0].count, 30); assert.equal(g[0].level, 'pins'); assert.match(g[0].systemic, /one level up/)
  assert.equal(g[1].level, 'blocks')
})

import { createRegistry } from '../harness/agent/tools.js'
test('draw_apply reply: grouped causes, concept check, repeat warning, picture attached, big patches accepted', () => {
  const reg = createRegistry({ method: 'direct' }), c = { circuitDir: XB, runDir: tmp(), executions: 0 }
  reg.call('write_concept', { text: 'Concept: one ribbon per demux-mux pair.' }, c)
  const blocks = [{ id: 'dm0', rect: [100, 40, 110, 440] }, { id: 'mx0', rect: [640, 120, 110, 250] }]
  const pinlists = [{ id: 'a', block: 'dm0', side: 'R', ports: [{ to: 'mx0' }], pitch: 20, start: 30 }, { id: 'b', block: 'mx0', side: 'L', ports: [{ to: 'dm0' }], pitch: 20, start: 30 }]
  assert.equal(reg.call('draw_patch', { candidate_id: 'A', reset: true, sheet_def: { id: 's', size: [900, 520] }, set: { blocks, pinlists, wires: nets8.map((net) => ({ net })) } }, c).status, 'OK') // 12 items in one call
  const r1 = reg.call('draw_apply', {}, c)
  assert.ok(r1.groups.length >= 1 && r1.groups[0].count >= r1.groups.at(-1).count && r1.groups[0].level)
  assert.match(r1.concept_check, /ribbons\/bundles/)
  assert.ok(c.pendingView && c.pendingView.candidate_id === 'A')
  const r2 = reg.call('draw_apply', {}, c)
  assert.match(r2.repeat, /did not improve/)
})

test('proof without a model: axi-xbar-r2 top from 2 big patches + 1 apply, 0 errors in both checkers, inside the page budget', () => {
  const F = JSON.parse(readFileSync('tests/fixtures/axi-xbar-r2-top.ops-patches.json', 'utf8'))
  const reg = createRegistry({ method: 'direct' }), c = { circuitDir: F.circuit, runDir: tmp(), executions: 0 }
  const size = JSON.stringify(F.patches).length
  assert.equal(F.patches.length, 2); assert.ok(size < 4000, 'spec size ' + size)
  for (const p of F.patches) assert.equal(reg.call('draw_patch', p, c).status, 'OK')
  const r = reg.call('draw_apply', {}, c)
  assert.equal(r.errors_total, 0, JSON.stringify(r.groups))
  assert.deepEqual(r.checkers, { 'check-direct-svg': 0, 'check-direct-bundles': 0, render: 0 })
  assert.ok(!r.warnings, JSON.stringify(r.warnings)) // inside 1346 x 925, nothing clipped
  const svg = readFileSync(join(r.dir, 'sheets', 'm0.svg'), 'utf8') + readFileSync(join(r.dir, 'sheets', 'm1.svg'), 'utf8')
  assert.equal((svg.match(/data-ifbundle=/g) ?? []).length, 6) // one ribbon per demux-mux pair
  assert.equal((svg.match(/<g data-net="/g) ?? []).length, 74 + 1) // 74 nets, amap.rules drawn on both sheets (split by sink)
})
