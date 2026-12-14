// Direct drawing pipeline: spec -> SVG/PNG per sheet + stacked preview.png -> check-direct-svg + check-direct-bundles.
// Checker results are reported as they are; nothing here can waive, filter or repair them.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'
import Ajv from 'ajv'
import { expandSpec, specSummary } from './spec.js'
import { irIndex, renderSheet, sheetSvg, innerSvg } from './render.js'
import { FONT } from './symbols.js'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SCHEMA = JSON.parse(readFileSync(join(ROOT, 'schemas/drawing-spec.schema.json'), 'utf8'))
const validateSchema = new Ajv({ allErrors: false, strict: false }).compile(SCHEMA)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const png = (svg, opt = {}) => new Resvg(svg, { fitTo: opt.fitTo ?? { mode: 'zoom', value: 1 }, font: { defaultFontFamily: 'Meiryo' } }).render().asPng()

export function schemaProblems(spec) {
  if (validateSchema(spec)) return []
  return validateSchema.errors.map((e) => `${e.instancePath || '/'} ${e.message}${e.params?.additionalProperty ? ' "' + e.params.additionalProperty + '"' : ''}${e.params?.allowedValues ? ' (' + e.params.allowedValues.join('|') + ')' : ''}`)
}

// Suggested level of fix for a checker message (docs: wire -> pins -> blocks -> grouping -> concept).
const FIXES = [
  [/does not exist in (the )?IR|not an IR (sink|sink)|no such|unknown/i, 'ids', 'use an id from read_circuit (instance, instance.port, net)'],
  [/boxes overlap/, 'blocks', 'move or resize one of the two blocks'],
  [/symbol .* does not match|symbol rule|slim/, 'blocks', 'change the block symbol or size'],
  [/non-orthogonal/, 'pins', 'align the two pins (offset) so a straight wire is horizontal/vertical, or add via waypoints'],
  [/passes through box|runs over foreign pin/, 'wire', 'add via waypoints around the block, or move the block/pins'],
  [/overlap collinearly|near-parallel|touch at an endpoint|share an endpoint|junction dot/, 'wire', 'move one wire to another lane (via) or move its pins'],
  [/sheetref|multi-sheet/, 'sheetref', 'set sheetref on every sheet'],
  [/label|text|font-size/, 'labels', 'move the label (label_at / text_at) or shorten the text'],
  [/missing net|not drawn|neither drawn|coverage|no width label|omitted|IR nets drawn/, 'coverage', 'draw the missing nets/instances (wires, pins, blocks) or declare omitted items with a reason'],
  [/pin .*(outside|not near)|pin position|not at|does not (start|end)|stub/, 'pins', 'pin must lie on its block edge; stubs/wires must start and end at the pin'],
  [/bundle|xbus|tap|trunk|member|payload|companion|arrowhead|direction/, 'bundles', 'fix the bundle/xbus declaration or geometry (see message)'],
]
const classify = (msg) => { for (const [re, kind, hint] of FIXES) if (re.test(msg)) return { kind, hint }; return { kind: 'other', hint: 'see message' } }

// Group errors by cause (message with ids and numbers removed), worst first, with the level to fix.
const LEVEL = { wire: 'wire', labels: 'wire', pins: 'pins', blocks: 'blocks', coverage: 'grouping', sheetref: 'grouping', bundles: 'wire', xbus: 'wire', ids: 'ids', schema: 'ids', symbol: 'blocks' }
export function groupErrors(list, known = {}) {
  const ids = new Set([...(known.nets ?? []), ...(known.insts ?? [])])
  const norm = (m) => m.replace(/[A-Za-z_][A-Za-z0-9_.]*/g, (t) => (ids.has(t) || ids.has(t.split('.')[0]) && t.includes('.') ? '<id>' : t)).replace(/\(-?[\d.]+,-?[\d.]+\)|-?\d+(\.\d+)?/g, '#').replace(/(<id>[ ,>/-]*){2,}/g, '<id>s ').replace(/\s+/g, ' ').slice(0, 110)
  const g = new Map()
  for (const e of list) { const k = norm(e.msg); const o = g.get(k) ?? { cause: k, count: 0, kind: e.kind, level: LEVEL[e.kind] ?? 'wire', fix: e.fix, examples: [] }; o.count++; if (o.examples.length < 2) o.examples.push(e.msg.slice(0, 140)); g.set(k, o) }
  const out = [...g.values()].sort((a, b) => b.count - a.count)
  for (const o of out) if (o.count >= 20 && (o.level === 'wire' || o.level === 'pins')) o.systemic = 'many identical errors: fix one level up (pins/blocks/concept), not wire by wire'
  return out
}

function runChecker(args) {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 120000, maxBuffer: 32 << 20 })
  const out = (r.stdout ?? '').split('\n')
  const i = out.findIndex((l) => /^ERRORS:/.test(l))
  const errors = i < 0 ? [] : out.slice(i + 1).filter((l) => /^ {2}\S/.test(l)).map((l) => l.trim())
  const notChecked = out.filter((l) => /^NOT_CHECKED:/.test(l)).map((l) => l.replace(/^NOT_CHECKED:\s*/, ''))
  if (r.error || (r.status !== 0 && r.status !== 1) || i < 0) errors.unshift('checker did not run: ' + (r.error?.message ?? 'exit ' + r.status + ' ' + (r.stderr ?? '').slice(0, 200) + ' ' + (r.stdout ?? '').slice(0, 200)))
  return { errors, notChecked, status: r.status }
}

export function renderSpec(spec, irMod) {
  const ex = expandSpec(spec), IR = irIndex(irMod)
  const sheets = ex.sheets.map((s) => renderSheet(s, ex, IR))
  return { expanded: ex, sheets, IR }
}

// Writes outDir/sheets/<id>.svg|png, outDir/preview.png, outDir/draw-result.json. Returns the compact result.
export function drawApply(circuitDir, spec, outDir, opt = {}) {
  mkdirSync(join(outDir, 'sheets'), { recursive: true })
  const result = { status: 'REJECTED', method: 'direct', candidate_id: spec.candidate_id ?? null, errors_total: 0, errors: [], not_checked: [] }
  const done = () => { writeFileSync(join(outDir, 'draw-result.json'), JSON.stringify(result, null, 2) + '\n'); return result }
  const bad = schemaProblems(spec)
  if (bad.length) { result.errors = bad.slice(0, 8).map((m) => ({ kind: 'schema', ids: [], fix: 'schema', msg: m })); result.errors_total = bad.length; return done() }
  const irPath = join(circuitDir, 'circuit.json'), ir = JSON.parse(readFileSync(irPath, 'utf8'))
  const mod = ir.modules.find((m) => m.id === spec.module)
  if (!mod) { result.errors = [{ kind: 'id', ids: [spec.module], fix: 'ids', msg: `module "${spec.module}" not in circuit.json`, accepted: ir.modules.map((m) => m.id) }]; result.errors_total = 1; return done() }
  const ids = spec.sheets.map((s) => s.id)
  if (new Set(ids).size !== ids.length) { result.errors = [{ kind: 'schema', ids, fix: 'sheet', msg: 'duplicate sheet ids' }]; result.errors_total = 1; return done() }
  const { sheets, expanded } = renderSpec(spec, mod)
  const files = []
  sheets.forEach((r, i) => {
    const id = expanded.sheets[i].id, svgPath = join(outDir, 'sheets', id + '.svg')
    const svg = sheetSvg(r)
    writeFileSync(svgPath, svg); writeFileSync(join(outDir, 'sheets', id + '.png'), png(svg))
    files.push(svgPath)
  })
  // stacked preview (what the reviewer and the view tool see; its sha is what the review is bound to)
  const gap = 24, Wmax = Math.max(...sheets.map((r) => r.W)), Htot = sheets.reduce((n, r) => n + r.H + gap, -gap)
  let y = 0, inner = ''
  for (const r of sheets) { inner += `<g transform="translate(0,${y})">${innerSvg(r)}</g>`; y += r.H + gap }
  const stack = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wmax} ${Htot}" width="${Wmax}" height="${Htot}" font-family="${FONT}"><rect width="${Wmax}" height="${Htot}" fill="#dde2ea"/>${inner}</svg>`
  const previewPng = png(stack, { fitTo: Wmax > 2400 ? { mode: 'width', value: 2400 } : { mode: 'zoom', value: 1 } })
  writeFileSync(join(outDir, 'preview.png'), previewPng)
  result.preview_sha256 = sha(previewPng)
  writeFileSync(join(outDir, 'spec.json'), JSON.stringify(spec, null, 2) + '\n')
  // Keep the exact Circuit IR beside a direct drawing so later, frozen
  // Operation IR overlays can verify provenance without consulting a mutable
  // input tree or running placement/routing again.
  writeFileSync(join(outDir, 'circuit.json'), JSON.stringify(ir, null, 2) + '\n')

  // ---- errors: renderer issues (ids, missing pins) + both checkers, untouched
  const raw = []
  for (const [i, r] of sheets.entries()) for (const it of r.issues) raw.push({ src: 'render', sheet: expanded.sheets[i].id, ...it })
  const svgRun = runChecker([join(ROOT, 'scripts/check-direct-svg.mjs'), files.join(','), irPath, spec.module])
  const bunRun = runChecker([join(ROOT, 'scripts/check-direct-bundles.mjs'), irPath, spec.module, ...files])
  for (const m of svgRun.errors) raw.push({ src: 'check-direct-svg', msg: m })
  for (const m of bunRun.errors) raw.push({ src: 'check-direct-bundles', msg: m })
  result.not_checked = [...new Set([...svgRun.notChecked, ...bunRun.notChecked])]
  result.checkers = { 'check-direct-svg': svgRun.errors.length, 'check-direct-bundles': bunRun.errors.length, render: raw.filter((e) => e.src === 'render').length }

  // ---- locate: ids mentioned in the message + coordinates of the first one on the drawn geometry
  const known = { nets: new Set(Object.keys(irIndex(mod).nets)), insts: new Set(mod.instances.map((x) => x.id)) }
  const geoms = sheets.map((r) => r.geom)
  const posOf = (id, g) => {
    if (g.pins[id]) return [g.pins[id].x, g.pins[id].y]
    if (g.blocks[id]) { const [x, y, w, h] = g.blocks[id].rect; return [x + w / 2, y + h / 2] }
    const w = Object.entries(g.wires).find(([k]) => k.startsWith(id + '>'))
    return w ? w[1][0] : null
  }
  const locate = (e) => {
    const toks = e.msg.match(/[A-Za-z_][A-Za-z0-9_.]*/g) ?? []
    e.ids ??= [...new Set(toks.filter((t) => known.nets.has(t) || known.insts.has(t) || known.insts.has(t.split('.')[0]) && t.includes('.')))].slice(0, 4)
    for (const id of e.ids) { for (const g of geoms) { const p = posOf(id, g); if (p) { e.at = [Math.round(p[0]), Math.round(p[1])]; break } } if (e.at) break }
    const m = e.msg.match(/\((-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\)/)
    if (!e.at && m) e.at = [Number(m[1]), Number(m[2])]
    return e
  }
  const seen = new Set(), list = []
  for (const e of raw) {
    const c = classify(e.msg)
    const out = locate({ kind: e.src === 'render' ? (e.kind === 'id' ? 'ids' : e.kind) : c.kind, src: e.src, msg: e.msg, ...(e.ids ? { ids: e.ids } : {}), ...(e.accepted ? { accepted: e.accepted } : {}), ...(e.sheet ? { sheet: e.sheet } : {}) })
    out.fix = e.src === 'render' ? ({ ids: 'use an accepted id', pins: 'define the pin (block + side + offset) or draw the sink on another sheet', blocks: 'fix the block (symbol/size/id)', wire: 'fix the wire', bundles: 'fix the bundle', xbus: 'fix the xbus' }[out.kind] ?? c.hint) : c.hint
    if (seen.has(out.msg)) continue
    seen.add(out.msg); list.push(out)
  }
  const byKind = {}; for (const e of list) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1
  result.status = 'RENDERED'
  result.errors_total = list.length
  result.by_kind = byKind
  result.groups = groupErrors(list, known)
  result.errors = list // full list kept in draw-result.json; the tool reply shows a compact head
  result.sheets = expanded.sheets.map((s, i) => ({ id: s.id, svg: files[i], blocks: s.blocks?.length ?? 0, wires: Object.keys(sheets[i].geom.wires).length }))
  result.summary = specSummary(spec)
  result.warnings = sheets.flatMap((r, i) => (r.warnings ?? []).map((q) => ({ sheet: expanded.sheets[i].id, ...q })))
  result.reports = sheets.flatMap((r, i) => (r.reports ?? []).map((q) => ({ sheet: expanded.sheets[i].id, ...q })))
  return done()
}

// Crop or whole sheet to PNG for draw_view (the only file the designer may read).
export function viewPng(outDir, { sheet, region, scale = 2 } = {}) {
  const previewPath = join(outDir, 'preview.png')
  if (!sheet && !region) return readFileSync(previewPath)
  const r = JSON.parse(readFileSync(join(outDir, 'draw-result.json'), 'utf8'))
  const s = sheet ? r.sheets.find((x) => x.id === sheet) : r.sheets[0]
  if (!s) throw new Error('unknown sheet "' + sheet + '" (sheets: ' + r.sheets.map((x) => x.id).join(', ') + ')')
  let svg = readFileSync(s.svg, 'utf8')
  if (region) {
    const [x, y, w, h] = region
    svg = svg.replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}"`)
    return png(svg, { fitTo: { mode: 'width', value: Math.min(2200, Math.round(w * scale)) } })
  }
  return png(svg)
}
