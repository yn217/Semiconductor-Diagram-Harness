// Instruction §4.3: CLI integration tests. Each defect is injected into an
// otherwise valid input or layout; the CLI must exit 1 and name the rule.
// External layouts go through `check-layout`, which bypasses the layout
// engine so defects the engine would refuse to produce are still judged.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VALIDATORS, overlayMeasure } from '../harness/rules.js'

const tmp = mkdtempSync(join(tmpdir(), 'diagram-cli-'))
const cli = (...args) => spawnSync(process.execPath, ['harness/cli.js', ...args], { encoding: 'utf8' })
const readJSON = (f) => JSON.parse(readFileSync(f))
let n = 0
const fresh = (name) => join(tmp, name + '-' + n++)

// Baseline: a valid generated layout of the 4-lane MAC.
const baseRun = fresh('base')
const gen = cli('generate', 'examples/detail', baseRun)
const base = readJSON(join(baseRun, 'layout.json'))

function checkLayout(mutate) {
  const l = structuredClone(base)
  mutate(l)
  const file = fresh('layout') + '.json'
  writeFileSync(file, JSON.stringify(l))
  const out = fresh('check')
  const r = cli('check-layout', 'examples/detail', file, out)
  return { code: r.status, v: readJSON(join(out, 'validation.json')), stderr: r.stderr }
}
const failed = (v, id) => v.rule_results.find((r) => r.rule_id === id)?.status === 'FAIL'
const route = (l, net, sink) => l.routes.find((r) => r.net_id === net && (!sink || r.sink?.instance_id === sink))

test('baseline: generated layout and its external re-check are BLOCKED (exit 2), not FAIL', () => {
  assert.equal(gen.status, 2, gen.stderr)
  const { code, v } = checkLayout(() => {})
  assert.equal(code, 2)
  assert.equal(v.status, 'BLOCKED')
  assert.deepEqual(v.rule_results.filter((r) => r.status === 'FAIL' && r.severity === 'MUST').map((r) => r.rule_id), [])
})

const cases = [
  ['配線欠落 (missing wire)', ['G02', 'RT-008'], (l) => l.routes.splice(l.routes.indexOf(route(l, 'a0')), 1)],
  ['接続先間違い (wrong destination)', ['RT-001', 'FLOW-001'], (l) => {
    const r = route(l, 'a0')
    r.points[r.points.length - 1] = [...l.port_positions['sel0.b']]
  }],
  ['文字重なり (label on a box)', ['LAY-003'], (l) => {
    const m = l.node_rects.mul0
    Object.assign(route(l, 'a0').label, { x: m.x + 2, y: m.y + 2 })
  }],
  ['枠重なり (frame overlap)', ['G04'], (l) => {
    const m = l.node_rects.mul0
    l.node_rects.prod0 = { ...l.node_rects.prod0, x: m.x + 10, y: m.y + 4 }
  }],
  ['配線の枠貫通 (wire through a box)', ['RT-001', 'G04'], (l) => {
    const r = route(l, 'a0'),
      b = l.node_rects.b0
    const [s, e] = [r.points[0], r.points.at(-1)]
    const cx = b.x + b.w / 2,
      cy = b.y + b.h / 2
    r.points = [s, [s[0] + 10, s[1]], [s[0] + 10, cy], [cx + b.w, cy], [cx + b.w, e[1]], e]
    r.points[2] = [cx - b.w, cy]
    r.points[1] = [cx - b.w, s[1]]
  }],
  ['不正なJunction (junction off its net)', ['G03'], (l) => {
    const r = l.routes.find((x) => x.net_id === 'weight' && x.junction)
    r.junction = [r.junction[0] + 300, r.junction[1]]
    r.points[0] = [...r.junction]
  }],
  ['過剰な余白 (oversized box)', ['CMP-001'], (l) => {
    l.node_rects.mul0 = { ...l.node_rects.mul0, w: l.node_rects.mul0.w + 30 }
  }],
  ['不必要に長い配線 (detour)', ['LAY-002'], (l) => {
    const r = route(l, 'product0')
    const [s, e] = [r.points[0], r.points.at(-1)]
    r.points = [s, [s[0] + 12, s[1]], [s[0] + 12, s[1] - 140], [e[0] - 12, s[1] - 140], [e[0] - 12, e[1]], e]
  }],
  ['SELの0/1選択値の誤り (swapped SEL pins)', ['GL-004'], (l) => {
    const a = l.port_positions['sel0.a'],
      b = l.port_positions['sel0.b']
    l.port_positions['sel0.a'] = b
    l.port_positions['sel0.b'] = a
  }],
  // v0.11 image review: two accumulator outputs drawn on one wire.
  ['FF出力同士の短絡 (two FF outputs on one wire)', ['HG-005', 'HG-006'], (l) => {
    const two = route(l, 'total2', 'pair1'),
      three = route(l, 'total3', 'pair1')
    const s = three.points[0],
      e = three.points.at(-1)
    three.points = [s, [two.points[1][0], s[1]], ...two.points.slice(1, -1), [two.points.at(-2)[0], e[1]], e]
  }],
  ['バス幅ラベル同士の衝突 (bus label on bus label)', ['HG-008'], (l) => {
    const a = route(l, 'a0').label
    Object.assign(route(l, 'b0').label, { x: a.x + 1, y: a.y + 1 })
  }],
]
for (const [name, rules, mutate] of cases)
  test('CLI check-layout detects ' + name, () => {
    const { code, v } = checkLayout(mutate)
    assert.equal(code, 1)
    assert.equal(v.status, 'FAIL')
    for (const id of rules) assert.ok(failed(v, id), id + ' should FAIL')
  })

function copyInput(name, edit) {
  const dir = fresh('input-' + name)
  cpSync('examples/' + name, dir, { recursive: true })
  const f = join(dir, 'circuit.json')
  const c = readJSON(f)
  edit(c)
  writeFileSync(f, JSON.stringify(c))
  return dir
}
test('CLI generate rejects バス幅不一致 (net width ≠ port width) with exit 1', () => {
  const dir = copyInput('detail', (c) => (c.modules[0].nets.find((x) => x.id === 'a0').physical_width_bits = 32))
  const out = fresh('run')
  const r = cli('generate', dir, out)
  assert.equal(r.status, 1)
  assert.equal(readJSON(join(out, 'validation.json')).status, 'FAIL')
})
test('CLI generate rejects 階層境界の接続不一致 (child port width) with exit 1', () => {
  const dir = copyInput('tile', (c) => {
    const child = c.modules.find((m) => m.id !== c.top_module_id && m.ports.length)
    child.ports[0].width_bits += 1
  })
  const r = cli('generate', dir, fresh('run'))
  assert.equal(r.status, 1)
})
test('CLI generate reports FF段数不一致 (3 vs 2 stages) as FF-004 FAIL, exit 1', () => {
  const out = fresh('run')
  const r = cli('generate', 'examples/gates-short', out)
  assert.equal(r.status, 1)
  const v = readJSON(join(out, 'validation.json'))
  assert.ok(failed(v, 'FF-004'))
})
test('CLI overlay rejects 基本図と動作説明図の座標不一致 (tampered base) with exit 1', () => {
  const run = fresh('tamper')
  cpSync(baseRun, run, { recursive: true })
  const f = join(run, 'diagram.svg')
  writeFileSync(f, readFileSync(f, 'utf8').replace(/x="(\d+)/, (m, d) => 'x="' + (Number(d) + 7)))
  assert.equal(cli('overlay', run, fresh('ov'), 'examples/detail/operations.json').status, 1)
  assert.equal(cli('validate', run).status, 1)
})
test('動作説明対象外の経路強調 (arrow on a non-target net) fails SQ-008 / OVL-002', () => {
  const svg = readFileSync(join(baseRun, 'overlays/op-Accumulate.svg'), 'utf8')
  const op = readJSON(join(baseRun, 'overlays/op-Accumulate.json'))
  const ok = { scope: 'dot', id: 'Accumulate', svg, op, ink: '#20344a', accent: '#c54b09' }
  assert.equal(VALIDATORS['SQ-008']({ overlays: [ok] }).status, 'PASS')
  assert.equal(VALIDATORS['OVL-002']({ overlays: [ok] }).status, 'PASS')
  const extra = '<g class="op-arrow" data-net="clip" data-off="10" opacity="0.82"><polyline points="0 0 1 1" fill="none" stroke="#c54b09" stroke-width="6"/></g>'
  const bad = { ...ok, svg: svg.replace('<g id="operation">', '<g id="operation">' + extra) }
  assert.equal(VALIDATORS['SQ-008']({ overlays: [bad] }).status, 'FAIL')
  const dim = { ...ok, svg: svg.replace(/(#base circle\{opacity:)[\d.]+/, '$10.9') }
  assert.equal(VALIDATORS['OVL-002']({ overlays: [dim] }).status, 'FAIL')
  assert.equal(VALIDATORS['OP-007']({ overlays: [dim] }).status, 'FAIL')
})
test('OVL-002 accepts a complete highlighted Net route with its own width range', () => {
  const svg = '<style>#base rect,#base polyline,#base path,#base circle{opacity:0.3}#base text{opacity:0.78}</style>' +
    '<g class="op-arrow op-full-route" data-net="beat0" data-off="10" opacity="0.82"><polyline points="0 0 40 0 40 60" fill="none" stroke="#c54b09" stroke-width="3.5"/></g>'
  const full = { scope: 'DMA2', id: 'pair', svg, op: { steps: [{ net_refs: ['beat0'] }] }, ink: '#20344a', accent: '#c54b09' }
  const measured = overlayMeasure(full)
  assert.equal(measured.arrows, 1)
  assert.deepEqual(measured.full_route_width_px, [3.5])
  assert.deepEqual(measured.untargeted_steps, [])
  assert.equal(VALIDATORS['OVL-002']({ overlays: [full] }).status, 'PASS')
  assert.equal(VALIDATORS['OP-007']({ overlays: [full] }).status, 'PASS')
  assert.equal(VALIDATORS['SQ-008']({ overlays: [full] }).status, 'PASS')
})
test('registry --check reports no drift for the committed registry', () => {
  const r = cli('registry', '--check')
  assert.equal(r.status, 0, r.stdout)
})
