import { fileURLToPath } from 'node:url'
import { generate, verify, judgeLayout, generateFrozenOverlay } from './run.js'
import { compileOperationIR } from './operation-ir.js'
import { readFileSync } from 'node:fs'
import { planApply } from './planapi.js'
import { measure } from './measure.js'
import { analyze } from './analyze.js'
import { writeRegistry, checkRegistry } from './registry.js'
import { pipeline } from './orchestrator.js'
import { runAgent } from './agent/loop.js'
import { createModel } from './agent/model.js'
// --auto: ignore INPUT/placement.json and use the automatic placer.
const args = process.argv.slice(2)
const auto = args.includes('--auto')
// --view MODE[:expand=ID,...]: View Planning mode (docs/32).
const vi = args.indexOf('--view')
const view = vi >= 0 ? args[vi + 1] : undefined
const [mode, dir, out, operations] = args.filter((a, i) => a !== '--auto' && (vi < 0 || (i !== vi && i !== vi + 1)))
// Exit codes: 0 PASS, 1 FAIL (input error, stale artifact or MUST rule
// failure), 2 BLOCKED (no MUST failure, but MUST rules remain NOT_CHECKED).
try {
  if (args[0] === 'operation-ir' && args.length === 5) {
    compileOperationIR(args[1], args[2], args[3], args[4])
    console.log('Operation IR: ' + args[4])
    process.exit(0)
  }
  if (args[0] === 'overlay' && args[3]) {
    const op = JSON.parse(readFileSync(args[3], 'utf8'))
    if (op.schema_version === '0.2') {
      const eventFlag = args.indexOf('--event')
      if (eventFlag >= 0 && (eventFlag !== 4 || !args[5] || args.length !== 6)) throw Error('Usage: overlay RUN_DIR NEW_DIR OPERATION_IR.json [--event EVENT_ID]')
      const status = generateFrozenOverlay(args[1], args[2], args[3], eventFlag >= 0 ? args[5] : null)
      console.log(status + ': frozen overlay ' + args[2])
      process.exit(0)
    }
  }
  let status
  if (mode === 'registry') {
    // registry: rewrite rules/registry.json. registry --check: report drift.
    if (dir === '--check') {
      const { problems, rules } = checkRegistry()
      console.log(JSON.stringify({ rules, problems }, null, 2))
      process.exitCode = problems.length ? 1 : 0
    } else console.log('rules/registry.json: ' + writeRegistry().rules.length + ' rules')
    process.exit()
  }
  if (mode === 'pipeline') {
    // pipeline SPEC.md OUT [--adapter fixture|ai] [--review REVIEW.json]
    const get = (f) => (args.indexOf(f) >= 0 ? args[args.indexOf(f) + 1] : undefined)
    const pos = args.filter((a, i) => !a.startsWith('--') && !['--adapter', '--review', '--max'].includes(args[i - 1]))
    const m = pipeline(pos[1], pos[2], { adapter: get('--adapter'), review: get('--review'), maxIterations: get('--max') ? Number(get('--max')) : undefined })
    console.log(m.verdict + ': ' + pos[2] + ' / ' + m.reasons.slice(0, 3).join('; '))
    process.exitCode = { PASS: 0, FAIL: 1, BLOCKED: 2 }[m.verdict] ?? 3
    process.exit()
  }
  if (mode === 'agent') {
    // agent CIRCUIT_DIR OUT [--model fixture|command] [--script F.json] [--reviewer fixture|command] [--reviewer-script F.json]
    //   [--method direct|plan (default plan)] [--review REVIEW.json] [--max ITER] [--max-calls N] [--time-ms MS] [--call-timeout-ms MS] [--effort low|medium|high|xhigh|max] [--resume]
    // "command" runs HARNESS_AI_COMMAND, default "node scripts/model-claude.mjs" (installed claude CLI).
    const get = (f) => (args.indexOf(f) >= 0 ? args[args.indexOf(f) + 1] : undefined)
    const valued = ['--model', '--script', '--reviewer', '--reviewer-script', '--review', '--max', '--max-calls', '--time-ms', '--call-timeout-ms', '--effort', '--method']
    const pos = args.filter((a, i) => !a.startsWith('--') && !valued.includes(args[i - 1]))
    const dflt = 'node "' + fileURLToPath(new URL('../scripts/model-claude.mjs', import.meta.url)) + '"'
    const cmd = process.env.HARNESS_AI_COMMAND || dflt
    const mk = (kind, script) => (kind ? createModel(kind, { script, command: cmd }) : null)
    if (get('--effort')) process.env.HARNESS_CLAUDE_EFFORT = get('--effort') // recorded in the manifest; never set silently
    const method = get('--method') ?? 'plan'
    if (!['plan', 'direct'].includes(method)) throw new Error('--method must be direct or plan')
    const designer = mk(get('--model') ?? 'fixture', get('--script'))
    const budget = {}
    if (get('--max')) budget.max_iterations = Number(get('--max'))
    if (get('--time-ms')) budget.time_ms = Number(get('--time-ms'))
    const m = runAgent(pos[1], pos[2], { model: designer, method, reviewerModel: mk(get('--reviewer'), get('--reviewer-script')), modelName: designer.real_ai ? 'claude-cli:' + (process.env.HARNESS_CLAUDE_MODEL || 'sonnet') : null, review: get('--review'), budget, maxModelCalls: get('--max-calls') ? Number(get('--max-calls')) : undefined, callTimeoutMs: get('--call-timeout-ms') ? Number(get('--call-timeout-ms')) : null, effort: get('--effort') ?? null, resume: args.includes('--resume') })
    console.log(m.verdict + ': ' + pos[2] + ' / ' + m.reasons.slice(0, 3).join('; '))
    process.exitCode = { PASS: 0, FAIL: 1, BLOCKED: 2 }[m.verdict] ?? 3
    process.exit()
  }
  if (mode === 'measure' && dir && out) {
    // measure INPUT OUT_DIR [PLAN.json]: writes OUT_DIR/measure.json (docs/38 4)
    const r = measure(dir, out, operations)
    console.log('measure.json: ' + Object.keys(r.modules).length + ' modules in ' + out)
    process.exit(0)
  }
  if (mode === 'analyze' && dir && out) {
    // analyze INPUT OUT_DIR [PLAN.json]: writes OUT_DIR/analysis.json and analysis.md (wiring facts before placement)
    const r = analyze(dir, out, operations)
    console.log('analysis.json: ' + Object.keys(r.modules).length + ' modules in ' + out)
    process.exit(0)
  }
  if (mode === 'plan-apply' && dir && out && operations) {
    // docs/35 section 2: exit 0 PASS, 2 BLOCKED, 1 FAIL / REJECTED / UNROUTABLE.
    const r = planApply(dir, out, operations)
    console.log(r.status + ': ' + operations)
    if (r.status !== 'RENDERED') process.exit(1)
    status = r.validation.status
    if (status === 'FAIL') console.error('FAIL: rule violations in ' + operations)
    else console.log(status === 'BLOCKED' ? 'BLOCKED: ' + operations : 'PASS: ' + operations)
    process.exit(status === 'FAIL' ? 1 : status === 'BLOCKED' ? 2 : 0)
  }
  if (mode === 'check-layout' && dir && out && operations)
    status = judgeLayout(dir, out, operations)
  else if (mode === 'generate' && dir && out && !operations)
    status = generate(dir, out, undefined, auto ? 'auto' : undefined, view)
  else if (mode === 'overlay' && dir && out && operations)
    status = generate(dir, out, operations)
  else if (mode === 'validate' && dir && !out) status = verify(dir)
  else
    throw Error(
      'Usage: node harness/cli.js generate INPUT NEW_DIR [--auto] [--view detail|interface|functional[:expand=ID,...]] | validate RUN_DIR | overlay RUN_DIR NEW_DIR OPERATIONS_JSON | operation-ir RUN_DIR TRACE.json|TRACE.jsonl BINDINGS.json OUT.json | check-layout INPUT LAYOUT_JSON NEW_DIR | plan-apply INPUT PLAN.json NEW_DIR | measure INPUT OUT_DIR [PLAN.json] | analyze INPUT OUT_DIR [PLAN.json] | registry [--check]',
    )
  const target = out || dir
  if (status === 'FAIL') {
    console.error(
      'FAIL: rule violations in ' + target + ' / see review.md and validation.json',
    )
    process.exitCode = 1
  } else if (status === 'BLOCKED') {
    console.log(
      'BLOCKED: candidate ' + target + ' / see validation.json for outstanding checks',
    )
    process.exitCode = 2
  } else console.log('PASS: ' + target)
} catch (error) {
  console.error('FAIL:', error.message)
  process.exitCode = 1
}
