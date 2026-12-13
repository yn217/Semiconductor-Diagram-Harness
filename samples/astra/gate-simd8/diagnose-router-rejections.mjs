import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const fixtureRoot = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(fixtureRoot, '../../..')
const [inputArg, workArg, idsArg = 'a_q0,b_in0,b_q0'] = process.argv.slice(2)
if (!inputArg || !workArg) {
  throw new Error('Usage: node diagnose-router-rejections.mjs INPUT_DIR NEW_WORK_DIR [NET_IDS]')
}
const input = path.resolve(repo, inputArg)
const work = path.resolve(repo, workArg)
if (!fs.existsSync(path.join(input, 'circuit.json'))) throw new Error(`missing input circuit: ${input}`)
if (fs.existsSync(work)) throw new Error(`work directory exists; choose a new path: ${path.relative(repo, work)}`)

for (const name of ['harness', 'schemas', 'config', 'rules', 'docs', 'tests', 'package.json']) {
  const source = path.join(repo, name)
  const target = path.join(work, name)
  if (name === 'package.json') fs.copyFileSync(source, target)
  else fs.cpSync(source, target, { recursive: true })
}

const routerPath = path.join(work, 'harness/router.js')
let router = fs.readFileSync(routerPath, 'utf8').replaceAll('\r\n', '\n')
function replaceOnce(before, after) {
  const first = router.indexOf(before)
  if (first < 0 || router.indexOf(before, first + before.length) >= 0)
    throw new Error(`expected one router source fragment: ${before.slice(0, 80)}`)
  router = router.slice(0, first) + after + router.slice(first + before.length)
}

replaceOnce(
  '  let best,\n    cost = Infinity,',
  `  const diagnosticIds = new Set((process.env.ROUTE_DIAG_IDS || '').split(',').filter(Boolean))
  const diagnostic = diagnosticIds.has(id) ? { attempts: 0, rejected: {} } : null
  const rejected = (reason) => { if (diagnostic) diagnostic.rejected[reason] = (diagnostic.rejected[reason] || 0) + 1 }
  let best,\n    cost = Infinity,`,
)
replaceOnce(
  '  function consider(via) {\n    const path = [start, ...via, end]',
  '  function consider(via) {\n    if (diagnostic) diagnostic.attempts++\n    const path = [start, ...via, end]',
)
replaceOnce(
  '    if (segments(path).some(([[a, b], [c, d]]) => (a === c) === (b === d)))\n      return',
  '    if (segments(path).some(([[a, b], [c, d]]) => (a === c) === (b === d))) { rejected(\'non_orthogonal\'); return }',
)
replaceOnce(
  '      if (length < (k && k < all.length - 1 ? minInterior : 14)) return\n      score += length\n      if (score >= cost) return\n      const band = strip(pair, stroke / 2 + 4)\n      if (obstacles.some((o) => overlaps(o, band))) return',
  `      if (length < (k && k < all.length - 1 ? minInterior : 14)) { rejected('short_segment'); return }
      score += length
      if (score >= cost) { rejected('pruned_by_cost'); return }
      const band = strip(pair, stroke / 2 + 4)
      if (obstacles.some((o) => overlaps(o, band))) { rejected('obstacle'); return }`,
)
replaceOnce(
  '        if (wire.vertical === (a === c)) return',
  "        if (wire.vertical === (a === c)) { rejected('parallel_wire_overlap'); return }",
)
replaceOnce(
  '        if (wire.id === id) return',
  "        if (wire.id === id) { rejected('same_net_overlap'); return }",
)
replaceOnce(
  '        )\n          return\n        score += 96',
  "        ) { rejected('crossing_clearance'); return }\n        score += 96",
)
replaceOnce(
  '  check(best, \'no automatic route \' + id)\n  return best',
  `  if (!best && diagnostic) console.error('[ROUTE_DIAG]' + JSON.stringify({ id, start, end, source: src, destination: dst, obstacles: obstacles.length, wires: wires.length, ...diagnostic }))
  check(best, 'no automatic route ' + id)
  return best`,
)
fs.writeFileSync(routerPath, router)

const output = path.join(work, 'output')
const ids = idsArg.split(',').map((id) => id.trim()).filter(Boolean)
const run = spawnSync(process.execPath, [path.join(work, 'harness/cli.js'), 'generate', input, output, '--auto'], {
  cwd: repo,
  encoding: 'utf8',
  timeout: 120_000,
  env: { ...process.env, ROUTE_DIAG_IDS: ids.join(',') },
})
const diagnosticLines = (run.stderr || '').split(/\r?\n/).filter((line) => line.startsWith('[ROUTE_DIAG]'))
const result = {
  input: path.relative(repo, input).replaceAll(path.sep, '/'),
  work: path.relative(repo, work).replaceAll(path.sep, '/'),
  instrumented_source_revision: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim(),
  diagnostic_net_ids: ids,
  exit_code: run.status,
  stderr_without_diagnostics: (run.stderr || '').split(/\r?\n/).filter((line) => !line.startsWith('[ROUTE_DIAG]')).join('\n').trim(),
  diagnostics: diagnosticLines.map((line) => JSON.parse(line.slice('[ROUTE_DIAG]'.length))),
}
fs.writeFileSync(path.join(work, 'diagnostic.json'), JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result, null, 2))
