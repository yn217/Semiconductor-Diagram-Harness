import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '').replaceAll('/', path.sep));
const circuit = JSON.parse(fs.readFileSync(path.join(root, 'circuit.json'), 'utf8'));
const operations = JSON.parse(fs.readFileSync(path.join(root, 'operations.json'), 'utf8'));
const layout = JSON.parse(fs.readFileSync(path.join(root, 'layout.json'), 'utf8'));
const top = circuit.modules.find(m => m.id === circuit.top_module_id) ?? circuit.modules[0];
const drawn = new Set(layout.routes.map(r => r.net_id));
const claims = /credit|backpressure|stall|ready|arbiter|grant|wins|waits|held|contention/i;
const result = {
  circuit_revision: circuit.revision,
  top_module: top.id,
  operation_source_sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'operations.json'))).digest('hex'),
  top_net_count: top.nets.length,
  top_routed_net_count: drawn.size,
  operations: {}, unresolved_refs: [], warnings: []
};
for (const [opName, steps] of Object.entries(operations)) {
  const scopeId = opName.includes('/') ? opName.split('/')[0] : top.id;
  const scope = circuit.modules.find(m => m.id === scopeId);
  const scopeNets = new Map((scope?.nets ?? []).map(n => [n.id, n]));
  result.operations[opName] = steps.map(([refs, text], index) => {
    const ids = refs.split(/\s+/).filter(Boolean);
    const resolved = ids.map(id => {
      const net = scopeNets.get(id);
      if (!net) {
        result.unresolved_refs.push({operation: opName, scope_module: scopeId, step: index + 1, net_id: id});
        return {net_id: id, resolved: false};
      }
      return {
        net_id: id,
        resolved: true,
        kind: net.kind,
        scope_module: scopeId,
        routed_in_base_layout: scopeId === top.id ? drawn.has(id) : null,
        source: net.source,
        sinks: net.sinks
      };
    });
    const hasTypedControl = resolved.some(n => n.resolved && n.kind !== 'data');
    const warning = claims.test(text) && !hasTypedControl;
    if (warning) result.warnings.push({operation: opName, step: index + 1, text, refs: ids, reason: 'control/arbitration claim has no referenced non-data Net or explicit state reference'});
    return {step: index + 1, text, nets: resolved, control_claim_without_control_reference: warning};
  });
}
result.summary = {
  unresolved_reference_count: result.unresolved_refs.length,
  control_claim_without_control_reference_count: result.warnings.length,
  all_referenced_nets_exist: result.unresolved_refs.length === 0
};
const out = path.join(root, 'operation-binding-audit.json');
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result.summary, null, 2));
console.log('Audit:', out);
