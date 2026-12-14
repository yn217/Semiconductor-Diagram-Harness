// Tool Registry: named tools with JSON input schemas wrapping existing
// harness functions. Every call is logged (tool, input hash, output summary,
// duration). Unknown tools and schema violations are refused, never thrown.
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, realpathSync } from 'node:fs'
import { join, resolve, relative, isAbsolute, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { planApply } from '../planapi.js'
import { measure } from '../measure.js'
import { project, json } from '../model.js'
import { analyze, compact } from '../analyze.js'
import { compileOperationIR } from '../operation-ir.js'
import { generateFrozenOverlay } from '../run.js'

const sha = (b) => createHash('sha256').update(b).digest('hex')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const typeOk = (v, t) => (t === 'array' ? Array.isArray(v) : t === 'object' ? !!v && typeof v === 'object' && !Array.isArray(v) : typeof v === t)
function checkInput(schema, input) {
  if (!typeOk(input, 'object')) return 'input must be an object'
  for (const k of schema.required ?? []) if (!(k in input)) return 'missing "' + k + '"'
  for (const [k, p] of Object.entries(schema.properties ?? {})) if (k in input && p.type && !typeOk(input[k], p.type)) return '"' + k + '" must be ' + p.type
  return null
}
const safeId = (s) => String(s).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 64)

export function createRegistry() {
  const tools = new Map()
  const log = []
  const reg = (name, description, schema, handler, state = null) => tools.set(name, { name, description, input_schema: { type: 'object', ...schema }, handler, state })

  reg('read_circuit', 'Summarise circuit.json. Optional "module" (default: top) adds that module\'s instances (type, label, ports), nets (from/to/width) and plan_block_ids (the only ids a plan may use in blocks).', { properties: { module: { type: 'string' } } }, (i, c) => {
    const bytes = readFileSync(join(c.circuitDir, 'circuit.json'))
    const ir = JSON.parse(bytes)
    const mod = (ir.modules ?? []).find((m) => m.id === (i.module ?? ir.top_module_id))
    const ep = (e) => (e?.instance_id ? e.instance_id + '.' + e.port_id : e?.port_id + ' (boundary)')
    return {
      status: 'OK', revision: ir.revision, top: ir.top_module_id, ir_sha256: sha(bytes),
      modules: (ir.modules ?? []).map((m) => ({ id: m.id, instances: (m.instances ?? []).map((x) => x.id) })),
      detail: mod ? {
        module: mod.id,
        // exactly the ids a plan accepts in blocks (planapi): ports on hidden control nets have no boundary block
        plan_block_ids: project(mod).instances.map((x) => x.id),
        instances: (mod.instances ?? []).map((x) => ({ id: x.id, type: x.type, module_ref: x.module_ref, label: x.label, ports: (x.ports ?? []).map((p) => p.id + ':' + p.direction + ':' + (p.width_bits ?? '')) })),
        nets: (mod.nets ?? []).map((n) => ({ id: n.id, kind: n.kind, width: n.payload_width_bits, from: ep(n.source), to: (n.sinks ?? []).map(ep) })),
      } : null,
    }
  })
  reg('read_understanding', 'Read understanding.md of the circuit, if present.', { properties: {} }, (_, c) => {
    const p = join(c.circuitDir, 'understanding.md')
    return existsSync(p) ? { status: 'OK', text: readFileSync(p, 'utf8') } : { status: 'NOT_AVAILABLE', reason: 'no understanding.md in ' + c.circuitDir }
  })
  reg('measure', 'Box size (w,h px), symbol, drawn port count and margins per instance (harness/measure.js). Call BEFORE planning. Optional "module" (default top) and optional "plan" (a draft plan, to get its pin positions).', { properties: { module: { type: 'string' }, plan: { type: 'object' } } }, (i, c) => {
    const dir = join(c.runDir, 'measure', String(c.measures = (c.measures ?? 0) + 1))
    let planFile
    if (i.plan) { mkdirSync(dir, { recursive: true }); planFile = join(dir, 'draft-plan.json'); writeFileSync(planFile, JSON.stringify(i.plan)) }
    const r = measure(c.circuitDir, dir, planFile)
    const id = i.module ?? Object.keys(r.modules).find((k) => r.modules[k].top)
    const m = r.modules[id]
    if (!m) return { status: 'REFUSED', reason: 'unknown module ' + id }
    const first = Object.values(m.instances)[0]
    return { status: 'OK', module: id, note: r.note, margins: first?.min_margin, instances: Object.fromEntries(Object.entries(m.instances).map(([k, v]) => [k, { w: v.w, h: v.h, symbol: v.symbol, drawn_ports: v.drawn_ports, driver: v.driver, pin_capacity_per_side: v.pin_capacity_per_side, ...(i.plan ? { pins: Object.fromEntries(Object.entries(v.pins).filter(([, q]) => q.side).map(([pk, q]) => [pk, q.side + '@' + q.offset])) } : {}) }])) }
  })
  reg('analyze', 'Wiring facts per module BEFORE placing (harness/analyze.js; never places or routes): connections per instance pair, interface CANDIDATES (payload + companions; you decide), repeated instance sets with net-per-index mapping, hubs (pins vs capacity), feedback edges, wire demand individual vs interface, and with "plan" the nets crossing cuts between placed boxes vs free lanes. Call BEFORE measure/planning. Optional "module" (default top).', { properties: { module: { type: 'string' }, plan: { type: 'object' } } }, (i, c) => {
    const dir = join(c.runDir, 'analyze', String(c.analyses = (c.analyses ?? 0) + 1))
    let planFile
    if (i.plan) { mkdirSync(dir, { recursive: true }); planFile = join(dir, 'draft-plan.json'); writeFileSync(planFile, JSON.stringify(i.plan)) }
    const r = analyze(c.circuitDir, dir, planFile)
    const m = compact(r, i.module)
    if (!m) return { status: 'REFUSED', reason: 'unknown module ' + i.module }
    return { status: 'OK', file: join(dir, 'analysis.json'), ...m }
  })
  reg('write_concept', 'Record the drawing concept (docs/38 section 2).', { required: ['text'], properties: { text: { type: 'string' } } }, (i, c) => {
    mkdirSync(c.runDir, { recursive: true })
    c.concepts = (c.concepts ?? 0) + 1
    writeFileSync(join(c.runDir, 'concept-' + c.concepts + '.md'), i.text)
    return { status: 'OK', concept: c.concepts }
  }, 'CONCEPT')
  reg('plan_patch', 'Build a plan in small steps: merge fields into the draft plan (objects such as blocks/ports/groups are merged by key; arrays such as relative/channels/route_order are appended; scalars replace). {reset:true} starts a new draft. Then call write_plan with {} to use the draft.', { required: ['patch'], properties: { patch: { type: 'object' }, reset: { type: 'boolean' }, candidate_id: { type: 'string' } } }, (i, c) => {
    const d = i.reset || !c.draft ? {} : c.draft
    for (const [k, v] of Object.entries(i.patch)) d[k] = Array.isArray(v) ? [...(d[k] ?? []), ...v] : v && typeof v === 'object' ? { ...(d[k] ?? {}), ...v } : v
    if (i.candidate_id) d.candidate_id = i.candidate_id
    c.draft = d
    return { status: 'OK', draft_keys: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : typeof v])) }
  }, 'PLAN')
  reg('write_plan', 'Write a Layout Plan (docs/35) for a candidate: {plan} in one piece, or {} to use the draft built with plan_patch.', { properties: { plan: { type: 'object' }, candidate_id: { type: 'string' } } }, (i, c) => {
    i = { ...i, plan: i.plan ?? c.draft }
    if (!i.plan) return { status: 'REFUSED', reason: 'no plan: give {plan} or build a draft with plan_patch' }
    const id = safeId(i.candidate_id ?? i.plan.candidate_id ?? 'cand-' + ((c.plans ?? 0) + 1))
    c.plans = (c.plans ?? 0) + 1
    mkdirSync(join(c.runDir, 'plans'), { recursive: true })
    const file = join(c.runDir, 'plans', String(c.plans).padStart(3, '0') + '-' + id + '.json')
    writeFileSync(file, JSON.stringify({ ...i.plan, candidate_id: id }, null, 2) + '\n')
    c.pending = { id, file }
    return { status: 'OK', candidate_id: id, plan_file: file }
  }, 'PLAN')
  reg('plan_apply', 'Validate, route and render the last written plan (planApply).', { properties: {} }, (_, c) => {
    if (!c.pending) return { status: 'REFUSED', reason: 'no plan written yet' }
    const out = join(c.runDir, 'candidates', String(++c.executions).padStart(3, '0') + '-' + c.pending.id)
    mkdirSync(join(c.runDir, 'candidates'), { recursive: true })
    const r = planApply(c.circuitDir, c.pending.file, out)
    c.current = { id: c.pending.id, dir: out, status: r.status }
    c.validatedCandidateId = null
    const res = readJson(join(out, 'plan-result.json'))
    return { status: r.status, candidate_id: c.pending.id, dir: out, errors: (res.errors ?? []).slice(0, 8), routing_failure: res.routing_failure ?? null, metrics: res.metrics }
  }, 'EXECUTE')
  reg('adopt_candidate', 'Adopt a previously rendered standard-harness run for validation and Operation IR overlays without rerunning placement or routing. Candidate must be inside the circuit input directory and contain the same Circuit IR.', { required: ['candidate_dir', 'id'], properties: { candidate_dir: { type: 'string' }, id: { type: 'string' } } }, (i, c) => {
    if (isAbsolute(i.candidate_dir)) throw new Error('candidate_dir must be relative to and inside the circuit input directory')
    const inputRoot = realpathSync(c.circuitDir)
    const source = realpathSync(resolve(inputRoot, i.candidate_dir))
    const rel = relative(inputRoot, source)
    if (!rel || rel === '..' || rel.startsWith('..' + sep))
      throw new Error('candidate_dir must be relative to and inside the circuit input directory')
    const circuitFile = join(c.circuitDir, 'circuit.json')
    const sourceCircuitFile = join(source, 'circuit.json')
    if (!existsSync(sourceCircuitFile)) throw new Error('candidate has no circuit.json')
    const inputHash = sha(json(readJson(circuitFile)))
    const sourceHash = sha(json(readJson(sourceCircuitFile)))
    if (sourceHash !== inputHash) throw new Error('candidate Circuit IR does not match the current circuit input')
    for (const name of ['placement.json', 'layout.json', 'diagram.svg', 'preview.png', 'validation.json', 'manifest.json'])
      if (!existsSync(join(source, name))) throw new Error('candidate is missing ' + name)
    const layout = readJson(join(source, 'layout.json'))
    if (!layout.node_rects || typeof layout.node_rects !== 'object') throw new Error('candidate layout has no saved node geometry')
    const validation = readJson(join(source, 'validation.json'))
    if (typeof validation.status !== 'string') throw new Error('candidate validation has no status')
    const id = safeId(i.id)
    if (!/^[A-Za-z][A-Za-z0-9_.-]*$/.test(id)) throw new Error('candidate id must start with a letter and contain only letters, digits, _, - or .')
    const out = join(c.runDir, 'candidates', String(++c.executions).padStart(3, '0') + '-' + id)
    const nested = relative(source, resolve(out))
    if (!nested.startsWith('..')) throw new Error('candidate output cannot be inside its source directory')
    mkdirSync(join(c.runDir, 'candidates'), { recursive: true })
    cpSync(source, out, { recursive: true, errorOnExist: true })
    writeFileSync(join(out, 'candidate-adoption.json'), json({ schema_version: '0.1', id, source_dir: rel, circuit_sha256: inputHash, placement_recomputed: false }))
    c.current = { id, dir: out, status: 'RENDERED' }
    c.validatedCandidateId = null
    return { status: 'RENDERED', candidate_id: id, dir: out, validation_status: validation.status, placement_recomputed: false }
  }, 'EXECUTE')
  reg('validate', 'Machine validation summary and preview hash of the current candidate.', { properties: {} }, (_, c) => {
    if (c.current?.status !== 'RENDERED') return { status: 'REFUSED', reason: 'no rendered candidate' }
    const v = readJson(join(c.current.dir, 'validation.json'))
    const png = join(c.current.dir, 'preview.png')
    c.validatedCandidateId = c.current.id
    return { status: 'OK', candidate_id: c.current.id, validation_status: v.status, must_fail: v.rule_results.filter((r) => r.severity === 'MUST' && r.status === 'FAIL').map((r) => r.rule_id), unresolved: v.unresolved ?? [], preview_sha256: existsSync(png) ? sha(readFileSync(png)) : null }
  }, 'REVIEW')
  reg('operation_overlay', 'Compile a model/simulation trace with explicit Circuit IR bindings and render an Operation IR overlay over the current immutable candidate layout. Call only after validate, with trace and bindings JSON paths relative to the circuit input directory. Reuse the same id for multiple event images from one trace; its compiled Operation IR is cached and the trace/bindings hashes must match. Does not rerun placement.', { required: ['trace', 'bindings', 'id'], properties: { trace: { type: 'string' }, bindings: { type: 'string' }, id: { type: 'string' }, event_id: { type: 'string' } } }, (i, c) => {
    if (c.current?.status !== 'RENDERED') return { status: 'REFUSED', reason: 'no rendered candidate' }
    if (c.validatedCandidateId !== c.current.id) return { status: 'REFUSED', reason: 'validate the current candidate before generating an operation overlay' }
    const inputPath = (p) => {
      if (isAbsolute(p)) throw new Error('trace and bindings must be relative to circuit input directory')
      const full = resolve(c.circuitDir, p), rel = relative(resolve(c.circuitDir), full)
      if (!rel || rel === '..' || rel.startsWith('..' + sep)) throw new Error('input path escapes circuit directory')
      if (!existsSync(full)) throw new Error('input file not found: ' + p)
      return full
    }
    const id = safeId(i.id)
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) throw new Error('operation id must start with a letter and contain only letters, digits, _ or -')
    const eventId = i.event_id ? safeId(i.event_id) : null
    if (eventId && !/^[A-Za-z][A-Za-z0-9_-]*$/.test(eventId)) throw new Error('event id must start with a letter and contain only letters, digits, _ or -')
    const root = join(c.current.dir, 'operation-overlays')
    mkdirSync(root, { recursive: true })
    const outputId = id + (eventId ? '-' + eventId : '')
    const ir = join(root, id + '.operation-ir.json')
    const sourceFile = join(root, id + '.operation-source.json')
    const out = join(root, id + (eventId ? '-' + eventId : ''))
    const tracePath = inputPath(i.trace), bindingsPath = inputPath(i.bindings)
    const source = { trace: i.trace, trace_sha256: sha(readFileSync(tracePath)), bindings: i.bindings, bindings_sha256: sha(readFileSync(bindingsPath)) }
    if (existsSync(ir) || existsSync(sourceFile)) {
      if (!existsSync(ir) || !existsSync(sourceFile)) throw new Error('incomplete cached Operation IR source')
      if (JSON.stringify(readJson(sourceFile)) !== JSON.stringify(source)) throw new Error('operation id already uses different trace or bindings; choose a new id')
    } else {
      compileOperationIR(c.current.dir, tracePath, bindingsPath, ir)
      writeFileSync(sourceFile, json(source), { flag: 'wx' })
    }
    generateFrozenOverlay(c.current.dir, out, ir, eventId)
    const manifest = readJson(join(out, 'manifest.json'))
    return { status: 'OK', candidate_id: c.current.id, operation_ir: ir, overlay_dir: out, selected_event_id: manifest.selected_event_id ?? null, base_layout_hash: manifest.base_layout_hash, overlay_png: join(out, 'overlay.png'), placement_recomputed: manifest.placement_recomputed }
  })
  reg('read_diagnostic', 'Structured failure of the current candidate (errors, routing_failure).', { properties: {} }, (_, c) => {
    if (!c.current) return { status: 'REFUSED', reason: 'no executed candidate' }
    const adoption = join(c.current.dir, 'candidate-adoption.json')
    if (existsSync(adoption)) return { status: 'OK', candidate_id: c.current.id, result_status: 'ADOPTED', source: readJson(adoption), errors: [], routing_failure: null }
    const r = readJson(join(c.current.dir, 'plan-result.json'))
    return { status: 'OK', candidate_id: c.current.id, result_status: r.status, errors: r.errors ?? [], routing_failure: r.routing_failure ?? null, must_fail: r.metrics?.must_fail ?? [] }
  }, 'DIAGNOSE')
  reg('finish', 'Declare the task finished. This never means PASS; the loop decides.', { properties: { summary: { type: 'string' } } }, (i) => ({ status: 'OK', summary: i.summary ?? '' }), 'FINISH')

  return {
    specs: () => [...tools.values()].map(({ name, description, input_schema }) => ({ name, description, input_schema })),
    stateOf: (name) => tools.get(name)?.state ?? null,
    has: (name) => tools.has(name),
    log,
    call(name, input, ctx) {
      const t0 = performance.now()
      const entry = { tool: name, input_sha256: sha(JSON.stringify(input ?? null)), output: null, duration_ms: 0 }
      const done = (out) => {
        entry.duration_ms = Math.round(performance.now() - t0)
        entry.output = { status: out.status, ...(out.reason ? { reason: out.reason } : {}), ...(out.candidate_id ? { candidate_id: out.candidate_id } : {}), bytes: JSON.stringify(out).length }
        log.push(entry)
        if (ctx.runDir) { mkdirSync(ctx.runDir, { recursive: true }); writeFileSync(join(ctx.runDir, 'tool-log.json'), JSON.stringify(log, null, 2) + '\n') }
        return out
      }
      const t = tools.get(name)
      if (!t) return done({ status: 'REFUSED', reason: 'unknown tool ' + name })
      const bad = checkInput(t.input_schema, input ?? {})
      if (bad) return done({ status: 'REFUSED', reason: 'invalid input: ' + bad })
      try { return done(t.handler(input ?? {}, ctx)) } catch (e) { return done({ status: 'ERROR', reason: e.message }) }
    },
  }
}
