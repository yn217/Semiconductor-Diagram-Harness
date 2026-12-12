import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect, hash } from '../harness/model.js'
import { build } from '../harness/run.js'
import { runInNewContext } from 'node:vm'

const sample = () =>
  ['circuit', 'placement'].map((n) =>
    JSON.parse(readFileSync('examples/tile/' + n + '.json')),
  )
test('GRP-005 SC-001: boundary direction, identity, width, namespace and black-box integrity', () => {
  for (const [edit, pattern] of [
    [([, tile]) => (tile.ports[0].direction = 'out'), /direction/],
    [
      ([top]) =>
        (top.instances.find((n) => n.id === 'tile0').ports[0].width_bits = 16),
      /boundary/,
    ],
    [
      ([top]) =>
        (top.instances.find((n) => n.id === 'tile0').ports[1].id = 'ghost'),
      /boundary/,
    ],
    [([, tile]) => (tile.nets[0].source.instance_id = 'missing'), /missing/],
    [([, tile]) => (tile.groups[1].display = true), /group member/],
    [([, , pipe]) => (pipe.black_box = true), /black box/],
    [([, , , ram]) => (ram.black_box = false), /unconnected/],
    [(_, p) => (p.modules.tile.circuit_revision = 'old'), /revision/],
    [(_, p) => (p.modules.operandRAM = p.modules.tile), /invalid module/],
  ]) {
    const [c, p] = sample()
    edit(c.modules, p)
    assert.throws(() => inspect(c, p), pattern)
  }
})
const files = build('examples/tile')
const tree = JSON.parse(files['hierarchy.json'])
test('HIER-001 GRP-004 GRP-005: reused definition, hidden group and reset, visible endpoints', () => {
  const [root, ram, tile, pipe] = tree.definitions
  assert.deepEqual(
    tree.definitions.map((d) => d.id),
    ['cluster', 'operandRAM', 'tile', 'macPipe'],
  )
  assert.ok(ram.black_box && !ram.svg)
  const lanes = root.children.filter((c) => c.definition === 'tile')
  assert.deepEqual(
    lanes.map((c) => c.links[0].parent_net),
    ['read0', 'read1'],
  )
  assert.deepEqual(
    lanes.map((c) => c.links[0].child_net),
    ['args', 'args'],
  )
  assert.deepEqual(tile.hidden_groups, ['arithmetic'])
  assert.match(files[tile.svg], /Writeback/)
  assert.doesNotMatch(files[tile.svg], /Arithmetic/)
  assert.match(files[pipe.svg], /data-junction="state"/)
  assert.doesNotMatch(files[pipe.svg], /boundary_rst|net-reset/)
  assert.equal(pipe.boundaries.find((b) => b.port_id === 'rst').net, 'reset')
  assert.equal(JSON.parse(files['validation.json']).status, 'BLOCKED')
})
test('OP-006: each scope has its own layout hash and exact base layer', () => {
  const layers = Object.keys(files).filter(
    (k) => k.startsWith('overlays/') && k.endsWith('.json'),
  )
  assert.equal(layers.length, 3)
  for (const name of layers) {
    const op = JSON.parse(files[name])
    const definition = tree.definitions.find(
      (d) =>
        d.id ===
        { Compute: 'cluster', Writeback: 'tile', Accumulate: 'macPipe' }[op.id],
    )
    assert.equal(op.base_layout_hash, hash(files[definition.layout]))
    const base = files[definition.svg]
    assert.ok(
      files[name.replace('.json', '.svg')].includes(
        base.slice(base.indexOf('<g id="base">'), -6),
      ),
    )
  }
})
// Exercise the generated page's state machine with a minimal document double.
// This does not launch a browser or test real screen coordinates.
test('GRP-005: navigation and operation state follow the instance path', () => {
  class El {
    children = []
    style = {}
    append(el) {
      this.children.push(el)
    }
    replaceChildren() {
      this.children = []
    }
    setAttribute(key, v) {
      this[key] = v
    }
  }
  const elements = {}
  const doc = {
    getElementById: (id) => (elements[id] ??= new El()),
    createElement: () => new El(),
  }
  const html = files['index.html']
  runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    document: doc,
  })
  const click = (id, i) => elements[id].children[i].onclick()
  click('views', 1)
  const rootOverlay = elements.image.src
  click('hot', 1)
  assert.match(elements.image.alt, /cluster\/tile0 /)
  const shared = elements.image.src
  click('views', 1)
  assert.notEqual(elements.image.src, shared)
  click('links', 0)
  assert.match(elements.image.alt, /cluster\/tile0\/pipe /)
  click('path', 0)
  assert.equal(elements.image.src, rootOverlay)
  click('hot', 3)
  assert.equal(elements.image.src, shared)
  assert.equal(
    elements.pins.children[1].children[1].children[0].textContent,
    'read1',
  )
  click('path', 0)
  click('hot', 0)
  assert.ok(elements.image.hidden && !elements.unknown.hidden)
})
