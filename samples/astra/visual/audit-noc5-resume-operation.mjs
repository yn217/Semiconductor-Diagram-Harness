import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const base = 'samples/results/NOC5';
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const sha256 = p => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, p))).digest('hex');
const circuitPath = `${base}/circuit.json`;
const operationsPath = `${base}/operations.json`;
const layoutPath = `${base}/diagnostics/NOC5/elk/layout.json`;
const circuit = read(circuitPath);
const manifest = read(`${base}/manifest.json`);
const operations = read(operationsPath);
const layout = read(layoutPath);
const top = circuit.modules.find(m => m.id === circuit.top_module_id);
if (!top) throw new Error(`top module not found: ${circuit.top_module_id}`);
const routeIds = new Set(layout.routes.map(r => r.net_id));
const operationRefs = Object.fromEntries(['Resume'].map(name => [
  name,
  operations[name].flatMap(([refs, label]) => refs.split(/\s+/).map(netId => {
    const net = top.nets.find(n => n.id === netId);
    if (!net) throw new Error(`${name}: unresolved operation Net ${netId}`);
    return { net_id: netId, label, kind: net.kind, route_present: routeIds.has(netId), source: net.source, sinks: net.sinks };
  }))
]));
const credit = top.nets.find(n => n.id === 'creditE');
if (!credit) throw new Error('creditE not found');
const resumeRefs = operationRefs.Resume;
const report = {
  audit: 'NOC5 Resume operation-to-IR/layout correspondence',
  status: 'STRUCTURAL_EVIDENCE_CAPTURED',
  engine_commit: manifest.commit,
  circuit_sha256: sha256(circuitPath),
  operations_sha256: sha256(operationsPath),
  layout_sha256: sha256(layoutPath),
  rendered_operation: 'Resume',
  resume_operation_refs: resumeRefs,
  creditE: { kind: credit.kind, source: credit.source, sinks: credit.sinks, operation_ref_present: resumeRefs.some(r => r.net_id === credit.id), route_present: routeIds.has(credit.id) },
  facts: {
    resume_step_1_highlights_local_head_data: resumeRefs[0]?.net_id === 'headL' && resumeRefs[0]?.kind === 'data',
    resume_step_2_highlights_east_crossbar_to_egress_data: resumeRefs[1]?.net_id === 'outE' && resumeRefs[1]?.kind === 'data',
    resume_step_3_highlights_egress_to_external_tx_data: resumeRefs[2]?.net_id === 'txE' && resumeRefs[2]?.kind === 'data',
    credit_return_control_net_is_not_highlighted_or_routed: credit.kind === 'control' && !resumeRefs.some(r => r.net_id === credit.id) && !routeIds.has(credit.id),
    all_resume_refs_resolve_to_rendered_data_nets: resumeRefs.length === 3 && resumeRefs.every(r => r.kind === 'data' && r.route_present)
  },
  interpretation: 'The image associates the prose step “Consume returned credit” with txE, a data net, while the top-level creditE control net is absent from the operation refs and base route set. This establishes a missing control-state/route binding, not incorrect RTL behavior. The scenario is an expected-behavior vector, not a simulation trace.'
};
if (Object.values(report.facts).some(v => v !== true)) throw new Error(`unexpected correspondence result: ${JSON.stringify(report.facts)}`);
const out = process.argv[2] || `${base}/operation-audits/resume-correspondence.json`;
fs.mkdirSync(path.dirname(path.join(root, out)), { recursive: true });
fs.writeFileSync(path.join(root, out), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ status: report.status, out, engine_commit: report.engine_commit, facts: report.facts }, null, 2));