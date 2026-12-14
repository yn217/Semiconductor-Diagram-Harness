import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const circuit = JSON.parse(fs.readFileSync(path.join(dir, 'circuit.json'), 'utf8'));
const operations = JSON.parse(fs.readFileSync(path.join(dir, 'operations.json'), 'utf8'));
const modules = new Map(circuit.modules.map((module) => [module.id, module]));
const top = modules.get(circuit.top_module_id);

const occurrences = new Map();
function walk(moduleId, instancePath, stack = []) {
  if (stack.includes(moduleId)) throw new Error(`recursive module hierarchy: ${[...stack, moduleId].join(' -> ')}`);
  const module = modules.get(moduleId);
  if (!module) throw new Error(`missing module ${moduleId}`);
  occurrences.set(moduleId, [...(occurrences.get(moduleId) ?? []), instancePath]);
  for (const instance of module.instances) {
    if (instance.module_ref) walk(instance.module_ref, `${instancePath}.${instance.id}`, [...stack, moduleId]);
  }
}
walk(circuit.top_module_id, circuit.top_module_id);

const allSteps = Object.entries(operations).flatMap(([operation, steps]) =>
  steps.map(([id, description], index) => ({ operation, index: index + 1, id, description })));

const bindings = allSteps.map((step) => {
  const ownerModules = circuit.modules
    .filter((module) => module.nets.some((net) => net.id === step.id));
  const candidates = ownerModules.flatMap((module) =>
    (occurrences.get(module.id) ?? []).map((instancePath) => `${instancePath}:${step.id}`));
  return { ...step, owner_modules: ownerModules.map((module) => module.id), candidates };
});

function endpoints(module, netId) {
  const net = module.nets.find((candidate) => candidate.id === netId);
  return net ? { source: net.source, sinks: net.sinks } : null;
}

const bank = modules.get('Bank2');
const mshr = modules.get('Mshr2');
const lookup = modules.get('Lookup2');
const connectivity = {
  Mshr2_ms_merge: endpoints(mshr, 'ms_merge'),
  Bank2_bk_sec: endpoints(bank, 'bk_sec'),
  Lookup2_lk_sec: endpoints(lookup, 'lk_sec'),
  Lookup2_lk_pm: endpoints(lookup, 'lk_pm'),
  Lookup2_lk_evict: endpoints(lookup, 'lk_evict'),
  Lookup2_lk_rsv: endpoints(lookup, 'lk_rsv'),
  Lookup2_lk_tchv: endpoints(lookup, 'lk_tchv'),
  Bank2_bk_victim: endpoints(bank, 'bk_victim'),
  Bank2_bk_vvalid: endpoints(bank, 'bk_vvalid'),
  Bank2_bk_rsv: endpoints(bank, 'bk_rsv'),
  Bank2_bk_tchv: endpoints(bank, 'bk_tchv'),
};

const report = {
  circuit_revision: circuit.revision,
  top_module: circuit.top_module_id,
  top_instances: top.instances.length,
  top_nets: top.nets.length,
  all_module_instances: circuit.modules.reduce((sum, module) => sum + module.instances.length, 0),
  all_module_nets: circuit.modules.reduce((sum, module) => sum + module.nets.length, 0),
  repeated_bank_module_occurrences: occurrences.get('Bank2') ?? [],
  operation_views: Object.keys(operations).length,
  operation_steps: allSteps.length,
  steps_without_runtime_binding: bindings.filter((binding) => binding.candidates.length === 0),
  steps_with_multiple_runtime_bindings: bindings.filter((binding) => binding.candidates.length > 1),
  steps_with_unique_runtime_binding: bindings.filter((binding) => binding.candidates.length === 1).length,
  operation_record_shape: '[net_or_point_id, prose_description] tuples (no event objects)',
  has_timestamps_or_cycles: false,
  has_structured_state_values: false,
  secondary_miss_connectivity: connectivity,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
