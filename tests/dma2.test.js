// DMA2 (Astra, examples/dma2): control-only members of a group stay inside
// the group frame (they used to go to the header row and stretch the frame).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { project } from '../harness/model.js'
import { automatic, makeView } from '../harness/hierarchy.js'

test('DMA2 Stream: a control-only group member is placed inside its group', () => {
  const c = JSON.parse(readFileSync('examples/dma2/circuit.json'))
  const m = c.modules.find((x) => x.id === 'Stream')
  const top = project(m)
  const { l } = makeView(top, automatic(c.revision))
  for (const g of top.groups) {
    const fr = l.group_rects[g.id]
    for (const id of g.member_ids) {
      const r = l.node_rects[id]
      assert.ok(r.x >= fr.x && r.y >= fr.y && r.x + r.w <= fr.x + fr.w && r.y + r.h <= fr.y + fr.h, g.id + ' ' + id)
    }
  }
})

test('DMA2 Issue: two loops on one register and a parallel-bus branch place and route (was: no automatic route rest)', () => {
  const c = JSON.parse(readFileSync('examples/dma2/circuit.json'))
  const top = project(c.modules.find((x) => x.id === 'Issue'))
  const r = makeView(top, automatic(c.revision))
  assert.equal(r.comparison.selected.crossings, 0)
  // The branch base -> Advance is not parallel to another bus: width only.
  const lab = r.l.routes.filter((x) => x.net_id === 'base').map((x) => x.sink?.instance_id)
  assert.ok(lab.includes('inc'))
})

test('DMA2 Issue: with the Reserve operation nets marked, the selected layout leaves no MUST-level arrow or label failure', async () => {
  const { markOperationNets } = await import('../harness/hierarchy.js')
  const c = JSON.parse(readFileSync('examples/dma2/circuit.json'))
  const ops = JSON.parse(readFileSync('examples/dma2/operations.json'))
  const top = project(c.modules.find((x) => x.id === 'Issue'))
  markOperationNets(top, new Set(ops['Issue/Reserve'].flatMap(([refs]) => refs.split(/\s+/))))
  const r = makeView(top, automatic(c.revision))
  assert.equal(r.comparison.selected.missingOpArrows, 0)
  assert.equal(r.comparison.selected.ambiguousLabels, 0)
  assert.equal(r.comparison.selected.crossings, 0)
})
