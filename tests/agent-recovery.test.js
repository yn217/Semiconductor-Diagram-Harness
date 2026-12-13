// Run-1 follow-ups: error recovery, usage limit, plan_patch, attempt logs, resume. Stub models only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { runAgent } from '../harness/agent/loop.js'
import { fixtureModel } from '../harness/agent/model.js'
import { renderTranscript } from '../scripts/model-claude.mjs'

const tmp = () => mkdtempSync(join(tmpdir(), 'rec-'))
const plan = JSON.parse(readFileSync('examples/afifo/plan-example.json'))
const call = (name, input = {}) => ({ name, input })
const boom = (code, msg) => () => { const e = new Error(msg); e.code = code; throw e }

test('a timeout does not end the run: designer is told to work in smaller steps; 2 consecutive stop it', () => {
  const seen = []
  const m = runAgent('examples/afifo', join(tmp(), 'r'), { model: fixtureModel([boom(5, 'timeout'), (msgs) => { seen.push(msgs.at(-1).content); return { tool_calls: [call('read_circuit')] } }, boom(5, 'timeout'), boom(6, 'malformed')]) })
  assert.match(seen[0], /last reply failed \(timeout/)
  assert.match(seen[0], /smaller steps/)
  assert.deepEqual(m.errors.map((e) => e.kind), ['timeout', 'timeout', 'malformed'])
  assert.ok(m.reasons.some((r) => /2 consecutive model errors/.test(r)))
  assert.equal(m.model_calls.length, 4)
})

test('usage limit ends the run resumable, not as a designer error', () => {
  const out = join(tmp(), 'r')
  const m = runAgent('examples/afifo', out, { model: fixtureModel([boom(7, 'USAGE_LIMIT: limit reached')]) })
  assert.equal(m.errors[0].kind, 'usage_limit')
  assert.ok(m.errors[0].resumable)
  assert.ok(m.reasons.some((r) => /usage limit.*resumable/.test(r)))
  assert.ok(existsSync(join(out, 'state.json')))
  assert.equal(m.verdict, 'BLOCKED')
})

test('plan_patch builds a plan in steps; write_plan {} uses the draft', () => {
  const { blocks, relative, ports, ...head } = plan
  const m = runAgent('examples/afifo', join(tmp(), 'r'), { model: fixtureModel([
    { tool_calls: [call('plan_patch', { reset: true, candidate_id: 'S', patch: { ...head, blocks } })] },
    { tool_calls: [call('plan_patch', { patch: { relative: relative ?? [], ports: ports ?? {} } })] },
    { tool_calls: [call('write_plan', {})] }, { tool_calls: [call('plan_apply')] }, { tool_calls: [call('finish')] },
  ]) })
  assert.equal(m.steps.find((s) => s.tool === 'plan_apply').tool_status, 'RENDERED')
  assert.equal(m.candidates[0].id, 'S')
})

test('per-attempt log: failed attempts, tokens summed, raw saved, effort recorded', () => {
  const out = join(tmp(), 'r')
  const log = [{ attempt: 1, duration_ms: 5, usage: { input_tokens: 10, output_tokens: 7 }, error: 'malformed: x', raw: 'bad reply' }, { attempt: 2, duration_ms: 6, usage: { input_tokens: 10, output_tokens: 3 }, error: null, raw: '{}' }]
  const m = runAgent('examples/afifo', out, { model: fixtureModel([() => ({ tool_calls: [call('finish')], meta: { attempt_log: log, effort: 'medium', attempts: 2 } })]) })
  assert.deepEqual(m.model_calls[0].tokens, { input_tokens: 20, output_tokens: 10 })
  assert.equal(m.model_calls[0].effort, 'medium')
  assert.equal(m.model_calls[0].attempts.length, 2)
  assert.equal(readFileSync(join(out, 'model-attempts', 'call-01-attempt-1.txt'), 'utf8'), 'bad reply')
})

test('resume continues from state with the original budget counted', () => {
  const out = join(tmp(), 'r')
  let now = 0
  const first = runAgent('examples/afifo', out, { clock: () => now, maxModelCalls: 4, budget: { time_ms: 1000 }, model: fixtureModel([
    () => { now += 300; return { tool_calls: [call('read_circuit')] } },
    () => { now += 300; return { tool_calls: [call('write_concept', { text: 'c' })] } },
    boom(7, 'USAGE_LIMIT'),
  ]) })
  assert.equal(first.model_calls.length, 3)
  let seenMsgs = 0
  const second = runAgent('examples/afifo', out, { clock: () => now, resume: true, model: fixtureModel([
    (msgs) => { seenMsgs = msgs.length; return { tool_calls: [call('write_plan', { plan, candidate_id: 'A' })] } },
    { tool_calls: [call('plan_apply')] }, // 5th call: over the original 4-call limit
  ]) })
  assert.equal(seenMsgs, 5) // brief + 2 assistant + 2 tool results from the first segment
  assert.equal(second.resumes, 1)
  assert.equal(second.previous_stops.length, 1)
  assert.equal(second.limits.max_model_calls, 4)
  assert.equal(second.model_calls.length, 4)
  assert.ok(second.reasons.some((r) => /call limit/.test(r)))
  assert.ok(second.task.elapsed_ms >= 600) // earlier elapsed time still counts
  assert.equal(second.tool_calls, 3) // log of segment 1 reloaded + write_plan
})

test('transcript renders assistant turns in the exact reply envelope', () => {
  const t = renderTranscript([{ role: 'assistant', content: 'hi', tool_calls: [{ name: 'a', input: {} }] }])
  assert.equal(t, '[assistant]\n{"text":"hi","tool_calls":[{"name":"a","input":{}}]}')
})

test('read_circuit lists only the block ids a plan accepts (no boundary ids of hidden control ports)', async () => {
  const { createRegistry } = await import('../harness/agent/tools.js')
  const o = createRegistry().call('read_circuit', {}, { circuitDir: 'examples/noc5-v2-r2', runDir: join(tmp(), 'r') })
  const ids = o.detail.plan_block_ids
  assert.ok(ids.includes('boundary_rxN') && !ids.includes('boundary_rxvN'))
  assert.ok(ids.includes('iuN'))
})
