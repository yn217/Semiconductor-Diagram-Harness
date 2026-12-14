// Agent Loop: the model chooses tool calls, the Task (Coordinator) enforces
// states and limits, every step is persisted to OUT/manifest.json. The verdict
// is never PASS (state DONE) without an independent review matching the
// preview sha (orchestrator.independentReview). human_interventions is 0.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { existsSync, mkdtempSync, rmSync, readdirSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Task } from './task.js'
import { createRegistry } from './tools.js'
import { independentReview } from '../orchestrator.js'
import { toolAllowed, runReviewer, runOperationImageReviewer } from './subagents.js'

const DESIGNER_BRIEF = [
  'You are the Designer. Draw the circuit with harness tools only. Order: read_circuit (also with {module} for detail), read_understanding, analyze (wiring facts before placing: connections, interface CANDIDATES you decide on, repeated sets with net-per-index mapping, hubs, feedback, congestion cuts when given {plan}; it never places or routes), measure (REAL box sizes w,h in px, symbol, margins; call it before planning and space boxes from these numbers: centre pitch >= w/2 + neighbour w/2 + gap, gap >= 40 plus free wire tracks of 8 px), write_concept, plan_patch (build the plan in SMALL steps: first {reset:true, patch:{schema,circuit_revision,module,strategy,intent,risk,blocks:{...}}}, then patches for relative, ports; one patch per reply, at most about 10 blocks per patch so the JSON stays short and balanced; use ONLY ids from read_circuit detail.plan_block_ids), write_plan with {} (uses the draft; or {plan} for a small plan), plan_apply, validate, then (if rejected/unroutable) read_diagnostic and write_plan again, or finish.',
  'write_plan input: {plan, candidate_id}. plan = {schema:"layout-plan/0.1", circuit_revision, module (top), candidate_id, parent:null, restart:"cold", strategy, intent, risk, blocks:{<instance id or boundary_<port id>>:{x,y} centre px}, relative:[{a,rel:"left_of|right_of|above|below|aligned_x|aligned_y",b,gap}], ports:{"<inst>.<port>":{side:"left|right|top|bottom",order:0}}}. Never put nets, widths or hierarchy in a plan (rejected). Use the measure sizes; overlaps are REJECTED with ids. measure with {plan} gives pin positions for a draft plan.',
  'Keep every reply short (a few sentences of text, one or a few tool calls); a reply that takes too long is aborted and wastes budget.',
  'After validate, an independent reviewer (separate context, sees only the picture) may answer with findings; revise the plan accordingly or finish. Only the Coordinator issues the verdict.',
  'If trace and bindings JSON are present in the circuit input, call operation_overlay after validate. It reuses the frozen candidate and renders events from one cached Operation IR; do not invent states or connections.',
].join('\n')

const DIRECT_BRIEF = [
  'You are the Designer. You DRAW directly: you decide every block position, pin and wire waypoint; the tools only render, check and show. Nothing is placed, routed or repaired for you.',
  'Method. 1 Understand: read_circuit (also {module} for detail), read_understanding. 2 Analyze: analyze, then list the flows (what goes where, widths, repeated sets, shared resources). 3 write_concept: at least 2 structurally different concepts (different representation/grouping/sheet split, not different coordinates); choose one and say why. 4 Plan rough routes for ALL nets together BEFORE coordinates: which side each pin faces, which lane each long wire uses, what is shared as a bundle/bus. 5 Set blocks, pins and wires jointly: give connected pins the same y (or x) so the wire is a straight line; put repeated parts on a regular pitch; keep wide gaps only where wires need lanes (>= 14 px apart). 6 Draw in steps with draw_patch (candidate_id + reset + sheet_def first, then groups/blocks, then pins, then wires/bundles; at most about 12 items per call; use rep for repeated items). 7 draw_apply (renders and runs both checkers), then draw_view and LOOK at the picture yourself. 8 Fix at the right level: wire (via waypoints) < pins (offset) < blocks (position/size) < grouping/sheet split < concept (new candidate_id, or draw_patch {from:"<candidate>"} to go back). 9 Make it compact (no empty areas, no stretched blocks), then validate when errors_total is 0, handle the independent reviewer\'s remarks, finish.',
  'Format: see the draw_patch tool description. Pin id = <instance>.<port> or top.<port>; wire net = a net id of read_circuit. Never write endpoints, widths or directions: they come from circuit.json. Symbols: mux/demux are slim (<= 48 px wide), arbiters are rectangles. Several sheets are allowed (one module may be drawn on several sheets; every sheet needs sheetref text saying what the others contain).',
  'Keep every reply SHORT: one draw_patch (or one other tool call) per reply and one sentence of text; a long JSON reply loses a brace and is discarded. A reply that takes too long is aborted and wastes budget. Unknown ids are refused with the list of accepted ids; use exactly those.',
  'Only the Coordinator issues the verdict (it needs 0 checker errors and an independent review of the picture).',
  'If trace and bindings JSON are present in the circuit input, call operation_overlay after validate. It reuses the frozen drawing spec and saved SVG geometry; do not invent states or connections.',
].join('\n')

export function runAgent(circuitDir, out, opt = {}) {
  const { model, budget = {}, review = null, maxSteps = 40, clock, reviewerModel = null, maxModelCalls: maxCallsOpt, modelName = null, callTimeoutMs = null, resume = false, effort = null, maxConsecutiveErrors = 2, method = 'plan', readbackPath = join(circuitDir, 'readback.json') } = opt
  mkdirSync(out, { recursive: true })
  const statePath = join(out, 'state.json')
  const loaded = resume && existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : null
  if (resume && !loaded) throw new Error('resume: no state.json in ' + out)
  const maxModelCalls = maxCallsOpt ?? loaded?.manifest.limits.max_model_calls ?? 40
  const task = new Task({ ...(method === 'direct' ? { max_iterations: 8 } : {}), ...(loaded?.manifest.budget ?? {}), ...budget }, clock)
  if (loaded) task.restore(loaded.task)
  const registry = createRegistry({ method })
  if (loaded && existsSync(join(out, 'tool-log.json'))) registry.log.push(...JSON.parse(readFileSync(join(out, 'tool-log.json'), 'utf8')))
  const ctx = { circuitDir, runDir: out, executions: 0, ...(loaded?.ctx ?? {}) }
  const t0 = Date.now() - (loaded?.manifest.duration_ms ?? 0)
  const reviewing = !!reviewerModel && existsSync(readbackPath)
  const cands = loaded?.cands ?? []
  const manifest = loaded?.manifest ?? { schema_version: '0.1', kind: 'agent', method, circuit_dir: circuitDir, model: { name: modelName ?? model.name, real_ai: model.real_ai, reported: [], effort: effort ?? 'cli-default' }, real_ai: model.real_ai, human_interventions: 0, budget: task.budget, limits: { max_model_calls: maxModelCalls, time_ms: task.budget.time_ms }, model_calls: [], errors: [], subagents: [], steps: [], candidates: [], verdict: null, reasons: [] }
  const persist = () => writeFileSync(statePath, JSON.stringify({ manifest, task: task.snapshot(), ctx: { executions: ctx.executions, concepts: ctx.concepts, plans: ctx.plans, measures: ctx.measures, pending: ctx.pending, current: ctx.current, validatedCandidateId: ctx.validatedCandidateId, draft: ctx.draft, draw: ctx.draw, drawCands: ctx.drawCands, drawSeq: ctx.drawSeq }, cands, messages, finishRefusals }))
  const save = () => { persist(); saveManifest() }
  const saveManifest = () => { manifest.task = task.snapshot(); manifest.tool_calls = registry.log.length; manifest.duration_ms = Date.now() - t0; writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n') }
  let messages, finishRefusals = 0
  // Every model call (designer or reviewer) goes through here: counted, timed, logged by role.
  // Per-attempt record (also for failures): usage, duration, effort, raw reply saved size-capped (model-claude redacts paths).
  const logAttempts = (rec, meta) => {
    if (!meta?.attempt_log) return
    mkdirSync(join(out, 'model-attempts'), { recursive: true })
    rec.effort = meta.effort ?? 'unknown'
    rec.attempts = meta.attempt_log.map((a) => {
      const f = 'call-' + String(rec.n).padStart(2, '0') + '-attempt-' + a.attempt + '.txt'
      writeFileSync(join(out, 'model-attempts', f), a.raw ?? '')
      const { raw, ...rest } = a
      return { ...rest, raw_file: 'model-attempts/' + f }
    })
    const u = rec.attempts.map((a) => a.usage).filter((x) => x && x !== 'unknown')
    if (u.length) rec.tokens = { input_tokens: u.reduce((n, x) => n + x.input_tokens, 0), output_tokens: u.reduce((n, x) => n + x.output_tokens, 0) }
  }
  // The call budget counts every CLI attempt (an adapter retry after malformed output is a real model call).
  const callsUsed = () => manifest.model_calls.reduce((n, r) => n + Math.max(1, r.cli_attempts ?? r.attempts?.length ?? 1), 0)
  const callModel = (role, m, msgs, tools, o = {}) => {
    if (callsUsed() >= maxModelCalls) throw new Error('model call limit reached (' + maxModelCalls + ')')
    const left = task.budget.time_ms - task.elapsed()
    if (left <= 0) throw new Error('wall-clock limit reached')
    const t = Date.now()
    const rec = { n: manifest.model_calls.length + 1, role, duration_ms: 0, tokens: 'unknown', outcome: 'ok' }
    manifest.model_calls.push(rec)
    try {
      const r = m.complete(msgs, tools, { ...o, role, timeout_ms: callTimeoutMs ? Math.min(callTimeoutMs, left) : left })
      logAttempts(rec, r.meta)
      rec.duration_ms = Date.now() - t
      if (r.meta?.usage && r.meta.usage !== 'unknown') rec.tokens = r.meta.usage
      if (r.meta?.model && !manifest.model.reported.includes(r.meta.model)) manifest.model.reported.push(r.meta.model)
      if (r.meta?.attempts > 1) rec.cli_attempts = r.meta.attempts
      return r
    } catch (e) { rec.duration_ms = Date.now() - t; rec.outcome = 'error: ' + e.message.slice(0, 200); logAttempts(rec, e.meta); throw e }
  }
  messages = loaded?.messages ?? [{ role: 'user', content: 'Draw the circuit in ' + circuitDir + ' following the task states CONCEPT, PLAN, EXECUTE, REVIEW, DIAGNOSE.\n\n' + (method === 'direct' ? DIRECT_BRIEF : DESIGNER_BRIEF) }]
  if (loaded) { finishRefusals = loaded.finishRefusals ?? 0; manifest.resumes = (manifest.resumes ?? 0) + 1; manifest.previous_stops = [...(manifest.previous_stops ?? []), { verdict: manifest.verdict, reasons: manifest.reasons }]; manifest.verdict = null; manifest.reasons = []; manifest.final_state = undefined }
  let consecutiveErrors = 0
  let finished = false, lastValidation = null
  for (let n = 1; n <= maxSteps && !finished; n++) {
    let reply
    if (task.elapsed() > task.budget.time_ms) { manifest.reasons.push('wall-clock limit reached'); break }
    // draw_view: the next designer call gets a sandbox holding ONLY the picture (reviewer pattern); removed right after.
    const view = ctx.pendingView ?? null
    ctx.pendingView = null
    let viewOpts = {}
    if (view) {
      const files = readdirSync(view.dir).sort()
      if (JSON.stringify(files) !== JSON.stringify(['view.png'])) { rmSync(view.dir, { recursive: true, force: true }); throw new Error('view sandbox has unexpected content: ' + files.join(',')) }
      viewOpts = { sandbox_dir: view.dir }
      manifest.views = [...(manifest.views ?? []), { call: manifest.model_calls.length + 1, candidate_id: view.candidate_id, sha256: view.sha256, sheet: view.sheet, region: view.region }]
    }
    try { reply = callModel('designer', model, messages, registry.specs(), viewOpts); consecutiveErrors = 0 } catch (e) { if (view) rmSync(view.dir, { recursive: true, force: true })
      // Fatal: not signed in, call/time limits. Anything else (timeout, malformed, CLI error) is recorded and the designer is told to work in smaller steps; stop after maxConsecutiveErrors in a row.
      if (e.code === 7) { // usage limit of the model service: not the designer's fault; end resumable
        manifest.errors.push({ call: manifest.model_calls.length, role: 'designer', kind: 'usage_limit', resumable: true, message: e.message.slice(0, 300) })
        manifest.reasons.push('usage limit of the model service (resumable with --resume): ' + e.message.slice(0, 200))
        break
      }
      const fatal = e.code === 3 || /call limit|wall-clock/.test(e.message)
      manifest.errors.push({ call: manifest.model_calls.length, role: 'designer', kind: e.code === 5 ? 'timeout' : e.code === 6 ? 'malformed' : e.code === 3 ? 'not_signed_in' : 'error', message: e.message.slice(0, 300) })
      consecutiveErrors++
      if (fatal || consecutiveErrors >= maxConsecutiveErrors) { manifest.reasons.push((fatal ? 'model error: ' : consecutiveErrors + ' consecutive model errors, last: ') + e.message); break }
      messages.push({ role: 'user', content: '[harness] Your last reply failed (' + manifest.errors.at(-1).kind + '; it was discarded). Reply much shorter and work in smaller steps: one small tool call per reply (' + (method === 'direct' ? 'e.g. draw_patch with at most 8 items: blocks first, then pins, then wires, then draw_apply' : 'e.g. plan_patch with only blocks, then one with relative, then ports, then write_plan {}') + '); keep text to one sentence. [Remaining: model calls ' + (maxModelCalls - callsUsed()) + ']' })
      save()
      continue
    }
    if (view) rmSync(view.dir, { recursive: true, force: true })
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
        else if (target) {
          // An imported, externally authored drawing is already a concrete layout plan.
          // Record that plan state before counting its execution in Agent Core.
          if (['adopt_direct_svg', 'adopt_direct_sheets'].includes(call.name) && task.state === 'CONCEPT') {
            gate = task.enter('PLAN', { candidate_id: call.input?.id })
            if (gate.ok) gate = task.enter('EXECUTE')
          }
          // direct drawing: after an apply/validate the designer patches again; the Coordinator routes through DIAGNOSE (as a failed plan_apply does)
          if (!['adopt_direct_svg', 'adopt_direct_sheets'].includes(call.name)) {
            if (target === 'PLAN' && method === 'direct' && (task.state === 'EXECUTE' || task.state === 'REVIEW')) task.enter('DIAGNOSE', {})
            gate = task.enter(target, { candidate_id: target === 'PLAN' ? call.input?.candidate_id ?? call.input?.plan?.candidate_id : undefined })
          }
        }
        if (!gate.ok) result = { status: 'REFUSED', reason: gate.reason }
        else {
          result = registry.call(call.name, call.input, ctx)
          if (call.name === 'plan_apply' || call.name === 'draw_apply' || call.name === 'adopt_candidate' || call.name === 'adopt_frozen_base' || call.name === 'adopt_direct_svg' || call.name === 'adopt_direct_sheets') {
            if (result.status === 'RENDERED') {
              manifest.candidates.push({ id: result.candidate_id, dir: result.dir }); cands.push({ id: result.candidate_id, dir: result.dir, validation: result.validation ?? null, review: null, reviewFile: null })
              if (result.validation) task.enter('DIAGNOSE', {}) // checker errors: fix them (draw_patch) before any review
            }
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
                notes.push('[Remaining: iterations ' + (task.budget.max_iterations - task.iterations) + ', model calls ' + (maxModelCalls - callsUsed()) + ', time ' + Math.max(0, Math.round((task.budget.time_ms - task.elapsed()) / 1000)) + ' s] Independent reviewer verdict for ' + c.id + ': ' + rr.review.verdict + '; readback ' + rr.review.readback_correct + '/' + rr.review.readback_total + (wrong.length ? ' (not readable from the picture: ' + wrong.join(', ') + ')' : '') + '. Findings: ' + JSON.stringify(rr.review.findings) + (rr.review.verdict === 'changes' ? ' Revise the plan (read_diagnostic then write_plan), or finish to stop.' : ''))
              } catch (e) { manifest.subagents.push({ role: 'reviewer', candidate_id: c.id, error: e.message }); manifest.reasons.push('reviewer error: ' + e.message) }
            } else if (c && reviewerModel && !reviewing) manifest.reasons.push('no readback.json: reviewer not launched')
            if (c && !c.review) notes.push('[Remaining: iterations ' + (task.budget.max_iterations - task.iterations) + ', model calls ' + (maxModelCalls - callsUsed()) + '] No independent review of ' + c.id + ' was obtained.')
          }
          if (target === 'FINISH') finished = true
        }
      }
      if (call.name === 'operation_overlay' && result.status === 'OK' && reviewerModel) {
        const eventId = result.selected_event_id ?? 'all-events'
        try {
          const rr = runOperationImageReviewer({
            complete: (m, t, o) => callModel('reviewer', reviewerModel, m, t, o),
            candidateId: result.candidate_id, eventId, overlayDir: result.overlay_dir,
            outDir: join(out, 'reviews', 'operations'),
          })
          result.independent_image_review = rr.review
          result.image_review_file = rr.file
          manifest.subagents.push({ role: 'operation_image_reviewer', candidate_id: result.candidate_id, event_id: eventId, preview_sha256: rr.review.preview_sha256, inputs: rr.inputs.files, prompt_sha256: rr.inputs.prompt_sha256, excluded: rr.inputs.excluded, verdict: rr.review.verdict, findings: rr.review.findings })
          notes.push('Independent image-only review for Operation Overlay ' + eventId + ': ' + rr.review.verdict + '. Findings: ' + JSON.stringify(rr.review.findings))
        } catch (e) {
          result.image_review_error = e.message
          manifest.subagents.push({ role: 'operation_image_reviewer', candidate_id: result.candidate_id, event_id: eventId, error: e.message })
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
  persist() // resumable state is the last non-terminal one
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
  const operationSteps = manifest.steps.filter((s) => s.tool === 'operation_overlay' && s.tool_status === 'OK')
  const operationReviews = manifest.subagents.filter((s) => s.role === 'operation_image_reviewer')
  if (reviewerModel && operationSteps.length && (operationReviews.length !== operationSteps.length || operationReviews.some((r) => r.verdict !== 'approve'))) {
    manifest.reasons.push('operation overlay image-only review is missing or requested changes')
    if (verdict === 'PASS') verdict = 'BLOCKED'
  }
  manifest.verdict = verdict
  task.state = verdict === 'PASS' ? 'DONE' : verdict
  manifest.final_state = task.state
  saveManifest()
  return manifest
}
