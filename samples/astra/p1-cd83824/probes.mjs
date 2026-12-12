// Execute from the root of the v0.12 snapshot. Negative cases use copies.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const api = async (name) =>
  import(pathToFileURL(resolve('harness/' + name + '.js')))
const { inspect, key } = await api('model')
const { automatic } = await api('hierarchy')
const { planView, viewCheck, bundleDrawingCheck, parseView } = await api('view')
const read = (name) => JSON.parse(readFileSync(name))
const c = read('examples/h1/circuit.json')
const top = inspect(c, automatic(c.revision))
const v = planView(c, top, parseView('interface'))
const layout = read('runs/h1/layout.json'),
  svg = readFileSync('runs/h1/diagram.svg', 'utf8')
const ir = read('runs/h1/view.json')
const groups = ir.bundles
assert.equal(groups.length, 8)
const ids = []
for (const b of groups) {
  assert.equal(b.members.length, 7)
  const wire = layout.routes.find((r) => r.net_id === b.id)
  assert.ok(wire)
  assert.deepEqual(
    ir.net_map[b.id],
    b.members.map((m) => m.net_id),
  )
  for (const m of b.members) {
    const net = top.nets.find((n) => n.id === m.net_id)
    assert.equal(net.physical_width_bits, m.width_bits)
    assert.equal(net.source.instance_id, b.source)
    assert.equal(net.sinks.length, 1)
    assert.equal(net.sinks[0].instance_id, b.destination)
    assert.equal(ir.port_map[key(net.source)], b.source + '.' + b.source_port)
    assert.equal(
      ir.port_map[key(net.sinks[0])],
      b.destination + '.' + b.destination_port,
    )
    assert.equal(m.direction, 'forward')
    ids.push(net.id)
  }
}
assert.deepEqual(ids.sort(), top.nets.map((n) => n.id).sort())
const operations = read('examples/h1/operations.json')
for (const [op, items] of Object.entries(operations)) {
  const steps = read('runs/h1/overlays/op-' + op + '.members.json').steps
  assert.deepEqual(
    steps.map((s) => s.circuit_nets),
    items.map(([s]) => s.split(' ')),
  )
  for (const s of steps)
    for (const n of s.circuit_nets)
      assert.ok(s.drawn.some((b) => ir.net_map[b].includes(n)))
}
const results = {
  members: ids.length,
  ports: Object.keys(ir.port_map).length,
  operations: Object.keys(operations),
  baseline: viewCheck(top, v),
  negative: {},
}
for (const [id, edit] of Object.entries({
  port: (ir) => (ir.port_map['issue.bank0_tag'] = 'issue.if_bank1'),
  net: (ir) => (ir.net_map.ifb_issue_bank0[0] = 'issue_bank1_tag'),
  width: (ir) => (ir.bundles[0].members[0].width_bits = 12),
  direction: (ir) => (ir.bundles[0].members[0].direction = 'reverse'),
})) {
  const clone = structuredClone(v)
  edit(clone.view_ir)
  results.negative[id] = viewCheck(top, clone)
}
for (const k of ['7', '6']) {
  const image = svg.replace('IF: 7 nets', 'IF: ' + k + ' nets')
  if (k === '6') assert.notEqual(image, svg)
  results['label' + k] = bundleDrawingCheck(v, layout, image)
}
console.log(JSON.stringify(results, null, 2))
