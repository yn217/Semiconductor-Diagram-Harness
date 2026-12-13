import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'

const repo = path.resolve(process.argv[2] ?? process.cwd())
const sourcePath = path.join(repo, 'examples/l2c-v2-r4/circuit.json')
const bytes = fs.readFileSync(sourcePath)
const circuit = JSON.parse(bytes)
const module = circuit.modules.find((item) => item.id === circuit.top_module_id)
const { project } = await import(pathToFileURL(path.join(repo, 'harness/model.js')))
const { boxSize } = await import(pathToFileURL(path.join(repo, 'harness/layout.js')))
const projected = project(module)
const measured = ['issue', 'reply', 'rs0', 'rs1', 'rp_issue'].map((id) => {
  const instance = projected.instances.find((item) => item.id === id)
  if (!instance) throw new Error(`Missing projected instance ${id}`)
  return {
    id,
    label: instance.label,
    detail_characters: (instance.detail ?? '').length,
    measured: boxSize(instance, {}),
  }
})
console.log(JSON.stringify({
  repo,
  source_sha256_worktree_bytes: crypto.createHash('sha256').update(bytes).digest('hex'),
  circuit_revision: circuit.revision,
  top_module: module.id,
  instances: module.instances.length,
  nets: module.nets.length,
  measurements: measured,
}, null, 2))
