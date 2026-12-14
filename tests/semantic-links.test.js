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

import { build } from '../harness/run.js'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('credit eligibility reaches all input arbiters across output and SA boundaries', () => {
  const states = verifyLinks(read('circuit'), spec).state_dependencies
  assert.equal(states.length, 5)
  const east = states.find(s => s.id === 'NOC5/ouE/cred')
  const ok = east.dependencies.find(p => p.port === 'ok')
  assert.equal(ok.links.length, 5)
  for (const link of ok.links)
    assert.deepEqual(link.segments, ['NOC5/ouE/cred_ok', 'NOC5/crokE', 'NOC5/sa/cr1'])
  const bad = structuredClone(spec)
  bad.states[0].ports[0][1] = 'out'
  assert.throws(() => verifyLinks(read('circuit'), bad), /unresolved state port/)
})

test('DMA order queue controls W selection. Wrong channel return stops build before placement', () => {
  const load = name => JSON.parse(readFileSync('examples/dma2-v2-r2/' + name + '.json'))
  const c = load('circuit'), evidence = load('semantic-links')
  const [state] = verifyLinks(c, evidence).state_dependencies
  const out = state.dependencies.find(p => p.port === 'out')
  assert.deepEqual(out.links[0].sink, { instance_id: 'DMA2V2/w_mux', port_id: 'sel' })
  const [a, b] = ['b0', 'b1'].map(id => c.modules[0].nets.find(n => n.id === id))
  const tmp = a.sinks
  a.sinks = b.sinks
  b.sinks = tmp
  const dir = mkdtempSync(join(tmpdir(), 'semantic-build-'))
  writeFileSync(join(dir, 'circuit.json'), JSON.stringify(c))
  writeFileSync(join(dir, 'semantic-links.json'), JSON.stringify(evidence))
  assert.throws(() => build(dir), /semantic mismatch DMA2V2\/b0/)
})
