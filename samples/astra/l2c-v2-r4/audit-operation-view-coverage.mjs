import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const root = process.cwd()
const base = 'samples/astra/l2c-v2-r4'
const read = (relative) => fs.readFileSync(path.join(root, base, relative))
const sourceBytes = read('circuit.json')
const planBytes = read('overview-plan.json')
const operationsBytes = read('operations.json')
const circuit = JSON.parse(sourceBytes)
const plan = JSON.parse(planBytes)
const operations = JSON.parse(operationsBytes)
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')
const modules = new Map(circuit.modules.map((module) => [module.id, module]))
const hits = new Map()
for (const module of circuit.modules) for (const net of module.nets ?? []) {
  const list = hits.get(net.id) ?? []
  list.push({ module, net })
  hits.set(net.id, list)
}
const topVisible = new Set([
  ...plan.interfaces.flatMap((family) => family.members.map((member) => member.net_id)),
  ...plan.singleton_nets,
])
const topHidden = new Set(plan.hidden_semantic_nets)
const endpoint = (item) => `${item.instance_id ?? '@'}.${item.port_id}`
const scenarios = Object.entries(operations).map(([scenario, steps]) => {
  const mappedSteps = steps.map(([netId, description], index) => {
    const candidates = hits.get(netId) ?? []
    if (candidates.length !== 1) return { index, net_id: netId, description, resolution: candidates.length ? 'AMBIGUOUS' : 'UNRESOLVED', candidate_modules: candidates.map(({module}) => module.id) }
    const { module, net } = candidates[0]
    const scope = module.id !== plan.source.module_id ? 'hierarchical_detail_required' : topVisible.has(netId) ? 'top_overview_visible' : topHidden.has(netId) ? 'top_overview_hidden_control' : 'top_plan_unclassified'
    return { index, net_id: netId, description, module_id: module.id, scope, kind: net.kind, width_bits: net.physical_width_bits ?? net.width_bits, source: endpoint(net.source), sinks: net.sinks.map(endpoint) }
  })
  const visible = mappedSteps.filter((step) => step.scope === 'top_overview_visible').length
  const hidden = mappedSteps.filter((step) => step.scope === 'top_overview_hidden_control').length
  const internal = mappedSteps.filter((step) => step.scope === 'hierarchical_detail_required').length
  const unresolved = mappedSteps.filter((step) => step.resolution === 'UNRESOLVED' || step.resolution === 'AMBIGUOUS')
  return { scenario, step_count: steps.length, top_overview_visible_steps: visible, hidden_control_steps: hidden, hierarchical_steps: internal, overview_visible_fraction: Number((visible / steps.length).toFixed(3)), status: unresolved.length ? 'FAIL_UNRESOLVED_NET_REFERENCES' : internal + hidden ? 'BLOCKED_SINGLE_OVERVIEW_SCOPE' : 'COVERED', unresolved, steps: mappedSteps }
})
const allSteps = scenarios.flatMap((item) => item.steps)
const unresolved = allSteps.filter((step) => step.resolution === 'UNRESOLVED' || step.resolution === 'AMBIGUOUS')
if (unresolved.length) throw new Error(`Operation Net resolution failed: ${unresolved.length}`)
const report = {
  audit_id: 'l2c-r4-operation-view-coverage-v1',
  source: { path: `${base}/circuit.json`, sha256: hash(sourceBytes), revision: circuit.revision, modules: circuit.modules.map((module) => ({ id: module.id, instances: module.instances.length, nets: module.nets.length })) },
  view_plan: { path: `${base}/overview-plan.json`, sha256: hash(planBytes), scope: plan.view.scope, top_module: plan.source.module_id, top_visible_net_count: topVisible.size, hidden_control_net_count: topHidden.size },
  operations: { path: `${base}/operations.json`, sha256: hash(operationsBytes), scenario_count: scenarios.length, step_count: allSteps.length, unique_net_ids: new Set(allSteps.map((step) => step.net_id)).size, exact_unique_module_resolution: true },
  scenario_results: scenarios,
  conclusion: 'All listed operation steps resolve to a unique source Net, but the architecture overview is scoped to L2C2 and cannot show the internal steps. This audit does not prove sequence adjacency or cycle-accurate behavior, and it does not create operation images.',
}
const output = path.join(root, base, 'artifacts', 'operation-view-audit')
fs.mkdirSync(output, { recursive: true })
fs.writeFileSync(path.join(output, 'coverage.json'), JSON.stringify(report, null, 2) + '\n')
const summary = scenarios.map(({ scenario, step_count, top_overview_visible_steps, hidden_control_steps, hierarchical_steps, status }) => ({ scenario, step_count, top_overview_visible_steps, hidden_control_steps, hierarchical_steps, status }))
fs.writeFileSync(path.join(output, 'README.md'), `# L2C r4 operation-view scope audit\n\nReproduce from repository root:\n\n\`\`\`powershell\nnode samples/astra/l2c-v2-r4/audit-operation-view-coverage.mjs\n\`\`\`\n\nThe audit resolves each step in the eight authored operation scenarios to exactly one Net in the seven-module Circuit IR and compares it with the top-level overview Plan. It records per-step module, endpoint, kind and width in \`coverage.json\`.\n\n| Scenario | Steps | Visible in top overview | Hidden controls | Hierarchical detail required | Status |\n|---|---:|---:|---:|---:|---|\n${summary.map((row) => `| ${row.scenario} | ${row.step_count} | ${row.top_overview_visible_steps} | ${row.hidden_control_steps} | ${row.hierarchical_steps} | ${row.status} |`).join('\n')}\n\nAll Net references resolve uniquely. The single R7 overview intentionally shows only top-level architecture, so operation explanations need a linked set of stable-geometry views across L2C2 and its child modules. The audit is a scope/traceability check only: it does not verify step-to-step port adjacency, protocol timing, or images, and is not a substitute for the requested operation overlays.\n`)
console.log(JSON.stringify({ output, scenarios: scenarios.length, steps: allSteps.length, resolved: allSteps.length - unresolved.length, results: summary }, null, 2))
