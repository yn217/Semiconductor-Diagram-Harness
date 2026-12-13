// Agent Loop: the model chooses tool calls, the Task (Coordinator) enforces
// states and limits, every step is persisted to OUT/manifest.json. The verdict
// is never PASS (state DONE) without an independent review matching the
// preview sha (orchestrator.independentReview). human_interventions is 0.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { Task } from './task.js'
import { createRegistry } from './tools.js'
import { independentReview } from '../orchestrator.js'
import { toolAllowed, runReviewer } from './subagents.js'

const DESIGNER_BRIEF = [
  'You are the Designer. Draw the circuit with harness tools only. Order: read_circuit (also with {module} for detail), read_understanding, analyze (wiring facts before placing: connections, interface CANDIDATES you decide on, repeated sets with net-per-index mapping, hubs, feedback, congestion cuts when given {plan}; it never places or routes), measure (REAL box sizes w,h in px, symbol, margins; call it before planning and space boxes from these numbers: centre pitch >= w/2 + neighbour w/2 + gap, gap >= 40 plus free wire tracks of 8 px), write_concept, write_plan, plan_apply, validate, then (if rejected/unroutable) read_diagnostic and write_plan again, or finish.',
  'write_plan input: {plan, candidate_id}. plan = {schema:"layout-plan/0.1", circuit_revision, module (top), candidate_id, parent:null, restart:"cold", strategy, intent, risk, blocks:{<instance id or boundary_<port id>>:{x,y} centre px}, relative:[{a,rel:"left_of|right_of|above|below|aligned_x|aligned_y",b,gap}], ports:{"<inst>.<port>":{side:"left|right|top|bottom",order:0}}}. Never put nets, widths or hierarchy in a plan (rejected). Use the measure sizes; overlaps are REJECTED with ids. measure with {plan} gives pin positions for a draft plan.',
  'After validate, an independent reviewer (separate context, sees only the picture) may answer with findings; revise the plan accordingly or finish. Only the Coordinator issues the verdict.',
].join('\n')

export function runAgent(circuitDir, out, opt = {}) {
  const { model, budget = {}, review = null, maxSteps = 40, clock, reviewerModel = null, maxModelCalls = 40, modelName = null, readbackPath = join(circuitDir, 'readback.json') } = opt
  const task = new Task(budget, clock)
  const registry = createRegistry()
  mkdirSync(out, { recursive: true })
  const ctx = { circuitDir, runDir: out, executions: 0 }
  const t0 = Date.now()
  const reviewing = !!reviewerModel && existsSync(readbackPath)
  const cands = []
  const manifest = { schema_version: '0.1', kind: 'agent', circuit_dir: circuitDir, model: { name: modelName ?? model.name, real_ai: model.real_ai, reported: [] }, real_ai: model.real_ai, human_interventions: 0, budget: task.budget, limits: { max_model_calls: maxModelCalls, time_ms: task.budget.time_ms }, model_calls: [], subagents: [], steps: [], candidates: [], verdict: null, reasons: [] }
  const save = () => { manifest.task = task.snapshot(); manifest.tool_calls = registry.log.length; manifest.duration_ms = Date.now() - t0; writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n') }
  // Every model call (designer or reviewer) goes through here: counted, timed, logged by role.
  const callModel = (role, m, msgs, tools, o = {}) => {
    if (manifest.model_calls.length >= maxModelCalls) throw new Error('model call limit reached (' + maxModelCalls + ')')
    const left = task.budget.time_ms - task.elapsed()
    if (left <= 0) throw new Error('wall-clock limit reached')
    const t = Date.now()
    const rec = { n: manifest.model_calls.length + 1, role, duration_ms: 0, tokens: 'unknown', outcome: 'ok' }
    manifest.model_calls.push(rec)
    try {
      const r = m.complete(msgs, tools, { ...o, role, timeout_ms: left })
      rec.duration_ms = Date.now() - t
      if (r.meta?.usage && r.meta.usage !== 'unknown') rec.tokens = r.meta.usage
      if (r.meta?.model && !manifest.model.reported.includes(r.meta.model)) manifest.model.reported.push(r.meta.model)
      if (r.meta?.attempts > 1) rec.cli_attempts = r.meta.attempts
      return r
    } catch (e) { rec.duration_ms = Date.now() - t; rec.outcome = 'error: ' + e.message.slice(0, 200); throw e }
  }
  const messages = [{ role: 'user', content: 'Draw the circuit in ' + circuitDir + ' following the task states CONCEPT, PLAN, EXECUTE, REVIEW, DIAGNOSE.\n\n' + DESIGNER_BRIEF }]
  let finishRefusals = 0
  let finished = false, lastValidation = null
  for (let n = 1; n <= maxSteps && !finished; n++) {
    let reply
    if (task.elapsed() > task.budget.time_ms) { manifest.reasons.push('wall-clock limit reached'); break }
    try { reply = callModel('designer', model, messages, registry.specs()) } catch (e) { manifest.reasons.push('model error: ' + e.message); break }
    if (!reply.tool_calls.length) { manifest.reasons.push('model made no tool call'); break }
    messages.push({ role: 'assistant', content: reply.text, tool_calls: reply.tool_calls })
    const notes = []
    for (const call of reply.tool_calls) {
      const step = { step: manifest.steps.length + 1, state_before: task.state, tool: call.name }
      let result
      if (!registry.has(call.name) || !toolAllowed('designer', call.name)) result = registry.call(registry.has(call.name) ? '__not_allowed_for_designer__' : call.name, call.input, ctx)
      else {
        const target = registry.stateOf(call.name)
        let gate = { ok: true }
        if (target === 'FINISH' && cands.at(-1)?.review?.verdict === 'changes' && task.iterations < task.budget.max_iterations && finishRefusals < 2) { finishRefusals++; gate = { ok: false, reason: 'reviewer requested changes and iterations remain; revise the plan (write_plan) or finish again to stop' } }
        else if (target === 'FINISH') gate = ctx.current ? (task.state === 'DIAGNOSE' ? { ok: true } : task.enter('DIAGNOSE')) : { ok: false, reason: 'finish requires an executed candidate' }
        else if (target === 'DIAGNOSE') gate = task.state === 'DIAGNOSE' ? { ok: true } : task.enter('DIAGNOSE', {})
        else if (target) gate = task.enter(target, { candidate_id: target === 'PLAN' ? call.input?.candidate_id ?? call.input?.plan?.candidate_id : undefined })
        if (!gate.ok) result = { status: 'REFUSED', reason: gate.reason }
        else {
          result = registry.call(call.name, call.input, ctx)
          if (call.name === 'plan_apply') {
            if (result.status === 'RENDERED') { manifest.candidates.push({ id: result.candidate_id, dir: result.dir }); cands.push({ id: result.candidate_id, dir: result.dir, validation: null, review: null, reviewFile: null }) }
            else if (result.status !== 'REFUSED' && result.status !== 'ERROR') task.enter('DIAGNOSE', { routing_failure: result.routing_failure })
          }
          if (call.name === 'validate' && result.status === 'OK') {
            lastValidation = result
            const c = cands.at(-1)
            if (c) c.validation = result
            if (c && reviewing) {
              try {
                const rr = runReviewer({ complete: (m, t, o) => callModel('reviewer', reviewerModel, m, t, o), candidateId: c.id, candidateDir: c.dir, readbackPath, outDir: join(out, 'reviews') })
                c.review = rr.review; c.reviewFile = rr.file
                manifest.subagents.push({ role: 'reviewer', candidate_id: c.id, inputs: rr.inputs.files, prompt_sha256: rr.inputs.prompt_sha256, excluded: rr.inputs.excluded, verdict: rr.review.verdict, model_verdict: rr.review.model_verdict, readback: rr.review.readback_correct + '/' + rr.review.readback_total, accuracy: rr.review.readback_accuracy })
                const wrong = rr.review.readback.filter((r) => !r.correct).map((r) => r.net)
                notes.push('[Remaining: iterations ' + (task.budget.max_iterations - task.iterations) + ', model calls ' + (maxModelCalls - manifest.model_calls.length) + ', time ' + Math.max(0, Math.round((task.budget.time_ms - task.elapsed()) / 1000)) + ' s] Independent reviewer verdict for ' + c.id + ': ' + rr.review.verdict + '; readback ' + rr.review.readback_correct + '/' + rr.review.readback_total + (wrong.length ? ' (not readable from the picture: ' + wrong.join(', ') + ')' : '') + '. Findings: ' + JSON.stringify(rr.review.findings) + (rr.review.verdict === 'changes' ? ' Revise the plan (read_diagnostic then write_plan), or finish to stop.' : ''))
              } catch (e) { manifest.subagents.push({ role: 'reviewer', candidate_id: c.id, error: e.message }); manifest.reasons.push('reviewer error: ' + e.message) }
            } else if (c && reviewerModel && !reviewing) manifest.reasons.push('no readback.json: reviewer not launched')
            if (c && !c.review) notes.push('[Remaining: iterations ' + (task.budget.max_iterations - task.iterations) + ', model calls ' + (maxModelCalls - manifest.model_calls.length) + '] No independent review of ' + c.id + ' was obtained.')
          }
          if (target === 'FINISH') finished = true
        }
      }
      step.state_after = task.state
      step.input_sha256 = registry.log.at(-1)?.input_sha256
      step.tool_status = result.status
      if (result.reason) step.reason = result.reason
      step.candidate_id = result.candidate_id ?? null
      step.verdict = result.validation_status ?? result.result_status ?? null
      manifest.steps.push(step)
      messages.push({ role: 'tool', name: call.name, content: JSON.stringify(result) })
      save()
    }
    for (const n of notes) messages.push({ role: 'user', content: n })
  }
  // Final verdict by the Coordinator, never by the model. Best candidate: fewest
  // MUST failures, then reviewer approval, then readback accuracy, then latest.
  let verdict = 'BLOCKED'
  const rank = (c) => [c.validation ? c.validation.must_fail.length : 99, c.review?.verdict === 'approve' ? 0 : 1, -(c.review?.readback_accuracy ?? 0)]
  const best = [...cands].reverse().sort((x, y) => { const a = rank(x), b = rank(y); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0 })[0]
  if (!best) manifest.reasons.push('no candidate rendered')
  else {
    manifest.best_candidate = best.id
    lastValidation = best.validation
    if (lastValidation?.must_fail.length) { verdict = 'FAIL'; manifest.reasons.push('MUST rules fail: ' + lastValidation.must_fail.join(', ')) }
    else {
      const ind = independentReview(best.reviewFile ?? review, best.dir)
      manifest.independent_review = ind
      if (!lastValidation) manifest.reasons.push('current candidate not validated')
      else if (ind.status !== 'APPROVED') manifest.reasons.push('independent review ' + ind.status + (ind.reason ? ' (' + ind.reason + ')' : ''))
      else if (lastValidation.unresolved.length) manifest.reasons.push(lastValidation.unresolved.length + ' MUST rules not checked')
      else verdict = 'PASS'
    }
  }
  if (!model.real_ai) manifest.reasons.push('model from fixture (not an AI result)')
  manifest.verdict = verdict
  task.state = verdict === 'PASS' ? 'DONE' : verdict
  manifest.final_state = task.state
  save()
  return manifest
}
