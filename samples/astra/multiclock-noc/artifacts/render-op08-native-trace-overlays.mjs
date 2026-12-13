import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const outDir = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(outDir, '..', '..', '..', '..')
const engineRoot = process.env.HARNESS_ROOT ?? repo
const runDir = path.join(repo, 'samples/astra/multiclock-noc/artifacts/candidate-35fe122-noc3-recheck')
const circuit = JSON.parse(fs.readFileSync(path.join(runDir, 'circuit.json'), 'utf8'))
const binding = JSON.parse(fs.readFileSync(path.join(repo, 'samples/astra/multiclock-noc/artifacts/op08-event-binding-audit/binding-audit.json'), 'utf8'))
const hash = (x) => crypto.createHash('sha256').update(x).digest('hex')
const model = await import(pathToFileURL(path.join(engineRoot, 'harness/model.js')))
const renderer = await import(pathToFileURL(path.join(engineRoot, 'harness/render.js')))

const operations = [
  {
    moduleId: 'NOC3',
    eventIds: ['op08-same-head-resumes'],
    id: 'op08_31ns_e_read_take',
    expectedRefs: [
      'local_input_selected_data@crossbar_3x3.local_data',
      'east_transmit_flit',
    ],
    captions: [
      '31 ns · synthetic model read_take RT-4-vc1 toward E/VC1',
      '31 ns · synthetic model E transfer',
    ],
  },
  {
    moduleId: 'NOC3',
    eventIds: ['op08-vc1-progress-while-local-full'],
    id: 'op08_74ns_n_read_take',
    expectedRefs: [
      'local_input_selected_data@crossbar_3x3.local_data',
      'north_transmit_flit',
    ],
    captions: [
      '74 ns · synthetic model read_take RT-15-vc1 toward N while r2h_vc0.full=true',
      '74 ns · synthetic model N transfer',
    ],
  },
  {
    moduleId: 'HostBridge',
    eventIds: ['op08-local-vc0-dequeue-after-85ns'],
    id: 'op08_86ns_local_vc0_read_take',
    expectedRefs: ['r2h_vc0_r_data'],
    captions: ['86 ns · synthetic model read_take RT-0-vc0 from r2h_vc0'],
  },
]

const results = {
  status: 'NATIVE_RENDERER_API_PROBE; NOT PRODUCTION_OPERATION_IR',
  renderer_commit: '35fe12291ab57bba494873472176be7a678ddc8e',
  circuit_revision: circuit.revision,
  binding_status: binding.status,
  model_log_sha256: binding.provenance.model_log_sha256,
  circuit_sha256: binding.provenance.circuit_sha256,
  outputs: [],
  unsupported: [
    '30 ns no_credit_hold and downstream_credit_return: existing overlay accepts routed Net highlights only; it has no event-state/stall symbol.',
    '31 ns credit_count_update and available=1: hidden control/state; no typed state annotation or control-Net reveal.',
    '72 ns r2h_vc0.full=true: no FIFO occupancy/full-state overlay field.',
    'Arbiter grant and VC-specific credit counter state: no typed grant/state field; captions cannot assert them as rendered circuit semantics.',
  ],
}

for (const opSpec of operations) {
  const module = circuit.modules.find((m) => m.id === opSpec.moduleId)
  if (!module) throw new Error(`missing module ${opSpec.moduleId}`)
  const layoutName = `modules/m-${Buffer.from(opSpec.moduleId).toString('hex')}.layout.json`
  const layout = JSON.parse(fs.readFileSync(path.join(runDir, layoutName), 'utf8'))
  const top = model.project(module)
  const view = renderer.render(top, layout)
  const digest = model.hash(model.json(layout))
  const refs = []
  const eventEvidence = []
  for (const eventId of opSpec.eventIds) {
    const ev = binding.events.find((x) => x.id === eventId)
    if (!ev) throw new Error(`missing binding event ${eventId}`)
    const dataRefs = ev.net_refs.filter((x) => x.module_id === opSpec.moduleId && x.kind === 'data')
    eventEvidence.push({
      id: ev.id,
      timePs: ev.event.timePs,
      event: ev.event.event,
      payload: ev.event.value ?? ev.event.headId ?? null,
      route: ev.event.route ?? null,
      binding_limit: ev.binding_limit,
      circuit_data_net_ids: dataRefs.map((x) => x.net_id),
    })
    refs.push(...dataRefs.map((x) => x.net_id))
  }
  const uniqueRefs = [...new Set(refs)]
  if (uniqueRefs.length !== opSpec.expectedRefs.length || opSpec.expectedRefs.some((x) => !uniqueRefs.includes(x.split('@')[0]))) {
    throw new Error(`${opSpec.id}: event-to-Net refs changed: ${uniqueRefs.join(', ')}`)
  }
  const op = {
    schema_version: '0.1',
    id: opSpec.id,
    operation: `${opSpec.id} · synthetic reference-model event mapping`,
    base_layout_hash: digest,
    steps: opSpec.expectedRefs.map((ref, i) => ({
      id: `s${i + 1}`,
      net_refs: [ref],
      text: opSpec.captions[i],
      predecessors: i ? [`s${i}`] : [],
    })),
  }
  const svg = renderer.overlay(view, layout, op, digest, top)
  const svgFile = path.join(outDir, `${opSpec.id}.svg`)
  const pngFile = path.join(outDir, `${opSpec.id}.png`)
  fs.writeFileSync(svgFile, svg)
  fs.writeFileSync(pngFile, renderer.png(svg))
  results.outputs.push({
    module_id: opSpec.moduleId,
    id: opSpec.id,
    layout_sha256: digest,
    event_evidence: eventEvidence,
    rendered_net_refs: opSpec.expectedRefs,
    exact_base_markup_retained: svg.includes(view.base),
    svg_sha256: hash(svg),
    svg: path.basename(svgFile),
    png: path.basename(pngFile),
  })
}

fs.writeFileSync(path.join(outDir, 'native-trace-overlay-results.json'), `${JSON.stringify(results, null, 2)}\n`)
console.log(JSON.stringify(results, null, 2))
