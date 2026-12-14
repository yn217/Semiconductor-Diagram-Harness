// Agent core contracts (#35): fixture model drives the loop; Coordinator
// limits are enforced; no PASS without an independent review.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, cpSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runAgent } from '../harness/agent/loop.js'
import { fixtureModel } from '../harness/agent/model.js'
import { Task, causeKey } from '../harness/agent/task.js'
import { createRegistry } from '../harness/agent/tools.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'agent-'))
const plan = JSON.parse(readFileSync('examples/afifo/plan-example.json'))
const call = (name, input = {}) => ({ name, input })

const script = (withValidate) => fixtureModel([
  { tool_calls: [call('read_circuit'), call('read_understanding'), call('measure')] },
  { tool_calls: [call('write_concept', { text: 'concept' })] },
  { tool_calls: [call('write_plan', { plan, candidate_id: 'A' })] },
  { tool_calls: [call('plan_apply')] },
  ...(withValidate ? [{ tool_calls: [call('validate')] }] : []),
  { tool_calls: [call('finish', { summary: 'done' })] },
])

test('fixture model drives one candidate to RENDERED and the loop ends BLOCKED without review', () => {
  const out = join(tmp(), 'run')
  const m = runAgent('examples/afifo', out, { model: script(false) })
  assert.equal(m.verdict, 'BLOCKED')
  assert.equal(m.final_state, 'BLOCKED')
  assert.equal(m.real_ai, false)
  assert.equal(m.human_interventions, 0)
  assert.equal(m.candidates.length, 1)
  assert.ok(m.reasons.some((r) => /not validated/.test(r)))
  assert.equal(m.steps.find((s) => s.tool === 'plan_apply').tool_status, 'RENDERED')
  assert.equal(m.steps.find((s) => s.tool === 'measure').tool_status, 'OK')
  assert.ok(existsSync(join(out, 'manifest.json')))
  const log = JSON.parse(readFileSync(join(out, 'tool-log.json')))
  assert.equal(log.length, 7)
  assert.match(log[0].input_sha256, /^[0-9a-f]{64}$/)
  assert.ok('duration_ms' in log[0] && log[0].output.status)
})

test('a validated candidate with a MUST failure is FAIL; never PASS without an independent review', () => {
  const m = runAgent('examples/afifo', join(tmp(), 'run'), { model: script(true) })
  assert.equal(m.verdict, 'FAIL')
  assert.ok(m.reasons.some((r) => /LAY-002/.test(r)))
  assert.equal(m.steps.find((s) => s.tool === 'validate').state_after, 'REVIEW')
})

test('Agent Core renders a trace overlay on the candidate after validate without placement rerun', () => {
  const input = join(tmp(), 'input')
  cpSync('examples/afifo', input, { recursive: true })
  writeFileSync(join(input, 'model-trace.json'), JSON.stringify({
    id: 'fifo-smoke', timebase: 'cycle', events: [
      { id: 'write', time: 7, kind: 'transfer', instances: ['ram'], resource_states: [{ instance: 'ram', values: { occupancy: 3, full: false } }], label: 'Write accepted' },
    ],
  }))
  writeFileSync(join(input, 'trace-bindings.json'), JSON.stringify({
    module_id: 'afifo', instances: { ram: 'ram' }, nets: {}, ports: {},
  }))
  const out = join(tmp(), 'run')
  const model = fixtureModel([
    { tool_calls: [call('read_circuit'), call('read_understanding'), call('measure')] },
    { tool_calls: [call('write_concept', { text: 'fixed layout overlay smoke' })] },
    { tool_calls: [call('write_plan', { plan, candidate_id: 'operation' })] },
    { tool_calls: [call('plan_apply')] },
    { tool_calls: [call('validate')] },
  ])
  const prepared = runAgent(input, out, { model, maxSteps: 5 })
  assert.equal(prepared.steps.find((s) => s.tool === 'validate')?.tool_status, 'OK')
  assert.equal(JSON.parse(readFileSync(join(out, 'state.json'))).ctx.validatedCandidateId, 'operation')
  const resumed = runAgent(input, out, { resume: true, model: fixtureModel([
    { tool_calls: [call('operation_overlay', { trace: 'model-trace.json', bindings: 'trace-bindings.json', id: 'fifo-write', event_id: 'write' })] },
    { tool_calls: [call('finish', { summary: 'overlay emitted' })] },
  ]) })
  const step = resumed.steps.find((s) => s.tool === 'operation_overlay')
  assert.equal(step?.tool_status, 'OK', step?.reason)
  const candidate = JSON.parse(readFileSync(join(out, 'manifest.json'))).candidates[0].dir
  const overlay = join(candidate, 'operation-overlays', 'fifo-write-write')
  assert.equal(JSON.parse(readFileSync(join(overlay, 'manifest.json'))).placement_recomputed, false)
  assert.equal(JSON.parse(readFileSync(join(overlay, 'manifest.json'))).selected_event_id, 'write')
  assert.ok(existsSync(join(overlay, 'overlay.png')))
  assert.match(readFileSync(join(overlay, 'overlay.svg'), 'utf8'), /ram\.occupancy=3/)
})

test('DMA2 Agent Core reuses routed layout and typed operation evidence', () => {
  const out = join(tmp(), 'dma2-agent')
  const result = runAgent('examples/dma2', out, {
    model: fixtureModel('examples/dma2/model/agent-operation-script.json'),
    maxSteps: 10,
    maxModelCalls: 10,
  })
  assert.equal(result.verdict, 'BLOCKED')
  const overlayStep = result.steps.find((s) => s.tool === 'operation_overlay')
  assert.equal(overlayStep?.tool_status, 'OK', overlayStep?.reason)
  const candidateDir = result.candidates.at(-1).dir
  const validation = JSON.parse(readFileSync(join(candidateDir, 'validation.json')))
  assert.equal(validation.status, 'BLOCKED')
  assert.equal(validation.summary.fail_must, 0)
  assert.equal(validation.rule_results.find((r) => r.rule_id === 'LAY-002')?.status, 'PASS')
  const overlay = join(candidateDir, 'operation-overlays', 'dma2-write-pair-cycle_0')
  const manifest = JSON.parse(readFileSync(join(overlay, 'manifest.json')))
  assert.equal(manifest.provenance.kind, 'reference_model')
  assert.equal(manifest.placement_recomputed, false)
  assert.equal(manifest.selected_event_id, 'cycle_0')
  assert.ok(existsSync(join(overlay, 'overlay.png')))
})

test('over-limit fix for the same cause is refused, whatever the model calls it', () => {
  const rf = (name) => ({ failed_net: name, cause: 'channel_full', region: { x: 100, y: 100, w: 60, h: 60 } })
  const t = new Task({ max_fixes_per_cause: 2 })
  assert.ok(t.enter('PLAN', { candidate_id: 'A' }).ok)
  assert.ok(t.enter('EXECUTE').ok)
  assert.ok(t.enter('DIAGNOSE', { routing_failure: rf('netX') }).ok)
  assert.ok(t.enter('PLAN', { candidate_id: 'A' }).ok) // fix 1
  assert.ok(t.enter('EXECUTE').ok)
  assert.ok(t.enter('DIAGNOSE', { routing_failure: rf('renamed') }).ok)
  assert.ok(t.enter('PLAN', { candidate_id: 'A' }).ok) // fix 2
  assert.ok(t.enter('EXECUTE').ok)
  assert.ok(t.enter('DIAGNOSE', { routing_failure: rf('other-name') }).ok)
  const r = t.enter('PLAN', { candidate_id: 'A' })
  assert.equal(r.ok, false)
  assert.match(r.reason, /max fixes for cause/)
  assert.equal(t.state, 'DIAGNOSE')
  assert.ok(t.enter('CONCEPT').ok) // cold restart is allowed
  assert.equal(causeKey(rf('a')), causeKey(rf('b')))
})

test('limits: iterations, candidates, illegal transitions, time budget', () => {
  const t = new Task({ max_iterations: 1, max_candidates: 1 })
  assert.equal(t.enter('EXECUTE').ok, false)
  t.enter('PLAN', { candidate_id: 'A' })
  t.enter('EXECUTE')
  t.enter('DIAGNOSE')
  t.enter('PLAN', { candidate_id: 'A' })
  assert.match(t.enter('EXECUTE').reason, /max iterations/)
  let now = 0
  const t2 = new Task({ time_ms: 10 }, () => now)
  now = 11
  assert.match(t2.enter('PLAN').reason, /time budget/)
})

test('unknown tool is refused and logged; invalid input is refused', () => {
  const reg = createRegistry()
  const ctx = { circuitDir: 'examples/afifo', runDir: join(tmp(), 'r'), executions: 0 }
  const r = reg.call('rm_rf', {}, ctx)
  assert.equal(r.status, 'REFUSED')
  assert.match(r.reason, /unknown tool/)
  assert.equal(reg.call('write_plan', {}, ctx).status, 'REFUSED')
  assert.equal(reg.log.length, 2)
  const m = runAgent('examples/afifo', join(tmp(), 'run'), { model: fixtureModel([{ tool_calls: [call('rm_rf')] }]) })
  assert.equal(m.steps[0].tool_status, 'REFUSED')
  assert.equal(m.verdict, 'BLOCKED')
})
