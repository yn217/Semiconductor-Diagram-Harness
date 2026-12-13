import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const here = new URL('.', import.meta.url)
const readJson = async (path) => JSON.parse(await readFile(new URL(path, here), 'utf8'))
const circuit = await readJson('artifacts/top/circuit.json')
const operations = await readJson('artifacts/top/operations.json')
const top = circuit.modules.find((module) => module.id === circuit.top_module_id)
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const sourceBytes = await readFile(new URL('artifacts/top/circuit.json', here))
const operationBytes = await readFile(new URL('artifacts/top/operations.json', here))

const expected = {
  cinE: ['@.cinE', 'ouE.credit_in'],
  crokE: ['ouE.cred_ok', 'sa.cr1'],
  sareqW_0: ['iuW.sa_req0', 'sa.rq3_0'],
  sareqW_1: ['iuW.sa_req1', 'sa.rq3_1'],
  sagntW: ['sa.gnt3', 'iuW.sa_gnt'],
  xselE: ['sa.xsel1', 'xbar.s1'],
  gvE: ['sa.gv1', 'ouE.grant'],
  xinW: ['iuW.xin', 'xbar.in3'],
  xoE: ['xbar.out1', 'ouE.flit'],
  txE: ['ouE.tx', '@.txE'],
}
const netById = new Map(top.nets.map((net) => [net.id, net]))
const endpoint = (value) => `${value.instance_id ?? '@'}.${value.port_id}`
const actual = (net) => [endpoint(net.source), ...net.sinks.map(endpoint)]
const checks = Object.entries(expected).map(([id, endpoints]) => {
  const net = netById.get(id)
  const observed = net ? actual(net) : []
  return { id, expected: endpoints, observed, pass: observed.length === 2 && observed[0] === endpoints[0] && observed[1] === endpoints[1] }
})

const operationRows = Object.entries(operations).map(([id, operation]) => {
  const refs = (operation.steps ?? []).flatMap((step) => step.nets ?? []).map((entry) => entry.net_id)
  return { id, unique_net_ids: [...new Set(refs)], credit_control_net_ids: [...new Set(refs.filter((netId) => /^(cin|cout|crok|vagnt|vfree|valloc|sareq|sagnt|xsel|gv)[NEWSL]/.test(netId)))] }
})
const assumptions = circuit.assumptions.filter((line) => /credit|hold|allocator|pipeline/i.test(line))
const stateModelFiles = ['credit_state.json', 'protocol_trace.json', 'cycle_model.json']
const missingStateModel = []
for (const name of stateModelFiles) {
  try { await readFile(new URL(`artifacts/top/${name}`, here)); } catch { missingStateModel.push(name) }
}

const report = {
  status: 'BLOCKED_FOR_FAITHFUL_OPERATION_OVERLAY',
  fixture: { revision: circuit.revision, top_module_id: circuit.top_module_id, source: circuit.source },
  hashes: { circuit_sha256: sha256(sourceBytes), operations_sha256: sha256(operationBytes) },
  topology_checks: checks,
  assumptions,
  operations: operationRows,
  missing_state_model_artifacts: missingStateModel,
  conclusion: 'The fixture contains enough endpoint relations to draw a non-electrical semantic summary, but the existing operation records have no control Net references or cycle/state trace. They do not establish a specific zero-credit hold, returning-credit event, or resumed transmission. Do not render a temporal operation overlay from these artifacts as if verified.',
  next_input_requirements: [
    'Define a concrete input VC and output port, request/route decision, and initial per-VC downstream credit count.',
    'Define the credit-return event and corresponding exact Net IDs, with the no-credit and credit-available states.',
    'Trace the arbitration grant, crossbar selection, OutputUnit grant, and output data path for the same winning input.',
    'Validate the relation against the source module connectivity and a protocol/cycle model before rendering an operation overlay.',
  ],
}

if (checks.some((check) => !check.pass)) throw new Error('top-level endpoint check failed')
if (operationRows.some((row) => row.credit_control_net_ids.length)) throw new Error('unexpected control Net reference found; audit assumptions need revision')

const out = new URL('artifacts/credit-relation-audit/', here)
await mkdir(out, { recursive: true })
await writeFile(new URL('audit.json', out), JSON.stringify(report, null, 2) + '\n')
await writeFile(new URL('README.md', out), `# NoC5 credit-return / resume relation audit\n\n**Status: BLOCKED for a faithful operation overlay.** This is a source-map audit of the preserved synthetic fixture from development snapshot 7db6dc7; it is not an RTL or protocol sign-off.\n\nThe top IR does contain the endpoint chain for the east output credit counter and switch allocator, plus the west input request and east-output data plane. The existing operation records contain no control Net references, no initial credit state, and no temporal trace. Therefore they cannot establish the proposed sequence “no credit → held request → credit return → resumed transmission.” A drawn sequence would currently add unverified protocol behavior.\n\n## Reproduce\n\n\`\`\`powershell\nnode samples/astra/noc5-7db6dc7/audit-credit-relation.mjs\n\`\`\`\n\nThe script verifies exact endpoints for ten relevant top-level Net IDs, checks all stored operations for control-Net coverage, and writes \`audit.json\`. Circuit SHA-256: \`${report.hashes.circuit_sha256}\`; operations SHA-256: \`${report.hashes.operations_sha256}\`.\n\n## Verified source relations\n\n${checks.map((check) => `- \`${check.id}\`: \`${check.observed[0]} → ${check.observed[1]}\``).join('\n')}\n\n## Boundaries and next work\n\nCircuit assumptions say a returned credit increments an OutputUnit counter and that the allocator needs credit, but no executable state/cycle model or operation-level control bindings are present. This audit does not infer latency, a zero-credit stall, which VC wins, or a specific resumed flit. The operation view must first bind the same input VC, requested output, credit state, returning-credit Net, grant/select Nets, and data Net IDs. The exact required inputs are listed in \`audit.json\`.\n`)
console.log(JSON.stringify({ status: report.status, checked_nets: checks.length, operations: operationRows.length, credit_refs: operationRows.reduce((sum, row) => sum + row.credit_control_net_ids.length, 0), out: new URL('.', out).pathname }, null, 2))
