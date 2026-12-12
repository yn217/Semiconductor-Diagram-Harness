import { generate, verify, judgeLayout } from './run.js'
import { writeRegistry, checkRegistry } from './registry.js'
// --auto: ignore INPUT/placement.json and use the automatic placer.
const args = process.argv.slice(2)
const auto = args.includes('--auto')
const [mode, dir, out, operations] = args.filter((a) => a !== '--auto')
// Exit codes: 0 PASS, 1 FAIL (input error, stale artifact or MUST rule
// failure), 2 BLOCKED (no MUST failure, but MUST rules remain NOT_CHECKED).
try {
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
  if (mode === 'check-layout' && dir && out && operations)
    status = judgeLayout(dir, out, operations)
  else if (mode === 'generate' && dir && out && !operations)
    status = generate(dir, out, undefined, auto ? 'auto' : undefined)
  else if (mode === 'overlay' && dir && out && operations)
    status = generate(dir, out, operations)
  else if (mode === 'validate' && dir && !out) status = verify(dir)
  else
    throw Error(
      'Usage: node harness/cli.js generate INPUT NEW_DIR [--auto] | validate RUN_DIR | overlay RUN_DIR NEW_DIR OPERATIONS_JSON | check-layout INPUT LAYOUT_JSON NEW_DIR | registry [--check]',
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
