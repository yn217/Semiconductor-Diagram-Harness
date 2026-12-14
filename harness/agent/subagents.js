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
    tools: ['read_circuit', 'read_understanding', 'analyze', 'measure', 'write_concept', 'plan_patch', 'write_plan', 'plan_apply', 'draw_patch', 'draw_apply', 'draw_view', 'validate', 'read_diagnostic', 'finish'],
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
export const READBACK_THRESHOLD = 1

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

const norm = (s) => String(s ?? '').toLowerCase().replace(/\(boundary\)/g, '').trim()
// Phase 2 scoring, by the harness. Every connection question requires a positive integer width.
export function scoreReadback(answers, readback) {
  const rows = (readback.questions ?? []).map((q, i) => {
    const a = answers.find((x) => x.id === 'q' + (i + 1)) ?? {}
    const correct = norm(a.from) === norm(q.from) && norm(a.to) === norm(q.to) && Number.isSafeInteger(q.width) && q.width > 0 && a.width === q.width && !!norm(q.from) && !!norm(q.to)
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
    let verdict = findings.some(f => f.severity === 'MUST') ? 'changes' : parsed.verdict
    if (score.accuracy < READBACK_THRESHOLD) {
      score.rows.forEach((r, i) => { if (!r.correct) findings.push({ target: r.net, where: 'readback question ' + questions[i].id, issue: 'reviewer could not read the connection from the picture: ' + questions[i].q + ' (answered ' + r.from + ' -> ' + r.to + ', width ' + (r.width ?? 'unknown') + ')', severity: 'major', request: 'make net ' + r.net + ' traceable in the drawing' }) })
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
