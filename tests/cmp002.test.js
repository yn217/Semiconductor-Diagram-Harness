// CMP-002: group frame = members' bounding box + margins, non-empty heading.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { VALIDATORS } from '../harness/rules.js'

const frame = (margins, heading = true) => ({ views: [{ id: 'top', group_frame: [{ id: 'g', margins, heading }] }] })
test('CMP-002 positive: margins and heading present', () => {
  assert.equal(VALIDATORS['CMP-002'](frame({ left: 8, right: 8, top: 24, bottom: 8 })).status, 'PASS')
})
test('CMP-002 negative: empty heading band or member touching the frame', () => {
  assert.equal(VALIDATORS['CMP-002'](frame({ left: 8, right: 8, top: 24, bottom: 8 }, false)).status, 'FAIL')
  assert.equal(VALIDATORS['CMP-002'](frame({ left: 1, right: 8, top: 24, bottom: 8 })).status, 'FAIL')
  assert.equal(VALIDATORS['CMP-002'](frame({ left: 8, right: 8, top: 6, bottom: 8 })).status, 'FAIL')
})
