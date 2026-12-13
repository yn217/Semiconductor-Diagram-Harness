// Run from the target harness checkout (7db6dc7):
// node <this-file> <generated-interface-run-directory>
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const api = async name => import(pathToFileURL(resolve(process.cwd(), 'harness', name + '.js')))
const { inspect, key } = await api('model')
const { automatic } = await api('hierarchy')
const { planView, viewCheck, bundleDrawingCheck, parseView } = await api('view')
const run = resolve(process.argv[2])
if (!process.argv[2]) throw new Error('Usage: node probe.mjs GENERATED_INTERFACE_RUN')
const read = name => JSON.parse(readFileSync(resolve(run, name), 'utf8'))
const c = read('circuit.json')
const top = inspect(c, automatic(c.revision))
const view = planView(c, top, parseView('interface'))
const layout = read('layout.json')
const svg = readFileSync(resolve(run, 'diagram.svg'), 'utf8')
const ir = read('view.json')
const ids = []
for (const bundle of ir.bundles) {
  if (bundle.members.length !== 7) throw new Error(`unexpected bundle width ${bundle.id}`)
  if (!layout.routes.some(route => route.net_id === bundle.id)) throw new Error(`missing bundle route ${bundle.id}`)
  if (JSON.stringify(ir.net_map[bundle.id]) !== JSON.stringify(bundle.members.map(member => member.net_id))) throw new Error(`bundle member mismatch ${bundle.id}`)
  for (const member of bundle.members) {
    const n = top.nets.find(net => net.id === member.net_id)
    if (!n || n.physical_width_bits !== member.width_bits || n.source.instance_id !== bundle.source || n.sinks.length !== 1 || n.sinks[0].instance_id !== bundle.destination || member.direction !== 'forward') throw new Error(`member source data mismatch ${member.net_id}`)
    if (ir.port_map[key(n.source)] !== `${bundle.source}.${bundle.source_port}` || ir.port_map[key(n.sinks[0])] !== `${bundle.destination}.${bundle.destination_port}`) throw new Error(`port mapping mismatch ${member.net_id}`)
    ids.push(n.id)
  }
}
if (ids.length !== 56 || JSON.stringify([...ids].sort()) !== JSON.stringify(top.nets.map(n => n.id).sort())) throw new Error('interface member coverage mismatch')

const operations = read('operations.json')
for (const [op, items] of Object.entries(operations)) {
  const steps = read(`overlays/op-${op}.members.json`).steps
  if (JSON.stringify(steps.map(s => s.circuit_nets)) !== JSON.stringify(items.map(([nets]) => nets.split(' ')))) throw new Error(`operation members mismatch ${op}`)
  for (const step of steps) for (const netId of step.circuit_nets) if (!step.drawn.some(bundleId => ir.net_map[bundleId]?.includes(netId))) throw new Error(`operation net is not drawn ${op}:${netId}`)
}

const negatives = {}
for (const [id, edit] of Object.entries({
  endpoint_port: ir => { ir.port_map['issue.bank0_tag'] = 'issue.if_bank1' },
  bundle_member_net: ir => { ir.net_map.ifb_issue_bank0[0] = 'issue_bank1_tag' },
  width: ir => { ir.bundles[0].members[0].width_bits = 12 },
  direction: ir => { ir.bundles[0].members[0].direction = 'reverse' },
})) {
  const candidate = structuredClone(view)
  edit(candidate.view_ir)
  negatives[id] = viewCheck(top, candidate)
}
const results = {
  generated_run: run,
  interface_members: ids.length,
  mapped_ports: Object.keys(ir.port_map).length,
  operations: Object.keys(operations),
  baseline: viewCheck(top, view),
  negatives,
  label_checks: {
    expected: bundleDrawingCheck(view, layout, svg),
    first_count_changed_7_to_6: bundleDrawingCheck(view, layout, svg.replace('IF: 7 nets', 'IF: 6 nets')),
  },
}
writeFileSync(resolve(run, 'independent-probes.json'), JSON.stringify(results, null, 2) + '\n')
console.log(JSON.stringify(results, null, 2))
