// Agent Loop: the model chooses tool calls, the Task (Coordinator) enforces
// states and limits, every step is persisted to OUT/manifest.json. The verdict
// is never PASS (state DONE) without an independent review matching the
// preview sha (orchestrator.independentReview). human_interventions is 0.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Task } from './task.js'
import { createRegistry } from './tools.js'
import { independentReview } from '../orchestrator.js'

export function runAgent(circuitDir, out, opt = {}) {
  const { model, budget = {}, review = null, maxSteps = 40, clock } = opt
  const task = new Task(budget, clock)
  const registry = createRegistry()
  mkdirSync(out, { recursive: true })
  const ctx = { circuitDir, runDir: out, executions: 0 }
  const manifest = { schema_version: '0.1', kind: 'agent', circuit_dir: circuitDir, model: { name: model.name, real_ai: model.real_ai }, real_ai: model.real_ai, human_interventions: 0, budget: task.budget, steps: [], candidates: [], verdict: null, reasons: [] }
  const save = () => { manifest.task = task.snapshot(); manifest.tool_calls = registry.log.length; writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n') }
  const messages = [{ role: 'user', content: 'Draw the circuit in ' + circuitDir + ' following the task states CONCEPT, PLAN, EXECUTE, REVIEW, DIAGNOSE.' }]
  let finished = false, lastValidation = null
  for (let n = 1; n <= maxSteps && !finished; n++) {
    let reply
    try { reply = model.complete(messages, registry.specs()) } catch (e) { manifest.reasons.push('model error: ' + e.message); break }
    if (!reply.tool_calls.length) { manifest.reasons.push('model made no tool call'); break }
    messages.push({ role: 'assistant', content: reply.text, tool_calls: reply.tool_calls })
    for (const call of reply.tool_calls) {
      const step = { step: manifest.steps.length + 1, state_before: task.state, tool: call.name }
      let result
      if (!registry.has(call.name)) result = registry.call(call.name, call.input, ctx)
      else {
        const target = registry.stateOf(call.name)
        let gate = { ok: true }
        if (target === 'FINISH') gate = ctx.current ? (task.state === 'DIAGNOSE' ? { ok: true } : task.enter('DIAGNOSE')) : { ok: false, reason: 'finish requires an executed candidate' }
        else if (target === 'DIAGNOSE') gate = task.state === 'DIAGNOSE' ? { ok: true } : task.enter('DIAGNOSE', {})
        else if (target) gate = task.enter(target, { candidate_id: target === 'PLAN' ? call.input?.candidate_id ?? call.input?.plan?.candidate_id : undefined })
        if (!gate.ok) result = { status: 'REFUSED', reason: gate.reason }
        else {
          result = registry.call(call.name, call.input, ctx)
          if (call.name === 'plan_apply') {
            if (result.status === 'RENDERED') manifest.candidates.push({ id: result.candidate_id, dir: result.dir })
            else if (result.status !== 'REFUSED' && result.status !== 'ERROR') task.enter('DIAGNOSE', { routing_failure: result.routing_failure })
          }
          if (call.name === 'validate' && result.status === 'OK') lastValidation = result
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
  }
  // Final verdict by the Coordinator, never by the model.
  let verdict = 'BLOCKED'
  if (!manifest.candidates.length) manifest.reasons.push('no candidate rendered')
  else if (lastValidation?.must_fail.length) { verdict = 'FAIL'; manifest.reasons.push('MUST rules fail: ' + lastValidation.must_fail.join(', ')) }
  else {
    const ind = independentReview(review, ctx.current.dir)
    manifest.independent_review = ind
    if (!lastValidation) manifest.reasons.push('current candidate not validated')
    else if (ind.status !== 'APPROVED') manifest.reasons.push('independent review ' + ind.status + (ind.reason ? ' (' + ind.reason + ')' : ''))
    else if (lastValidation.unresolved.length) manifest.reasons.push(lastValidation.unresolved.length + ' MUST rules not checked')
    else verdict = 'PASS'
  }
  if (!model.real_ai) manifest.reasons.push('model from fixture (not an AI result)')
  manifest.verdict = verdict
  task.state = verdict === 'PASS' ? 'DONE' : verdict
  manifest.final_state = task.state
  save()
  return manifest
}
