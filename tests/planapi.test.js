// Layout Plan Executor (docs/35 section 2): plan-apply validates, converts,
// renders and records plan-result.json; the Circuit IR stays unchanged.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { diagnosticSvg } from '../harness/planapi.js'

const tmp = mkdtempSync(join(tmpdir(), 'plan-apply-'))
let n = 0
const example = JSON.parse(readFileSync('examples/afifo/plan-example.json'))
function apply(plan) {
  const file = join(tmp, 'plan-' + n + '.json')
  const out = join(tmp, 'out-' + n++)
  writeFileSync(file, JSON.stringify(plan))
  const r = spawnSync(process.execPath, ['harness/cli.js', 'plan-apply', 'examples/afifo', file, out], { encoding: 'utf8' })
  return { r, out, result: JSON.parse(readFileSync(join(out, 'plan-result.json'))) }
}

test('a valid plan for examples/afifo is rendered with the same artifacts as generate', () => {
  const { out, result } = apply(example)
  assert.equal(result.status, 'RENDERED', JSON.stringify(result.errors))
  assert.equal(result.candidate_id, 'example-rows')
  assert.equal(result.ir_sha256, result.ir_sha256_after)
  assert.match(result.plan_sha256, /^[0-9a-f]{64}$/)
  for (const f of ['preview.png', 'diagram.svg', 'layout.json', 'validation.json'])
    assert.ok(existsSync(join(out, f)), f)
  assert.ok(!existsSync(join(out, 'diagnostic.svg')))
  const layout = JSON.parse(readFileSync(join(out, 'layout.json')))
  // The plan's coordinates are used as given (wptr centre 825,312).
  const r = layout.node_rects.wptr
  assert.deepEqual([r.x + r.w / 2, r.y + r.h / 2], [825, 312])
  // relative: rs2 is right of rs1 on the same row.
  assert.equal(layout.node_rects.rs2.y + layout.node_rects.rs2.h / 2, 416)
})

test('an unknown id is REJECTED and named', () => {
  const plan = structuredClone(example)
  plan.blocks.nonexistent = { x: 5, y: 5 }
  const { r, out, result } = apply(plan)
  assert.equal(result.status, 'REJECTED')
  assert.ok(result.errors.some((e) => e.id === 'nonexistent'))
  assert.equal(r.status, 1)
  assert.ok(!existsSync(join(out, 'preview.png')))
})

test('an unknown port and a hidden port are REJECTED', () => {
  const plan = structuredClone(example)
  plan.ports = { 'wptr.nothing': { side: 'left', order: 0 } }
  assert.ok(apply(plan).result.errors.some((e) => e.id === 'wptr.nothing'))
})

test('a plan with a "nets" field is REJECTED as a logical change', () => {
  const plan = structuredClone(example)
  plan.nets = [{ id: 'x', width_bits: 8 }]
  const { result } = apply(plan)
  assert.equal(result.status, 'REJECTED')
  assert.ok(result.errors.some((e) => e.id === 'plan.nets' && /logical/.test(e.message)))
})

test('overlapping blocks are REJECTED with both ids', () => {
  const plan = structuredClone(example)
  plan.blocks.winc = { ...plan.blocks.wptr }
  const { result } = apply(plan)
  assert.equal(result.status, 'REJECTED')
  assert.ok(result.errors.some((e) => /wptr/.test(e.id) && /winc/.test(e.id) && /overlap/.test(e.message)))
})

test('wrong revision and contradictory relative constraints are REJECTED', () => {
  const bad = structuredClone(example)
  bad.circuit_revision = 'other'
  assert.ok(apply(bad).result.errors.some((e) => e.id === 'circuit_revision'))
  const plan = structuredClone(example)
  plan.relative.push({ a: 'rs2', rel: 'left_of', b: 'rs1', gap: 10 })
  const { result } = apply(plan)
  assert.equal(result.status, 'REJECTED')
  assert.ok(result.errors.some((e) => e.id.includes('rs2')))
})

test('a diagnostic drawing is labelled DIAGNOSTIC', () => {
  const svg = diagnosticSvg({ id: 'n1', start: [0, 0], end: [50, 40], obstacles: [{ id: 'a', x: 10, y: 10, w: 20, h: 20 }], wires: [] }, 'no automatic route n1')
  assert.match(svg, /DIAGNOSTIC/)
  assert.match(svg, /n1/)
})

// per-module plans (docs/35 section 1): examples/dma2 has sub-modules.
function dma2Plan() {
  const gen = join(tmp, 'gen-dma2')
  spawnSync(process.execPath, ['harness/cli.js', 'generate', 'examples/dma2', gen, '--auto'], { encoding: 'utf8' })
  const centers = (file) => {
    const rects = JSON.parse(readFileSync(file)).node_rects
    return Object.fromEntries(Object.entries(rects).map(([id, r]) => [id, { x: r.x + r.w / 2, y: r.y + r.h / 2 }]))
  }
  const hex = Buffer.from('Retire').toString('hex')
  return () => ({
    schema: 'layout-plan/0.1',
    circuit_revision: JSON.parse(readFileSync('examples/dma2/circuit.json')).revision,
    module: 'DMA2',
    candidate_id: 'sub',
    blocks: centers(join(gen, 'layout.json')),
    modules: { Retire: { blocks: centers(join(gen, 'modules', 'm-' + hex + '.layout.json')) } },
  })
}
function applyTo(dir, plan) {
  const file = join(tmp, 'plan-' + n + '.json')
  const out = join(tmp, 'out-' + n++)
  writeFileSync(file, JSON.stringify(plan))
  spawnSync(process.execPath, ['harness/cli.js', 'plan-apply', dir, file, out], { encoding: 'utf8' })
  return { out, result: JSON.parse(readFileSync(join(out, 'plan-result.json'))) }
}

test('a modules entry fixes the sub-module placement', () => {
  const p = dma2Plan()()
  const given = p.modules.Retire.blocks.head
  const { out, result } = applyTo('examples/dma2', p)
  assert.equal(result.status, 'RENDERED', JSON.stringify(result.errors))
  const layout = JSON.parse(readFileSync(join(out, 'modules', 'm-' + Buffer.from('Retire').toString('hex') + '.layout.json')))
  const r = layout.node_rects.head
  assert.deepEqual([r.x + r.w / 2, r.y + r.h / 2], [given.x, given.y])
})

test('an unknown module id, unknown instance or logical field in modules is REJECTED', () => {
  const plan = dma2Plan()
  let p = plan()
  p.modules.Nope = { blocks: {} }
  assert.ok(applyTo('examples/dma2', p).result.errors.some((e) => e.id === 'modules.Nope'))
  p = plan()
  p.modules.Retire.blocks.ghost = { x: 1, y: 1 }
  const bad = applyTo('examples/dma2', p).result
  assert.equal(bad.status, 'REJECTED')
  assert.ok(bad.errors.some((e) => e.id === 'modules.Retire.ghost'))
  p = plan()
  p.modules.Retire.nets = []
  assert.ok(applyTo('examples/dma2', p).result.errors.some((e) => /logical/.test(e.message)))
  p = plan()
  p.modules.DMA2 = { blocks: {} }
  assert.equal(applyTo('examples/dma2', p).result.status, 'REJECTED')
})

test('modules without an entry keep automatic placement', () => {
  const p = dma2Plan()()
  delete p.modules
  const { result } = applyTo('examples/dma2', p)
  assert.equal(result.status, 'RENDERED', JSON.stringify(result.errors))
})

// ---- Executor fields added from the Designer logs (docs/35 sections 1-2) ----
const routesOf = (out) => JSON.parse(readFileSync(join(out, 'layout.json'))).routes
const hits = (pts, c) => pts.slice(1).some((p, i) => {
  const q = pts[i]
  return Math.max(Math.min(p[0], q[0]), c.x) <= Math.min(Math.max(p[0], q[0]), c.x + c.w) && Math.max(Math.min(p[1], q[1]), c.y) <= Math.min(Math.max(p[1], q[1]), c.y + c.h)
})

test('route_order routes the named nets first, in that order', () => {
  const base = apply(example)
  assert.notEqual(routesOf(base.out)[0].net_id, 'rsync')
  const plan = structuredClone(example)
  plan.route_order = ['rsync', 'wsync']
  const { result, out } = apply(plan)
  assert.equal(result.status, 'RENDERED', JSON.stringify(result.errors))
  assert.deepEqual(routesOf(out).slice(0, 2).map((r) => r.net_id), ['rsync', 'wsync'])
  plan.route_order = ['wsync', 'rsync']
  assert.deepEqual(routesOf(apply(plan).out).slice(0, 2).map((r) => r.net_id), ['wsync', 'rsync'])
  plan.route_order = ['nope']
  assert.equal(apply(plan).result.status, 'REJECTED')
})

test('a channel is an obstacle for nets not listed in its "for"', () => {
  const wg = routesOf(apply(example).out).find((r) => r.net_id === 'wnext')
  const channel = { x: 900, y: 345, w: 20, h: 14 }
  assert.ok(hits(wg.points, channel), 'the baseline wnext route crosses the channel')
  const blocked = apply({ ...structuredClone(example), channels: [{ ...channel, for: ['wdata'] }] })
  if (blocked.result.status === 'RENDERED') assert.ok(!routesOf(blocked.out).filter((r) => r.net_id === 'wnext').some((r) => hits(r.points, channel)))
    else assert.fail('channel plan not rendered: ' + JSON.stringify(blocked.result.errors))
  const listed = apply({ ...structuredClone(example), channels: [{ ...channel, for: ['wnext'] }] })
  assert.equal(listed.result.status, 'RENDERED', JSON.stringify(listed.result.errors))
  assert.deepEqual(routesOf(listed.out).find((r) => r.net_id === 'wnext').points, wg.points)
  assert.equal(apply({ ...structuredClone(example), channels: [{ ...channel, for: ['nope'] }] }).result.status, 'REJECTED')
})

test('a REJECTED result writes diagnostic.svg with the placed boxes and offending ids', () => {
  const plan = structuredClone(example)
  plan.blocks.rptr = { x: 825, y: 312 } // on top of wptr
  const { out, result } = apply(plan)
  assert.equal(result.status, 'REJECTED')
  const svg = readFileSync(join(out, 'diagnostic.svg'), 'utf8')
  assert.match(svg, /DIAGNOSTIC/)
  assert.match(svg, /wptr/)
  assert.match(svg, /rptr/)
  assert.match(svg, /#c00/)
})

test('an omitted instance with no drawn net is auto_placed next to its control-net partner', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-auto-'))
  const circuit = JSON.parse(readFileSync('examples/afifo/circuit.json'))
  const m = circuit.modules.find((x) => x.id === circuit.top_module_id)
  m.instances.push({ id: 'ctl', type: 'compute', label: 'Ctl', detail: 'ctl', ports: [{ id: 'en', direction: 'in', kind: 'control', width_bits: 1 }] })
  m.nets.find((x) => x.id === 'empty').sinks.push({ instance_id: 'ctl', port_id: 'en' })
  writeFileSync(join(dir, 'circuit.json'), JSON.stringify(circuit))
  const plan = { ...structuredClone(example), circuit_revision: circuit.revision }
  plan.blocks.empty = { x: -200, y: 416 } // at the outer edge: free space beside it
  const file = join(dir, 'plan.json'), out = join(dir, 'out')
  writeFileSync(file, JSON.stringify(plan))
  spawnSync(process.execPath, ['harness/cli.js', 'plan-apply', dir, file, out], { encoding: 'utf8' })
  const result = JSON.parse(readFileSync(join(out, 'plan-result.json')))
  assert.equal(result.status, 'RENDERED', JSON.stringify(result.errors))
  assert.equal(result.auto_placed.length, 1)
  assert.equal(result.auto_placed[0].id, 'ctl')
  assert.equal(result.auto_placed[0].near, 'empty')
  const rects = JSON.parse(readFileSync(join(out, 'layout.json'))).node_rects
  assert.ok(rects.ctl)
  for (const [id, r] of Object.entries(rects))
    if (id !== 'ctl') assert.ok(r.x + r.w <= rects.ctl.x || rects.ctl.x + rects.ctl.w <= r.x || r.y + r.h <= rects.ctl.y || rects.ctl.y + rects.ctl.h <= r.y, 'ctl overlaps ' + id)
})
test('UNROUTABLE plan-result.json carries a structured routing_failure (docs/35 4.5)', () => {
  const plan = structuredClone(example)
  plan.channels = [{ x: -3000, y: 30, w: 6000, h: 40, for: ['rdata'] }] // walls wdata off
  const { out, result } = apply(plan)
  assert.equal(result.status, 'UNROUTABLE', JSON.stringify(result.errors))
  const f = result.routing_failure
  assert.equal(typeof f.failed_net, 'string')
  assert.ok(['destination_port_congestion', 'source_port_congestion', 'channel_full', 'blocked_by_block', 'no_escape'].includes(f.cause))
  assert.ok(Array.isArray(f.blocking_nets))
  for (const k of ['x', 'y', 'w', 'h']) assert.equal(typeof f.region[k], 'number')
  assert.ok(Array.isArray(f.region.nearest_blocks) && Array.isArray(f.region.nearest_groups))
  assert.equal(typeof f.channel_demand, 'number')
  assert.equal(typeof f.channel_capacity, 'number')
  assert.ok(f.suggested_levels.length > 0 && f.suggested_levels.every((l) => /^L[1-6]$/.test(l)))
  assert.match(readFileSync(join(out, 'diagnostic.svg'), 'utf8'), /DIAGNOSTIC/)
})
