import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(scriptDir, '..', '..', '..', '..');
const engineRoot = process.env.HARNESS_ROOT ?? repo;
const baseDir = path.join(repo, 'samples/astra/multiclock-noc/artifacts/candidate-7db6dc7');
const circuit = JSON.parse(fs.readFileSync(path.join(baseDir, 'circuit.json'), 'utf8'));
const layout = JSON.parse(fs.readFileSync(path.join(baseDir, 'modules/m-4e4f4333.layout.json'), 'utf8'));
const module = circuit.modules.find(m => m.id === 'NOC3');
const h = await import(pathToFileURL(path.join(engineRoot, 'harness/model.js')));
const renderer = await import(pathToFileURL(path.join(engineRoot, 'harness/render.js')));
const top = h.project(module);
const view = renderer.render(top, layout);
const layoutHash = h.hash(h.json(layout));
const result = {renderer_commit:'35fe12291ab57bba494873472176be7a678ddc8e', layout_source_commit:'7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8', circuit_revision:circuit.revision, module:'NOC3', layout_hash:layoutHash, layout_routes:layout.routes.map(r=>r.net_id), checks:[]};
function run(label, refs) {
  const op = {schema_version:'0.1', id:label, operation:label, base_layout_hash:layoutHash, steps:refs.map(([net_refs,text],i)=>({id:`s${i+1}`,net_refs,text,predecessors:i?[`s${i}`]:[]}))};
  try {
    const svg = renderer.overlay(view,layout,op,layoutHash,top);
    const basePosition = svg.indexOf(view.base);
    const png = renderer.png(svg);
    fs.writeFileSync(path.join(scriptDir, `${label}.svg`),svg);
    fs.writeFileSync(path.join(scriptDir, `${label}.png`),png);
    result.checks.push({label, outcome:'RENDERED', refs:refs.map(x=>x[0]), exact_base_markup_retained:basePosition>=0, svg_sha256:crypto.createHash('sha256').update(svg).digest('hex')});
  } catch (e) { result.checks.push({label,outcome:'REJECTED',refs:refs.map(x=>x[0]),error:e.message}); }
}
run('op08-data-vc1-forward', [[['local_in_vc1_data'],'VC1 input'],[['local_input_selected_data@crossbar_3x3.local_data'],'Selected flit'],[['east_transmit_flit'],'E transmit']]);
run('op08-credit-return-control', [[['east_egress_credit_return'],'Credit returned']]);
const out = path.join(scriptDir,'operation-overlay-capability-audit.json');
fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result.checks,null,2));
console.log('Audit:',out);



