import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifyLinks } from '../harness/semantic-links.js'

const read = name => JSON.parse(readFileSync('examples/noc5-v2-r2/' + name + '.json'))
const spec = read('semantic-links')
test('CSC-006 distinguishes input select and destination grant', () => {
  const c = read('circuit')
  const result = verifyLinks(c, spec)
  assert.equal(result.groups.flatMap(g => g.nets).length, 80)
  for (const prefix of ['gvr', 'xselr']) {
    const t = structuredClone(c.modules[0])
    const [a, b] = ['W', 'E'].map(p => t.nets.find(n => n.id === prefix + p))
    const tmp = a.sinks
    a.sinks = b.sinks
    b.sinks = tmp
    assert.throws(() => verifyLinks({ ...c, modules: [t, ...c.modules.slice(1)] }, spec), /semantic mismatch/)
  }
})
test('reject stale source, missing stage storage and incorrect credit width', () => {
  const c = read('circuit')
  assert.throws(() => verifyLinks({ ...c, revision: 'other' }, spec), /stale/)
  const reg = c.modules[0].instances.find(i => i.id === 'sxrW')
  reg.type = 'logic'
  assert.throws(() => verifyLinks(c, spec), /missing register/)
  reg.type = 'register'
  c.modules[0].nets.find(n => n.id === 'cinE').physical_width_bits = 5
  assert.throws(() => verifyLinks(c, spec), /semantic mismatch/)
})
