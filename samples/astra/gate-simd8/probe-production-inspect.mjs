import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { inspect } from '../../../harness/model.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const fixture = path.join(root, 'samples/astra/gate-simd8/circuit.json')
const sourceBytes = fs.readFileSync(fixture)
const source = JSON.parse(sourceBytes)
const placement = {
  schema_version: '0.1',
  id: 'production-inspect-probe',
  auto: true,
  circuit_revision: source.revision,
  centers: {},
  via: {},
}
const executionCheckoutRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
const targetMainRevision = execFileSync('git', ['rev-parse', 'origin/main'], { cwd: root, encoding: 'utf8' }).trim()
const runtimeFiles = [
  'harness/model.js',
  'harness/pipeline.js',
  'schemas/circuit.schema.json',
  'schemas/placement.schema.json',
]
const runtimeFileGitBlobs = Object.fromEntries(
  runtimeFiles.map((relativePath) => [
    relativePath,
    execFileSync('git', ['hash-object', `--path=${relativePath}`, relativePath], {
      cwd: root,
      encoding: 'utf8',
    }).trim(),
  ]),
)
const targetMainRuntimeFileGitBlobs = Object.fromEntries(
  runtimeFiles.map((relativePath) => [
    relativePath,
    execFileSync('git', ['rev-parse', `origin/main:${relativePath}`], {
      cwd: root,
      encoding: 'utf8',
    }).trim(),
  ]),
)
const runtimeFilesMatchTargetMain = runtimeFiles.every(
  (relativePath) => runtimeFileGitBlobs[relativePath] === targetMainRuntimeFileGitBlobs[relativePath],
)
const cases = [
  {
    id: 'cross-slice-data-net',
    expected: 'missing or reused port and1.a',
    mutate(circuit) {
      circuit.modules[0].nets.find((net) => net.id === 'a_q0').sinks.push({
        instance_id: 'and1',
        port_id: 'a',
      })
    },
  },
  {
    id: 'net-width-mismatch',
    expected: 'width a_ff0.q',
    mutate(circuit) {
      circuit.modules[0].nets.find((net) => net.id === 'a_q0').physical_width_bits = 2
    },
  },
  {
    id: 'unconnected-mux-input',
    expected: 'sinks must NOT have fewer than 1 items',
    mutate(circuit) {
      circuit.modules[0].nets.find((net) => net.id === 'and_q0').sinks = []
    },
  },
]

const results = cases.map((testCase) => {
  const mutated = structuredClone(source)
  testCase.mutate(mutated)
  try {
    inspect(mutated, placement)
    return { case_id: testCase.id, rejected: false, expected_error: testCase.expected, actual_error: null }
  } catch (error) {
    const actual = String(error.message)
    return {
      case_id: testCase.id,
      rejected: actual.includes(testCase.expected),
      expected_error: testCase.expected,
      actual_error: actual,
    }
  }
})

const summary = {
  audit: 'gate-simd8-production-inspect-probe-v1',
  engine_revision: targetMainRevision,
  execution_checkout_revision: executionCheckoutRevision,
  runtime_files_match_target_main: runtimeFilesMatchTargetMain,
  runtime_file_git_blobs: runtimeFileGitBlobs,
  target_main_runtime_file_git_blobs: targetMainRuntimeFileGitBlobs,
  checker: 'harness/model.js inspect(circuit, autoPlacement)',
  fixture_revision: source.revision,
  source_sha256: crypto.createHash('sha256').update(sourceBytes).digest('hex'),
  scope: 'Pre-placement Circuit IR inspection only; does not test rendering, image quality, or every Validator rule.',
  cases: results,
  all_cases_rejected: results.every((result) => result.rejected),
}
const output = path.join(root, 'samples/astra/gate-simd8/artifacts/production-inspect-probe')
fs.mkdirSync(output, { recursive: true })
fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(JSON.stringify(summary, null, 2))
if (!summary.all_cases_rejected) process.exitCode = 1
