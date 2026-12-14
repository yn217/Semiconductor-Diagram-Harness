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
