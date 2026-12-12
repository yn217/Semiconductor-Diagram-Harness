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
