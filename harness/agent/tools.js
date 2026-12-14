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
import { generateFrozenOverlay, replayFrozenBase } from '../run.js'
import { generateFrozenDirectOverlay } from '../direct-overlay.js'
import { applyPatch, newSpec, specSummary, expandRep } from '../draw/spec.js'
import { drawApply, viewPng, schemaProblems } from '../draw/index.js'
import { mkdtempSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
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


// Validation of a drawn (direct) candidate: both checkers' results are taken as they are.
export function directValidation(cur) {
  const d = readJson(join(cur.dir, 'draw-result.json'))
  const mustFail = Object.entries(d.checkers ?? {}).filter(([, n]) => n > 0).map(([k]) => 'DRAW-' + k.replace('check-direct-', '').toUpperCase())
  return { status: 'OK', method: 'direct', candidate_id: cur.id, validation_status: d.errors_total ? 'FAIL' : 'PASS', must_fail: mustFail, unresolved: [], errors_total: d.errors_total, not_checked: d.not_checked ?? [], preview_sha256: d.preview_sha256 ?? null }
}
const IDS_TXT = 'ids come only from read_circuit: instance id, pin = <instance>.<port> or top.<port>, net = nets[].id'
// Existence of every id in a patch, checked before it is applied; the reply lists the accepted ids of that scope.
function patchIdProblems(patch, mod) {
  const insts = new Map((mod.instances ?? []).map((i) => [i.id, i])), nets = new Map((mod.nets ?? []).map((n) => [n.id, n]))
  const tpl = (x) => /\{k/.test(x)
  const out = []
  const cap = (a) => (a.length > 30 ? a.slice(0, 30).join(', ') + ', ... (' + a.length + ' in total)' : a.join(', '))
  for (const [part, items] of Object.entries(patch.set ?? {})) for (const it of expandRep(items ?? [])) {
    if (part === 'blocks') { const id = it.inst ?? it.id; if (id && !tpl(id) && id !== 'top' && !insts.has(id) && it.inst) out.push('blocks: instance "' + id + '" unknown; accepted: ' + cap([...insts.keys()])) }
    if (part === 'pins' && it.id && !tpl(it.id)) {
      const i = it.id.indexOf('.'), inst = it.id.slice(0, i), port = it.id.slice(i + 1)
      const list = inst === 'top' ? mod.ports : insts.get(inst)?.ports
      if (i < 0) out.push('pins: "' + it.id + '" must be <instance>.<port> or top.<port>')
      else if (!list) out.push('pins: instance "' + inst + '" unknown; accepted: ' + cap(['top', ...insts.keys()]))
      else if (!list.some((p) => p.id === port)) out.push('pins: port "' + port + '" not on ' + inst + '; accepted: ' + cap(list.map((p) => inst + '.' + p.id)))
    }
    if (part === 'wires') {
      if (it.net && !tpl(it.net) && !nets.has(it.net)) out.push('wires: net "' + it.net + '" unknown; accepted: ' + cap([...nets.keys()]))
      else if (it.net && !tpl(it.net)) { const n = nets.get(it.net), sk = n.sinks.map((e) => (e.instance_id || 'top') + '.' + e.port_id); for (const k of it.sinks ?? []) if (!sk.includes(k)) out.push('wires: "' + k + '" is not a sink of ' + it.net + '; accepted: ' + sk.join(', ')) }
    }
  }
  return out
}
function draftModule(c, i) {
  const ir = readJson(join(c.circuitDir, 'circuit.json'))
  const id = i.module ?? ir.top_module_id
  return { ir, mod: (ir.modules ?? []).find((m) => m.id === id), id }
}

export function createRegistry({ method = 'plan' } = {}) {
  const tools = new Map()
  const log = []
  const reg = (name, description, schema, handler, state = null, methods = ['plan', 'direct']) => { if (methods.includes(method)) tools.set(name, { name, description, input_schema: { type: 'object', ...schema }, handler, state }) }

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
        ...(method === 'plan' ? { plan_block_ids: project(mod).instances.map((x) => x.id) } : { draw_ids: { instances: (mod.instances ?? []).map((x) => x.id), top_pins: (mod.ports ?? []).map((p) => 'top.' + p.id), note: 'pin id = <instance>.<port> or top.<port>; wire net = nets[].id; sinks = nets[].to entries as <instance>.<port>' } }),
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
  }, null, ['plan'])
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
  }, 'PLAN', ['plan'])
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
  }, 'PLAN', ['plan'])
  reg('plan_apply', 'Validate, route and render the last written plan (planApply).', { properties: {} }, (_, c) => {
    if (!c.pending) return { status: 'REFUSED', reason: 'no plan written yet' }
    const out = join(c.runDir, 'candidates', String(++c.executions).padStart(3, '0') + '-' + c.pending.id)
    mkdirSync(join(c.runDir, 'candidates'), { recursive: true })
    const r = planApply(c.circuitDir, c.pending.file, out)
    c.current = { id: c.pending.id, dir: out, status: r.status }
    const res = readJson(join(out, 'plan-result.json'))
    return { status: r.status, candidate_id: c.pending.id, dir: out, errors: (res.errors ?? []).slice(0, 8), routing_failure: res.routing_failure ?? null, metrics: res.metrics }
  }, 'EXECUTE', ['plan', 'direct'])
  reg('adopt_candidate', 'Adopt a previously rendered standard-harness run for validation and Operation IR overlays without rerunning placement or routing. Candidate must be inside the circuit input directory and contain the same Circuit IR.', { required: ['candidate_dir', 'id'], properties: { candidate_dir: { type: 'string' }, id: { type: 'string' } } }, (i, c) => {
    if (isAbsolute(i.candidate_dir)) throw new Error('candidate_dir must be relative to and inside the circuit input directory')
    const inputRoot = realpathSync(c.circuitDir)
    const source = realpathSync(resolve(inputRoot, i.candidate_dir))
    const rel = relative(inputRoot, source)
    if (!rel || rel === '..' || rel.startsWith('..' + sep)) throw new Error('candidate_dir must be relative to and inside the circuit input directory')
    const inputHash = sha(json(readJson(join(c.circuitDir, 'circuit.json'))))
    if (!existsSync(join(source, 'circuit.json'))) throw new Error('candidate has no circuit.json')
    if (sha(json(readJson(join(source, 'circuit.json')))) !== inputHash) throw new Error('candidate Circuit IR does not match the current circuit input')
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
  }, 'EXECUTE', ['plan'])
  reg('adopt_frozen_base', 'Adopt a saved standard-renderer base after byte-identical replay verification; full hard-gate validation remains explicitly unresolved. Use for immutable Operation IR overlays without placement or routing.', { required: ['candidate_dir', 'id'], properties: { candidate_dir: { type: 'string' }, id: { type: 'string' } } }, (i, c) => {
    if (isAbsolute(i.candidate_dir)) throw new Error('candidate_dir must be relative to and inside the circuit input directory')
    const inputRoot = realpathSync(c.circuitDir)
    const source = realpathSync(resolve(inputRoot, i.candidate_dir))
    const rel = relative(inputRoot, source)
    if (!rel || rel === '..' || rel.startsWith('..' + sep)) throw new Error('candidate_dir must be relative to and inside the circuit input directory')
    const inputHash = sha(json(readJson(join(c.circuitDir, 'circuit.json'))))
    if (!existsSync(join(source, 'circuit.json')) || sha(json(readJson(join(source, 'circuit.json')))) !== inputHash) throw new Error('frozen base Circuit IR does not match the current circuit input')
    for (const name of ['placement.json', 'layout.json', 'diagram.svg', 'preview.png'])
      if (!existsSync(join(source, name))) throw new Error('frozen base is missing ' + name)
    const replay = replayFrozenBase(source)
    const id = safeId(i.id)
    if (!/^[A-Za-z][A-Za-z0-9_.-]*$/.test(id)) throw new Error('candidate id must start with a letter and contain only letters, digits, _, - or .')
    const out = join(c.runDir, 'candidates', String(++c.executions).padStart(3, '0') + '-' + id)
    const nested = relative(source, resolve(out))
    if (!nested.startsWith('..')) throw new Error('candidate output cannot be inside its source directory')
    mkdirSync(join(c.runDir, 'candidates'), { recursive: true })
    cpSync(source, out, { recursive: true, errorOnExist: true })
    writeFileSync(join(out, 'candidate-adoption.json'), json({ schema_version: '0.1', id, source_dir: rel, circuit_sha256: inputHash, base_layout_sha256: sha(json(replay.layout)), base_diagram_sha256: sha(replay.diagram), replay_verified: true, placement_recomputed: false, hard_gate_validation: 'not_run' }))
    c.current = { id, dir: out, status: 'RENDERED', method: 'frozen' }
    c.validatedCandidateId = null
    return { status: 'RENDERED', candidate_id: id, dir: out, validation_status: 'BLOCKED', replay_verified: true, placement_recomputed: false, routing_recomputed: false, unresolved: ['full hard-gate validation was not run on the imported base', 'base drawing requires independent visual review'] }
  }, 'EXECUTE', ['plan'])
  reg('adopt_direct_svg', 'Import a Claude/direct-drawing SVG into the standard candidate flow without changing its geometry. The SVG must be inside the circuit input directory, carry data-net and data-inst/data-bbox IDs, and pass the standard direct SVG checker against the current Circuit IR. Supply its matching PNG preview.', { required: ['svg', 'png', 'id', 'module'], properties: { svg: { type: 'string' }, png: { type: 'string' }, id: { type: 'string' }, module: { type: 'string' } } }, (i, c) => {
    const inputRoot = realpathSync(c.circuitDir)
    const inputFile = (p) => {
      if (isAbsolute(p)) throw new Error('svg and png must be relative to circuit input directory')
      const full = realpathSync(resolve(inputRoot, p)), rel = relative(inputRoot, full)
      if (!rel || rel === '..' || rel.startsWith('..' + sep)) throw new Error('input path escapes circuit directory')
      return full
    }
    const svgPath = inputFile(i.svg), pngPath = inputFile(i.png)
    const id = safeId(i.id)
    if (!/^[A-Za-z][A-Za-z0-9_.-]*$/.test(id)) throw new Error('candidate id must start with a letter and contain only letters, digits, _, - or .')
    const irPath = join(c.circuitDir, 'circuit.json'), ir = readJson(irPath)
    const mod = (ir.modules ?? []).find((m) => m.id === i.module)
    if (!mod) throw new Error('unknown module ' + i.module)
    const svgText = readFileSync(svgPath, 'utf8')
    if (!/<svg\b/.test(svgText) || !/<g\b[^>]*data-net=/.test(svgText) || !/<g\b[^>]*data-inst=/.test(svgText)) throw new Error('SVG must expose data-net and data-inst groups')
    const checkPath = join(ROOT, 'scripts/check-direct-svg.mjs')
    const checked = spawnSync(process.execPath, [checkPath, svgPath, irPath, i.module], { encoding: 'utf8', timeout: 120000, maxBuffer: 16 << 20 })
    const output = checked.stdout ?? ''
    const errorCount = Number(output.match(/ERRORS:\s*(\d+)/)?.[1] ?? 1)
    const errors = output.split(/\r?\n/).filter((line) => /^\s{2}\S/.test(line)).map((msg) => ({ kind: 'svg-check', ids: [], fix: 'source', msg: msg.trim() }))
    if (checked.error || !output.includes('ERRORS:') || checked.status > 1 || errorCount) throw new Error('direct SVG checker rejected candidate: ' + (errors[0]?.msg ?? checked.stderr ?? output.slice(-500)))
    const out = join(c.runDir, 'candidates', String(++c.executions).padStart(3, '0') + '-' + id)
    mkdirSync(join(out, 'sheets'), { recursive: true })
    const svgOut = join(out, 'sheets', 'base.svg'), pngOut = join(out, 'sheets', 'base.png')
    copyFileSync(svgPath, svgOut); copyFileSync(pngPath, pngOut); copyFileSync(pngPath, join(out, 'preview.png')); copyFileSync(irPath, join(out, 'circuit.json'))
    const viewBox = svgText.match(/viewBox="\s*(-?[\d.]+)[ ,]+(-?[\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)\s*"/)
    const width = Number(viewBox?.[3] ?? svgText.match(/\bwidth="([\d.]+)/)?.[1] ?? 0), height = Number(viewBox?.[4] ?? svgText.match(/\bheight="([\d.]+)/)?.[1] ?? 0)
    if (!(width > 0 && height > 0)) throw new Error('SVG has no usable dimensions')
    const spec = { schema: 'imported-direct-svg/0.1', module: i.module, candidate_id: id, sheets: [{ id: 'base', size: [width, height] }] }
    const previewHash = sha(readFileSync(pngOut))
    writeFileSync(join(out, 'spec.json'), json(spec))
    writeFileSync(join(out, 'draw-result.json'), json({ status: 'RENDERED', method: 'direct-svg-import', candidate_id: id, errors_total: 0, errors: [], not_checked: ['geometry originated outside drawing-spec renderer'], checkers: { 'check-direct-svg': 0 }, preview_sha256: previewHash, sheets: [{ id: 'base', svg: svgOut, png: pngOut, width, height }] }))
    writeFileSync(join(out, 'manifest.json'), json({ schema_version: '0.1', method: 'direct-svg-import', module: i.module, circuit_sha256: sha(json(ir)), source_svg_sha256: sha(readFileSync(svgPath)), source_png_sha256: previewHash, geometry_modified: false, placement_recomputed: false, routing_recomputed: false }))
    c.current = { id, dir: out, status: 'RENDERED', method: 'direct' }
    c.validatedCandidateId = null
    return { status: 'RENDERED', candidate_id: id, dir: out, validation_status: 'PASS', checker: 'check-direct-svg', geometry_modified: false, placement_recomputed: false, routing_recomputed: false, not_checked: ['geometry originated outside drawing-spec renderer'] }
  }, 'EXECUTE', ['plan', 'direct'])
  reg('adopt_direct_sheets', 'Import a complete multi-sheet Claude/direct-drawing module into the standard candidate flow without changing its geometry. Every sheet must be inside the circuit input directory; sheets are checked together for complete Circuit IR Net coverage using the bundle/xbus checker. Supply each matching PNG preview.', { required: ['sheets', 'id', 'module'], properties: { sheets: { type: 'array' }, id: { type: 'string' }, module: { type: 'string' } } }, (i, c) => {
    const inputRoot = realpathSync(c.circuitDir)
    const inputFile = (p) => {
      if (typeof p !== 'string' || isAbsolute(p)) throw new Error('sheet svg/png paths must be relative to circuit input directory')
      const full = realpathSync(resolve(inputRoot, p)), rel = relative(inputRoot, full)
      if (!rel || rel === '..' || rel.startsWith('..' + sep)) throw new Error('input path escapes circuit directory')
      return full
    }
    if (!Array.isArray(i.sheets) || !i.sheets.length) throw new Error('at least one sheet is required')
    const id = safeId(i.id)
    if (!/^[A-Za-z][A-Za-z0-9_.-]*$/.test(id)) throw new Error('candidate id must start with a letter and contain only letters, digits, _, - or .')
    const irPath = join(c.circuitDir, 'circuit.json'), ir = readJson(irPath)
    const mod = (ir.modules ?? []).find((m) => m.id === i.module)
    if (!mod) throw new Error('unknown module ' + i.module)
    const ids = new Set()
    const inputs = i.sheets.map((sheet) => {
      if (!sheet || typeof sheet !== 'object' || typeof sheet.id !== 'string' || !sheet.id.trim()) throw new Error('each sheet requires a non-empty id, svg, png')
      const sheetId = safeId(sheet.id)
      if (!/^[A-Za-z][A-Za-z0-9_.-]*$/.test(sheetId) || ids.has(sheetId)) throw new Error('sheet ids must be unique and contain only letters, digits, _, - or .')
      ids.add(sheetId)
      const svgPath = inputFile(sheet.svg), pngPath = inputFile(sheet.png), svgText = readFileSync(svgPath, 'utf8')
      if (!/<svg\b/.test(svgText) || !/<g\b[^>]*data-inst=/.test(svgText)) throw new Error('each SVG must expose instance geometry: ' + sheetId)
      const viewBox = svgText.match(/viewBox="\s*(-?[\d.]+)[ ,]+(-?[\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)\s*"/)
      const width = Number(viewBox?.[3] ?? svgText.match(/\bwidth="([\d.]+)/)?.[1] ?? 0), height = Number(viewBox?.[4] ?? svgText.match(/\bheight="([\d.]+)/)?.[1] ?? 0)
      if (!(width > 0 && height > 0)) throw new Error('SVG has no usable dimensions: ' + sheetId)
      return { id: sheetId, svgPath, pngPath, svgText, width, height }
    })
    const checkPath = join(ROOT, 'scripts/check-direct-bundles.mjs')
    const checked = spawnSync(process.execPath, [checkPath, irPath, i.module, ...inputs.map((x) => x.svgPath)], { encoding: 'utf8', timeout: 120000, maxBuffer: 16 << 20 })
    const output = checked.stdout ?? ''
    const errorCount = Number(output.match(/ERRORS:\s*(\d+)/)?.[1] ?? 1)
    if (checked.error || !output.includes('ERRORS:') || checked.status !== 0 || errorCount) throw new Error('multi-sheet direct checker rejected candidate: ' + (output.split(/\r?\n/).find((line) => /ERROR|FAIL/i.test(line)) ?? checked.stderr ?? output.slice(-500)))
    const out = join(c.runDir, 'candidates', String(++c.executions).padStart(3, '0') + '-' + id)
    mkdirSync(join(out, 'sheets'), { recursive: true })
    const saved = inputs.map((sheet) => {
      const svg = join(out, 'sheets', sheet.id + '.svg'), png = join(out, 'sheets', sheet.id + '.png')
      copyFileSync(sheet.svgPath, svg); copyFileSync(sheet.pngPath, png)
      return { id: sheet.id, svg, png, width: sheet.width, height: sheet.height }
    })
    const previewWidth = Math.min(1600, Math.max(...saved.map((s) => s.width)))
    const panels = saved.map((s) => ({ ...s, scale: previewWidth / s.width, panelHeight: 34 + s.height * (previewWidth / s.width) }))
    const previewHeight = panels.reduce((sum, s) => sum + s.panelHeight + 16, 0)
    let y = 0, body = ''
    for (const sheet of panels) {
      const bytes = readFileSync(sheet.png)
      body += `<text x="16" y="${y + 22}" font-family="Arial,sans-serif" font-size="18" font-weight="bold" fill="#20334d">${sheet.id}</text>`
      body += `<image x="0" y="${y + 34}" width="${previewWidth}" height="${sheet.height * sheet.scale}" preserveAspectRatio="none" href="data:image/png;base64,${bytes.toString('base64')}"/>`
      y += sheet.panelHeight + 16
    }
    const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${previewWidth} ${previewHeight}" width="${previewWidth}" height="${previewHeight}"><rect width="100%" height="100%" fill="#eef1f5"/>${body}</svg>`
    writeFileSync(join(out, 'preview.png'), new Resvg(previewSvg, { fitTo: { mode: 'width', value: previewWidth } }).render().asPng())
    copyFileSync(irPath, join(out, 'circuit.json'))
    const spec = { schema: 'imported-direct-svg/0.2', module: i.module, candidate_id: id, sheets: saved.map((s) => ({ id: s.id, size: [s.width, s.height] })) }
    const previewHash = sha(readFileSync(join(out, 'preview.png')))
    writeFileSync(join(out, 'spec.json'), json(spec))
    writeFileSync(join(out, 'draw-result.json'), json({ status: 'RENDERED', method: 'direct-svg-import', candidate_id: id, errors_total: 0, errors: [], not_checked: ['visual quality beyond the independent image review', 'geometry originated outside drawing-spec renderer'], checkers: { 'check-direct-bundles': 0 }, preview_sha256: previewHash, sheets: saved }))
    writeFileSync(join(out, 'manifest.json'), json({ schema_version: '0.1', method: 'direct-svg-import', module: i.module, circuit_sha256: sha(json(ir)), source_sheet_sha256: Object.fromEntries(inputs.map((s) => [s.id, sha(readFileSync(s.svgPath))])), geometry_modified: false, placement_recomputed: false, routing_recomputed: false, checker: 'check-direct-bundles', checker_output: output.trim() }))
    c.current = { id, dir: out, status: 'RENDERED', method: 'direct' }
    c.validatedCandidateId = null
    return { status: 'RENDERED', candidate_id: id, dir: out, validation_status: 'PASS', checker: 'check-direct-bundles', sheets: saved.map(({ id: sheetId }) => sheetId), geometry_modified: false, placement_recomputed: false, routing_recomputed: false, not_checked: ['visual quality beyond the independent image review', 'geometry originated outside drawing-spec renderer'] }
  }, 'EXECUTE', ['plan', 'direct'])
  reg('validate', 'Machine validation summary and preview hash of the current candidate.', { properties: {} }, (_, c) => {
    if (c.current?.status !== 'RENDERED') return { status: 'REFUSED', reason: 'no rendered candidate' }
    if (c.current.method === 'direct') { c.validatedCandidateId = c.current.id; return directValidation(c.current) }
    if (c.current.method === 'frozen') {
      const base = replayFrozenBase(c.current.dir)
      c.validatedCandidateId = c.current.id
      return { status: 'OK', candidate_id: c.current.id, validation_status: 'BLOCKED', must_fail: [], unresolved: ['full hard-gate validation was not run on this imported historical base', 'base drawing requires independent visual review'], replay_verified: true, base_layout_sha256: sha(json(base.layout)), base_diagram_sha256: sha(base.diagram), preview_sha256: existsSync(join(c.current.dir, 'preview.png')) ? sha(readFileSync(join(c.current.dir, 'preview.png'))) : null }
    }
    const v = readJson(join(c.current.dir, 'validation.json'))
    c.validatedCandidateId = c.current.id
    const png = join(c.current.dir, 'preview.png')
    return { status: 'OK', candidate_id: c.current.id, validation_status: v.status, must_fail: v.rule_results.filter((r) => r.severity === 'MUST' && r.status === 'FAIL').map((r) => r.rule_id), unresolved: v.unresolved ?? [], preview_sha256: existsSync(png) ? sha(readFileSync(png)) : null }
  }, 'REVIEW')
  reg('operation_overlay', 'Compile a model/simulator trace using explicit Circuit IR ID bindings and render an event view over the saved candidate drawing. Call after validate. Reusing the operation id reuses one cached Operation IR; every overlay preserves the saved direct SVG/spec or routed layout without placement/routing.', { required: ['trace', 'bindings', 'id'], properties: { trace: { type: 'string' }, bindings: { type: 'string' }, id: { type: 'string' }, event_id: { type: 'string' } } }, (i, c) => {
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
    const ir = join(root, id + '.operation-ir.json')
    const sourceFile = join(root, id + '.operation-source.json')
    const out = join(root, id + (eventId ? '-' + eventId : ''))
    const tracePath = inputPath(i.trace), bindingsPath = inputPath(i.bindings)
    const source = { trace: i.trace, trace_sha256: sha(readFileSync(tracePath)), bindings: i.bindings, bindings_sha256: sha(readFileSync(bindingsPath)) }
    if (existsSync(ir) || existsSync(sourceFile)) {
      if (!existsSync(ir) || !existsSync(sourceFile)) throw new Error('incomplete cached Operation IR source')
      if (JSON.stringify(readJson(sourceFile)) !== JSON.stringify(source)) throw new Error('operation id already uses different trace or bindings; choose a new id')
    } else {
      // Compile against the exact current input; direct candidates carry the
      // same Circuit IR snapshot for the overlay provenance check.
      compileOperationIR(c.circuitDir, tracePath, bindingsPath, ir)
      writeFileSync(sourceFile, json(source), { flag: 'wx' })
    }
    if (c.current.method === 'direct') generateFrozenDirectOverlay(c.current.dir, out, ir, eventId)
    else generateFrozenOverlay(c.current.dir, out, ir, eventId)
    const manifest = readJson(join(out, 'manifest.json'))
    return { status: 'OK', candidate_id: c.current.id, operation_ir: ir, overlay_dir: out, selected_event_id: manifest.selected_event_id ?? null, base_geometry_hash: manifest.base_geometry_hash ?? manifest.base_layout_hash, placement_recomputed: false }
  })
  reg('read_diagnostic', 'Structured failure of the current candidate (errors, routing_failure).', { properties: {} }, (_, c) => {
    if (!c.current) return { status: 'REFUSED', reason: 'no executed candidate' }
    if (c.current.method === 'direct') { const d = readJson(join(c.current.dir, 'draw-result.json')); return { status: 'OK', candidate_id: c.current.id, result_status: d.errors_total ? 'FAIL' : 'RENDERED', errors: d.errors.slice(0, 40), by_kind: d.by_kind ?? {} } }
    const r = readJson(join(c.current.dir, 'plan-result.json'))
    return { status: 'OK', candidate_id: c.current.id, result_status: r.status, errors: r.errors ?? [], routing_failure: r.routing_failure ?? null, must_fail: r.metrics?.must_fail ?? [] }
  }, 'DIAGNOSE')

  // ---- direct drawing (drawing-spec, harness/draw): the designer decides every coordinate; tools render, check and show
  reg('draw_patch', 'Build the drawing (drawing-spec/0.1, schemas/drawing-spec.schema.json). Send BIG patches: all blocks and pin lists of the sheet in one call, all ribbons/wires in the next; there is no item limit per call (keep the JSON well-formed). Start: {candidate_id, reset:true, meta:{module?, styles?}, sheet_def:{id, size:[w,h], title?, sheetref?}, set:{...}}. Then {sheet?, set:{groups|blocks|pinlists|pins|ribbons|wires|bundles|xbuses|stubs|labels|notes|omitted:[items]}} (upsert by id; wires by net, pins by id), {merge:{part:[{id,...}]}}, {remove:{part:[ids]}}, {remove_sheet}. {from:"<earlier candidate_id>", candidate_id:"<new id>"} starts from a rendered candidate (rollback/branch). Items: block {id, inst?, rect:[x,y,w,h], symbol:module|mux|demux|arbiter|fifo|memory|compute|control|register, text:[title, sub...], text_at?}. pinlist {id, block|blocks:[..], side:L|R|T|B, ports:[name | [group] | {to:"inst"|[inst]} (ports connected to those instances, circuit order) | {rest:true}], start?, pitch?, gap?(between groups), align?:[partner block ids] (copy the partner pins coordinate so wires are straight), at?:[x,y] + full ids "top.x" for boundary pins (names are written outside the line end)}: evenly spaced over the side unless pitch/start are given; ports of a block that are not listed are reported. pin {id:"inst.port"|"top.port", block?, side, offset | at:[x,y], label?, label_at?} for single pins. ribbon {id, a, b, nets?, via?:[[x,y]..], color?, label?, label_at?, pairs?:[{a,b,via?}]}: ALL nets between block a and block b as one ribbon along the centre-line waypoints via (null keeps the previous coordinate; corners are added orthogonally; lanes copy the pin spacing at the a end, so list both sides in the same order, e.g. with {to:"other"}); members, widths, directions, labels come from circuit.json; reverse members are dashed; pairs draws several block pairs in one statement. wire {net, via?:[[x,y]..] | none, routes?:{sinkPin:[[x,y]..]}, sinks?:[subset], route?:auto|straight, label_at?, color?, dash?}: WITHOUT via the tool draws an orthogonal elbow with its own lane per channel (reported as auto) and says so when no clean simple path exists; with via you decide. bundle {id,index,end_a,end_b,members,...} = ribbon of straight per-index wires; xbus {id,end_a,end_b,index?,lines:[{role,trunk,members,taps}]}; group {id,rect,label}; label {id,at,text}; note {id,at,lines}; omitted {id,items,reason}. Any item may have rep:{n,dx,dy,doff?} ({k} in strings). Endpoints, widths and directions are taken from circuit.json: never write them. ' + IDS_TXT + '.',
    { properties: { candidate_id: { type: 'string' }, reset: { type: 'boolean' }, from: { type: 'string' }, meta: { type: 'object' }, sheet: { type: 'string' }, sheet_def: { type: 'object' }, set: { type: 'object' }, merge: { type: 'object' }, remove: { type: 'object' }, remove_sheet: { type: 'string' }, module: { type: 'string' } } }, (i, c) => {
    const { ir, mod, id: modId } = draftModule(c, i)
    if (!mod) return { status: 'REFUSED', reason: 'unknown module "' + modId + '"; accepted: ' + (ir.modules ?? []).map((m) => m.id).join(', ') }
    let draft = c.draw?.draft
    if (i.from) {
      const src = c.drawCands?.[i.from]
      if (!src) return { status: 'REFUSED', reason: 'unknown candidate "' + i.from + '"; rendered candidates: ' + Object.keys(c.drawCands ?? {}).join(', ') }
      if (!i.candidate_id) return { status: 'REFUSED', reason: 'candidate_id (the new id) is required with "from"' }
      draft = { ...readJson(src.spec), candidate_id: i.candidate_id }
    } else if (i.reset || !draft) {
      if (!i.candidate_id) return { status: 'REFUSED', reason: 'candidate_id is required to start a drawing (reset:true)' }
      draft = newSpec(modId, i.candidate_id)
    } else if (i.candidate_id && i.candidate_id !== draft.candidate_id) return { status: 'REFUSED', reason: 'a draft "' + draft.candidate_id + '" exists; use reset:true or from:"<candidate>" to start candidate "' + i.candidate_id + '"' }
    const bad = patchIdProblems(i, mod)
    if (bad.length) return { status: 'REFUSED', reason: 'unknown ids (nothing applied): ' + bad.slice(0, 4).join(' | ') }
    let r
    try { r = applyPatch(draft, i) } catch (e) { return { status: 'REFUSED', reason: e.message } }
    const probs = schemaProblems(r.spec)
    if (probs.length) return { status: 'REFUSED', reason: 'patch not applied, spec invalid: ' + probs.slice(0, 3).join('; ') }
    c.draw = { draft: r.spec }
    c.draw.id = r.spec.candidate_id
    return { status: 'OK', candidate_id: r.spec.candidate_id, applied: r.log, draft: specSummary(r.spec) }
  }, 'PLAN', ['direct'])
  reg('draw_apply', 'Render the draft (SVG + PNG per sheet, one stacked preview.png), run check-direct-svg and check-direct-bundles on it and return the errors (id, position, kind of fix). Bad geometry is drawn and reported, never repaired; the checkers cannot be waived. errors_total 0 is required before validate.',
    { properties: {} }, (_, c) => {
    if (!c.draw?.draft) return { status: 'REFUSED', reason: 'no drawing yet: start with draw_patch {candidate_id, reset:true, sheet_def}' }
    const id = c.draw.id
    c.drawSeq = (c.drawSeq ?? 0) + 1
    const out = join(c.runDir, 'candidates', String(++c.executions).padStart(3, '0') + '-' + safeId(id))
    mkdirSync(out, { recursive: true })
    const r = drawApply(c.circuitDir, c.draw.draft, out)
    c.current = { id, dir: out, status: r.status, method: 'direct' }
    if (r.status === 'RENDERED') { (c.drawCands ??= {})[id] = { dir: out, spec: join(out, 'spec.json') } }
    const groups = (r.groups ?? []).slice(0, 6)
    const sp = c.draw.draft
    const has = (p) => sp.sheets.some((s) => (s[p] ?? []).length)
    let concept = ''
    try { concept = readFileSync(join(c.runDir, 'concept-' + (c.concepts ?? 1) + '.md'), 'utf8') } catch { /* no concept written */ }
    const conceptCheck = /ribbon|bundle|\bbus\b|interface/i.test(concept) && !has('ribbons') && !has('bundles') && !has('xbuses') ? 'your concept speaks of ribbons/bundles/interfaces but the drawing has none (ribbons, bundles, xbuses are empty): draw them, or change the concept' : undefined
    // same top cause twice without improvement: go up a level
    const top = groups[0], hist = (c.causeHist ??= [])
    const repeat = top && hist.length && hist.at(-1).cause === top.cause && top.count >= hist.at(-1).count ? 'the worst cause "' + top.cause + '" did not improve (' + top.count + ' now, ' + hist.at(-1).count + ' before): stop patching wires; change pins/blocks, or go back to the concept (draw_patch {from, candidate_id} / reset)' : undefined
    if (top) hist.push({ cause: top.cause, count: top.count }); else hist.length = 0
    // the picture comes with the next reply (no extra call): the designer must look at it
    if (r.status === 'RENDERED') {
      const buf = viewPng(out, {}), vdir = mkdtempSync(join(tmpdir(), 'view-'))
      writeFileSync(join(vdir, 'view.png'), buf)
      c.pendingView = { dir: vdir, candidate_id: id, sha256: sha(buf), sheet: null, region: null }
    }
    return { status: r.status, candidate_id: id, dir: out, errors_total: r.errors_total, groups: groups.map((g) => ({ cause: g.cause, count: g.count, level: g.level, fix: g.fix, examples: g.examples, ...(g.systemic ? { systemic: g.systemic } : {}) })), more_causes: Math.max(0, (r.groups ?? []).length - groups.length), by_kind: r.by_kind ?? {}, errors: r.errors.slice(0, 3).map((e) => ({ kind: e.kind, ids: e.ids, at: e.at, msg: e.msg.slice(0, 200), fix: e.fix, ...(e.accepted ? { accepted: e.accepted.slice(0, 30) } : {}) })), checkers: r.checkers, ...(r.warnings?.length ? { warnings: r.warnings.slice(0, 6) } : {}), ...(r.reports?.length ? { reports: r.reports.slice(0, 6) } : {}), ...(conceptCheck ? { concept_check: conceptCheck } : {}), ...(repeat ? { repeat } : {}), note: 'the picture of this drawing is attached to your next reply as ./view.png: Read it FIRST and judge it (crossings, crowded labels, flow, wasted space), then answer with your tool call; read_diagnostic lists up to 40 errors', validation: r.status === 'RENDERED' && r.errors_total ? directValidation({ id, dir: out }) : undefined }
  }, 'EXECUTE', ['direct'])
  reg('draw_view', 'Look at the last rendered drawing: the PNG is attached to your NEXT reply (you may read only that image). Judge it yourself: crossings, crowded or overlapping labels, unclear flow, wasted space. Optional {sheet} for one sheet, {region:[x,y,w,h]} to zoom in.',
    { properties: { sheet: { type: 'string' }, region: { type: 'array' } } }, (i, c) => {
    if (c.current?.method !== 'direct' || c.current.status !== 'RENDERED') return { status: 'REFUSED', reason: 'nothing rendered yet: call draw_apply first' }
    let buf
    try { buf = viewPng(c.current.dir, { sheet: i.sheet, region: i.region }) } catch (e) { return { status: 'REFUSED', reason: e.message } }
    const dir = mkdtempSync(join(tmpdir(), 'view-'))
    writeFileSync(join(dir, 'view.png'), buf)
    c.pendingView = { dir, candidate_id: c.current.id, sha256: sha(buf), sheet: i.sheet ?? null, region: i.region ?? null }
    return { status: 'OK', candidate_id: c.current.id, note: 'the picture is attached to your next reply as ./view.png (Read it, then answer with your tool call)' }
  }, null, ['direct'])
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
