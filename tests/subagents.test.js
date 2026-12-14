// Subagent Manager (#40): reviewer isolation, scoring in code, review-driven
// iteration, limits and malformed model output. Fixture models only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, cpSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { runAgent } from '../harness/agent/loop.js'
import { fixtureModel } from '../harness/agent/model.js'
import { toolAllowed, scoreReadback, parseReview, questionTexts, assertNoAnswers } from '../harness/agent/subagents.js'
import { parseStrict } from '../scripts/model-claude.mjs'

const tmp = () => mkdtempSync(join(tmpdir(), 'sub-'))
const plan = JSON.parse(readFileSync('examples/afifo/plan-example.json'))
const call = (name, input = {}) => ({ name, input })
const sha = (b) => createHash('sha256').update(b).digest('hex')
const READBACK = { circuit: 'afifo', questions: [
  { q: 'What drives the write pointer register?', net: 'SECRETNET_A', from: 'SECRET_FROM_A', to: 'SECRET_TO_A', width: 4 },
  { q: 'Where does the read data go?', net: 'SECRETNET_B', from: 'SECRET_FROM_B', to: 'SECRET_TO_B', width: 8 },
] }
function circuitDir() {
  const d = join(tmp(), 'afifo')
  cpSync('examples/afifo', d, { recursive: true })
  writeFileSync(join(d, 'readback.json'), JSON.stringify(READBACK))
  return d
}
const designerTurns = (n) => [
  { tool_calls: [call('read_circuit'), call('write_concept', { text: 'c' })] },
  ...Array.from({ length: n }, (_, i) => [...(i ? [{ tool_calls: [call('read_diagnostic')] }] : []), { tool_calls: [call('write_plan', { plan, candidate_id: 'C' + (i + 1) })] }, { tool_calls: [call('plan_apply')] }, { tool_calls: [call('validate')] }]).flat(),
  { tool_calls: [call('finish')] },
]
const answers = (ok) => ({ answers: [{ id: 'q1', from: ok ? 'SECRET_FROM_A' : 'x', to: ok ? 'SECRET_TO_A' : 'y', width: 4 }, { id: 'q2', from: ok ? 'secret_from_b' : 'x', to: ok ? 'SECRET_TO_B (boundary)' : 'y', width: 8 }] })
const reviewerReply = (verdict, ok) => ({ text: JSON.stringify({ verdict, ...answers(ok), findings: verdict === 'changes' ? [{ where: 'top', issue: 'unreadable', severity: 'major', request: 'spread' }] : [] }) })

test('reviewer receives only image and question texts; inputs hashed; no answers or IR', () => {
  const seen = []
  const reviewer = fixtureModel([(messages, tools, opts) => {
    const files = readdirSync(opts.sandbox_dir).sort()
    seen.push({ messages: JSON.stringify(messages), tools, files, opts, png: sha(readFileSync(join(opts.sandbox_dir, 'preview.png'))), q: readFileSync(join(opts.sandbox_dir, 'questions.json'), 'utf8') })
    return reviewerReply('changes', true)
  }])
  const out = join(tmp(), 'run')
  const m = runAgent(circuitDir(), out, { model: fixtureModel(designerTurns(1)), reviewerModel: reviewer })
  assert.equal(seen.length, 1)
  const s = seen[0]
  assert.deepEqual(s.files, ['preview.png', 'questions.json'])
  assert.equal(s.opts.role, 'reviewer')
  assert.deepEqual(s.tools, [])
  for (const leak of ['SECRET', 'afifo', 'candidate', 'intent', 'write_plan', 'strategy']) assert.ok(!(s.messages + s.q).includes(leak), 'leaked ' + leak)
  assert.ok(s.messages.includes('What drives the write pointer register?'))
  const rec = m.subagents[0]
  assert.equal(rec.role, 'reviewer')
  assert.equal(rec.inputs.find((f) => f.name === 'preview.png').sha256, s.png)
  assert.equal(rec.inputs.find((f) => f.name === 'questions.json').sha256, sha(s.q))
  const review = JSON.parse(readFileSync(join(out, 'reviews', 'C1.review.json')))
  assert.equal(review.preview_sha256, s.png) // computed by the harness
  assert.equal(review.readback_correct, 2) // scored in code, with case/(boundary) normalisation
  assert.ok(existsSync(join(out, 'reviews', 'C1.inputs.json')))
})

test('a changes verdict is fed back and triggers another candidate; best candidate is kept; no PASS', () => {
  const feedback = []
  const designer = fixtureModel([
    ...designerTurns(2).slice(0, -1),
    (messages) => { feedback.push(messages.filter((x) => x.role === 'user').map((x) => x.content).join('\n')); return { tool_calls: [call('finish')] } },
  ])
  const reviewer = fixtureModel([() => reviewerReply('changes', false), () => reviewerReply('changes', true)])
  const m = runAgent(circuitDir(), join(tmp(), 'run'), { model: designer, reviewerModel: reviewer })
  assert.equal(m.candidates.length, 2)
  assert.ok(/Independent reviewer verdict for C1: changes/.test(feedback[0]))
  assert.equal(m.best_candidate, 'C2') // same MUST count, better readback
  assert.notEqual(m.verdict, 'PASS')
  assert.equal(m.model_calls.filter((c) => c.role === 'reviewer').length, 2)
  assert.ok(m.model_calls.every((c) => c.tokens === 'unknown' && typeof c.duration_ms === 'number'))
  assert.equal(m.human_interventions, 0)
})

test('limits: iterations and total model calls are enforced', () => {
  const reviewer = fixtureModel([() => reviewerReply('changes', true), () => reviewerReply('changes', true), () => reviewerReply('changes', true)])
  const m1 = runAgent(circuitDir(), join(tmp(), 'run'), { model: fixtureModel(designerTurns(3)), reviewerModel: reviewer, budget: { max_iterations: 2 } })
  assert.equal(m1.candidates.length, 2)
  assert.ok(m1.steps.some((s) => s.tool_status === 'REFUSED' && /max iterations/.test(s.reason)))
  const m2 = runAgent(circuitDir(), join(tmp(), 'run'), { model: fixtureModel(designerTurns(3)), reviewerModel: fixtureModel([() => reviewerReply('changes', true)]), maxModelCalls: 5 })
  assert.equal(m2.model_calls.length, 5)
  assert.ok(m2.reasons.some((r) => /model call limit/.test(r)))
  assert.notEqual(m2.verdict, 'PASS')
})

test('malformed reviewer output: one retry, then error; never approves', () => {
  const good = fixtureModel([() => ({ text: 'not json' }), () => reviewerReply('approve', true)])
  const m = runAgent(circuitDir(), join(tmp(), 'run'), { model: fixtureModel(designerTurns(1)), reviewerModel: good })
  assert.equal(m.model_calls.filter((c) => c.role === 'reviewer').length, 2)
  assert.equal(m.subagents[0].verdict, 'approve')
  const bad = fixtureModel([() => ({ text: 'x' }), () => ({ text: '{"verdict":"approve"}' })])
  const m2 = runAgent(circuitDir(), join(tmp(), 'run'), { model: fixtureModel(designerTurns(1)), reviewerModel: bad })
  assert.ok(m2.subagents[0].error)
  assert.notEqual(m2.verdict, 'PASS')
})

test('approve with low readback accuracy is downgraded to changes by the harness', () => {
  const m = runAgent(circuitDir(), join(tmp(), 'run'), { model: fixtureModel(designerTurns(1)), reviewerModel: fixtureModel([() => reviewerReply('approve', false)]) })
  assert.equal(m.subagents[0].model_verdict, 'approve')
  assert.equal(m.subagents[0].verdict, 'changes')
})

test('unit: allowlist, strict parse, scoring, leak assertion', () => {
  assert.ok(toolAllowed('designer', 'write_plan'))
  assert.ok(!toolAllowed('reviewer', 'read_circuit'))
  assert.ok(!toolAllowed('reviewer', 'write_plan'))
  assert.throws(() => parseReview('{"verdict":"approve","answers":[],"findings":[]}', ['q1']))
  assert.throws(() => parseReview('{"verdict":"maybe","answers":[],"findings":[]}', []))
  assert.throws(() => assertNoAnswers(READBACK, 'see SECRET_TO_A here'))
  assert.deepEqual(questionTexts(READBACK).map((q) => Object.keys(q).sort().join()), ['id,q', 'id,q'])
  assert.equal(scoreReadback(answers(false).answers, READBACK).correct, 0)
  assert.deepEqual(parseStrict('{"text":"t","tool_calls":[{"name":"a","input":{}}]}', 'designer').tool_calls, [{ name: 'a', input: {} }])
  assert.throws(() => parseStrict('here: {"text":"t"}', 'designer'))
  assert.throws(() => parseStrict('{"tool_calls":[{"name":"a"}]}', 'designer'))
  assert.throws(() => parseStrict('{"tool_calls":[],"extra":1}', 'designer'))
})
