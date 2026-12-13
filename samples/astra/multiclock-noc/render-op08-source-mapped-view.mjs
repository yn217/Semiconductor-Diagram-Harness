import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const root = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(root, 'artifacts', 'op08-source-mapped-view')
const readJson = async (file) => JSON.parse(await fs.readFile(path.join(root, file), 'utf8'))
const circuitPath = path.join(root, 'circuit.json')
const logPath = path.join(root, 'model-logs', 'mcs-op08-local-stall-with-composed-n-e-credit-controlled-forwarding.jsonl')
const operationsPath = path.join(root, 'artifacts', 'candidate-7db6dc7', 'operations.json')
const circuitBytes = await fs.readFile(circuitPath)
const logBytes = await fs.readFile(logPath)
const operationsBytes = await fs.readFile(operationsPath)
const circuit = JSON.parse(circuitBytes)
const events = logBytes.toString('utf8').trim().split(/\r?\n/).map((line) => JSON.parse(line))
const operations = JSON.parse(operationsBytes)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const moduleById = new Map(circuit.modules.map((module) => [module.id, module]))

const references = {
  MCS1: ['local_in_vc0_data', 'local_in_vc0_valid', 'local_in_vc1_data', 'local_in_vc1_valid', 'local_out_vc0_data', 'local_out_vc0_valid', 'local_out_vc0_ready', 'host_rx_data', 'east_tx_flit', 'north_tx_flit', 'east_egress_credit_return_by_vc', 'north_egress_credit_return_by_vc'],
  HostBridge: ['h2r_vc0_r_data', 'h2r_vc0_r_valid', 'h2r_vc0_r_ready', 'h2r_vc1_r_data', 'h2r_vc1_r_valid', 'h2r_vc1_r_ready', 'local_in_vc0_data', 'local_in_vc0_valid', 'local_in_vc1_data', 'local_in_vc1_valid', 'local_out_vc0_data', 'r2h_vc0_r_data', 'host_rx_ready_by_vc', 'host_rx_data'],
  NOC3: ['local_in_vc0_data', 'local_in_vc1_data', 'local_input_selected_data', 'local_input_selected_valid', 'local_input_selected_vc', 'local_request_to_east', 'local_request_to_north', 'east_egress_credit_return', 'east_egress_credit_available', 'north_egress_credit_return', 'north_egress_credit_available', 'east_grant_to_crossbar', 'north_grant_to_crossbar', 'east_grant_accept', 'north_grant_accept', 'east_transmit_flit', 'north_transmit_flit', 'local_crossbar_data', 'local_out_vc0_data', 'local_out_vc0_ready'],
}
const netMap = {}
for (const [moduleId, ids] of Object.entries(references)) {
  const module = moduleById.get(moduleId)
  assert(module, `missing module ${moduleId}`)
  netMap[moduleId] = Object.fromEntries(ids.map((id) => {
    const net = module.nets.find((candidate) => candidate.id === id)
    assert(net, `missing ${moduleId}.${id}`)
    return [id, { kind: net.kind, width_bits: net.payload_width_bits, source: net.source, sinks: net.sinks }]
  }))
}
const resourceMap = {
  HostBridge: ['h2r_vc0', 'h2r_vc1', 'local_ingress_vc_rr', 'r2h_vc0', 'host_rx_vc_rr'],
  NOC3: ['local_input_vc_rr', 'local_route_decode', 'crossbar_3x3', 'east_output_rr', 'north_output_rr', 'local_output_rr', 'local_output_vc_demux', 'east_output_credit_bank', 'north_output_credit_bank'],
}
for (const [moduleId, ids] of Object.entries(resourceMap)) {
  const instances = new Set(moduleById.get(moduleId).instances.map((instance) => instance.id))
  for (const id of ids) assert(instances.has(id), `missing resource ${moduleId}.${id}`)
}

const first = (predicate, from = 0) => events.find((event, index) => index >= from && predicate(event))
const hold = first((e) => e.event === 'no_credit_hold' && e.headId === 'RT-4-vc1' && e.port === undefined && e.route === 'E' && e.vc === 1)
const returned = first((e) => e.event === 'downstream_credit_return' && e.port === 'E' && e.vc === 1 && e.flitId === 'RT-0-vc1')
const updated = first((e) => e.event === 'credit_count_update' && e.port === 'E' && e.vc === 1 && e.available === 1)
const resumed = first((e) => e.event === 'read_take' && e.fifo === 'h2r_vc1' && e.value?.id === 'RT-4-vc1')
const localFull = first((e) => e.event === 'fifo_state' && e.fifo === 'r2h_vc0' && e.full === true)
const forwardedDuringLocalFull = first((e) => e.event === 'read_take' && e.fifo === 'h2r_vc1' && ['E', 'N'].includes(e.route) && e.timePs < 85_000 && e.timePs > localFull?.timePs)
const localResumed = first((e) => e.event === 'read_take' && e.fifo === 'r2h_vc0' && e.timePs > 85_000)
assert(hold && returned && updated && resumed && localFull && forwardedDuringLocalFull && localResumed, 'expected OP08 trace evidence not found')
assert.equal(hold.timePs, 30_000)
assert.equal(returned.timePs, 30_000)
assert.equal(updated.timePs, 31_000)
assert.equal(resumed.timePs, 31_000)
assert.equal(operations && Object.keys(operations).length, 0, 'candidate operations.json should remain empty for this audit')

const sourceMap = {
  schema: 'diagram-operation-crosswalk/0.1',
  status: 'CANDIDATE_SYNTHETIC_MODEL_TO_IR_CROSSWALK',
  provenance: {
    circuit_revision: circuit.revision,
    circuit_sha256: hash(circuitBytes),
    event_model_sha256: hash(await fs.readFile(path.join(root, 'event-model.mjs'))),
    event_log_sha256: hash(logBytes),
    candidate_operations_sha256: hash(operationsBytes),
    operations_entries: Object.keys(operations).length,
    production_layout: 'candidate-7db6dc7 output; operation overlay absent; full top route generation is not accepted',
  },
  view_contract: {
    id: 'MCS-OP08',
    purpose: 'Explain Local VC0 egress backpressure while HostBridge Local-input VC1 continues to E/N subject to per-output/per-VC credits.',
    scope: ['HostBridge', 'MCS1 boundary', 'NOC3'],
    geometry_policy: 'This image is one dedicated operation sheet. Its resource positions form the fixed base for future MCS operation overlays; operation state changes highlights and annotations only.',
    relation_kinds: ['ir_data_path_summary', 'ir_control_net_reference', 'model_event_annotation'],
    limitations: ['Synthetic reference model, not RTL or protocol sign-off.', 'Event model is handwritten and does not load Circuit IR.', 'Arrows summarize source-mapped resource connectivity, not physical pin routes.', 'No inferred cycle timing beyond event timestamps in the saved model log.'],
  },
  trace_facts: {
    vc1_east_head: 'RT-4-vc1',
    no_credit_hold_ps: hold.timePs,
    returned_credit: { flit_id: returned.flitId, port: returned.port, vc: returned.vc, time_ps: returned.timePs },
    counter_update: { port: updated.port, vc: updated.vc, available: updated.available, time_ps: updated.timePs },
    same_head_resumed: { flit_id: resumed.value.id, route: resumed.route, time_ps: resumed.timePs },
    local_vc0_egress_full_first_ps: localFull.timePs,
    vc1_forwarded_while_local_vc0_full: { route: forwardedDuringLocalFull.route, flit_id: forwardedDuringLocalFull.value.id, time_ps: forwardedDuringLocalFull.timePs },
    local_vc0_egress_read_after_ready_release: { flit_id: localResumed.value.id, time_ps: localResumed.timePs },
  },
  event_to_ir_crosswalk: [
    { event: 'no_credit_hold', resource_path: 'HostBridge.h2r_vc1 → NOC3.local_input_vc_rr → NOC3.east_output_rr', net_ids: ['HostBridge.h2r_vc1_r_data', 'HostBridge.local_in_vc1_data', 'MCS1.local_in_vc1_data', 'NOC3.local_in_vc1_data', 'NOC3.local_input_selected_data', 'NOC3.local_request_to_east', 'NOC3.east_egress_credit_available'], claim: 'Model event is annotated against this candidate source path; the model did not emit IR net events.' },
    { event: 'downstream_credit_return_and_update', resource_path: 'MCS1.east_if → NOC3.east_output_credit_bank → NOC3.east_output_rr', net_ids: ['MCS1.east_egress_credit_return_by_vc', 'NOC3.east_egress_credit_return', 'NOC3.east_egress_credit_available'], claim: 'IR endpoints and widths checked; relation is semantically mapped, not a routed overlay.' },
    { event: 'same_head_resumed', resource_path: 'NOC3.east_output_rr → NOC3.crossbar_3x3 → east output', net_ids: ['NOC3.east_grant_to_crossbar', 'NOC3.east_grant_accept', 'NOC3.east_transmit_flit'], claim: 'The simulator log records identity and route, not these Net IDs. They are the proposed source map for review.' },
    { event: 'local_vc0_backpressure', resource_path: 'NOC3.local output → HostBridge.r2h_vc0 → host receive', net_ids: ['NOC3.local_crossbar_data', 'NOC3.local_out_vc0_data', 'MCS1.local_out_vc0_data', 'HostBridge.local_out_vc0_data', 'HostBridge.r2h_vc0_r_data', 'HostBridge.host_rx_ready_by_vc'], claim: 'Model queue state and IR relation are cross-referenced; no state-to-Net equivalence is proven.' },
  ],
  represented_resources: resourceMap,
  rendered_data_relations: [
    { id: 'ingress-vc0', source: 'HostBridge.h2r_vc0', target: 'HostBridge.local_ingress_vc_rr', net_ids: ['HostBridge.h2r_vc0_r_data', 'HostBridge.h2r_vc0_r_valid'], payload_width_bits: 64 },
    { id: 'ingress-vc1', source: 'HostBridge.h2r_vc1', target: 'HostBridge.local_ingress_vc_rr', net_ids: ['HostBridge.h2r_vc1_r_data', 'HostBridge.h2r_vc1_r_valid'], payload_width_bits: 64 },
    { id: 'local-in-vc0', source: 'HostBridge.local_ingress_vc_rr', target: 'NOC3.local_input_vc_rr', net_ids: ['HostBridge.local_in_vc0_data', 'MCS1.local_in_vc0_data', 'NOC3.local_in_vc0_data'], payload_width_bits: 64 },
    { id: 'local-in-vc1', source: 'HostBridge.local_ingress_vc_rr', target: 'NOC3.local_input_vc_rr', net_ids: ['HostBridge.local_in_vc1_data', 'MCS1.local_in_vc1_data', 'NOC3.local_in_vc1_data'], payload_width_bits: 64 },
    { id: 'local-input-to-crossbar', source: 'NOC3.local_input_vc_rr', target: 'NOC3.crossbar_3x3', net_ids: ['NOC3.local_input_selected_data'], payload_width_bits: 64 },
    { id: 'crossbar-to-east', source: 'NOC3.crossbar_3x3', target: 'MCS1.east_if', net_ids: ['NOC3.east_transmit_flit', 'MCS1.east_tx_flit'], payload_width_bits: 64 },
    { id: 'crossbar-to-north', source: 'NOC3.crossbar_3x3', target: 'MCS1.north_if', net_ids: ['NOC3.north_transmit_flit', 'MCS1.north_tx_flit'], payload_width_bits: 64 },
    { id: 'crossbar-local-output', source: 'NOC3.crossbar_3x3', target: 'HostBridge.r2h_vc0', net_ids: ['NOC3.local_crossbar_data', 'NOC3.local_out_vc0_data', 'MCS1.local_out_vc0_data', 'HostBridge.local_out_vc0_data', 'HostBridge.r2h_vc0_r_data'], payload_width_bits: 64 },
    { id: 'local-output-to-host', source: 'HostBridge.r2h_vc0', target: 'HostBridge.host_rx_data', net_ids: ['HostBridge.r2h_vc0_r_data', 'HostBridge.host_rx_data'], payload_width_bits: 64 },
  ],
  circuit_net_map: netMap,
}
for (const relation of sourceMap.rendered_data_relations) {
  const mappedNets = relation.net_ids.map((fullId) => {
    const separator = fullId.indexOf('.')
    const moduleId = fullId.slice(0, separator)
    const netId = fullId.slice(separator + 1)
    const net = sourceMap.circuit_net_map[moduleId]?.[netId]
    assert(net, `unmapped drawn relation Net ${fullId}`)
    return net
  })
  const dataNets = mappedNets.filter((net) => net.kind === 'data')
  assert(dataNets.length > 0, `relation ${relation.id} lacks a data Net`)
  assert(dataNets.every((net) => net.width_bits === relation.payload_width_bits), `width mismatch in ${relation.id}`)
}

const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const rect = (x, y, w, h, fill, stroke = '#20364d', rx = 10, sw = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
const text = (x, y, value, size = 18, color = '#20364d', weight = 400, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="middle" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(value)}</text>`
const poly = (pts, color = '#294766', width = 4, dash = '') => `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''} marker-end="url(#arrow-${color.slice(1)})"/>`
const node = (x, y, w, h, title, subtitle, fill = '#f4f7fa', border = '#294766') => `${rect(x,y,w,h,fill,border,9,2)}${text(x+w/2,y+h/2-12,title,19,'#20364d',700)}${text(x+w/2,y+h/2+16,subtitle,14,'#45617e',400)}`
const W = 1800, H = 1320
const arrows = ['#294766', '#2977a8', '#775b9b', '#3b805d', '#b37835', '#ce5368']
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>${arrows.map((c) => `<marker id="arrow-${c.slice(1)}" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${c}"/></marker>`).join('')}</defs>
<rect width="100%" height="100%" fill="#fff"/><rect width="1800" height="104" fill="#eaf0f7"/>
${text(44,38,'MCS-OP08 · Local VC0 blocked while VC1 forwards to E/N',29,'#20364d',700,'start')}
${text(44,76,'64-bit flits · source-mapped operation view · synthetic model trace · not RTL/protocol sign-off',16,'#526b86',400,'start')}
${text(1755,40,'OP VIEW',18,'#526b86',700,'end')}${text(1755,72,'Fixed resource base',14,'#526b86',400,'end')}

<!-- Fixed resource base -->
${text(50,139,'HOSTBRIDGE',15,'#526b86',700,'start')}${text(620,139,'NOC3 · 3-PORT / 2-VC ROUTER',15,'#526b86',700,'start')}${text(1460,139,'LINKS',15,'#526b86',700,'start')}
${rect(34,158,514,558,'#f8fafc','#a2b4c7',12,1.5)}${rect(574,158,858,558,'#fbfcfd','#a2b4c7',12,1.5)}${rect(1458,158,306,558,'#f8fafc','#a2b4c7',12,1.5)}
${node(68,226,190,68,'h2r_vc0','VC0 · Local stream','#e8eef7')}${node(68,354,190,68,'h2r_vc1','VC1 · E then N','#dcebf7')}
${node(326,282,178,92,'Local ingress RR','per-VC head select','#f1f4f8')}
${node(326,552,190,68,'r2h_vc0','Local egress · VC0','#f9e9e7','#be5f5a')}${node(68,552,190,68,'Host RX interface','ready[0] low to 85 ns','#fff3dc','#bd8734')}
${node(606,324,170,98,'Local input RR','VC0 / VC1','#e5edf5')}${node(810,206,172,80,'Route decode','header → Local / E / N','#f4f0f8','#775b9b')}${node(1018,324,170,98,'3×3 Crossbar','selected input → output','#e5edf5')}
${node(606,536,248,76,'Local output VC demux','selected VC → local egress','#f0f3f7','#526b86')}
${node(1500,218,220,76,'E link','VC1 flits','#edf4fa')}${node(1500,354,220,76,'N link','VC1 flits','#edf4fa')}

<!-- data-path wires; source IDs reside in the machine-readable crosswalk -->
${poly([[258,260],[286,260],[286,304],[326,304]],'#2977a8',4)}${poly([[258,388],[286,388],[286,350],[326,350]],'#2977a8',4)}
${poly([[504,310],[560,310],[560,344],[606,344]],'#2977a8',4)}${poly([[504,346],[580,346],[580,390],[606,390]],'#2977a8',4)}
${poly([[776,356],[1018,356]],'#294766',4)}
${poly([[1188,342],[1440,342],[1440,256],[1500,256]],'#2977a8',4)}${poly([[1188,390],[1450,390],[1450,392],[1500,392]],'#2977a8',4)}
${poly([[1103,422],[1103,490],[730,490],[730,536]],'#294766',4)}${poly([[606,574],[560,574],[560,586],[516,586]],'#294766',4)}
${poly([[326,586],[258,586]],'#294766',4)}
${poly([[691,324],[691,304],[896,304],[896,286]],'#775b9b',2.5,'8 7')}
${text(960,184,'VC1 stream: first 12 flits → E, next 12 → N; one input grant at a time',15,'#2977a8',600)}
${text(782,298,'route request / VC',12,'#775b9b',600)}
${text(58,674,'Local VC0 fills r2h_vc0; VC1 can request E/N independently',14,'#be5f5a',600,'start')}

<!-- semantic credit/backpressure relation panels, deliberately separate from route geometry -->
${rect(34,742,1730,228,'#f7f4fb','#9e8db8',12,1.5)}${text(58,772,'CONTROL PLANE · resources and semantic references are separate from data routes',15,'#6b5788',700,'start')}
${rect(60,796,790,142,'#fff','#d3c9df',8,1)}${text(82,820,'EAST / NORTH OUTPUT ARBITRATION',16,'#6b5788',700,'start')}
${text(82,850,'east_output_rr / north_output_rr; each consumes its own per-VC credit availability.',14,'#20364d',500,'start')}
${text(82,880,'Credit refs: MCS1.east_egress_credit_return_by_vc · NOC3.east_egress_credit_available · north_egress_credit_available',12,'#526b86',400,'start')}
${text(82,911,'Grant/select: NOC3.east_grant_to_crossbar · north_grant_to_crossbar · east_transmit_flit · north_transmit_flit',12,'#526b86',400,'start')}
${rect(884,796,846,142,'#fff','#d3c9df',8,1)}${text(906,820,'LOCAL VC0 BACKPRESSURE',16,'#be5f5a',700,'start')}
${text(906,850,'local_output_rr and local_output_vc_demux serve Local; r2h_vc0 fills while host ready is low.',14,'#20364d',500,'start')}
${text(906,880,'Meanwhile input VC1 may win E/N; eligibility depends on the matching output VC credit.',14,'#20364d',500,'start')}
${text(906,911,'Net refs: HostBridge.host_rx_ready_by_vc · r2h_vc0_r_ready · NOC3.local_out_vc0_ready · local_crossbar_data',12,'#526b86',400,'start')}

<!-- trace timeline -->
${rect(34,992,1730,250,'#f4f7fa','#a2b4c7',12,1.5)}${text(58,1022,'MODEL TRACE · exact saved event sequence for one held head',15,'#526b86',700,'start')}
${rect(60,1050,388,142,'#fff','#c7d3df',8,1)}${text(82,1078,'30 ns',18,'#20364d',700,'start')}${text(82,1110,'RT-4-vc1 held for E / VC1',15,'#20364d',500,'start')}${text(82,1142,'RT-0-vc1 credit returns to E / VC1',14,'#526b86',400,'start')}
${rect(490,1050,350,142,'#fff','#c7d3df',8,1)}${text(512,1078,'31 ns',18,'#20364d',700,'start')}${text(512,1110,'credit count updates to 1',15,'#20364d',500,'start')}${text(512,1142,'same head RT-4-vc1 resumes',14,'#3b805d',700,'start')}
${rect(882,1050,392,142,'#fff','#c7d3df',8,1)}${text(904,1078,'Before 85 ns',18,'#20364d',700,'start')}${text(904,1110,'r2h_vc0 is full',15,'#20364d',500,'start')}${text(904,1142,'VC1 still advances to E/N',14,'#3b805d',700,'start')}
${rect(1316,1050,414,142,'#fff','#c7d3df',8,1)}${text(1338,1078,'After 85 ns',18,'#20364d',700,'start')}${text(1338,1110,'host ready returns',15,'#20364d',500,'start')}${text(1338,1142,'Local VC0 egress reads resume',14,'#2977a8',700,'start')}
${text(40,1286,'Trace: MCS-OP08 model log · fixed geometry is the base for later operation overlays · synthetic behavior, not RTL sign-off',13,'#687d91',400,'start')}
</svg>`

await fs.mkdir(out, { recursive: true })
await fs.writeFile(path.join(out, 'view-plan.json'), JSON.stringify(sourceMap, null, 2) + '\n')
await fs.writeFile(path.join(out, 'diagram.svg'), svg)
await fs.writeFile(path.join(out, 'diagram.png'), new Resvg(svg, { fitTo: { mode: 'original' } }).render().asPng())
const readme = `# MCS-OP08 source-mapped operation view\n\nStatus: **candidate visual experiment**. The fixed resource geometry carries one operation overlay; the event highlight is anchored to the saved model trace. This is a direct-authored SVG, not output from the production Planner/Executor. It is not an RTL or protocol sign-off.\n\n![MCS-OP08 candidate](diagram.png)\n\n## Reproduce\n\n\`\`\`powershell\nnode samples/astra/multiclock-noc/render-op08-source-mapped-view.mjs\n\`\`\`\n\nThe script asserts the saved sequence for \`RT-4-vc1\`: held at 30 ns for E/VC1; a credit for E/VC1 returns at 30 ns; counter update makes one credit available at 31 ns; the same head resumes at 31 ns. It also verifies Local VC0 egress becomes full before 85 ns, a VC1 N/E head advances while full, and Local VC0 reads again after 85 ns. Exact hashes and Circuit IR endpoint/width maps are in \`view-plan.json\`.\n\n## Interpretation limits\n\n- The event model is hand-authored and does not read Circuit IR; \`operations.json\` in the production candidate is empty. The image's event-to-Net correspondence is therefore a proposed crosswalk, not simulator-emitted Net provenance.\n- Endpoint and width data are read from hierarchical Circuit IR. Data arrows summarize resource connectivity; the control panels are semantic references, not drawn physical routes.\n- The candidate MCS1 diagram is itself not accepted for design use, and production full-hierarchy routing remains blocked. This sheet tests representation and source mapping; it does not resolve production layout.\n- Subsequent operations must preserve the resource coordinates in this sheet and only change the highlighted event path, once the crosswalk and base are independently accepted.\n`
await fs.writeFile(path.join(out, 'README.md'), readme)
console.log(JSON.stringify({ out, trace: sourceMap.trace_facts, circuit_sha256: sourceMap.provenance.circuit_sha256, net_groups: Object.fromEntries(Object.entries(netMap).map(([k,v])=>[k,Object.keys(v).length])) }, null, 2))
