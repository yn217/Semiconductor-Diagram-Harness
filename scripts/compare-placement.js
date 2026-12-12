// Reproducible placement comparison (directive §5, §8): every example is
// generated twice from the same Circuit IR, once with its hand-written
// placement.json (if any) and once fully automatic, and measured with the
// same metrics. Usage: node scripts/compare-placement.js [OUT_DIR] [example...]
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inspect } from '../harness/model.js'
import { makeView, automatic } from '../harness/hierarchy.js'
import { layoutMetrics } from '../harness/metrics.js'
import { svg, png, render } from '../harness/render.js'
import { planView, parseView } from '../harness/view.js'

const [out = 'runs/placement-compare', ...only] = process.argv.slice(2)
const all = ['detail', 'cache', 'vector', 'noc', 'mac', 'broadcast', 'reduction', 'memory', 'gates', 'gates-short', 'h1', 'tile']
const examples = only.length ? only : all
mkdirSync(out, { recursive: true })
const rows = []
for (const ex of examples) {
  const dir = join('examples', ex)
  const circuit = JSON.parse(readFileSync(join(dir, 'circuit.json')))
  const modes = { auto: automatic(circuit.revision) }
  if (existsSync(join(dir, 'placement.json'))) modes.hand = JSON.parse(readFileSync(join(dir, 'placement.json')))
  for (const [mode, plan] of Object.entries(modes)) {
    const t0 = performance.now()
    const row = { example: ex, mode }
    // Automatic placement draws the default View IR (docs/32, e.g. external
    // port groups as port symbols); a hand placement refers to Circuit IR ports.
    const top = mode === 'auto' ? planView(circuit, inspect(circuit, plan), parseView()) : inspect(circuit, plan)
    try {
      const { l, view, attempts, comparison } = makeView(top, structuredClone(plan))
      const chosen = comparison.selected
      row.variant = chosen?.variant
      row.params = chosen?.params ? JSON.stringify(chosen.params) : ''
      row.missing_arrows = comparison.report.metrics.missingArrows
      row.crossings = comparison.report.metrics.crossings
      if (comparison.search) {
        row.search_evaluations = comparison.search.evaluations
        row.top3 = comparison.search.top3.map((c) => ({ cost: c.cost, params: c.params }))
        comparison.search.top3.forEach((c, i) => {
          const name = join(out, ex + '-' + mode + '-top' + (i + 1))
          writeFileSync(name + '.layout.json', JSON.stringify(c.layout))
          writeFileSync(name + '.svg', svg(render(top, c.layout)))
        })
      }
      row.ms = Math.round(performance.now() - t0)
      row.candidates = attempts.length
      Object.assign(row, layoutMetrics(top, l))
      const base = join(out, ex + '-' + mode)
      writeFileSync(base + '.svg', svg(view))
      writeFileSync(base + '.png', png(svg(view)))
      writeFileSync(base + '.layout.json', JSON.stringify(l))
    } catch (e) {
      row.ms = Math.round(performance.now() - t0)
      row.error = e.message.slice(0, 160)
    }
    rows.push(row)
  }
}
writeFileSync(join(out, 'metrics.json'), JSON.stringify(rows, null, 1))
// Markdown summary: hand placement (before) vs automatic (after).
const md = ['# 配置エンジン比較（手置き vs 自動）', '', '再現: `node scripts/compare-placement.js ' + out + '`。同一 Circuit IR・同一フォント・同一表示条件。自動配置は `placement.json` を使わない。', '']
md.push('| 作例 | 面積 hand→auto | 配線長 | 曲がり | 交差 | 矢印不足 | レーン間隔 | Lane 一致度 hand→auto（旧定義） | 選択方式 | 探索評価数 / 時間 |', '|---|---|---|---|---|---|---|---|---|---|')
const pct = (a, b) => (b ? Math.round((100 * (a - b)) / b) + '%' : '')
for (const ex of examples) {
  const a = rows.find((r) => r.example === ex && r.mode === 'auto'),
    h = rows.find((r) => r.example === ex && r.mode === 'hand')
  if (!a) continue
  if (a.error) {
    md.push('| ' + ex + ' | 自動配置失敗: ' + a.error + ' ||||||||')
    continue
  }
  const lane = (r) => (r && !r.error ? (r.lane_consistency ?? '-') + '（' + (r.lane_offset_consistency ?? '-') + '）' : '-')
  const cell = (k) => (h && !h.error ? h[k] + '→' + a[k] + ' (' + pct(a[k], h[k]) + ')' : String(a[k]))
  md.push('| ' + [ex, cell('area'), cell('total_length'), cell('total_bends'), cell('crossings'), cell('missing_arrows'), cell('lane_gap_mean'), lane(h) + '→' + lane(a), a.variant, (a.search_evaluations ?? '-') + ' / ' + a.ms + ' ms'].join(' | ') + ' |')
}
md.push('', 'Lane 一致度は [31-lane-consistency](../../docs/31-lane-consistency.md) の定義（記号・Port・配線・曲がり・Feedback・ラベル・枠をすべて比較）。括弧内は旧定義（記号の相対位置と Lane 内配線形状のみ）。')
writeFileSync(join(out, 'README.md'), md.join(String.fromCharCode(10)) + String.fromCharCode(10))
const cols = ['example', 'mode', 'ms', 'candidates', 'variant', 'missing_arrows', 'crossings', 'area', 'total_length', 'weighted_length', 'total_bends', 'max_bends', 'whitespace_ratio', 'feedback_length', 'lane_gap_mean', 'lane_consistency', 'lane_offset_consistency', 'stage_alignment', 'params', 'error']
console.log(cols.join('\t'))
for (const r of rows) console.log(cols.map((c) => r[c] ?? '').join('\t'))
