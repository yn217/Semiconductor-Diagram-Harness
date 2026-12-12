import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { inspect } from '../harness/model.js'
import { pipelines } from '../harness/pipeline.js'
import { gatePins, gateSize } from '../harness/gates.js'
import { build } from '../harness/run.js'
const read = (name, file = 'circuit') =>
  JSON.parse(readFileSync('examples/' + name + '/' + file + '.json'))
const moduleOf = (name = 'gates') => read(name).modules[0]
test('T14 FF-001/002/007: three banks of 32 bits, ordered paths at all joins', () => {
  const m = moduleOf(),
    r = pipelines(m)
  assert.equal(m.instances.length, 30)
  assert.equal(m.instances.filter((n) => n.gate === 'DFF').length, 12)
  assert.deepEqual(
    r.map((p) => p.paths.length),
    [4, 4, 8],
  )
  assert.ok(r.every((p) => p.status === 'MATCH' && p.spread === 0))
  assert.deepEqual(r[2].paths.find((p) => p.nets[0] === 'Launch_inv2b').ff, [
    'p2r1',
    'p2r2',
    'p2r3',
  ])
})
test('T14 FF-004: explicit exception is local to the join and does not mask other errors', () => {
  const m = moduleOf('gates-short')
  m.pipelines[1].exceptions = [
    {
      port: 'b',
      stages: 2,
      reason: 'Previous word accepted in diagnostic mode',
    },
  ]
  const r = pipelines(m)
  assert.equal(r[1].status, 'INTENTIONAL')
  assert.equal(r[1].spread, 1)
  assert.equal(r[2].status, 'MISMATCH')
  m.pipelines[1].exceptions[0].reason = ' '
  assert.throws(() => pipelines(m), /invalid exception/)
})
test('T14 FF-005: conditions and domains preclude synchronous conclusions', () => {
  for (const timing of [
    'stall',
    'enable',
    'cdc',
    'variable',
    'multicycle',
    'feedback',
    'clock',
    'fifo',
  ]) {
    const m = moduleOf(),
      n = m.instances.find((n) => n.id === 'p2r2')
    if (timing === 'clock') n.clock_domain = 'slow'
    else if (timing === 'fifo') {
      n.type = 'fifo'
      delete n.gate
    } else n.timing = timing
    const r = pipelines(m)
    assert.equal(r[0].status, 'MATCH')
    assert.equal(r[1].status, 'UNKNOWN')
    assert.equal(r[2].spread, null)
    assert.equal(r[2].paths.find((p) => p.ff.includes('p2r1')).delta, null)
  }
})
test('T14 FF-005: actual register feedback terminates', () => {
  const c = read('gates'),
    m = c.modules[0],
    p = read('gates', 'placement')
  const index = m.nets.findIndex((n) => n.id === 'Launch_inv0a')
  const [cut] = m.nets.splice(index, 1)
  m.instances[0].ports = m.instances[0].ports.filter(
    (port) => port.id !== cut.source.port_id,
  )
  delete p.pins['Launch.' + cut.source.port_id]
  m.nets.find((n) => n.id === 'p0r3_pairA').sinks.push(...cut.sinks)
  inspect(c, p)
  const [r] = pipelines(m)
  assert.equal(r.status, 'UNKNOWN')
  assert.ok(r.paths.some((p) => p.reasons.includes('feedback:p0r3')))
})
test('T14 GL-004/005/006: SEL follows declaration, rejects broken control and input codes', () => {
  const m = moduleOf(),
    n = m.instances.find((n) => n.gate === 'SEL')
  assert.deepEqual(gateSize(n), { w: 14, h: 32 })
  assert.equal(gatePins(n, m.nets)['choose.upper'].offset, -8)
  for (const change of [
    { one: 'lower' },
    { signal: 'pairB_choose' },
    { zero: 'missing' },
  ]) {
    assert.throws(
      () => gatePins({ ...n, select: { ...n.select, ...change } }, m.nets),
      /SEL truth table/,
    )
  }
})
test('T14 FF-004 GL-004: negative fixture keeps all resources and draws selected value 1 above 0', () => {
  const files = build('examples/gates-short')
  const d = files['diagram.svg'],
    layout = JSON.parse(files['layout.json'])
  assert.equal((d.match(/data-gate="DFF"/g) || []).length, 11)
  assert.match(d, /data-gate="SEL"[^]*?>1<\/text>[^]*?>0<\/text>/)
  assert.equal(layout.node_rects.choose.w, 14)
  assert.ok(!d.includes('net-mode'))
  const r = JSON.parse(files['pipeline.json']).results[1]
  assert.equal(r.status, 'MISMATCH')
  assert.equal(r.spread, 1)
  assert.ok(r.paths.filter((p) => p.port === 'b').every((p) => p.delta === -1))
  assert.match(files['quality/path-2.svg'], /MISMATCH.*2 FF/)
  // The negative fixture's stage mismatch is now a rule FAIL (FF-004).
  const v = JSON.parse(files['validation.json'])
  assert.equal(v.status, 'FAIL')
  assert.ok(v.unresolved.includes('FF-004'))
  assert.equal(v.metrics.design_warnings.length, 4)
  assert.ok(v.metrics.design_warnings.every((w) => w.kind === 'pipeline'))
})
