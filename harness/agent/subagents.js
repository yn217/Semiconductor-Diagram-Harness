// Subagent Manager (#40, docs/35 section 0 and 3). Roles run with separate
// contexts, declared inputs/outputs and a per-role tool allowlist. The
// Coordinator (loop.js) launches the reviewer after a candidate rendered.
//
// Reviewer phase 1: ONLY the preview image and the question texts (ids q1..,
// no net/from/to/width answers); never the IR, plan, intent or method. The
// exact inputs are hashed and logged. Phase 2: the harness scores the answers
// against readback.json in code. preview_sha256 is computed here.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, copyFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'

const sha = (b) => createHash('sha256').update(b).digest('hex')

export const ROLES = {
  designer: {
    inputs: ['circuit IR via Tool Registry', 'understanding.md', 'reviewer findings (text only)'],
    outputs: ['concept', 'layout plan'],
    tools: ['read_circuit', 'read_understanding', 'analyze', 'measure', 'write_concept', 'plan_patch', 'write_plan', 'plan_apply', 'adopt_candidate', 'adopt_frozen_base', 'adopt_direct_svg', 'adopt_direct_sheets', 'draw_patch', 'draw_apply', 'draw_view', 'validate', 'operation_overlay', 'read_diagnostic', 'finish'],
  },
  reviewer: {
    inputs: ['preview.png', 'questions.json (question texts only)'],
    outputs: ['review (verdict, answers, findings)'],
    tools: [], // no harness tools; the model CLI gets Read limited to the sandbox directory
    sandbox_files: ['preview.png', 'questions.json'],
  },
}
export const toolAllowed = (role, name) => !!ROLES[role] && ROLES[role].tools.includes(name)

// Fraction of readback answers that must be correct before an approve stands.
export const READBACK_THRESHOLD = 0.8

export function questionTexts(readback) {
  return (readback.questions ?? []).map((q, i) => ({ id: 'q' + (i + 1), q: q.q }))
}

// Enforcement in code: no answer string of readback.json may appear in what
// the reviewer is given.
export function assertNoAnswers(readback, ...texts) {
  const hay = texts.join('\n')
  for (const q of readback.questions ?? []) {
    for (const v of [q.net, q.from, q.to]) if (typeof v === 'string' && v && hay.includes(v)) throw new Error('reviewer input would leak an answer: ' + v)
  }
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/\(boundary\)/g, '').replace(/[^a-z0-9_.]/g, '')
// Phase 2 scoring, by the harness. Width is compared only when the model gave one.
export function scoreReadback(answers, readback) {
  const rows = (readback.questions ?? []).map((q, i) => {
    const a = answers.find((x) => x.id === 'q' + (i + 1)) ?? {}
    const correct = norm(a.from) === norm(q.from) && norm(a.to) === norm(q.to) && (a.width == null || Number(a.width) === q.width)
    return { net: q.net, from: a.from ?? null, to: a.to ?? null, width: a.width ?? null, correct }
  })
  const ok = rows.filter((r) => r.correct).length
  return { rows, correct: ok, total: rows.length, accuracy: rows.length ? ok / rows.length : 0 }
}

// Strict validation of the reviewer's JSON; throws on any deviation.
export function parseReview(text, ids) {
  let o
  try { o = JSON.parse(text) } catch { throw new Error('review is not JSON') }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('review is not an object')
  if (!['approve', 'changes'].includes(o.verdict)) throw new Error('verdict must be approve or changes')
  if (!Array.isArray(o.answers)) throw new Error('answers must be an array')
  const seen = new Set()
  for (const a of o.answers) {
    if (!a || !ids.includes(a.id) || seen.has(a.id)) throw new Error('answer with unknown or repeated id')
    if (typeof a.from !== 'string' || typeof a.to !== 'string') throw new Error('answer ' + a.id + ' needs string from/to')
    if (a.width != null && typeof a.width !== 'number') throw new Error('answer ' + a.id + ' width must be a number')
    seen.add(a.id)
  }
  if (seen.size !== ids.length) throw new Error('every question must be answered exactly once')
  if (!Array.isArray(o.findings ?? [])) throw new Error('findings must be an array')
  for (const f of o.findings ?? []) if (!f || typeof f.issue !== 'string' || !['MUST', 'major', 'minor'].includes(f.severity)) throw new Error('finding needs issue and severity MUST|major|minor')
  return { verdict: o.verdict, answers: o.answers, findings: o.findings ?? [] }
}

export function reviewerPrompt(questions) {
  return [
    'Review the architecture diagram in ./preview.png (use the Read tool on it). You see nothing else about the circuit.',
    'Answer every question using only what is drawn in the picture. For each: "from" = the source end (instance.port, or the boundary port name followed by " (boundary)"), "to" = the sink end, "width" = the bit width shown on the wire, or null if not shown.',
    'Questions (also in ./questions.json):',
    ...questions.map((q) => q.id + ': ' + q.q),
    'Then give a verdict: "approve" only if the diagram is clear, readable and every connection can be followed; otherwise "changes". List concrete findings (where in the image, the issue, a request) with severity MUST, major or minor.',
    'Reply with exactly one JSON object: {"verdict":"approve|changes","answers":[{"id":"q1","from":"...","to":"...","width":64}],"findings":[{"where":"...","issue":"...","severity":"major","request":"..."}]}',
  ].join('\n')
}

// complete(messages, tools, opts) is the loop's counted/logged model call.
export function runReviewer({ complete, candidateId, candidateDir, readbackPath, outDir }) {
  const readback = JSON.parse(readFileSync(readbackPath, 'utf8'))
  const png = join(candidateDir, 'preview.png')
  if (!existsSync(png)) throw new Error('no preview.png to review')
  const questions = questionTexts(readback)
  const prompt = reviewerPrompt(questions)
  const qjson = JSON.stringify({ questions }, null, 2)
  assertNoAnswers(readback, prompt, qjson)
  const sandbox = mkdtempSync(join(tmpdir(), 'reviewer-'))
  try {
    copyFileSync(png, join(sandbox, 'preview.png'))
    writeFileSync(join(sandbox, 'questions.json'), qjson)
    const files = readdirSync(sandbox).sort()
    if (JSON.stringify(files) !== JSON.stringify([...ROLES.reviewer.sandbox_files].sort())) throw new Error('reviewer sandbox has unexpected content: ' + files.join(','))
    const previewSha = sha(readFileSync(png))
    const inputs = {
      role: 'reviewer', candidate_id: candidateId,
      files: files.map((f) => ({ name: f, sha256: sha(readFileSync(join(sandbox, f))) })),
      prompt_sha256: sha(prompt), question_ids: questions.map((q) => q.id),
      excluded: ['circuit IR', 'layout plan', 'designer intent/messages', 'readback net/from/to/width answers'],
    }
    mkdirSync(outDir, { recursive: true })
    writeFileSync(join(outDir, candidateId + '.inputs.json'), JSON.stringify({ ...inputs, prompt }, null, 2) + '\n')
    let messages = [{ role: 'user', content: prompt }]
    let parsed = null, lastErr = ''
    for (let attempt = 1; attempt <= 2 && !parsed; attempt++) {
      const reply = complete(messages, [], { role: 'reviewer', sandbox_dir: sandbox })
      try { parsed = parseReview(reply.text, questions.map((q) => q.id)) } catch (e) {
        lastErr = e.message
        messages = [...messages, { role: 'assistant', content: reply.text }, { role: 'user', content: 'Rejected: ' + e.message + '. Reply with exactly one JSON object in the required format.' }]
      }
    }
    if (!parsed) throw new Error('reviewer output malformed after retry: ' + lastErr)
    const score = scoreReadback(parsed.answers, readback)
    const findings = [...parsed.findings]
    let verdict = parsed.verdict
    if (score.accuracy < READBACK_THRESHOLD) {
      score.rows.forEach((r, i) => { if (!r.correct) findings.push({ target: r.net, where: 'readback question ' + questions[i].id, issue: 'reviewer could not read the connection from the picture: ' + questions[i].q + ' (answered ' + r.from + ' -> ' + r.to + ')', severity: 'major', request: 'make net ' + r.net + ' traceable in the drawing' }) })
      verdict = 'changes'
    }
    const review = {
      reviewer: 'subagent:reviewer', preview_sha256: previewSha, verdict,
      model_verdict: parsed.verdict, readback: score.rows, readback_accuracy: score.accuracy,
      readback_correct: score.correct, readback_total: score.total, findings,
    }
    const file = join(outDir, candidateId + '.review.json')
    writeFileSync(file, JSON.stringify(review, null, 2) + '\n')
    return { review, file, inputs }
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
}

const OPERATION_IMAGE_QUESTIONS = [
  { id: 'q1', q: 'Can you follow the highlighted active route from its source to its destination in this image?' },
  { id: 'q2', q: 'Does the dimmed base still show enough hardware structure to understand where that route belongs?' },
  { id: 'q3', q: 'Are the event/time/state annotations readable and visually associated with the relevant route or resource?' },
  { id: 'q4', q: 'Are crossings, overlap, clutter, or ambiguity low enough that a hardware designer can read this view?' },
]

function parseOperationImageReview(text) {
  let value
  try { value = JSON.parse(text) } catch { throw new Error('operation image review is not JSON') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('operation image review is not an object')
  if (!['approve', 'changes'].includes(value.verdict)) throw new Error('operation image review verdict must be approve or changes')
  if (!Array.isArray(value.answers)) throw new Error('operation image review answers must be an array')
  const ids = OPERATION_IMAGE_QUESTIONS.map((q) => q.id)
  const seen = new Set()
  for (const answer of value.answers) {
    if (!answer || !ids.includes(answer.id) || seen.has(answer.id)) throw new Error('operation image review has an unknown or repeated question id')
    if (!['yes', 'no', 'unclear'].includes(answer.answer)) throw new Error('operation image review answer must be yes, no or unclear')
    seen.add(answer.id)
  }
  if (seen.size !== ids.length) throw new Error('operation image review must answer every question')
  if (!Array.isArray(value.findings ?? [])) throw new Error('operation image review findings must be an array')
  for (const finding of value.findings ?? [])
    if (!finding || typeof finding.issue !== 'string' || !['MUST', 'major', 'minor'].includes(finding.severity)) throw new Error('operation image review finding needs issue and severity MUST|major|minor')
  if (value.answers.some((answer) => answer.answer !== 'yes') && value.verdict !== 'changes')
    throw new Error('operation image review cannot approve a view with a no or unclear answer')
  return { verdict: value.verdict, answers: value.answers, findings: value.findings ?? [] }
}

// An independent, picture-only review of one generated Operation Overlay.
// The reviewer is given neither Circuit IR nor trace, bindings, intent, or labels
// beyond the neutral visual questions below.
export function runOperationImageReviewer({ complete, candidateId, eventId, overlayDir, outDir }) {
  const png = join(overlayDir, 'overlay.png')
  if (!existsSync(png)) throw new Error('no overlay.png to review')
  const sandbox = mkdtempSync(join(tmpdir(), 'operation-reviewer-'))
  try {
    copyFileSync(png, join(sandbox, 'preview.png'))
    const questions = OPERATION_IMAGE_QUESTIONS
    const questionsJson = JSON.stringify({ questions }, null, 2)
    writeFileSync(join(sandbox, 'questions.json'), questionsJson)
    const files = readdirSync(sandbox).sort()
    if (JSON.stringify(files) !== JSON.stringify([...ROLES.reviewer.sandbox_files].sort())) throw new Error('operation reviewer sandbox has unexpected content: ' + files.join(','))
    const prompt = [
      'Review ./preview.png using only the image. It is an Operation Overlay over a semiconductor hardware diagram.',
      'Do not infer circuit facts from the event identifier. Assess only visible readability and traceability.',
      'Questions (also in ./questions.json):',
      ...questions.map((q) => q.id + ': ' + q.q),
      'Answer each question yes, no, or unclear. Approve only when every answer is yes. Findings must describe visible evidence and a concrete improvement.',
      'Reply with exactly one JSON object: {"verdict":"approve|changes","answers":[{"id":"q1","answer":"yes|no|unclear"}],"findings":[{"where":"...","issue":"...","severity":"MUST|major|minor","request":"..."}]}',
    ].join('\n')
    mkdirSync(outDir, { recursive: true })
    const reviewId = candidateId + '-' + eventId
    const inputs = {
      role: 'operation_reviewer', candidate_id: candidateId, event_id: eventId,
      files: files.map((name) => ({ name, sha256: sha(readFileSync(join(sandbox, name))) })),
      prompt_sha256: sha(prompt),
      excluded: ['Circuit IR', 'saved layout and routing data', 'Operation IR', 'trace and bindings', 'designer intent/messages'],
    }
    writeFileSync(join(outDir, reviewId + '.inputs.json'), JSON.stringify({ ...inputs, prompt }, null, 2) + '\n')
    let messages = [{ role: 'user', content: prompt }]
    let parsed = null, lastError = ''
    for (let attempt = 1; attempt <= 2 && !parsed; attempt++) {
      const reply = complete(messages, [], { role: 'reviewer', sandbox_dir: sandbox })
      try { parsed = parseOperationImageReview(reply.text) }
      catch (error) {
        lastError = error.message
        messages = [...messages, { role: 'assistant', content: reply.text }, { role: 'user', content: 'Rejected: ' + lastError + '. Reply with exactly the requested JSON object.' }]
      }
    }
    if (!parsed) throw new Error('operation image review malformed after retry: ' + lastError)
    const review = { reviewer: 'subagent:operation-image-reviewer', candidate_id: candidateId, event_id: eventId, preview_sha256: sha(readFileSync(png)), ...parsed }
    const file = join(outDir, reviewId + '.review.json')
    writeFileSync(file, JSON.stringify(review, null, 2) + '\n')
    return { review, file, inputs }
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
}
