// Negative tests for scripts/check-direct-svg.mjs (direct SVG checker): label/label overlap, label over foreign wire,
// label over box edge, near-parallel lanes, multi-sheet coverage, and a regression sample of the older checks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../scripts/check-direct-svg.mjs', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'cds-'))

const port = (id, dir2) => ({ id, direction: dir2 })
const IR = {
  modules: [{
    id: 'M', ports: [],
    instances: [
      { id: 'A', type: 'module', label: 'A', ports: [port('o', 'out'), port('p', 'out')] },
      { id: 'B', type: 'module', label: 'B', ports: [port('i', 'in'), port('q', 'in')] }
    ],
    nets: [
      { id: 'n1', kind: 'data', payload_width_bits: 8, source: { instance_id: 'A', port_id: 'o' }, sinks: [{ instance_id: 'B', port_id: 'i' }] },
      { id: 'n2', kind: 'data', payload_width_bits: 4, source: { instance_id: 'A', port_id: 'p' }, sinks: [{ instance_id: 'B', port_id: 'q' }] }
    ]
  }]
}
const irPath = join(dir, 'ir.json'); writeFileSync(irPath, JSON.stringify(IR))

// nets: [{ id, y, from, to, width }]; extra: raw svg appended; omit: nets listed in `drawn`
function svg({ nets = [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 8 }, { id: 'n2', y: 170, from: 'p', to: 'q', width: 4 }], extra = '', sheetref = false } = {}) {
  const o = ['<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300">']
  o.push('<g data-inst="A" data-symbol="module" data-bbox="100,100,100,100"><rect x="100" y="100" width="100" height="100"/><text x="150" y="190" font-size="14" text-anchor="middle">A</text></g>')
  o.push('<g data-inst="B" data-symbol="module" data-bbox="400,100,100,100"><rect x="400" y="100" width="100" height="100"/><text x="450" y="190" font-size="14" text-anchor="middle">B</text></g>')
  for (const n of nets) {
    o.push(`<circle class="port" data-port="A.${n.from}" data-dir="out" cx="200" cy="${n.y}" r="2"/>`)
    o.push(`<circle class="port" data-port="B.${n.to}" data-dir="in" cx="400" cy="${n.y}" r="2"/>`)
    o.push(`<g data-net="${n.id}" data-from="A.${n.from}" data-to="B.${n.to}" data-width="${n.width}" data-kind="data">`)
    o.push(`<polyline class="wire" points="200,${n.y} 400,${n.y}"/>`)
    o.push(`<polygon class="arrow" data-tip="400,${n.y}" points="400,${n.y} 389,${n.y - 5} 389,${n.y + 5}"/>`)
    o.push(`<text class="wlabel" x="300" y="${n.y - 8}" font-size="12" text-anchor="middle">${n.id} · ${n.width}</text>`)
    o.push('</g>')
  }
  if (sheetref) o.push('<text class="sheetref" x="20" y="280" font-size="12">other sheet: n2</text>')
  o.push(extra, '</svg>')
  return o.join('\n')
}
let k = 0
function run(svgs, extraArgs = []) {
  const files = (Array.isArray(svgs) ? svgs : [svgs]).map(s => { const p = join(dir, `s${k++}.svg`); writeFileSync(p, s); return p })
  const r = spawnSync(process.execPath, [SCRIPT, files.join(','), irPath, 'M', ...extraArgs], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

test('baseline fixture passes', () => {
  const r = run(svg()); assert.equal(r.code, 0, r.out); assert.match(r.out, /ERRORS: 0/)
})

test('label-label overlap is reported', () => {
  const r = run(svg({ extra: '<text x="300" y="60" font-size="12">first label</text><text x="305" y="62" font-size="12">second label</text>' }))
  assert.equal(r.code, 1); assert.match(r.out, /label overlap/)
})

test('label over a foreign wire is reported', () => {
  // text sits on the n1 wire (y=130) but is not the label of n1
  const r = run(svg({ extra: '<text x="250" y="134" font-size="12">stray</text>' }))
  assert.equal(r.code, 1); assert.match(r.out, /lies over wire of net n1/)
})

test('wire label of net n2 placed on the wire of n1 is reported', () => {
  const s = svg().replace('x="300" y="162" font-size="12" text-anchor="middle">n2', 'x="300" y="134" font-size="12" text-anchor="middle">n2')
  const r = run(s); assert.equal(r.code, 1); assert.match(r.out, /label "n2 · 4" \(net n2\) lies over wire of net n1/)
})

test('label straddling a box edge is reported', () => {
  const r = run(svg({ extra: '<text x="180" y="115" font-size="12">edge text</text>' }))
  assert.equal(r.code, 1); assert.match(r.out, /straddles the border of box A/)
})

test('label straddling a group frame is reported', () => {
  const r = run(svg({ extra: '<rect class="group" x="250" y="40" width="200" height="40"/><text x="240" y="60" font-size="12">group label</text>' }))
  assert.equal(r.code, 1); assert.match(r.out, /straddles the border of group/)
})

test('near-parallel lanes of different nets are reported, spacing is configurable', () => {
  const close = svg({ nets: [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 8 }, { id: 'n2', y: 140, from: 'p', to: 'q', width: 4 }] })
  const r = run(close); assert.equal(r.code, 1); assert.match(r.out, /near-parallel lanes: n1 and n2 are 10 px apart/)
  assert.equal(run(svg()).code, 0)                                  // 40 px apart: fine with the default 14
  const r2 = run(svg(), ['--min-lane=60']); assert.equal(r2.code, 1); assert.match(r2.out, /near-parallel lanes/)
})

test('multi-sheet: union coverage passes, a missing net on every sheet fails', () => {
  const s1 = svg({ nets: [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 8 }], sheetref: true })
  const s2 = svg({ nets: [{ id: 'n2', y: 170, from: 'p', to: 'q', width: 4 }], sheetref: true })
  const ok = run([s1, s2]); assert.equal(ok.code, 0, ok.out); assert.match(ok.out, /2 sheet\(s\)/)
  const single = run(s1); assert.equal(single.code, 1); assert.match(single.out, /missing net: n2/)
  const none = run([s1, s1]); assert.equal(none.code, 1); assert.match(none.out, /missing net: n2/)
})

test('multi-sheet: each sheet must carry a sheetref text', () => {
  const s1 = svg({ nets: [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 8 }], sheetref: true })
  const s2 = svg({ nets: [{ id: 'n2', y: 170, from: 'p', to: 'q', width: 4 }], sheetref: false })
  const r = run([s1, s2]); assert.equal(r.code, 1); assert.match(r.out, /no <text class="sheetref">/)
})

test('regression: older checks still fail (width, arrow, endpoint)', () => {
  assert.match(run(svg({ nets: [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 9 }, { id: 'n2', y: 170, from: 'p', to: 'q', width: 4 }] })).out, /width/)
  assert.match(run(svg().replace('points="200,130 400,130"', 'points="200,130 400,131"')).out, /non-orthogonal|ends at/)
  assert.match(run(svg().replace('data-tip="400,170" points="400,170 389,165 389,175"', 'data-tip="400,170" points="400,170 411,165 411,175"')).out, /arrowhead/)
})

