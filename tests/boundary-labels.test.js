import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { project } from '../harness/model.js'
import { planView, parseView } from '../harness/view.js'

test('boundary labels identify the internal pin without editing source or hidden nets', () => {
  const c = JSON.parse(readFileSync('examples/noc5-v2-r2/circuit.json'))
  const top = project(c.modules.find(m => m.id === c.top_module_id))
  const before = structuredClone(top)
  const view = planView(c, top, parseView('detail:labels=boundary'))
  assert.deepEqual(top, before)
  assert.equal(view.nets.filter(n => n.label_name).length, 10)
  assert.equal(view.nets.find(n => n.id === 'rxW').label_name, 'iuW.rx')
  for (const { label_name, ...net } of view.nets)
    assert.deepEqual(net, before.nets.find(n => n.id === net.id))
  assert.throws(() => parseView('indexed:labels=boundary'))
})
