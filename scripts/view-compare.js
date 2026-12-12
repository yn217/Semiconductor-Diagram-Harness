// L2 (H1) top-level view candidates (docs/32 §5 of the v0.12 directive).
// Usage: node scripts/view-compare.js [EXAMPLE=h1] [OUT=samples/view/h1]
// Writes per candidate: SVG, PNG, layout.json, view.json, and table.md /
// metrics.json. Candidates that are not implemented are listed as such.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { inspect, json, hash, visible } from '../harness/model.js'
import { automatic, makeView } from '../harness/hierarchy.js'
import { boxSize } from '../harness/layout.js'
import { svg, png } from '../harness/render.js'
import { evaluate } from '../harness/quality.js'
import { layoutMetrics } from '../harness/metrics.js'
import { drawingGate } from '../harness/hardgate.js'
import { planView, parseView, viewCheck, bundleDrawingCheck, portDrivenShapes } from '../harness/view.js'

const [ex = 'h1', out = 'samples/view/' + ex] = process.argv.slice(2)
const dir = 'examples/' + ex
const circuit = JSON.parse(readFileSync(join(dir, 'circuit.json')))
const hand = JSON.parse(readFileSync(join(dir, 'placement.json')))
const before = hash(json(circuit))
mkdirSync(out, { recursive: true })

const candidates = [
  { id: 'A-detail-hand', label: 'A: 個別 Net（手置き）', view: null, plan: hand },
  { id: 'A-detail-auto', label: 'A: 個別 Net（自動配置）', view: 'detail' },
  { id: 'B-interface', label: 'B: Bank ごとの Interface Bundle', view: 'interface' },
  { id: 'C-functional', label: 'C: 機能別 Interface Bundle', view: 'functional' },
  { id: 'B-partial-bank0', label: 'B + bank0 の Interface だけ展開', view: 'interface:expand=ifb_issue_bank0,ifb_bank0_arb' },
]
const rows = []
for (const c of candidates) {
  const plan = c.plan ?? automatic(circuit.revision)
  const source = inspect(circuit, plan)
  const top = c.view ? planView(circuit, source, parseView(c.view)) : source
  const t0 = performance.now()
  const { l, view } = makeView(top, plan)
  const ms = Math.round(performance.now() - t0)
  const body = svg(view)
  const hard = drawingGate(top, l)
  const ifb = top.view_ir ? [...viewCheck(source, top).violations, ...bundleDrawingCheck(top, l, view.base)] : []
  const m = layoutMetrics(top, l)
  const q = evaluate(top, l)
  const stretched = portDrivenShapes(top, l, (n) => boxSize(n, null))
  writeFileSync(join(out, c.id + '.svg'), body)
  writeFileSync(join(out, c.id + '.png'), png(body))
  writeFileSync(join(out, c.id + '.layout.json'), json(l))
  if (top.view_ir) writeFileSync(join(out, c.id + '.view.json'), json(top.view_ir))
  rows.push({
    id: c.id,
    label: c.label,
    view: c.view ?? 'detail (placement.json)',
    drawn_wires: l.routes.length,
    circuit_nets: source.nets.filter(visible).length,
    bundles: top.view_ir?.bundles.filter((b) => !b.expanded).length ?? 0,
    area: m.area,
    width: m.width,
    height: m.height,
    total_length: m.total_length,
    total_bends: m.total_bends,
    crossings: q.metrics.crossings,
    hard_gate: hard.legal ? 'LEGAL' : 'ILLEGAL',
    hard_violations: hard.violations.length,
    ifb_violations: ifb.length,
    stretched: stretched.map((s) => s.id + ' ' + s.ratio + ':1').join(', ') || '-',
    ms,
  })
  console.log(c.id, rows.at(-1).area, rows.at(-1).hard_gate, ifb.length, ms + ' ms')
}
if (hash(json(circuit)) !== before) throw Error('Circuit IR changed')
const notImplemented = [
  ['D', '4 Bank の 2×2 配置', 'Bank Array の二次元配置候補の生成は未実装（P2）。手置きでは作らない'],
  ['E', '選択 Bank の内部展開（部分階層）と Bundle の併用', 'expanded.js の部分展開は Detail の配線で描く。Bundle との併用は未実装'],
  ['F', '物理近接を考慮した配置', 'H1 に Floorplan データがないため NOT_CHECKED'],
]
writeFileSync(join(out, 'metrics.json'), json({ example: ex, circuit_hash: before, rows, not_implemented: notImplemented }))
const cols = ['id', 'drawn_wires', 'circuit_nets', 'bundles', 'area', 'width', 'height', 'total_length', 'total_bends', 'crossings', 'hard_gate', 'ifb_violations', 'stretched', 'ms']
writeFileSync(
  join(out, 'table.md'),
  '# ' + ex + ' 上位図の表示候補\n\n' +
    '再生成: `node scripts/view-compare.js ' + ex + ' ' + out + '`\n\n' +
    '| ' + cols.join(' | ') + ' |\n|' + cols.map(() => '---').join('|') + '|\n' +
    rows.map((r) => '| ' + cols.map((k) => r[k]).join(' | ') + ' |').join('\n') +
    '\n\n`stretched` は VIEW-004（Port 数だけで 4:1 を超えて伸びた箱）。\n\n## 未実装の候補\n\n| 候補 | 内容 | 状態 |\n|---|---|---|\n' +
    notImplemented.map((r) => '| ' + r.join(' | ') + ' |').join('\n') + '\n',
)
