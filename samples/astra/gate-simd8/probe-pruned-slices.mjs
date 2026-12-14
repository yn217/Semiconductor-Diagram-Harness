import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(root, '../../..');
const cli = path.join(repo, 'harness', 'cli.js');
const source = JSON.parse(fs.readFileSync(path.join(root, 'circuit.json'), 'utf8'));
const top = source.modules.find((m) => m.id === source.top_module_id);
const requestedOut = process.argv[2];
const outRoot = requestedOut
  ? path.resolve(repo, requestedOut)
  : path.join(root, 'artifacts', 'slice-scale-probe-v3');
const engineRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
if (fs.existsSync(outRoot)) {
  throw new Error(`output root exists; choose a new path: ${path.relative(repo, outRoot)}`);
}
fs.mkdirSync(outRoot, { recursive: true });

const digest = (text) => createHash('sha256').update(text).digest('hex');
const summaries = [];
for (const count of [1, 2, 4, 8]) {
  const bits = new Set(Array.from({ length: count }, (_, i) => i));
  const bitInstance = (id) => {
    const match = id.match(/(\d+)$/);
    return match && bits.has(Number(match[1]));
  };
  const instances = structuredClone(top.instances.filter((i) => ['Launch', 'Sink'].includes(i.id) || bitInstance(i.id)));
  const ids = new Set(instances.map((i) => i.id));
  const circuit = structuredClone(source);
  circuit.revision = `gate-simd8-probe-${count}`;
  const m = circuit.modules.find((x) => x.id === circuit.top_module_id);
  m.name = `${count}-slice Boolean datapath probe`;
  m.instances = instances;
  const launch = m.instances.find((i) => i.id === 'Launch');
  launch.ports = launch.ports.filter((p) => p.id === 'op0' || p.id === 'op1' || bitInstance(p.id));
  const sink = m.instances.find((i) => i.id === 'Sink');
  sink.ports = sink.ports.filter((p) => bitInstance(p.id));
  m.nets = top.nets
    .filter((n) => n.id === 'op0_control' || n.id === 'op1_control' || bitInstance(n.id))
    .map((n) => n.id === 'op0_control' || n.id === 'op1_control'
      ? { ...n, sinks: n.sinks.filter((e) => ids.has(e.instance_id)) }
      : n);
  m.groups = top.groups.filter((g) => bits.has(Number(g.id.replace('slice', ''))));
  m.pipelines = top.pipelines.filter((p) => bits.has(Number(p.id.match(/\d+$/)?.[0])));

  const folder = path.join(outRoot, `${count}-slice`);
  const input = path.join(folder, 'input');
  const output = path.join(folder, 'run');
  if (fs.existsSync(output)) {
    throw new Error(`case output exists; choose a new root: ${path.relative(repo, output)}`);
  }
  fs.mkdirSync(input, { recursive: true });
  fs.writeFileSync(path.join(input, 'circuit.json'), JSON.stringify(circuit, null, 2) + '\n');
  const run = spawnSync(process.execPath, [cli, 'generate', input, output, '--auto'], {
    cwd: repo,
    encoding: 'utf8',
    timeout: 120_000,
  });
  const validationPath = path.join(output, 'validation.json');
  const outputConflict = run.stderr.includes('output exists:');
  const validation = !outputConflict && fs.existsSync(validationPath)
    ? JSON.parse(fs.readFileSync(validationPath, 'utf8'))
    : undefined;
  const unresolved = validation?.unresolved ?? [];
  const placementError = unresolved.find((item) => item.startsWith('no feasible placement '));
  let candidateErrors = [];
  if (placementError) {
    try {
      candidateErrors = JSON.parse(placementError.slice('no feasible placement '.length));
    } catch {
      candidateErrors = [{ error: 'could not parse placement attempts' }];
    }
  }
  summaries.push({
    slices: count,
    instances: m.instances.length,
    nets: m.nets.length,
    input_sha256: digest(fs.readFileSync(path.join(input, 'circuit.json'))),
    exit_code: run.status,
    stdout: run.stdout.trim(),
    failure_reason: (run.stderr.trim() || run.stdout.trim()).slice(0, 300),
    validation_status: validation?.status ?? 'NO_VALIDATION_FILE',
    output_conflict: outputConflict,
    unresolved_count: unresolved.length,
    unresolved_sample: placementError ? [] : unresolved.slice(0, 8),
    automatic_candidate_errors: candidateErrors.map((item) => ({
      variant: item.variant,
      error: item.error,
    })),
    rendered_svg: fs.existsSync(path.join(output, 'diagram.svg')),
    rendered_png: fs.existsSync(path.join(output, 'preview.png')),
    output_directory: path.relative(repo, output).replaceAll(path.sep, '/'),
  });
}
const result = {
  status: 'PRUNED_TOPOLOGY_PLACEMENT_DIAGNOSTIC',
  source_revision: source.revision,
  engine_revision: engineRevision,
  notes: [
    'Pruned circuits preserve bit slices 0..N-1 and their input/output ports, selectors, and pipeline declarations.',
    'This is a scaling diagnostic, not a complete 8-bit ALU design and not an accepted output-quality sample.',
    'Only the automatic generate CLI is used; no harness source is changed.',
  ],
  summaries,
};
fs.writeFileSync(path.join(outRoot, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
