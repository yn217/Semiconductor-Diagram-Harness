// Run from the 7db6dc7 checkout root. The only change is the selected module.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = process.cwd()
const self = path.dirname(fileURLToPath(import.meta.url))
const circuit = JSON.parse(fs.readFileSync(path.join(root, 'examples/dma2-v2/circuit.json'), 'utf8'))
if (!circuit.modules.some(m => m.id === 'Chan')) throw new Error('expected Chan module in examples/dma2-v2/circuit.json')
circuit.top_module_id = 'Chan'
circuit.revision += '-chan-view'
const out = path.join(self, 'chan-scope')
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'circuit.json'), JSON.stringify(circuit, null, 2))
console.log(JSON.stringify({ source: 'examples/dma2-v2/circuit.json', top_module_id: circuit.top_module_id, instances: circuit.modules.find(m => m.id === 'Chan').instances.length, nets: circuit.modules.find(m => m.id === 'Chan').nets.length, output: out }))
