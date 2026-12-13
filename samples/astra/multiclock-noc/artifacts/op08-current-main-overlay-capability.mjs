import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(dir, '..', '..', '..', '..')
const baseDir = path.join(dir, 'candidate-7db6dc7')
const circuit = JSON.parse(fs.readFileSync(path.join(baseDir, 'circuit.json'), 'utf8'))
const layout = JSON.parse(fs.readFileSync(path.join(baseDir, 'modules/m-4e4f4333.layout.json'), 'utf8'))
const module = circuit.modules.find((m) => m.id === 'NOC3')
const model = await import(pathToFileURL(path.join(repo, 'harness/model.js')))
const renderer = await import(pathToFileURL(path.join(repo, 'harness/render.js')))
const top = model.project(module)
const view = renderer.render(top, layout)
const layoutHash = model.hash(model.json(layout))
const checks = []

function run(id, netRef) {
  const op = {
    schema_version: '0.1', id, operation: id, base_layout_hash: layoutHash,
    steps: [{ id: 'step1', net_refs: [netRef], predecessors: [], text: id }],
  }
  try {
    const svg = renderer.overlay(view, layout, op, layoutHash, top)
    checks.push({ id, net_ref: netRef, result: 'RENDERED', exact_base_retained: svg.includes(view.base) })
  } catch (error) {
    checks.push({ id, net_ref: netRef, result: 'REJECTED', error: error.message })
  }
}

run('visible_data_path', 'east_transmit_flit')
run('hidden_credit_return', 'east_egress_credit_return')

const result = {
  renderer_source: 'local harness files, byte-identical to origin/main 8a59010b66d24c9a681e4c7a4c39b48729492add',
  circuit_source_commit: '7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8',
  circuit_revision: circuit.revision,
  module_id: module.id,
  base_layout_sha256: layoutHash,
  checks,
  scope: 'Production renderer API capability probe only; no images or synthetic state claims.',
}
fs.writeFileSync(path.join(dir, 'op08-current-main-overlay-capability.json'), `${JSON.stringify(result, null, 2)}\n`)
console.log(JSON.stringify(result, null, 2))
