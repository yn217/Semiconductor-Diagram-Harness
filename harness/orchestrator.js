// Minimal end-to-end harness (docs/03 pipeline, docs/harness-delivery-plan
// M1): one entry from a specification Markdown to a final verdict.
//
//   INGEST -> MODEL (adapter) -> IR checks -> generate (layout, routing,
//   rendering, rule checks) -> REVIEW (machine findings + independent
//   review) -> FIX (adapter) -> ... -> verdict
//
// Verdicts: FAIL (a MUST rule fails or the IR is invalid), BLOCKED (limits
// reached, no model adapter, MUST rules NOT_CHECKED, or no independent review
// of the final image), PASS only with machine checks clean AND an independent
// review approving the exact final preview.png (hash match). The generator's
// own findings never make a PASS (docs/03 state management).
//
// Adapters are exchangeable. 'fixture' reads a Circuit IR named by the spec
// and is recorded as real_ai: false; 'ai' needs an external model command and
// is BLOCKED until one is connected. Nothing here edits the IR's connectivity.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, cpSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { generate } from './run.js'
import { inspect } from './model.js'
import { automatic } from './hierarchy.js'

const sha = (b) => createHash('sha256').update(b).digest('hex')
const now = () => performance.now()

// Specification front matter: "key: value" lines before the first blank line
// after a leading "---" line (title, fixture, view, operations).
export function readSpec(path) {
  const text = readFileSync(path, 'utf8')
  const meta = {}
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (m) for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return { text, meta, hash: sha(text) }
}

export const adapters = {
  fixture: {
    real_ai: false,
    // MODEL: the IR named by the spec (relative to the spec file).
    model(spec, specPath) {
      if (!spec.meta.fixture) return { blocked: 'fixture adapter: spec has no "fixture:" entry' }
      const dir = resolve(dirname(specPath), spec.meta.fixture)
      if (!existsSync(join(dir, 'circuit.json'))) return { blocked: 'fixture adapter: no circuit.json in ' + dir }
      const circuit = JSON.parse(readFileSync(join(dir, 'circuit.json'), 'utf8'))
      const operations = existsSync(join(dir, 'operations.json')) ? JSON.parse(readFileSync(join(dir, 'operations.json'), 'utf8')) : {}
      return { circuit, operations, sources: ['fixture ' + spec.meta.fixture] }
    },
    // FIX: a fixture cannot change the model; it may only switch display
    // options the spec allows. No allowed change -> stop iterating.
    fix(requests, state) {
      return null
    },
  },
  ai: {
    real_ai: true,
    model() {
      const cmd = process.env.HARNESS_AI_COMMAND
      if (!cmd) return { blocked: 'ai adapter: no model connected (set HARNESS_AI_COMMAND)' }
      return { blocked: 'ai adapter: HARNESS_AI_COMMAND is set but the exchange format is not implemented yet' }
    },
    fix() {
      return null
    },
  },
}

// REVIEW (machine part): MUST rule failures and NOT_CHECKED MUST rules as
// machine-readable change requests.
export function machineFindings(runDir) {
  const p = join(runDir, 'validation.json')
  if (!existsSync(p)) return [{ rule: 'RUN', severity: 'MUST', target: [], request: 'generation produced no validation.json' }]
  const v = JSON.parse(readFileSync(p, 'utf8'))
  const out = []
  for (const r of v.rule_results ?? []) {
    if (r.severity !== 'MUST') continue
    if (r.status === 'FAIL') out.push({ rule: r.rule_id, severity: 'MUST', status: 'FAIL', target: r.affected_ids ?? [], request: 'fix ' + r.rule_id + (r.reason ? ': ' + r.reason : '') })
  }
  // validation.json "unresolved" lists rule ids not yet checked (counted
  // below as NOT_CHECKED), not failures.
  const notChecked = (v.rule_results ?? []).filter((r) => r.severity === 'MUST' && r.status === 'NOT_CHECKED').map((r) => r.rule_id)
  return { findings: out, notChecked, status: v.status }
}

// REVIEW (independent part): a review file written by another agent or a
// person. It must name the sha256 of the preview.png it judged.
export function independentReview(reviewPath, runDir) {
  if (!reviewPath) return { status: 'NOT_CHECKED', reason: 'no independent review supplied' }
  const r = JSON.parse(readFileSync(reviewPath, 'utf8'))
  const png = join(runDir, 'preview.png')
  const actual = existsSync(png) ? sha(readFileSync(png)) : null
  if (!actual || r.preview_sha256 !== actual) return { status: 'STALE', reason: 'review is for another image', reviewer: r.reviewer ?? null }
  const blocking = (r.findings ?? []).filter((f) => ['MUST', 'major', 'critical'].includes(f.severity))
  return { status: r.verdict === 'approve' && !blocking.length ? 'APPROVED' : 'CHANGES_REQUESTED', reviewer: r.reviewer ?? null, findings: r.findings ?? [] }
}

function engineVersion() {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return null
  }
}

export function pipeline(specPath, out, opt = {}) {
  const { adapter: name = 'fixture', maxIterations = 5, budgetMs = 15 * 60 * 1000, review = null } = opt
  if (existsSync(out)) throw new Error('output exists: ' + out)
  mkdirSync(out, { recursive: true })
  const t0 = now()
  const steps = []
  const step = (stage, fn) => {
    const s = now()
    const result = fn()
    steps.push({ stage, ms: Math.round(now() - s) })
    return result
  }
  const adapter = adapters[name]
  const manifest = {
    schema_version: '0.1',
    kind: 'pipeline',
    spec: { path: specPath, sha256: null },
    adapter: { name, real_ai: adapter?.real_ai ?? null },
    engine: engineVersion(),
    limits: { max_iterations: maxIterations, budget_ms: budgetMs },
    steps,
    iterations: [],
    verdict: null,
    reasons: [],
  }
  const finish = (verdict, reasons) => {
    manifest.verdict = verdict
    manifest.reasons = reasons
    manifest.total_ms = Math.round(now() - t0)
    writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    writeFileSync(join(out, 'report.md'), report(manifest))
    return manifest
  }
  if (!adapter) return finish('BLOCKED', ['unknown adapter ' + name])
  // INGEST
  const spec = step('INGEST', () => readSpec(specPath))
  manifest.spec.sha256 = spec.hash
  manifest.spec.title = spec.meta.title ?? null
  // MODEL
  const model = step('MODEL', () => adapter.model(spec, specPath))
  if (model.blocked) return finish('BLOCKED', [model.blocked])
  manifest.sources = model.sources
  // IR checks (schema, references, widths, hierarchy): inspect() throws.
  const ir = step('IR_CHECK', () => {
    try {
      inspect(model.circuit, automatic(model.circuit.revision))
      return null
    } catch (e) {
      return e.message
    }
  })
  manifest.ir_sha256 = sha(JSON.stringify(model.circuit))
  if (ir) return finish('FAIL', ['IR: ' + ir])
  let state = { view: spec.meta.view ?? undefined }
  let last = null
  for (let i = 1; i <= maxIterations; i++) {
    if (now() - t0 > budgetMs) {
      manifest.reasons.push('time budget reached')
      break
    }
    const input = join(out, 'iter-' + i, 'input')
    const runDir = join(out, 'iter-' + i, 'run')
    mkdirSync(input, { recursive: true })
    writeFileSync(join(input, 'circuit.json'), JSON.stringify(model.circuit, null, 2) + '\n')
    writeFileSync(join(input, 'operations.json'), JSON.stringify(model.operations ?? {}, null, 2) + '\n')
    const s = now()
    let status
    try {
      status = generate(input, runDir, undefined, 'auto', state.view)
    } catch (e) {
      status = 'FAIL'
      if (!existsSync(runDir)) mkdirSync(runDir, { recursive: true })
    }
    const gen_ms = Math.round(now() - s)
    const machine = step('REVIEW_MACHINE', () => machineFindings(runDir))
    const indep = step('REVIEW_INDEPENDENT', () => independentReview(review, runDir))
    const it = { iteration: i, view: state.view ?? null, status, generate_ms: gen_ms, findings: machine.findings, must_not_checked: machine.notChecked, independent: indep }
    manifest.iterations.push(it)
    last = { it, runDir }
    if (!machine.findings.length && !machine.notChecked.length && indep.status === 'APPROVED') break
    // FIX: the adapter turns requests into a new candidate, or stops.
    const next = step('FIX', () => adapter.fix([...machine.findings, ...(indep.findings ?? [])], state))
    if (!next) break
    // Diagnostic drawings of a superseded iteration are kept apart.
    mkdirSync(join(out, 'rejected'), { recursive: true })
    renameSync(join(out, 'iter-' + i), join(out, 'rejected', 'iter-' + i))
    state = next
  }
  if (!last) return finish('BLOCKED', manifest.reasons.length ? manifest.reasons : ['no iteration ran'])
  cpSync(last.runDir, join(out, 'final'), { recursive: true })
  const { it } = last
  if (it.findings.length) return finish('FAIL', it.findings.map((f) => f.rule + ': ' + f.request).slice(0, 20))
  const reasons = []
  if (it.must_not_checked.length) reasons.push(it.must_not_checked.length + ' MUST rules not checked (' + it.must_not_checked.slice(0, 8).join(', ') + (it.must_not_checked.length > 8 ? ', …; full list in final/validation.json' : '') + ')')
  if (it.independent.status !== 'APPROVED') reasons.push('independent review ' + it.independent.status + (it.independent.reason ? ' (' + it.independent.reason + ')' : ''))
  if (!adapter.real_ai) reasons.push('model from fixture adapter (not an AI result)')
  if (reasons.length && (it.must_not_checked.length || it.independent.status !== 'APPROVED')) return finish('BLOCKED', reasons)
  return finish('PASS', reasons)
}

function report(m) {
  const lines = [
    '# Pipeline report',
    '',
    `- Verdict: **${m.verdict}**`,
    `- Spec: ${m.spec.path} (sha256 ${m.spec.sha256?.slice(0, 12) ?? '-'})${m.spec.title ? ' / ' + m.spec.title : ''}`,
    `- Adapter: ${m.adapter.name} (real AI: ${m.adapter.real_ai})`,
    `- Engine: ${m.engine ?? 'unknown'}, total ${m.total_ms} ms, iterations ${m.iterations.length}/${m.limits.max_iterations}`,
    '',
    '## Reasons',
    '',
    ...(m.reasons.length ? m.reasons.map((r) => '- ' + r) : ['- none']),
    '',
    '## Iterations',
    '',
    '| # | status | generate ms | MUST findings | MUST not checked | independent review |',
    '|---|---|---|---|---|---|',
    ...m.iterations.map((i) => `| ${i.iteration} | ${i.status} | ${i.generate_ms} | ${i.findings.length} | ${i.must_not_checked.length} | ${i.independent.status} |`),
    '',
  ]
  return lines.join('\n')
}
