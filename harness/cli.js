import { generate, verify } from './run.js'
const [mode, dir, out, operations] = process.argv.slice(2)
// Exit codes: 0 PASS, 1 FAIL (input error, stale artifact or MUST rule
// failure), 2 BLOCKED (no MUST failure, but MUST rules remain NOT_CHECKED).
try {
  let status
  if (mode === 'generate' && dir && out && !operations) status = generate(dir, out)
  else if (mode === 'overlay' && dir && out && operations)
    status = generate(dir, out, operations)
  else if (mode === 'validate' && dir && !out) status = verify(dir)
  else
    throw Error(
      'Usage: node harness/cli.js generate INPUT NEW_DIR | validate RUN_DIR | overlay RUN_DIR NEW_DIR OPERATIONS_JSON',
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
