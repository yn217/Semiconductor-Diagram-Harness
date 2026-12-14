// Agent core contracts (#35): fixture model drives the loop; Coordinator
// limits are enforced; no PASS without an independent review.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync, cpSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runAgent } from '../harness/agent/loop.js'
import { fixtureModel } from '../harness/agent/model.js'
import { Task, causeKey } from '../harness/agent/task.js'
import { createRegistry } from '../harness/agent/tools.js'
import { runOperationImageReviewer } from '../harness/agent/subagents.js'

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
  assert.match(readFileSync(join(overlay, 'overlay.svg'), 'utf8'), /FIFO RAM: occupancy=3/)
})

test('DMA2 Agent Core reuses routed layout and typed operation evidence', () => {
  const out = join(tmp(), 'dma2-agent')
  const result = runAgent('examples/dma2', out, {
    model: fixtureModel('examples/dma2/model/agent-operation-script.json'),
    maxSteps: 10,
    maxModelCalls: 10,
  })
  assert.equal(result.verdict, 'BLOCKED')
  const overlaySteps = result.steps.filter((s) => s.tool === 'operation_overlay')
  assert.equal(overlaySteps.length, 4)
  assert.ok(overlaySteps.every((step) => step.tool_status === 'OK'), JSON.stringify(overlaySteps))
  const candidateDir = result.candidates.at(-1).dir
  const validation = JSON.parse(readFileSync(join(candidateDir, 'validation.json')))
  assert.equal(validation.status, 'BLOCKED')
  assert.equal(validation.summary.fail_must, 0)
  assert.equal(validation.rule_results.find((r) => r.rule_id === 'LAY-002')?.status, 'PASS')
  let canonicalIr
  for (const eventId of ['cycle_0', 'cycle_1', 'cycle_2', 'cycle_3']) {
    const overlay = join(candidateDir, 'operation-overlays', 'dma2-write-pair-' + eventId)
    const manifest = JSON.parse(readFileSync(join(overlay, 'manifest.json')))
    assert.equal(manifest.provenance.kind, 'reference_model')
    assert.equal(manifest.placement_recomputed, false)
    assert.equal(manifest.selected_event_id, eventId)
    assert.ok(existsSync(join(overlay, 'overlay.png')))
    const eventIr = JSON.parse(readFileSync(join(overlay, 'operation-ir.json'), 'utf8'))
    if (canonicalIr) assert.deepEqual(eventIr, canonicalIr)
    else canonicalIr = eventIr
  }
  assert.deepEqual(JSON.parse(readFileSync(join(candidateDir, 'operation-overlays/dma2-write-pair.operation-ir.json'), 'utf8')), canonicalIr)
})

test('DMA2 Agent Core adopts the saved candidate and renders five states without placement or routing', () => {
  const input = join(tmp(), 'dma2-input')
  cpSync('examples/dma2', input, { recursive: true })
  const sourceCandidate = 'samples/dma2/operation-overlays/agent-core-pair-lock-backpressure-compact/candidates/001-dma2-agent-overlay'
  cpSync(sourceCandidate, join(input, 'candidate-base'), { recursive: true })
  const sourceSvg = readFileSync(join(input, 'candidate-base/diagram.svg'), 'utf8')
  const sourceLayout = readFileSync(join(input, 'candidate-base/layout.json'), 'utf8')
  const trace = join(input, 'model/pair-lock-backpressure-trace.jsonl')
  const modelRun = spawnSync(process.execPath, ['examples/dma2/model/run-pair-lock-backpressure-model.mjs', trace], { encoding: 'utf8' })
  assert.equal(modelRun.status, 0, modelRun.stderr)

  const out = join(tmp(), 'dma2-adopt-agent')
  const result = runAgent(input, out, {
    model: fixtureModel('examples/dma2/model/agent-operation-script-pair-lock-adopt.json'),
    maxSteps: 12,
    maxModelCalls: 22,
  })
  assert.equal(result.verdict, 'BLOCKED')
  assert.ok(result.steps.some((step) => step.tool === 'adopt_candidate' && step.tool_status === 'RENDERED'))
  assert.ok(!result.steps.some((step) => step.tool === 'plan_apply'))
  const overlaySteps = result.steps.filter((step) => step.tool === 'operation_overlay')
  assert.equal(overlaySteps.length, 5)
  assert.ok(overlaySteps.every((step) => step.tool_status === 'OK'), JSON.stringify(overlaySteps))

  const candidateDir = result.candidates[0].dir
  assert.equal(readFileSync(join(candidateDir, 'diagram.svg'), 'utf8'), sourceSvg)
  assert.equal(readFileSync(join(candidateDir, 'layout.json'), 'utf8'), sourceLayout)
  assert.equal(JSON.parse(readFileSync(join(candidateDir, 'candidate-adoption.json'), 'utf8')).placement_recomputed, false)

  const expected = JSON.parse(readFileSync(join(sourceCandidate, 'operation-overlays/dma2-pair-lock-backpressure.operation-ir.json'), 'utf8'))
  const expectedBase = JSON.parse(readFileSync(join(sourceCandidate, 'operation-overlays/dma2-pair-lock-backpressure-cycle_0/manifest.json'), 'utf8'))
  let canonicalIr
  const manifests = []
  for (const [index, eventId] of ['cycle_0', 'cycle_1', 'cycle_2', 'cycle_3', 'cycle_4'].entries()) {
    const overlayDir = join(candidateDir, 'operation-overlays', 'dma2-pair-lock-backpressure-replay-cycle_' + index)
    const manifest = JSON.parse(readFileSync(join(overlayDir, 'manifest.json'), 'utf8'))
    manifests.push(manifest)
    assert.equal(manifest.selected_event_id, eventId)
    assert.equal(manifest.base_layout_hash, expectedBase.base_layout_hash)
    assert.equal(manifest.base_diagram_hash, expectedBase.base_diagram_hash)
    assert.equal(manifest.geometry_modified, false)
    assert.equal(manifest.placement_recomputed, false)
    assert.equal(manifest.routing_recomputed, false)
    assert.ok(existsSync(join(overlayDir, 'overlay.png')))
    const ir = JSON.parse(readFileSync(join(overlayDir, 'operation-ir.json'), 'utf8'))
    if (canonicalIr) assert.deepEqual(ir, canonicalIr)
    else canonicalIr = ir
  }
  assert.equal(new Set(manifests.map((manifest) => manifest.base_layout_hash)).size, 1)
  assert.equal(new Set(manifests.map((manifest) => manifest.base_diagram_hash)).size, 1)
  assert.equal(new Set(manifests.map((manifest) => manifest.operation_ir_hash)).size, 1)
  assert.deepEqual(JSON.parse(readFileSync(join(candidateDir, 'operation-overlays/dma2-pair-lock-backpressure-replay.operation-ir.json'), 'utf8')), canonicalIr)
})

test('NOC5 Agent Core adopts a generated base and emits stateful overlays without rerouting', () => {
  const input = join(tmp(), 'noc5-input')
  cpSync('examples/noc5-v2-r2', input, { recursive: true })
  cpSync('samples/noc5-v2-r2/operation-overlays/credit-stall/base-run', join(input, 'candidate-base'), { recursive: true })
  const sourceSvg = readFileSync(join(input, 'candidate-base/diagram.svg'), 'utf8')
  const sourceLayout = readFileSync(join(input, 'candidate-base/layout.json'), 'utf8')
  const out = join(tmp(), 'noc5-agent')
  const imageReviewer = {
    name: 'fixture-image-reviewer', real_ai: false,
    complete: (_messages, _tools, options) => {
      assert.equal(options.role, 'reviewer')
      assert.deepEqual(readdirSync(options.sandbox_dir).sort(), ['preview.png', 'questions.json'])
      return { text: JSON.stringify({ verdict: 'approve', answers: ['q1', 'q2', 'q3', 'q4'].map((id) => ({ id, answer: 'yes' })), findings: [] }), tool_calls: [] }
    },
  }
  const result = runAgent(input, out, {
    model: fixtureModel('examples/noc5-v2-r2/model/agent-operation-script.json'),
    reviewerModel: imageReviewer,
    readbackPath: join(input, 'no-readback-for-overlay-test.json'),
    maxSteps: 12,
    maxModelCalls: 20,
  })
  assert.equal(result.verdict, 'BLOCKED')
  assert.equal(result.candidates.length, 1)
  assert.ok(result.steps.some((s) => s.tool === 'finish' && s.tool_status === 'OK'))
  const candidateDir = result.candidates[0].dir
  assert.equal(readFileSync(join(candidateDir, 'diagram.svg'), 'utf8'), sourceSvg)
  assert.equal(readFileSync(join(candidateDir, 'layout.json'), 'utf8'), sourceLayout)
  const validation = result.steps.find((s) => s.tool === 'validate')
  assert.equal(validation?.tool_status, 'OK')
  const overlaySteps = result.steps.filter((s) => s.tool === 'operation_overlay')
  assert.equal(overlaySteps.length, 5)
  assert.ok(overlaySteps.every((s) => s.tool_status === 'OK'))
  const independentReviews = result.subagents.filter((s) => s.role === 'operation_image_reviewer')
  assert.equal(independentReviews.length, 5)
  assert.ok(independentReviews.every((r) => r.verdict === 'approve' && r.inputs.length === 2))
  const overlayRoot = join(candidateDir, 'operation-overlays')
  const eventIds = ['vc0-stall-vc1-grant', 'vc1-flit-through-east', 'east-vc0-credit-return', 'vc0-resumes', 'vc0-flit-through-east']
  let canonicalIr
  for (const eventId of eventIds) {
    const overlayDir = join(overlayRoot, 'credit-stall-' + eventId)
    const manifest = JSON.parse(readFileSync(join(overlayDir, 'manifest.json')))
    assert.equal(manifest.selected_event_id, eventId)
    assert.equal(manifest.placement_recomputed, false)
    assert.ok(existsSync(join(overlayDir, 'overlay.png')))
    const eventIr = JSON.parse(readFileSync(join(overlayDir, 'operation-ir.json'), 'utf8'))
    if (canonicalIr) assert.deepEqual(eventIr, canonicalIr)
    else canonicalIr = eventIr
  }
  assert.deepEqual(JSON.parse(readFileSync(join(overlayRoot, 'credit-stall.operation-ir.json'), 'utf8')), canonicalIr)
  assert.deepEqual(JSON.parse(readFileSync(join(overlayRoot, 'credit-stall.operation-source.json'), 'utf8')).trace, 'model/credit-stall-trace.jsonl')
  const creditWait = canonicalIr.events.find((event) => event.id === 'vc0-stall-vc1-grant').resource_states.find((state) => state.instance_ref === 'ouE')
  const creditReturn = canonicalIr.events.find((event) => event.id === 'east-vc0-credit-return').resource_states.find((state) => state.instance_ref === 'ouE')
  assert.equal(creditWait?.status, 'credit-wait')
  assert.equal(creditReturn?.status, 'credit-return')
  assert.equal(readFileSync(join(candidateDir, 'diagram.svg'), 'utf8'), sourceSvg)
  assert.equal(readFileSync(join(candidateDir, 'layout.json'), 'utf8'), sourceLayout)
})

test('operation image reviewer receives only the overlay and neutral visual questions', () => {
  const overlayDir = join('samples/noc5-v2-r2/operation-overlays/credit-stall', '02-vc1-transfer')
  const out = tmp()
  const rr = runOperationImageReviewer({
    complete: (messages, _tools, options) => {
      assert.deepEqual(readdirSync(options.sandbox_dir).sort(), ['preview.png', 'questions.json'])
      assert.match(messages[0].content, /using only the image/)
      return { text: JSON.stringify({
        verdict: 'approve',
        answers: ['q1', 'q2', 'q3', 'q4'].map((id) => ({ id, answer: 'yes' })),
        findings: [],
      }), tool_calls: [] }
    },
    candidateId: 'noc5-review-test', eventId: 'vc1-flit-through-east', overlayDir, outDir: out,
  })
  assert.equal(rr.review.verdict, 'approve')
  assert.match(rr.review.preview_sha256, /^[0-9a-f]{64}$/)
  assert.deepEqual(rr.inputs.excluded, ['Circuit IR', 'saved layout and routing data', 'Operation IR', 'trace and bindings', 'designer intent/messages'])
  assert.ok(existsSync(rr.file))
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
