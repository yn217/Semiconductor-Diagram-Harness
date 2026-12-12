// Runs every library PoC on the evaluation circuits and writes one table.
// Usage: node scripts/poc/run-all.js [OUT=samples/poc] [examples...]
// Needs: npm dev dependencies (elkjs, libavoid-js, webcola,
// @hpcc-js/wasm-graphviz) and, for CP-SAT, a Python with `ortools`
// (POC_PYTHON, default runs/.venv/Scripts/python; skipped if missing).
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { load, measure, save } from './common.js'

const [out = 'samples/poc', ...pick] = process.argv.slice(2)
const examples = pick.length ? pick : ['detail', 'cache', 'h1', 'gates']
const py = process.env.POC_PYTHON ?? 'runs/.venv/Scripts/python'
const hasPy = existsSync(py) || existsSync(py + '.exe')
const node = (args) => execFileSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').at(-1)
const rows = []
for (const ex of examples) {
  const dir = join(out, ex)
  mkdirSync(dir, { recursive: true })
  const { top } = load(ex)
  // Own engine: v0.10 layouts from samples/placement, measured the same way.
  for (const mode of ['hand', 'auto']) {
    const l = JSON.parse(readFileSync('samples/placement/' + ex + '-' + mode + '.layout.json'))
    const r = { library: 'own engine v0.10', variant: mode, example: ex, ...measure(top, l) }
    save(dir, ex + '-own-' + mode, top, l, r)
    rows.push(r)
  }
  const runs = [
    ['elk base', ['scripts/poc/elk.js', ex, dir, 'base'], ex + '-elk-base'],
    ['elk tuned', ['scripts/poc/elk.js', ex, dir, 'tuned'], ex + '-elk-tuned'],
    ['graphviz', ['scripts/poc/graphviz.js', ex, dir], ex + '-graphviz'],
    ['own place + libavoid', ['scripts/poc/libavoid.js', ex, dir], ex + '-libavoid'],
  ]
  for (const [variant, args, name] of runs) {
    try {
      node(args)
      rows.push({ ...JSON.parse(readFileSync(join(dir, name + '.metrics.json'))), variant })
    } catch (e) {
      rows.push({ library: variant, example: ex, variant, failed: e.message.split('\n')[0] })
    }
  }
  // Placement passes routed by libavoid.
  const passes = [
    ['vpsc compaction + libavoid', ['scripts/poc/cola.js', ex, dir, '0.5'], ex + '-cola-order.placement.json', 'cola'],
    ...(hasPy ? [['cp-sat align + libavoid', ['scripts/poc/ortools.js', ex, dir, py], ex + '-cpsat.placement.json', 'cpsat']] : []),
  ]
  for (const [variant, args, placement, sub] of passes) {
    try {
      const info = JSON.parse(node(args))
      node(['scripts/poc/libavoid.js', ex, join(dir, sub), join(dir, placement)])
      const m = JSON.parse(readFileSync(join(dir, sub, ex + '-libavoid.metrics.json')))
      rows.push({ ...m, library: info.library + ' + libavoid', variant, pass_ms: info.ms, pass: info })
    } catch (e) {
      rows.push({ library: variant, example: ex, variant, failed: e.message.split('\n')[0] })
    }
  }
}
// Hard gate (directive: illegal candidates are never compared on quality):
// any HG-001..HG-008 violation (docs/30), topology error, geometry issue (RT-001 arrow heads,
// LAY-003 text collisions, ...), different-net shared segment (RT-002),
// frame overlap, misattributed label or render failure -> ILLEGAL.
for (const r of rows) {
  const why = []
  if (r.failed) why.push('run failed')
  if (r.topology_error) why.push('topology: ' + r.topology_error)
  if (r.render_error) why.push('render: ' + r.render_error)
  if (r.hard_gate !== 'LEGAL') for (const [k, n] of Object.entries(r.hard_counts ?? { 'HG-?': 1 })) why.push(k + '=' + n)
  // missing_arrows is the overlay-arrow clearance metric (OP-003 warning), not
  // a drawing defect, so it is reported but does not decide legality.
  for (const k of ['geometry_issues', 'shared_segments', 'frame_overlaps', 'misattributed_labels']) if (r[k]) why.push(k + '=' + r[k])
  r.legal = why.length === 0
  r.hard = Object.entries(r.hard_counts ?? {}).map(([k, n]) => k.slice(3) + ':' + n).join(' ') || (r.hard_gate === 'LEGAL' ? '0' : '-')
  r.illegal_reasons = why
}
writeFileSync(join(out, 'metrics.json'), JSON.stringify(rows, null, 1))
const cols = ['example', 'variant', 'legal', 'hard', 'area', 'total_length', 'total_bends', 'max_bends', 'crossings', 'missing_arrows', 'geometry_issues', 'shared_segments', 'lane_consistency', 'lane_offset_consistency', 'ms']
const fmt = (v) => (v === undefined || v === null ? '-' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v))
const table = ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + cols.map((c) => (r.failed && c === 'area' ? 'FAILED: ' + r.failed : fmt(r[c]))).join(' | ') + ' |')]
writeFileSync(join(out, 'table.md'), table.join('\n') + '\n')
console.log(table.join('\n'))
