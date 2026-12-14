import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { verifyLinks } from '../harness/semantic-links.js'
import { measureStateProximity } from '../harness/semantic-placement.js'

test('credit fanout counts once per visible resource pair and keeps all five paths', () => {
  const read = name => JSON.parse(readFileSync('examples/noc5-v2-r2/' + name + '.json'))
  const report = verifyLinks(read('circuit'), read('semantic-links'))
  const rect = x => ({ x, y: 0, w: 10, h: 10 })
  const l = { node_rects: { ouE: rect(35), sa: rect(0) } }
  const result = measureStateProximity('NOC5', report, l)
  assert.equal(result.total_gap_px, 25)
  assert.equal(result.pairs.length, 1)
  assert.equal(result.pairs[0].evidence.length, 6)
  assert(result.unresolved.some(item => item.segments.includes('NOC5/cinE')))
  l.node_rects.ouE = rect(15)
  assert.equal(measureStateProximity('NOC5', report, l).total_gap_px, 5)
})
