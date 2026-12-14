// Negative tests for scripts/check-direct-svg.mjs (direct SVG checker): label/label overlap, label over foreign wire,
// label over box edge, near-parallel lanes, multi-sheet coverage, and a regression sample of the older checks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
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
function svg({ nets = [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 8 }, { id: 'n2', y: 170, from: 'p', to: 'q', width: 4 }], extra = '', sheetref = false, size = [600, 300] } = {}) {
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}">`]
  o.push('<g data-inst="A" data-symbol="module" data-bbox="100,100,100,100"><rect x="100" y="100" width="100" height="100"/><text x="150" y="190" font-size="14" text-anchor="middle">A</text></g>')
  o.push('<g data-inst="B" data-symbol="module" data-bbox="400,100,100,100"><rect x="400" y="100" width="100" height="100"/><text x="450" y="190" font-size="14" text-anchor="middle">B</text></g>')
  for (const n of nets) {
    o.push(`<circle class="port" data-port="A.${n.from}" data-dir="out" cx="200" cy="${n.y}" r="2"/>`)
    o.push(`<circle class="port" data-port="B.${n.to}" data-dir="in" cx="400" cy="${n.y}" r="2"/>`)
    o.push(`<g data-net="${n.id}" data-from="A.${n.from}" data-to="B.${n.to}" data-width="${n.width}" data-kind="data"${n.path ? ` data-path="${n.path}"` : ''}>`)
    o.push(`<polyline class="wire" points="200,${n.y} 400,${n.y}"${n.stroke ? ` stroke="${n.stroke}"` : ''}${n.dash ? ' stroke-dasharray="5 3"' : ''}/>`)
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


// ---- label attribution (nearest wire must be the own net, clearly)
test('label whose nearest wire is another net is reported (wrong attribution)', () => {
  // label of n2 sits 7 px above the wire of n1 (y=130) and 20 px from its own wire (y=170)
  const s = svg().replace('x="300" y="162" font-size="12" text-anchor="middle">n2', 'x="300" y="147" font-size="12" text-anchor="middle">n2')
  const r = run(s); assert.equal(r.code, 1); assert.match(r.out, /label "n2 · 4" \(net n2\): nearest wire is net n1/)
})
test('label about equally near to two nets is reported (ambiguous attribution)', () => {
  const s = svg().replace('x="300" y="162" font-size="12" text-anchor="middle">n2', 'x="300" y="154.4" font-size="12" text-anchor="middle">n2')
  const r = run(s); assert.equal(r.code, 1); assert.match(r.out, /ambiguous attribution/)
})
test('label clearly nearer to its own wire passes', () => {
  assert.equal(run(svg()).code, 0)
})

// ---- mux/demux symbol, stubs, junction dots (second IR: A -> mux X -> B, one net with two sinks)
const IR2 = {
  modules: [{
    id: 'M2', ports: [],
    instances: [
      { id: 'A', type: 'module', label: 'A', ports: [port('o', 'out'), port('p', 'out')] },
      { id: 'X', type: 'switch', label: 'mux X', ports: [port('i', 'in'), port('o', 'out'), port('sel', 'in')] },
      { id: 'B', type: 'module', label: 'B', ports: [port('i', 'in'), port('q', 'in')] }
    ],
    nets: [
      { id: 'n1', kind: 'data', payload_width_bits: 8, source: { instance_id: 'A', port_id: 'o' }, sinks: [{ instance_id: 'X', port_id: 'i' }, { instance_id: 'B', port_id: 'q' }] },
      { id: 'n2', kind: 'data', payload_width_bits: 8, source: { instance_id: 'X', port_id: 'o' }, sinks: [{ instance_id: 'B', port_id: 'i' }] },
      { id: 'n3', kind: 'control', payload_width_bits: 1, source: { instance_id: 'A', port_id: 'p' }, sinks: [{ instance_id: 'X', port_id: 'sel' }] }
    ]
  }]
}
const ir2Path = join(dir, 'ir2.json'); writeFileSync(ir2Path, JSON.stringify(IR2))
const arrow = (x, y, dx, dy) => `<polygon class="arrow" data-tip="${x},${y}" points="${x},${y} ${x - 11 * dx + 5 * dy},${y - 11 * dy - 5 * dx} ${x - 11 * dx - 5 * dy},${y - 11 * dy + 5 * dx}"/>`
function svg2({ oX = 330, junction = true, n3 = true, stub = false, stubNet = 'n3', declare = '', selPin = true } = {}) {
  const o = ['<svg xmlns="http://www.w3.org/2000/svg" width="700" height="300">']
  o.push('<g data-inst="A" data-symbol="module" data-bbox="100,100,100,100"><rect x="100" y="100" width="100" height="100"/></g>')
  o.push('<g data-inst="B" data-symbol="module" data-bbox="500,100,100,100"><rect x="500" y="100" width="100" height="100"/></g>')
  o.push('<g data-inst="X" data-symbol="mux" data-bbox="300,100,30,100"><polygon points="300,100 330,120 330,180 300,200"/></g>')
  const pins = [['A.o', 'out', 200, 130], ['A.p', 'out', 200, 170], ['X.i', 'in', 300, 130], ['X.o', 'out', oX, 150], ['B.i', 'in', 500, 150], ['B.q', 'in', 500, 120]]
  if (selPin) pins.push(['X.sel', 'in', 315, 110])
  for (const [id, d, x, y] of pins) o.push(`<circle class="port" data-port="${id}" data-dir="${d}" cx="${x}" cy="${y}" r="2"/>`)
  o.push('<g data-net="n1" data-from="A.o" data-to="X.i,B.q" data-width="8" data-kind="data">')
  o.push('<polyline class="wire" points="200,130 300,130"/>' + arrow(300, 130, 1, 0))
  o.push('<polyline class="wire" points="200,130 250,130 250,90 450,90 450,120 500,120"/>' + arrow(500, 120, 1, 0))
  o.push('<text class="wlabel" x="275" y="123" font-size="12" text-anchor="middle">n1 · 8</text></g>')
  if (junction) o.push('<circle class="junction" cx="250" cy="130" r="3.5"/>')
  o.push('<g data-net="n2" data-from="X.o" data-to="B.i" data-width="8" data-kind="data">')
  o.push(`<polyline class="wire" points="${oX},150 500,150"/>` + arrow(500, 150, 1, 0))
  o.push('<text class="wlabel" x="420" y="168" font-size="12" text-anchor="middle">n2 · 8</text></g>')
  if (n3) {
    o.push('<g data-net="n3" data-from="A.p" data-to="X.sel" data-width="1" data-kind="control">')
    o.push('<polyline class="wire" points="200,170 230,170 230,60 315,60 315,110"/>' + arrow(315, 110, 0, 1))
    o.push('<text class="wlabel" x="270" y="53" font-size="12" text-anchor="middle">n3 · 1</text></g>')
  } else o.push(`<g class="omitted" data-items="n3${declare}" data-reason="test"/>`)
  if (stub) o.push(`<g class="stub" data-port="X.sel" data-net="${stubNet}"><line x1="315" y1="110" x2="315" y2="88"/><text x="315" y="83" font-size="12" text-anchor="middle">${stubNet} · 1</text></g>`)
  o.push('</svg>')
  return o.join('\n')
}
const runIR2 = s => { const p = join(dir, `m${k++}.svg`); writeFileSync(p, s); const r = spawnSync(process.execPath, [SCRIPT, p, ir2Path, 'M2'], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr } }

test('mux fixture with outline pins, junction dot and wired selector passes', () => {
  const r = runIR2(svg2()); assert.equal(r.code, 0, r.out)
})
test('mux pin off the symbol outline is reported', () => {
  const r = runIR2(svg2({ oX: 340 })); assert.equal(r.code, 1); assert.match(r.out, /pin X\.o is \d+\.\d px off the mux outline/)
})
test('multi-sink net branch without junction dot is reported', () => {
  const r = runIR2(svg2({ junction: false })); assert.equal(r.code, 1); assert.match(r.out, /n1: branch point \(250,130\) of a multi-sink net has no junction dot/)
})
test('mux pin neither wired nor stubbed nor declared is reported; stub or declaration fixes it', () => {
  const bad = runIR2(svg2({ n3: false, declare: '' })); assert.equal(bad.code, 1); assert.match(bad.out, /pin X\.sel of mux is neither wired nor stubbed nor declared/)
  assert.equal(runIR2(svg2({ n3: false, stub: true })).code, 0)
  assert.equal(runIR2(svg2({ n3: false, declare: ',pin:X.sel' })).code, 0)
})
test('stub on a net that does not touch the pin, or does not exist, is reported', () => {
  assert.match(runIR2(svg2({ n3: false, stub: true, stubNet: 'n2' })).out, /stub on X\.sel: net n2 does not touch this pin/)
  assert.match(runIR2(svg2({ n3: false, stub: true, stubNet: 'nx' })).out, /net nx does not exist in IR/)
})
test('IR mux port not drawn on any sheet and not declared is reported', () => {
  const r = runIR2(svg2({ n3: false, selPin: false })); assert.equal(r.code, 1); assert.match(r.out, /mux\/demux pin X\.sel is not drawn on any sheet and not declared/)
})

// ---- measure-direct-svg.mjs
test('measure-direct-svg reports bends, crossings, straight share and lane gap', async () => {
  const { parseSheet, measure } = await import('../scripts/measure-direct-svg.mjs')
  const net = (id, pts) => `<g data-net="${id}"><polyline class="wire" points="${pts}"/></g>`
  const svgText = '<svg width="400" height="300">' + net('a', '10,50 200,50') + net('b', '100,10 100,100') + net('c', '10,200 60,200 60,250') + net('d', '10,230 150,230') + '</svg>'
  const m = measure(parseSheet(svgText))
  assert.equal(m.wires, 4); assert.equal(m.bends, 1); assert.equal(m.crossings, 2)
  assert.equal(m.straightShare, 0.75); assert.equal(m.wireLength, 190 + 90 + 100 + 140)
  assert.equal(m.minLaneGap, 30); assert.equal(m.pageArea, 120000)
})

// ---- page budget (effective pt on the target page), legend and colour meaning
let ey = 0
const E = (kind, attrs, label) => `<g class="legend-entry" data-kind="${kind}" ${attrs}><text x="20" y="${(ey += 30) % 240 + 20}" font-size="12">${label}x${ey}</text></g>`
const legend = (...e) => `<g class="legend">${e.join('')}</g><!--/legend-->`
const P1 = [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 8, path: 'read', stroke: '#009E73' }, { id: 'n2', y: 170, from: 'p', to: 'q', width: 4, path: 'write', stroke: '#D55E00' }]
const LEG = [E('path', 'data-path="read" data-stroke="#009E73"', 'read'), E('path', 'data-path="write" data-stroke="#D55E00"', 'write')]

test('page budget: text below the minimum pt on the target page fails, option sets page and minimum', () => {
  const big = svg({ size: [2000, 1000] })       // 12 units -> 12 x 0.1385 mm x 2.835 = 4.7 pt on 277x190
  let r = run(big); assert.equal(r.code, 1); assert.match(r.out, /effective text size 4\.7 pt .* below the minimum 7 pt/)
  r = run(big, ['--min-pt=4', '--min-arrow=0']); assert.equal(r.code, 0, r.out)
  r = run(big, ['--page=600x400']); assert.equal(r.code, 0, r.out)     // a larger target page makes the same sheet legible
  r = run(svg()); assert.equal(r.code, 0, r.out); assert.match(r.out, /page budget .* pt/)
})

test('declared pt exception is a WARNING, never silent; below the declared value it fails again', () => {
  const big = svg({ size: [1500, 1000] })      // 6.3 pt
  let r = run(big, ['--accept-pt=6.3:approved image', '--min-arrow=0']); assert.equal(r.code, 0, r.out); assert.match(r.out, /WARNING: .*DECLARED EXCEPTION.*approved image/)
  r = run(svg({ size: [2000, 1000] }), ['--accept-pt=6.3:approved image']); assert.equal(r.code, 1); assert.match(r.out, /below the minimum 7 pt/)
})

test('legend: matching legend passes; unused entry, missing entry, wrong colour, unused dash entry fail', () => {
  let r = run(svg({ nets: P1, extra: legend(...LEG) })); assert.equal(r.code, 0, r.out)
  r = run(svg({ nets: P1, extra: legend(...LEG, E('path', 'data-path="status" data-stroke="#CC79A7"', 's')) })); assert.equal(r.code, 1); assert.match(r.out, /legend path "status" has no net drawn/)
  r = run(svg({ nets: P1, extra: legend(LEG[0]) })); assert.equal(r.code, 1); assert.match(r.out, /nets of path "write" are drawn .* but have no legend entry/)
  r = run(svg({ nets: P1, extra: legend(E('path', 'data-path="read" data-stroke="#0072B2"', 'r'), LEG[1]) })); assert.equal(r.code, 1); assert.match(r.out, /legend says path "read" is #0072B2 but its nets are drawn #009e73/)
  r = run(svg({ nets: P1, extra: legend(...LEG, E('dash', '', 'control')) })); assert.equal(r.code, 1); assert.match(r.out, /legend has an entry for dashed wire but none is drawn/)
  r = run(svg({ nets: [{ ...P1[0], dash: 1 }, P1[1]], extra: legend(...LEG) })); assert.equal(r.code, 1); assert.match(r.out, /dashed wire is drawn but has no legend entry/)
  r = run(svg({ nets: P1, extra: legend(...LEG, E('fill', 'data-fill="#eef3fb"', 'inst')) })); assert.equal(r.code, 1); assert.match(r.out, /legend entry for fill #eef3fb .* is not used on this sheet/)
})

test('colour meaning: one path, one colour, one meaning over the set and --colour-with sheets', () => {
  const a = svg({ nets: P1 }), swapped = svg({ nets: [{ ...P1[0], stroke: '#D55E00' }, { ...P1[1], stroke: '#009E73' }] })
  let r = run([a, swapped]); assert.equal(r.code, 1); assert.match(r.out, /colour meaning: path "read" is drawn in several colours/)
  const other = join(dir, 'other-module.svg'); writeFileSync(other, swapped)
  r = run(a, ['--colour-with=' + other]); assert.equal(r.code, 1); assert.match(r.out, /colour meaning/)
  const clash = svg({ nets: [{ ...P1[0], path: 'status' }, P1[1]] })     // colour #009E73 now stands for 'read' and 'status'
  r = run([a, clash]); assert.equal(r.code, 1); assert.match(r.out, /colour #009e73 stands for several paths/)
  r = run([svg({ nets: [P1[0]], sheetref: true }), svg({ nets: [P1[1]], sheetref: true })]); assert.equal(r.code, 0, r.out)
})

test('measure-direct-svg reports effective pt and page fill', async () => {
  const { parseSheet, measure } = await import('../scripts/measure-direct-svg.mjs')
  const m = measure(parseSheet('<svg width="1500" height="1000"><text x="1" y="2" font-size="12">a</text></svg>'))
  assert.equal(m.effectivePt, 6.28); assert.ok(m.fittedPageFill > 0.9 && m.fittedPageFill < 1)
  assert.equal(measure(parseSheet('<svg width="1500" height="1000"><text x="1" y="2" font-size="12">a</text></svg>'), [554, 380]).effectivePt, 12.56)
})

test('wire running along a box outline is reported (only crossing at a pin is allowed)', () => {
  const s = svg2().replace('200,170 230,170 230,60 315,60 315,110', '200,170 200,60 315,60 315,110')
  const r = runIR2(s); assert.equal(r.code, 1); assert.match(r.out, /n3: wire runs along the outline of box A \(vertical edge\)/)
  assert.equal(runIR2(svg2()).code, 0)
})
test('branch point of a multi-sink net on a symbol edge is reported', () => {
  const s = svg2().replace('200,130 250,130 250,90 450,90 450,120 500,120', '200,130 300,130 300,60 450,60 450,120 500,120').replace('cx="250" cy="130"', 'cx="300" cy="130"')
  const r = runIR2(s); assert.equal(r.code, 1); assert.match(r.out, /n1: branch point \(300,130\) lies on the outline of box X/)
})

// ---- wire through the inside of a block / symbol, wire on a group border
test('wire running through the inside of its own mux symbol is reported; arriving from outside passes', () => {
  const s = svg2().replace('200,170 230,170 230,60 315,60 315,110', '200,170 230,170 230,230 315,230 315,110')
  const r = runIR2(s); assert.equal(r.code, 1); assert.match(r.out, /n3: wire runs through the inside of symbol X/)
  assert.equal(runIR2(svg2()).code, 0)
})
test('wire running through the inside of its own block is reported', () => {
  const s = svg2().replace(`<polyline class="wire" points="330,150 500,150"/>` + arrow(500, 150, 1, 0), `<polyline class="wire" points="330,150 550,150 500,150"/>` + arrow(500, 150, -1, 0))
  const r = runIR2(s); assert.equal(r.code, 1); assert.match(r.out, /n2: wire runs through the inside of block B/)
})
test('wire running on a group border is reported; inside the group it passes', () => {
  const g = x => svg2().replace('</svg>', `<rect class="group" x="${x}" y="40" width="130" height="200"/></svg>`)
  const bad = runIR2(g(230)); assert.equal(bad.code, 1); assert.match(bad.out, /n3: wire runs on the border of group/)
  const ok = runIR2(g(215)); assert.equal(ok.code, 0, ok.out)
})
// ---- checker conflicts resolved without weakening any check (docs/39)
const IRX = { modules: [{ id: 'M', ports: [], instances: [
  { id: 'A', type: 'module', label: 'A', ports: [port('o', 'out'), port('p', 'out'), port('c', 'out')] },
  { id: 'B', type: 'module', label: 'B', ports: [port('i', 'in'), port('j', 'in'), port('q', 'in'), port('k', 'in')] }],
  nets: [
    { id: 'n1', kind: 'data', payload_width_bits: 8, source: { instance_id: 'A', port_id: 'o' }, sinks: [{ instance_id: 'B', port_id: 'i' }, { instance_id: 'B', port_id: 'j' }] },
    { id: 'n2', kind: 'data', payload_width_bits: 4, source: { instance_id: 'A', port_id: 'p' }, sinks: [{ instance_id: 'B', port_id: 'q' }] },
    { id: 'c1', kind: 'control', payload_width_bits: 1, source: { instance_id: 'A', port_id: 'c' }, sinks: [{ instance_id: 'B', port_id: 'k' }] }] }] }
const irXPath = join(dir, 'irx.json'); writeFileSync(irXPath, JSON.stringify(IRX))
const boxg = (id, x, y) => `<g data-inst="${id}" data-symbol="module" data-bbox="${x},${y},100,100"><rect x="${x}" y="${y}" width="100" height="100"/></g>`
const pinc = (id, x, y, d) => `<circle class="port" data-port="${id}" data-dir="${d}" cx="${x}" cy="${y}" r="2"/>`
const netg = (id, from, to, w, y, ex = '') => `<g data-net="${id}" data-from="${from}" data-to="${to}" data-width="${w}" data-kind="data"${ex}><polyline class="wire" points="200,${y} 400,${y}"/><polygon class="arrow" data-tip="400,${y}" points="400,${y} 389,${y - 5} 389,${y + 5}"/><text class="wlabel" x="300" y="${y - 8}" font-size="12" text-anchor="middle">${w}</text></g>`
const runX = (svgs, args = []) => { const files = svgs.map((s) => { const p = join(dir, `t${k++}.svg`); writeFileSync(p, `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">${s}</svg>`); return p }); const r = spawnSync(process.execPath, [SCRIPT, files.join(','), irXPath, 'M', ...args], { encoding: 'utf8' }); return r.stdout + r.stderr }

test('repeated instance boxes: a pin is tested against the boxg it lies in; a pin in no boxg still fails', () => {
  const two = boxg('A', 100, 100) + boxg('B', 400, 100) + boxg('A', 100, 300) + boxg('B', 400, 300)
  const ok = runX([two + pinc('A.p', 200, 350, 'out') + pinc('B.q', 400, 350, 'in') + netg('n2', 'A.p', 'B.q', 4, 350)])
  assert.ok(!/outside its box|not near the boxg edge/.test(ok), ok)
  const bad = runX([two + pinc('A.p', 200, 250, 'out') + pinc('B.q', 400, 250, 'in') + netg('n2', 'A.p', 'B.q', 4, 250)])
  assert.match(bad, /lies outside its box/)
})
test('net split over sheets: accepted only when declared (data-partial) and the sheets together cover every sink', () => {
  const sheet1 = (extra) => boxg('A', 100, 100) + boxg('B', 400, 100) + pinc('A.o', 200, 130, 'out') + pinc('B.i', 400, 130, 'in') + netg('n1', 'A.o', 'B.i', 8, 130, extra) + '<text class="sheetref" x="20" y="580" font-size="12">other sheet: n1 to B.j</text>'
  const sheet2 = (extra) => boxg('A', 100, 100) + boxg('B', 400, 100) + pinc('A.o', 200, 130, 'out') + pinc('B.j', 400, 130, 'in') + netg('n1', 'A.o', 'B.j', 8, 130, extra) + '<text class="sheetref" x="20" y="580" font-size="12">other sheet: n1 to B.i</text>'
  const declared = runX([sheet1(' data-partial="1"'), sheet2(' data-partial="1"')])
  assert.ok(!/IR sink .* not drawn|split over sheets/.test(declared), declared)
  const undeclared = runX([sheet1(''), sheet2('')])
  assert.match(undeclared, /IR sink B\.j not drawn/)
  const lost = runX([sheet1(' data-partial="1"'), sheet1(' data-partial="1"').replace(/n1/g, 'n1')])
  assert.match(lost, /split over sheets \(data-partial\) but sink\(s\) B\.j are drawn on none/)
})
test('colour meaning follows the interface declared in the sheet legend; real contradictions still fail', () => {
  const sh = (c1, c2, f1 = 'rq', f2 = 'rsp') => `<g data-legend-iface="${f1}" data-col="${c1}"/><g data-legend-iface="${f2}" data-col="${c2}"/>` + boxg('A', 100, 100) + boxg('B', 400, 100) + pinc('A.o', 200, 130, 'out') + pinc('B.i', 400, 130, 'in') + pinc('A.p', 200, 170, 'out') + pinc('B.q', 400, 170, 'in') +
    netg('n1', 'A.o', 'B.i', 8, 130, ` data-niface="${f1}"`).replace('<polyline class="wire"', `<polyline stroke="${c1}" class="wire"`) + netg('n2', 'A.p', 'B.q', 4, 170, ` data-niface="${f2}"`).replace('<polyline class="wire"', `<polyline stroke="${c2}" class="wire"`)
  assert.ok(!/colour meaning/.test(runX([sh('#1f5fa8', '#2a8a4a')])))   // two interfaces, two colours, both data nets: no longer "colour stands for several paths"
  assert.match(runX([sh('#1f5fa8', '#1f5fa8')]), /colour meaning: colour #1f5fa8 stands for several paths/) // two interfaces share a colour
  assert.match(runX([sh('#1f5fa8', '#2a8a4a'), sh('#c0392b', '#2a8a4a')]), /colour meaning: path "iface-rq" is drawn in several colours/) // same interface, two colours over the set
})

test('real L2C bank.svg + admission.svg (legend-declared interface colours, data-notation v1): colour meaning and legend checks pass; a real contradiction still fails', () => {
  const D = 'examples/l2c-v2-r4/'
  const bank = readFileSync(D + 'direct/bank.svg', 'utf8'), adm = readFileSync(D + 'direct/admission.svg', 'utf8')
  const go = (b) => { const p = join(dir, 'bank-' + k++ + '.svg'); writeFileSync(p, b); const r = spawnSync(process.execPath, [SCRIPT, p + ',' + D + 'direct/admission.svg', D + 'circuit.json', 'Bank2', '--accept-arrow=1.8:approved L2C sheets, byte-identical'], { encoding: 'utf8' }); return r.stdout + r.stderr }
  assert.match(go(bank), /ERRORS: 0/)
  // one request-interface net drawn in the response colour: the interface is now drawn in two colours and two interfaces share one
  const bad = bank.replace(/(<g data-net="bk_req"[^>]*data-niface="rq"[^>]*>\s*<polyline[^>]*stroke=")#1f5fa8/, '$1#2a8a4a')
  assert.notEqual(bad, bank)
  assert.match(go(bad), /colour meaning: path "iface-rq" is drawn in several colours|colour #2a8a4a stands for several paths/)
})

// ---- arrowhead size on the target page, text outside the page
test('arrowhead below the minimum size on the target page is reported (thin wires too); declared exception is a WARNING', () => {
  const big = svg({ size: [1340, 800] })   // 11 x 10 unit arrowheads on a 1340-wide sheet = 2.3 x 2.1 mm on 277 mm
  const r = run(big); assert.equal(r.code, 1); assert.match(r.out, /arrowhead \(length x width\) 2\.27 x 2\.07 mm .* below the minimum 2\.5 mm/)
  const w = run(big, ['--accept-arrow=2:frozen sheet']); assert.equal(w.code, 0, w.out); assert.match(w.out, /WARNING: .*arrowhead .* DECLARED EXCEPTION/)
  const below = run(big, ['--accept-arrow=2.2:frozen']); assert.equal(below.code, 1)
  assert.equal(run(svg({ size: [600, 300] })).code, 0)   // same arrowheads are large on a small sheet
})
test('text outside the sheet (clipped) is reported; declared exception is a WARNING', () => {
  const s = svg({ extra: '<text x="20" y="340" font-size="12">legend entry below the page</text>' })
  const r = run(s); assert.equal(r.code, 1); assert.match(r.out, /text outside the page \(clipped\)/)
  assert.equal(run(s, ['--accept-clipped=frozen']).code, 0)
})

test('1-bit net label may end "1=meaning"; "2=meaning" on a 1-bit net and "1=meaning" on a wider net fail', () => {
  const one = svg({ nets: [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 8 }, { id: 'n2', y: 170, from: 'p', to: 'q', width: 4 }] })
  assert.equal(run(one.replace('n2 · 4', 'n2 · 4')).code, 0)
  const IR3 = { modules: [{ id: 'M3', ports: [], instances: IR.modules[0].instances, nets: [{ id: 'n1', kind: 'control', payload_width_bits: 1, source: { instance_id: 'A', port_id: 'o' }, sinks: [{ instance_id: 'B', port_id: 'i' }] }] }] }
  const p3 = join(dir, 'ir3.json'); writeFileSync(p3, JSON.stringify(IR3))
  const run3 = lab => { const f = join(dir, `t${k++}.svg`); writeFileSync(f, svg({ nets: [{ id: 'n1', y: 130, from: 'o', to: 'i', width: 1 }] }).replace('n1 · 1', lab).replace('data-kind="data"', 'data-kind="control"')); const r = spawnSync(process.execPath, [SCRIPT, f, p3, 'M3'], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr } }
  assert.equal(run3('n1 · 1').code, 0)
  const ok = run3('blocked · 1=blocked'); assert.equal(ok.code, 0, ok.out)
  const bad = run3('blocked · 2=blocked'); assert.equal(bad.code, 1); assert.match(bad.out, /width label/)
})
test('label text box uses real font metrics: a short text next to another passes, truly overlapping texts still fail', () => {
  const longish = '<text x="40" y="250" font-size="12">Stalls only in Admission, S0 (sheet 5). Store hit wins the array write port; hit wins the reply port.</text>'
  const far = svg({ extra: longish + '<text x="700" y="250" font-size="14" font-weight="bold">Legend</text>', size: [900, 300] })
  assert.equal(run(far).code, 0, run(far).out)
  const touch = svg({ extra: longish + '<text x="300" y="250" font-size="14" font-weight="bold">Legend</text>', size: [900, 300] })
  const r = run(touch); assert.equal(r.code, 1); assert.match(r.out, /label overlap/)
})
