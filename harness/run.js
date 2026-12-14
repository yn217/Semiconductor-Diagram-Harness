import { automatic, makeView, hierarchy, markOperationNets, timing } from './hierarchy.js'
import { operationPathColors } from './operation-presentation.js'
import { viewer } from './viewer.js'
import { expandedFiles } from './expanded.js'
import { pipelineReport } from './pipeline.js'
import { pathView } from './pipeline-view.js'
import { comparisonReport } from './comparison.js'
import { engineeringReport } from './engineering-report.js'
import {
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  existsSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  inspect,
  project,
  hash,
  json,
  check,
  visible,
  performance,
  validate,
} from './model.js'
import { evaluate } from './quality.js'
import { font, segments } from './layout.js'
import { routeControlOverlay } from './layout.js'
import { svg, png, overlay, render, ink, accent } from './render.js'
import { recognize } from './structure.js'
import { judge, overall, summary, measureAll } from './rules.js'
import { planView, parseView } from './view.js'

const read = (dir, name) => JSON.parse(readFileSync(join(dir, name)))
const version = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url)),
).version

// Keep every specification entry visible even before its validator exists.
export function registry() {
  const dir = new URL('../docs/', import.meta.url),
    rules = []
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.md')) continue
    for (const [n, line] of readFileSync(new URL(file, dir), 'utf8')
      .split(/\r?\n/)
      .entries()) {
      const m = line.match(
        /^(?:- )?([A-Z]+-\d{3}|G0[1-8])(?: (MUST|SHOULD))?:? (.+)$/,
      )
      if (m)
        rules.push({
          rule_id: m[1],
          severity: m[2] || 'MUST',
          expected: m[3],
          source: file,
          line: n + 1,
        })
    }
  }
  check(
    rules.some((r) => r.rule_id === 'G08'),
    'missing hard gates',
  )
  return rules
}
// Placement mode: 'file' uses INPUT/placement.json when present, 'auto'
// ignores it and runs the structure-aware optimiser. A run directory keeps
// its mode in manifest.json so that validate/overlay rebuild identically.
const modeOf = (dir) =>
  existsSync(join(dir, 'manifest.json'))
    ? (read(dir, 'manifest.json').placement ?? 'file')
    : 'file'
// View mode (docs/32), kept in manifest.json like the placement mode.
const viewOf = (dir) =>
  existsSync(join(dir, 'manifest.json')) ? (read(dir, 'manifest.json').view ?? null) : null
function operationNets(circuit, operations) {
  const out = new Map()
  if (!operations || typeof operations !== 'object' || Array.isArray(operations)) return out
  for (const [name, rows] of Object.entries(operations)) {
    const parts = name.split('/')
    parts.pop()
    const id = parts.length ? parts[0] : circuit.top_module_id
    if (!out.has(id)) out.set(id, new Set())
    for (const row of Array.isArray(rows) ? rows : [])
      for (const ref of String(row[0] ?? '').split(/\s+/).filter(Boolean)) out.get(id).add(ref.split('@')[0])
  }
  return out
}
export function build(dir, operationFile, placement = modeOf(dir), viewText = viewOf(dir), enginePlan = null) {
  const spec = parseView(viewText)
  const circuit = read(dir, 'circuit.json')
  let plan = enginePlan
    ? enginePlan
    : placement !== 'auto' && existsSync(join(dir, 'placement.json'))
        ? read(dir, 'placement.json')
        : automatic(circuit.revision)
  const circuitHash = hash(json(circuit))
  let source = inspect(circuit, plan)
  let top = planView(circuit, source, spec)
  // A View IR that differs from the Circuit IR (bundle ports, split port
  // groups) cannot use a hand placement written for Circuit IR ports: place
  // it automatically and record that in manifest.json.
  if (top.view_ir && placement !== 'auto') {
    placement = 'auto'
    plan = automatic(circuit.revision)
    source = inspect(circuit, plan)
    top = planView(circuit, source, spec)
  }
  // OP-003 / OVL-002: the nets each module's operations reference need room
  // for an offset arrow; placement counts the ones without (docs/33).
  const opNets = operationNets(circuit, operationFile ? JSON.parse(readFileSync(operationFile)) : existsSync(join(dir, 'operations.json')) ? read(dir, 'operations.json') : {})
  markOperationNets(top, opNets.get(circuit.top_module_id))
  const current = makeView(top, plan)
  current.top = top
  current.source = source
  const { l, view, attempts } = current
  const files = {
    'circuit.json': json(circuit),
    'placement.json': json(plan),
    'layout.json': json(l),
    'assumptions.json': json(circuit.assumptions),
    'diagram.svg': svg(view),
  }
  files['preview.png'] = png(files['diagram.svg'])
  const drawings = new Map()
  for (const k of Object.keys(timing)) delete timing[k]
  timing[circuit.top_module_id] = current.ms
  const tree = hierarchy(circuit, plan, current, files, drawings, opNets)
  files['timing.json'] = json({ note: 'generation time per module view in ms (not hashed, varies by machine)', ms: { ...timing } })
  if (top.view_ir)
    // VIEW-001: planning, placement and rendering left the Circuit IR intact.
    top.view_ir.circuit_hash_unchanged = hash(json(circuit)) === circuitHash
  const hierarchyWarnings = expandedFiles(circuit, files)
  const quality = comparisonReport(drawings, files)
  const input = existsSync(join(dir, 'analysis.json'))
    ? read(dir, 'analysis.json')
    : undefined
  if (input !== undefined) {
    check(drawings.has(input?.module_id), 'analysis module not rendered')
    files['analysis.json'] = json(input)
  }
  const engineering = engineeringReport(circuit, input, tree, files)
  const pipelineWarnings = pipelineReport(
    circuit,
    files,
    (r) => pathView(drawings.get(r.module_id), r),
    drawings,
  )
  const operations = operationFile
    ? JSON.parse(readFileSync(operationFile))
    : existsSync(join(dir, 'operations.json'))
      ? read(dir, 'operations.json')
      : {}
  if (operationFile) {
    for (const name of [
      'diagram.svg',
      'layout.json',
      'circuit.json',
      'hierarchy.json',
      'quality.json',
      'performance.json',
      ...Object.keys(files).filter((k) => k.startsWith('modules/')),
    ])
      check(
        hash(files[name]) === hash(readFileSync(join(dir, name))),
        'base changed: ' + name,
      )
  }
  check(
    operations && typeof operations === 'object' && !Array.isArray(operations),
    'invalid operations',
  )
  files['operations.json'] = json(operations)
  const names = new Set(),
    comparisons = [],
    layers = [],
    overlayRecords = []
  for (const [name, rows] of Object.entries(operations)) {
    const parts = name.split('/')
    const id = parts.pop(),
      scope = parts.length ? parts[0] : tree.root
    check(
      parts.length <= 1 &&
        (!parts.length || scope !== tree.root) &&
        drawings.has(scope),
      'unknown overlay scope ' + name,
    )
    const { l, view, top } = drawings.get(scope)
    const digest = hash(json(l))
    check(
      /^[A-Za-z][A-Za-z0-9_-]*$/.test(id) &&
        !names.has(name.toLowerCase()) &&
        Array.isArray(rows),
      'operation id or steps',
    )
    names.add(name.toLowerCase())
    const op = {
      schema_version: '0.1',
      id,
      operation: id,
      base_layout_hash: digest,
      steps: rows.map((row, i) => {
        check(
          Array.isArray(row) && row.length === 2 && typeof row[0] === 'string',
          'invalid step',
        )
        return {
          id: 's' + (i + 1),
          // VIEW-005: a member of a collapsed bundle is shown on its bundle.
          net_refs: [...new Set(row[0].split(' ').map((ref) => bundleOf(top, ref)))],

          text: row[1],
          predecessors: i ? ['s' + i] : [],
        }
      }),
    }
    const prefix =
      scope === tree.root
        ? 'overlays/op-' + id
        : 'overlays/m-' + Buffer.from(scope).toString('hex') + '-op-' + id
    // The overlay schema has no member field: keep the Circuit IR refs in a
    // sidecar so the base view.json does not depend on operations (OP-001).
    if (top.view_ir)
      files[prefix + '.members.json'] = json({
        operation: id,
        mode: top.view_ir.mode,
        steps: op.steps.map((s, i) => ({ id: s.id, drawn: s.net_refs, circuit_nets: rows[i][0].split(' ') })),
      })
    files[prefix + '.json'] = json(op)
    files[prefix + '.svg'] = overlay(view, l, op, digest, top)
    check(files[prefix + '.svg'].includes(view.base), 'base mismatch ' + id)
    comparisons.push({
      scope,
      id,
      layout: digest,
      base_sha256: hash(view.base),
    })
    layers.push({ scope, id, svg: prefix + '.svg' })
    overlayRecords.push({ scope, id, svg: files[prefix + '.svg'], op, ink, accent })
  }
  if (top.view_ir) files['view.json'] = json(top.view_ir)
  files['structure.json'] = json(
    [...drawings].map(([, { top }]) => recognize(top)),
  )
  files['index.html'] = viewer(files, layers, tree)
  const hashes = Object.fromEntries(
    Object.entries(files).filter(([name]) => name !== 'timing.json').map(([name, body]) => [name, hash(body)]),
  )
  const artifact_hash = hash(json(hashes))
  const evidence = {
    G01: {
      model: top.id,
      schemas: ['circuit', 'placement', 'layout'],
      overlays: [...names],
    },
    G02: tree.definitions.map(
      ({ id, resources, visible_nets, hidden_nets, black_box }) => ({
        id,
        resources,
        visible_nets,
        hidden_nets,
        black_box,
      }),
    ),
    G03: [...drawings].map(([id, { top }]) => ({
      id,
      connected: top.nets.length,
      fanout: Math.max(0, ...top.nets.map((n) => n.sinks.length)),
    })),
    'RT-008': [...drawings].flatMap(([id, { top, l }]) =>
      l.routes.map((r) => ({
        module_id: id,
        net: r.net_id,
        sink: r.sink ?? top.nets.find((n) => n.id === r.net_id).sinks[0],
        junction: r.junction ?? null,
      })),
    ),
    'RT-003': [...drawings].flatMap(([id, { l }]) =>
      l.routes.map((r) => [id, r.net_id, r.stroke]),
    ),
  }
  if (quality.some((q) => q.changed))
    evidence['CMP-007'] = quality.map((q) => ({
      id: q.id,
      topology: q.topology,
      before: q.initial_hash,
      after: q.layout_hash,
    }))
  const links = tree.definitions.flatMap((d) =>
    d.children.map((child) => ({ parent: d.id, ...child })),
  )
  if (links.length) evidence['GRP-005'] = { links, artifact: 'hierarchy.json' }
  if (names.size) {
    evidence.G06 = evidence['OP-006'] = {
      compared: comparisons,
    }
  }
  const rule_results = judge(registry(), {
    artifact_hash,
    version,
    circuit,
    evidence,
    views: measureAll(drawings, {
      ...Object.fromEntries(
        Object.entries(plan.modules ?? {}).map(([k, v]) => [
          k,
          v.bend_reasons ?? {},
        ]),
      ),
      [top.id]: plan.bend_reasons ?? {},
    }),
    overlays: overlayRecords,
    hierarchy: circuit.modules.length > 1,
    operations: names.size > 0,
    gates: circuit.modules.some((m) => m.instances.some((n) => n.gate)),
    expansion: !!circuit.expansion,
    analysis: input !== undefined,
    macros: input !== undefined && json(input).includes('"macros"'),
  })
  const status = overall(rule_results)
  const unresolved = rule_results
    .filter(
      (r) =>
        r.severity === 'MUST' && ['FAIL', 'NOT_CHECKED'].includes(r.status),
    )
    .map((r) => r.rule_id)
  const failed = rule_results.filter((r) => r.status === 'FAIL')
  const metrics = {
    design_warnings: [
      ...engineering.warnings,
      ...pipelineWarnings,
      ...hierarchyWarnings,
    ],
    geometry: quality.map((q) => ({ id: q.id, ...q.after })),
    nodes: circuit.modules.find((m) => m.id === top.id).instances.length,
    definitions: tree.definitions.length,
    visible: new Set(l.routes.map((r) => r.net_id)).size,
    junctions: l.routes.filter((r) => r.junction).length,
    bends: l.routes.reduce((s, r) => s + r.points.length - 2, 0),
    wire_px: l.routes
      .flatMap((r) => segments(r.points))
      .reduce(
        (s, [[x, y], [u, v]]) => s + Math.abs(x - u) + Math.abs(y - v),
        0,
      ),
    frame: view.frame,
    performance: Object.fromEntries(
      top.nets.filter(visible).map((n) => [n.id, performance(n)]),
    ),
  }
  files['validation.json'] = json({
    schema_version: '0.1',
    run_id: artifact_hash.slice(0, 12),
    artifact_hash,
    status,
    score: null,
    summary: summary(rule_results),
    unresolved,
    metrics,
    rule_results,
  })
  files['manifest.json'] = json({
    version,
    placement,
    ...(viewText ? { view: viewText } : {}),
    node: process.version,
    font,
    seed: null,
    attempts,
    hashes,
    artifact_hash,
    report_hash: hash(files['validation.json']),
  })
  files['review.md'] =
    '# ' +
    top.id +
    ' / ' +
    status +
    '\n\n未承認。原仕様との照合、文字・矢印・境界の目視確認が必要。\n\n' +
    '検査結果: ' +
    Object.entries(summary(rule_results))
      .map(([k, v]) => k + ' ' + v)
      .join(' / ') +
    '\n\n' +
    (failed.length
      ? '## 不合格の規則\n\n' +
        failed
          .map(
            (r) =>
              '- ' +
              r.rule_id +
              ' (' +
              r.severity +
              ') ' +
              r.affected_ids.slice(0, 6).join('; ') +
              (r.affected_ids.length > 6
                ? ' ほか' + (r.affected_ids.length - 6) + '件'
                : ''),
          )
          .join('\n') +
        '\n\n'
      : '') +
    (files['pipeline.md']
      ? '[FF段数検査](pipeline.md) の警告 ' +
        pipelineWarnings.length +
        ' 件。\n\n'
      : '') +
    '[配置の比較](quality.html) と [計測値](quality.json) を参照。\n\n' +
    '[帯域と物理配置](performance.html) の設計警告 ' +
    engineering.warnings.length +
    ' 件。\n\n' +
    quality
      .map(
        (q) =>
          '- ' +
          q.id +
          '　' +
          q.reason +
          ' 部分点 ' +
          q.after.subtotal +
          '/' +
          q.after.maximum,
      )
      .join('\n') +
    controlOnly(rule_results) +
    '\n\n## 目視レビューが必要な必須項目\n\n' +
    mustBy(rule_results, 'manual') +
    '\n\n## 検査器が未実装の必須項目\n\n' +
    mustBy(rule_results, 'unimplemented') +
    '\n'
  return files
}
const mustBy = (results, method) =>
  results
    .filter((r) => r.severity === 'MUST' && r.method === method)
    .map((r) => r.rule_id)
    .join(', ')
function controlOnly(results) {
  const c = results.find((r) => r.rule_id === 'ARCH-003')?.measured
    ?.control_only_resources
  return c?.length
    ? '\n\n## 確認事項\n\n制御線のみを持つ資源（配線なしで表示）: ' +
        c.join(', ') +
        '。ARCH-003 では残してよいが、図で役割が伝わるか目視で確認する。'
    : ''
}
// Write a generated run. Hard gate (docs/30): a drawing whose rendering
// misstates the circuit is not a deliverable; only the evidence is kept
// under rejected/ and the call fails. Exported for the rejection test: the
// layout engine itself refuses most such drawings before this point.
export function writeRun(out, files) {
  const verdicts = JSON.parse(files['validation.json']).rule_results ?? []
  const hard = verdicts.filter((r) => /^(HG|IFB)-/.test(r.rule_id) && r.status === 'FAIL')
  if (hard.length) {
    mkdirSync(join(out, 'rejected'), { recursive: true })
    for (const name of ['validation.json', 'review.md', 'layout.json', 'diagram.svg'])
      if (files[name]) writeFileSync(join(out, 'rejected', name), files[name], { flag: 'wx' })
    throw new Error('hard gate: ' + hard.map((r) => r.rule_id + ' ' + r.affected_ids.slice(0, 3).join('; ')).join(' | '))
  }
  mkdirSync(out, { recursive: true })
  mkdirSync(join(out, 'overlays'))
  mkdirSync(join(out, 'modules'))
  mkdirSync(join(out, 'quality'))
  mkdirSync(join(out, 'physical'))
  for (const [name, body] of Object.entries(files))
    writeFileSync(join(out, name), body, { flag: 'wx' })
}
const bundleOf = (top, ref) => {
  const net = ref.split('@')[0]
  const b = top.view_ir?.bundles.find((b) => !b.expanded && b.members.some((m) => m.net_id === net))
  return b ? b.id : ref
}
export function generate(dir, out, operationFile, placement, viewText) {
  check(!existsSync(out), 'output exists: ' + out)
  let files
  try {
    if (operationFile) verify(dir)
    files = build(dir, operationFile, placement ?? modeOf(dir), viewText ?? viewOf(dir))
  } catch (error) {
    mkdirSync(out, { recursive: true })
    writeFileSync(
      join(out, 'validation.json'),
      json({
        schema_version: '0.1',
        status: 'FAIL',
        score: null,
        unresolved: [error.message],
        rule_results: registry().map((r) => ({ ...r, status: 'NOT_CHECKED' })),
      }),
      { flag: 'wx' },
    )
    throw error
  }
  writeRun(out, files)
  return JSON.parse(files['validation.json']).status
}

// Render an Operation IR over an immutable saved base run. This path reads the
// committed placement/layout and never invokes the automatic placer or router.
export function generateFrozenOverlay(baseDir, outDir, operationFile, eventId = null) {
  check(!existsSync(outDir), 'output exists: ' + outDir)
  const opIr = JSON.parse(readFileSync(operationFile, 'utf8'))
  validate('operation_ir', opIr)
  const frozen = replayFrozenBase(baseDir, opIr.module_id)
  const { circuit, placement, moduleId, moduleScoped, layout, diagram, top, drawn, layoutHash, diagramHash } = frozen
  check(opIr.circuit_revision === circuit.revision && opIr.circuit_hash === hash(json(circuit)), 'Operation IR circuit provenance mismatch')
  if (opIr.base_layout_hash) check(opIr.base_layout_hash === layoutHash, 'Operation IR layout provenance mismatch')
  if (opIr.base_diagram_hash) check(opIr.base_diagram_hash === diagramHash, 'Operation IR base diagram provenance mismatch')
  const selectedEventIndex = eventId === null ? -1 : opIr.events.findIndex((e) => e.id === eventId)
  check(eventId === null || selectedEventIndex >= 0, 'unknown Operation IR event ' + eventId)
  const selectedEvents = eventId === null ? opIr.events : [opIr.events[selectedEventIndex]]
  const pathColors = operationPathColors(opIr.events.flatMap((event) => (event.path_groups ?? []).map((group) => group.id)))
  const requestedControl = [...new Set(selectedEvents.flatMap((e) => e.control_net_refs))]
  // Automatic placement intentionally persists no input coordinates. Recover
  // the final centers from the frozen layout so a control-net overlay can be
  // routed around the saved geometry without invoking placement again.
  const frozenCenters = Object.fromEntries(
    Object.entries(layout.node_rects).map(([id, r]) => [id, [r.x + r.w / 2, r.y + r.h / 2]]),
  )
  const modulePlacement = moduleScoped
    ? { centers: frozenCenters, pins: placement.modules?.[moduleId]?.pins ?? {} }
    : { ...placement, centers: { ...frozenCenters, ...placement.centers } }
  const controlRoutes = routeControlOverlay(top, layout, modulePlacement, requestedControl)
  const overlayLayout = { ...layout, control_routes: controlRoutes }
  const overlayOp = {
    schema_version: '0.1', id: opIr.id, operation: opIr.id,
    base_layout_hash: layoutHash,
    steps: selectedEvents.map((e, i) => ({
      id: e.id,
      net_refs: [...new Set([...e.net_refs, ...e.control_net_refs])],
      predecessors: eventId === null ? e.predecessors : [],
      text: e.label || e.kind,
      ...(e.time !== undefined ? { time: e.time } : {}),
      sequence: eventId === null ? i + 1 : selectedEventIndex + 1,
      instance_refs: e.instance_refs,
      port_refs: e.port_refs,
      ...(e.net_states?.length ? { net_states: e.net_states } : {}),
      control_net_refs: e.control_net_refs,
      ...(e.path_groups?.length ? { path_groups: e.path_groups } : {}),
      states: e.states,
      resource_states: e.resource_states,
    })),
  }
  const overlaySvg = overlay(drawn, overlayLayout, overlayOp, layoutHash, top, pathColors)
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'operation-ir.json'), json(opIr), { flag: 'wx' })
  writeFileSync(join(outDir, 'overlay.svg'), overlaySvg, { flag: 'wx' })
  writeFileSync(join(outDir, 'overlay.png'), png(overlaySvg), { flag: 'wx' })
  writeFileSync(join(outDir, 'manifest.json'), json({
    schema_version: '0.1', mode: 'frozen-overlay', circuit_hash: opIr.circuit_hash,
    base_layout_hash: layoutHash, base_diagram_hash: diagramHash,
    operation_ir_hash: hash(json(opIr)), overlay_hash: hash(overlaySvg), module_id: moduleId,
    ...(eventId !== null ? { selected_event_id: eventId } : {}),
    ...(opIr.provenance ? { provenance: opIr.provenance } : {}),
    geometry_modified: false, placement_recomputed: false, routing_recomputed: false,
    temporary_control_routes: controlRoutes.map((r) => r.net_id),
    view: viewOf(baseDir) ?? null,
  }), { flag: 'wx' })
  return 'PASS'
}

// Validate that a saved standard-renderer base can be replayed byte-for-byte
// without running placement or routing. Agent Core uses this when adopting a
// frozen base whose full hard-gate validation is not available.
export function replayFrozenBase(baseDir, requestedModuleId = null) {
  const circuit = read(baseDir, 'circuit.json')
  const rootLayout = read(baseDir, 'layout.json')
  const placement = read(baseDir, 'placement.json')
  const moduleId = requestedModuleId ?? circuit.top_module_id
  const moduleScoped = moduleId !== circuit.top_module_id
  const module = circuit.modules.find((m) => m.id === moduleId)
  check(module, 'Operation IR module missing from Circuit IR: ' + moduleId)
  const modulePrefix = 'modules/m-' + Buffer.from(moduleId).toString('hex')
  const layout = moduleScoped ? read(baseDir, modulePrefix + '.layout.json') : rootLayout
  const diagram = readFileSync(join(baseDir, moduleScoped ? modulePrefix + '.svg' : 'diagram.svg'), 'utf8')
  const layoutHash = hash(json(layout))
  const diagramHash = hash(diagram)
  const spec = moduleScoped ? { mode: 'detail', expand: [] } : parseView(viewOf(baseDir))
  const source = moduleScoped ? project(module) : inspect(circuit, placement)
  const top = planView(circuit, source, spec)
  const drawn = render(top, layout)
  const reconstructed = svg(drawn)
  check(reconstructed === diagram, 'saved base cannot be replayed exactly; regenerate base with this renderer')
  return { circuit, placement, moduleId, moduleScoped, layout, diagram, top, drawn, layoutHash, diagramHash }
}
export function verify(dir) {
  const files = build(dir)
  for (const [name, body] of Object.entries(files)) {
    if (name === 'review.md' || name === 'timing.json') continue
    check(
      hash(readFileSync(join(dir, name))) === hash(body),
      'stale artifact ' + name,
    )
  }
  const status = JSON.parse(files['validation.json']).status
  for (const name of readdirSync(join(dir, 'modules')))
    check(Object.hasOwn(files, 'modules/' + name), 'unexpected module ' + name)
  for (const name of readdirSync(join(dir, 'physical')))
    check(
      Object.hasOwn(files, 'physical/' + name),
      'unexpected physical artifact ' + name,
    )
  for (const name of readdirSync(join(dir, 'quality')))
    check(
      Object.hasOwn(files, 'quality/' + name),
      'unexpected quality artifact ' + name,
    )
  const overlayFiles = readdirSync(join(dir, 'overlays'))
  check(
    overlayFiles.every((name) => Object.hasOwn(files, 'overlays/' + name)),
    'unexpected overlay',
  )
  return status
}

// External layout check (instruction §4.3): judge a layout.json that did not
// come from the layout engine, so defects the engine would reject can still
// be detected. Single-level (top module) only.
export function judgeLayout(dir, layoutFile, out) {
  check(!existsSync(out), 'output exists: ' + out)
  const circuit = read(dir, 'circuit.json')
  const plan = existsSync(join(dir, 'placement.json'))
    ? read(dir, 'placement.json')
    : automatic(circuit.revision)
  const top = inspect(circuit, plan)
  const l = JSON.parse(readFileSync(layoutFile))
  validate('layout', l)
  let report = null,
    topologyError = null
  try {
    report = evaluate(top, l)
  } catch (error) {
    topologyError = error.message
  }
  const body = json(l)
  const artifact_hash = hash(body)
  const rule_results = judge(registry(), {
    artifact_hash,
    version,
    circuit,
    evidence: { 'RT-008': l.routes },
    topologyError,
    views: measureAll(
      new Map([[top.id, { top, l, comparison: { report } }]]),
      { [top.id]: plan.bend_reasons ?? {} },
    ),
    overlays: [],
    hierarchy: circuit.modules.length > 1,
    operations: false,
    gates: circuit.modules.some((m) => m.instances.some((n) => n.gate)),
    expansion: !!circuit.expansion,
    analysis: existsSync(join(dir, 'analysis.json')),
    macros: false,
  })
  const status = overall(rule_results)
  const failed = rule_results.filter((r) => r.status === 'FAIL')
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'layout.json'), body, { flag: 'wx' })
  writeFileSync(
    join(out, 'validation.json'),
    json({
      schema_version: '0.1',
      mode: 'external-layout',
      artifact_hash,
      status,
      topology_error: topologyError,
      summary: summary(rule_results),
      unresolved: rule_results
        .filter(
          (r) =>
            r.severity === 'MUST' && ['FAIL', 'NOT_CHECKED'].includes(r.status),
        )
        .map((r) => r.rule_id),
      rule_results,
    }),
    { flag: 'wx' },
  )
  writeFileSync(
    join(out, 'review.md'),
    '# ' +
      top.id +
      ' (external layout) / ' +
      status +
      '\n\n' +
      failed
        .map(
          (r) =>
            '- ' +
            r.rule_id +
            ' (' +
            r.severity +
            ') ' +
            r.affected_ids.slice(0, 6).join('; '),
        )
        .join('\n') +
      '\n',
    { flag: 'wx' },
  )
  return status
}

