import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = process.cwd()
const sample = 'samples/astra/gate-simd8'
const sourcePath = path.join(root, sample, 'circuit.json')
const checkerPath = path.join(root, sample, 'check.mjs')
const sourceBytes = fs.readFileSync(sourcePath)
const original = JSON.parse(sourceBytes)
const output = path.join(root, sample, 'artifacts', 'connection-defect-reproduction')
fs.mkdirSync(output, { recursive: true })
const cases = [
  {
    id: 'cross-slice-data-net',
    expected_diagnostic: 'cross-slice edge a_q0: and1',
    mutate(circuit) {
      const net = circuit.modules[0].nets.find((item) => item.id === 'a_q0')
      net.sinks.push({ instance_id: 'and1', port_id: 'a' })
    },
  },
  {
    id: 'net-width-mismatch',
    expected_diagnostic: 'source width a_q0',
    mutate(circuit) {
      circuit.modules[0].nets.find((item) => item.id === 'a_q0').physical_width_bits = 2
    },
  },
  {
    id: 'unconnected-mux-input',
    expected_diagnostic: 'unconnected muxlo0.zero',
    mutate(circuit) {
      circuit.modules[0].nets.find((item) => item.id === 'and_q0').sinks = []
    },
  },
]
const results = []
for (const testCase of cases) {
  const caseDir = path.join(output, testCase.id)
  fs.mkdirSync(caseDir, { recursive: true })
  const mutated = structuredClone(original)
  testCase.mutate(mutated)
  const bytes = Buffer.from(JSON.stringify(mutated, null, 2) + '\n')
  fs.writeFileSync(path.join(caseDir, 'circuit.json'), bytes)
  fs.copyFileSync(checkerPath, path.join(caseDir, 'check.mjs'))
  const run = spawnSync(process.execPath, [path.join(caseDir, 'check.mjs')], { cwd: caseDir, encoding: 'utf8' })
  const diagnostic = `${run.stderr ?? ''}\n${run.stdout ?? ''}`.trim()
  const caught = run.status !== 0 && diagnostic.includes(testCase.expected_diagnostic)
  const result = {
    case_id: testCase.id,
    source_revision: original.revision,
    source_sha256: crypto.createHash('sha256').update(sourceBytes).digest('hex'),
    mutated_ir_sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    expected_diagnostic: testCase.expected_diagnostic,
    exit_status: run.status,
    caught,
    diagnostic: diagnostic.split('\n').slice(0, 6),
  }
  fs.writeFileSync(path.join(caseDir, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  results.push(result)
}
const summary = {
  audit: 'gate-simd8-connection-defect-reproduction-v1',
  scope: 'Targeted negative cases against the fixture structural checker; not production Validator tests.',
  source_revision: original.revision,
  source_sha256: crypto.createHash('sha256').update(sourceBytes).digest('hex'),
  cases: results,
  all_expected_defects_rejected: results.every((result) => result.caught),
}
fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
if (!summary.all_expected_defects_rejected) process.exitCode = 1
console.log(JSON.stringify({ output, cases: results.map(({ case_id, exit_status, caught, diagnostic }) => ({ case_id, exit_status, caught, diagnostic: diagnostic[0] })), pass: summary.all_expected_defects_rejected }, null, 2))
