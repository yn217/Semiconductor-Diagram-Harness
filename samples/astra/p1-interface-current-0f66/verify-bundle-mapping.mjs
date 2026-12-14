import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const [inputDir, outputDir] = process.argv.slice(2);
if (!inputDir || !outputDir) {
  console.error('Usage: node verify-bundle-mapping.mjs INPUT_DIR OUTPUT_DIR');
  process.exit(2);
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const inputCircuitPath = path.join(inputDir, 'circuit.json');
const outputCircuitPath = path.join(outputDir, 'circuit.json');
const viewPath = path.join(outputDir, 'view.json');
const sourceBytes = fs.readFileSync(inputCircuitPath);
const outputBytes = fs.readFileSync(outputCircuitPath);
const circuit = JSON.parse(sourceBytes.toString('utf8'));
const outputCircuit = JSON.parse(outputBytes.toString('utf8'));
const sourceHash = createHash('sha256').update(JSON.stringify(circuit)).digest('hex');
const outputHash = createHash('sha256').update(JSON.stringify(outputCircuit)).digest('hex');
const view = readJson(viewPath);
const top = circuit.modules.find((module) => module.id === circuit.top_module_id);
if (!top) throw new Error(`missing top module: ${circuit.top_module_id}`);

const nets = new Map(top.nets.map((net) => [net.id, net]));
const allIds = [];
const errors = [];
for (const bundle of view.bundles ?? []) {
  const mappedIds = view.net_map?.[bundle.id] ?? [];
  const memberIds = bundle.members.map((member) => member.net_id);
  if (new Set(mappedIds).size !== mappedIds.length ||
      [...mappedIds].sort().join('\n') !== [...memberIds].sort().join('\n')) {
    errors.push(`${bundle.id}: net_map does not equal bundle member set`);
  }
  for (const member of bundle.members) {
    allIds.push(member.net_id);
    const net = nets.get(member.net_id);
    if (!net) {
      errors.push(`${bundle.id}/${member.net_id}: source Net missing`);
      continue;
    }
    if (net.sinks?.length !== 1) {
      errors.push(`${bundle.id}/${member.net_id}: expected one sink, found ${net.sinks?.length ?? 0}`);
      continue;
    }
    const source = net.source;
    const sink = net.sinks[0];
    const sourcePortKey = `${source.instance_id}.${source.port_id}`;
    const sinkPortKey = `${sink.instance_id}.${sink.port_id}`;
    if (source.instance_id !== bundle.source || sink.instance_id !== bundle.destination ||
        view.port_map?.[sourcePortKey] !== `${bundle.source}.${bundle.source_port}` ||
        view.port_map?.[sinkPortKey] !== `${bundle.destination}.${bundle.destination_port}`) {
      errors.push(`${bundle.id}/${member.net_id}: source/sink endpoint or mapped port mismatch`);
    }
    if (net.payload_width_bits !== member.width_bits || net.physical_width_bits !== member.width_bits) {
      errors.push(`${bundle.id}/${member.net_id}: width mismatch`);
    }
  }
}

const uniqueIds = new Set(allIds);
const summary = {
  top_module: top.id,
  input_output_canonical_json_sha256_match: sourceHash === outputHash,
  view_circuit_hash_unchanged: view.circuit_hash_unchanged,
  bundles: view.bundles?.length ?? 0,
  members: allIds.length,
  unique_members: uniqueIds.size,
  duplicates: allIds.length - uniqueIds.size,
  errors,
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.input_output_canonical_json_sha256_match || !view.circuit_hash_unchanged ||
    summary.bundles !== 8 || summary.members !== 56 || summary.unique_members !== 56 || errors.length) {
  process.exitCode = 1;
}
