// Hard gate (docs/30): negative cases reproduce the defects found in the
// v0.11 image review; positive cases keep a legal broadcast, a legal
// crossing and legal dots from being flagged.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeRun } from '../harness/run.js'
import { drawingGate, hardGate } from '../harness/hardgate.js'
import { render, svg } from '../harness/render.js'
import { inspect } from '../harness/model.js'
import { automatic } from '../harness/hierarchy.js'
import { planView, parseView } from '../harness/view.js'
import { measureAll, VALIDATORS } from '../harness/rules.js'

// Two FFs feed one adder; the adder output is broadcast to two sinks; a
// fifth net crosses the adder inputs at right angles.
const port = (id, direction) => ({ id, direction, kind: 'data', width_bits: 16 })
const top = {
  id: 'fixture',
  name: 'Hard gate fixture',
  instances: [
    { id: 'A', label: 'FF A', type: 'register', ports: [port('q', 'out')] },
    { id: 'B', label: 'FF B', type: 'register', ports: [port('q', 'out')] },
    { id: 'C', label: 'ADD', type: 'compute', ports: [port('a', 'in'), port('b', 'in'), port('y', 'out')] },
    { id: 'E', label: 'Src', type: 'register', ports: [port('q', 'out')] },
    { id: 'F', label: 'F', type: 'register', ports: [port('d', 'in')] },
    { id: 'G', label: 'G', type: 'register', ports: [port('d', 'in')] },
    { id: 'H', label: 'H', type: 'register', ports: [port('d', 'in')] },
  ],
  groups: [{ id: 'grp', label: 'Lane', member_ids: ['B'] }],
  nets: [
    { id: 'n1', kind: 'data', physical_width_bits: 16, source: { instance_id: 'A', port_id: 'q' }, sinks: [{ instance_id: 'C', port_id: 'a' }] },
    { id: 'n2', kind: 'data', physical_width_bits: 16, source: { instance_id: 'B', port_id: 'q' }, sinks: [{ instance_id: 'C', port_id: 'b' }] },
    { id: 'n3', kind: 'data', physical_width_bits: 16, source: { instance_id: 'C', port_id: 'y' }, sinks: [{ instance_id: 'F', port_id: 'd' }, { instance_id: 'G', port_id: 'd' }] },
    { id: 'n4', kind: 'data', physical_width_bits: 16, source: { instance_id: 'E', port_id: 'q' }, sinks: [{ instance_id: 'H', port_id: 'd' }] },
  ],
}
const lab = (cx, cy) => ({ x: cx - 8, y: cy - 7, w: 16, h: 14 })
const base = () => ({
  schema_version: '0.1',
  id: 'fixture',
  circuit_revision: 'test',
  units: 'px',
  view_kind: 'datapath',
  node_rects: {
    A: { x: 0, y: 0, w: 60, h: 40 },
    B: { x: 0, y: 100, w: 60, h: 40 },
    C: { x: 200, y: 40, w: 60, h: 60 },
    E: { x: 140, y: -80, w: 60, h: 30 },
    F: { x: 330, y: 0, w: 60, h: 40 },
    G: { x: 330, y: 100, w: 60, h: 40 },
    H: { x: 140, y: 180, w: 60, h: 30 },
  },
  group_rects: { grp: { x: -10, y: 80, w: 80, h: 70 } },
  heading_rects: { grp: { x: -5, y: 82, w: 30, h: 14 } },
  port_positions: {
    'A.q': [60, 20],
    'B.q': [60, 120],
    'C.a': [200, 60],
    'C.b': [200, 80],
    'C.y': [260, 70],
    'F.d': [330, 20],
    'G.d': [330, 120],
    'E.q': [170, -50],
    'H.d': [170, 180],
  },
  routes: [
    { net_id: 'n1', points: [[60, 20], [130, 20], [130, 60], [200, 60]], stroke: 2.4, label: lab(95, 11) },
    { net_id: 'n2', points: [[60, 120], [130, 120], [130, 80], [200, 80]], stroke: 2.4, label: lab(95, 111) },
    { net_id: 'n3', sink: { instance_id: 'F', port_id: 'd' }, points: [[260, 70], [300, 70], [300, 20], [330, 20]], stroke: 2.4, label: lab(280, 61) },
    { net_id: 'n3', sink: { instance_id: 'G', port_id: 'd' }, junction: [300, 70], points: [[300, 70], [300, 120], [330, 120]], stroke: 2.4, label: lab(315, 111) },
    { net_id: 'n4', points: [[170, -50], [170, 180]], stroke: 2.4, label: lab(183, -25) },
  ],
})
const gate = (l) => drawingGate(top, l)
const rules = (r) => new Set(r.violations.map((v) => v.rule))
const mutate = (f) => {
  const l = base()
  f(l)
  return gate(l)
}
const route = (l, id, sink) => l.routes.find((r) => r.net_id === id && (!sink || r.sink?.instance_id === sink))

test('HG-001 HG-002 HG-003 HG-004 HG-005 HG-006 HG-007 HG-008 positive: legal broadcast with a dot, legal crossings and labels pass every HG rule', () => {
  const r = gate(base())
  assert.deepEqual(r.violations, [])
  assert.equal(r.legal, true)
})

test('HG-005/HG-006 reject: complete overlap of different nets (FF output short)', () => {
  // n2 runs up over the whole vertical of n1.
  const r = mutate((l) => (route(l, 'n2').points = [[60, 120], [130, 120], [130, 10], [150, 10], [150, 80], [200, 80]]))
  assert.ok(rules(r).has('HG-005') && rules(r).has('HG-006'))
  assert.ok(r.violations.some((v) => v.rule === 'HG-006' && /短絡/.test(v.message)))
})

test('HG-005/HG-006 reject: partial overlap of different nets', () => {
  const r = mutate((l) => (route(l, 'n2').points = [[60, 120], [130, 120], [130, 40], [150, 40], [150, 80], [200, 80]]))
  assert.ok(r.violations.some((v) => v.rule === 'HG-005' && /線分重複/.test(v.message)))
  assert.ok(rules(r).has('HG-006'))
})

test('HG-003/HG-005/HG-006 reject: illegal T connection and dot of one net on another net', () => {
  // The G branch of n3 starts on n2 instead of on n3.
  const r = mutate((l) => {
    const b = route(l, 'n3', 'G')
    b.junction = [100, 120]
    b.points = [[100, 120], [100, 160], [310, 160], [310, 120], [330, 120]]
  })
  assert.ok(rules(r).has('HG-003'))
  assert.ok(r.violations.some((v) => v.rule === 'HG-005' && /接続点/.test(v.message)))
  assert.ok(rules(r).has('HG-006'))
})

test('HG-005 reject: corner of one net touching another net (T without dot)', () => {
  const r = mutate((l) => (route(l, 'n2').points = [[60, 120], [100, 120], [100, 20], [115, 20], [115, 80], [200, 80]]))
  assert.ok(rules(r).has('HG-005'))
})

test('HG-001 reject: missing adder input and missing resource', () => {
  let r = mutate((l) => (l.routes = l.routes.filter((x) => x.net_id !== 'n2')))
  assert.ok(r.violations.some((v) => v.rule === 'HG-001' && /接続の欠落/.test(v.message)))
  r = mutate((l) => delete l.node_rects.H)
  assert.ok(r.violations.some((v) => v.rule === 'HG-001' && /資源/.test(v.message)))
})

test('HG-004/HG-003 reject: wire through a symbol and into a port from inside', () => {
  const r = mutate((l) => (route(l, 'n1').points = [[60, 20], [230, 20], [230, 60], [200, 60]]))
  assert.ok(rules(r).has('HG-004'))
  assert.ok(rules(r).has('HG-003'))
})

test('HG-004 reject: arrow head pushed into a symbol and a junction inside a symbol', () => {
  // H grows upwards over the arrow head of n4 (the port stays where it was).
  let r = mutate((l) => Object.assign(l.node_rects.H, { y: 174, h: 36 }))
  assert.ok(r.violations.some((v) => v.rule === 'HG-004' && /矢印が記号に食い込む H/.test(v.message)))
  // C widens over the branch point of n3.
  r = mutate((l) => Object.assign(l.node_rects.C, { w: 120 }))
  assert.ok(r.violations.some((v) => v.rule === 'HG-004' && /接続点が記号内部 C/.test(v.message)))
})

test('HG generate output: an HG FAIL writes only rejected/ evidence and fails; a pass writes the run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hg-run-'))
  const files = (status) => ({
    'validation.json': JSON.stringify({ status: status === 'FAIL' ? 'FAIL' : 'BLOCKED', rule_results: [{ rule_id: 'HG-006', status, affected_ids: ['dot: total2+total3 short'] }] }),
    'review.md': '# review',
    'layout.json': '{}',
    'diagram.svg': '<svg/>',
  })
  const bad = join(dir, 'bad')
  assert.throws(() => writeRun(bad, files('FAIL')), /hard gate: HG-006/)
  assert.ok(existsSync(join(bad, 'rejected', 'diagram.svg')) && existsSync(join(bad, 'rejected', 'validation.json')))
  assert.ok(!existsSync(join(bad, 'diagram.svg')))
  const good = join(dir, 'good')
  writeRun(good, files('PASS'))
  assert.ok(existsSync(join(good, 'diagram.svg')) && !existsSync(join(good, 'rejected')))
})

test('HG-002 reject: diagonal wire', () => {
  const r = mutate((l) => (route(l, 'n1').points = [[60, 20], [200, 60]]))
  assert.ok(r.violations.some((v) => v.rule === 'HG-002' && /斜め/.test(v.message)))
})

test('HG-008 reject: label/label, group name/symbol and bus label/symbol collisions', () => {
  let r = mutate((l) => (route(l, 'n2').label = lab(97, 13)))
  assert.ok(r.violations.some((v) => v.rule === 'HG-008' && /バス幅ラベル「16」とバス幅ラベル/.test(v.message)))
  r = mutate((l) => {
    l.node_rects.B.y = 84
    l.port_positions['B.q'] = [60, 120]
  })
  assert.ok(r.violations.some((v) => v.rule === 'HG-008' && /Lane/.test(v.message) && /記号 B/.test(v.message)))
  r = mutate((l) => (route(l, 'n1').label = lab(228, 70)))
  assert.ok(r.violations.some((v) => v.rule === 'HG-008' && /記号 C/.test(v.message)))
})

test('HG-007 reject: SVG that differs from the layout (moved wire, extra dot)', () => {
  const l = base()
  const s = svg(render(top, l))
  assert.equal(hardGate(top, l, s).legal, true)
  const moved = s.replace('points="60,20 130,20', 'points="60,20 140,20')
  assert.ok(hardGate(top, l, moved).violations.some((v) => v.rule === 'HG-007' && /経路/.test(v.message)))
  const dot = s.replace('</svg>', '<circle cx="170" cy="60" r="4" fill="#000"/></svg>')
  assert.ok(hardGate(top, l, dot).violations.some((v) => v.rule === 'HG-007' && /接続ドット/.test(v.message)))
})

test('HG rules are judged by the rule engine (FAIL on the drawing, PASS on a legal one)', () => {
  const bad = base()
  route(bad, 'n2').points = [[60, 120], [130, 120], [130, 10], [150, 10], [150, 80], [200, 80]]
  const ctx = (l) => ({ views: measureAll(new Map([['fixture', { top, l }]])) })
  assert.equal(VALIDATORS['HG-006'](ctx(bad)).status, 'FAIL')
  assert.equal(VALIDATORS['HG-005'](ctx(bad)).status, 'FAIL')
  for (const id of ['HG-001', 'HG-002', 'HG-003', 'HG-004', 'HG-005', 'HG-006', 'HG-007', 'HG-008']) assert.equal(VALIDATORS[id](ctx(base())).status, 'PASS', id)
})

test('HG on the committed v0.10 layouts: every hand and auto Vector MAC/H1/gates/cache drawing is legal', () => {
  for (const ex of ['detail', 'cache', 'h1', 'gates'])
    for (const mode of ['hand', 'auto']) {
      const circuit = JSON.parse(readFileSync('examples/' + ex + '/circuit.json'))
      const t0 = inspect(circuit, automatic(circuit.revision))
      // Automatic drawings use the default View IR (VIEW-006 port symbols).
      const t = mode === 'auto' ? planView(circuit, t0, parseView()) : t0
      const l = JSON.parse(readFileSync('samples/placement/' + ex + '-' + mode + '.layout.json'))
      const r = drawingGate(t, l)
      assert.deepEqual(r.violations, [], ex + ' ' + mode)
    }
})
