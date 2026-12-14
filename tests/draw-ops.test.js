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
