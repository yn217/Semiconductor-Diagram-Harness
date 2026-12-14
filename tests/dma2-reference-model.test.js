import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { readOperationTrace } from '../harness/operation-ir.js'

test('DMA2 AW/W reference trace labels only transfers that occur on that cycle', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'dma2-aw-w-model-')), 'trace.json')
  const result = spawnSync(process.execPath, ['examples/dma2-v2-r2/model/run-reference-model.mjs', out], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  const trace = JSON.parse(readFileSync(out, 'utf8'))
  assert.deepEqual(trace.events.map((e) => e.id), ['cycle_0', 'cycle_1', 'cycle_2', 'cycle_3', 'cycle_4'])
  assert.equal(trace.events[0].kind, 'aw_grant')
  assert.deepEqual(trace.events[0].signals, ['aw_ch0', 'aw_master', 'aw_grant_ch0', 'order_queue_push', 'order_queue_channel'])
  assert.equal(trace.events[0].resource_states.some((r) => r.instance === 'write_mux'), false)
  assert.deepEqual(trace.events[0].resource_states.find((r) => r.instance === 'arbitration').status, 'selected')
  assert.equal(trace.events[0].resource_states.find((r) => r.instance === 'arbitration').status_detail, 'AW ch0')
  assert.equal(trace.events[0].resource_states.find((r) => r.instance === 'order_queue').status, undefined)
  assert.equal(trace.events[1].label, 'AW ch1 granted; W ch0 beat')
  assert.equal(trace.events[1].resource_states.find((r) => r.instance === 'write_mux').status, 'selected')
  assert.equal(trace.events[1].resource_states.find((r) => r.instance === 'order_queue').status, 'ready')
  assert.equal(trace.events[4].resource_states.find((r) => r.instance === 'order_queue').status, 'selected')
  assert.equal(trace.events[4].resource_states.find((r) => r.instance === 'order_queue').status_detail, 'post-pop ch1')
  assert.equal(trace.events[4].resource_states.find((r) => r.instance === 'order_queue').values.last_popped_channel, 1)
  assert.match(trace.events[4].label, /final beat; queue popped/)
  assert.deepEqual(trace.events.filter((e) => e.signals.some((s) => /^aw_ch/.test(s))).map((e) => e.signals.find((s) => /^aw_ch/.test(s))), ['aw_ch0', 'aw_ch1'])
  assert.deepEqual(trace.events.flatMap((e) => e.signals.filter((s) => /^w_ch/.test(s))), ['w_ch0', 'w_ch0', 'w_ch1', 'w_ch1'])

  const jsonl = join(mkdtempSync(join(tmpdir(), 'dma2-aw-w-model-jsonl-')), 'trace.jsonl')
  const jsonlResult = spawnSync(process.execPath, ['examples/dma2-v2-r2/model/run-reference-model.mjs', jsonl], { encoding: 'utf8' })
  assert.equal(jsonlResult.status, 0, jsonlResult.stderr || jsonlResult.stdout)
  assert.deepEqual(readOperationTrace(jsonl), trace)
})
