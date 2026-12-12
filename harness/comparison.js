import { render, svg } from './render.js'
import { hash, json, check } from './model.js'
const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const number = (v) => (v == null ? '—' : String(Math.round(v * 100) / 100))
const direction = (v) => (v > 0 ? '+' + number(v) : number(v))
const caption = (entry) =>
  entry.variant + (entry.scale ? ' × ' + entry.scale.join(' / ') : '')
const image = (view, w, alt) =>
  '<img alt="' +
  alt +
  '" style="width:' +
  (100 * (view.frame.w + 20)) / w +
  '%" src="data:image/svg+xml;base64,' +
  Buffer.from(svg(view)).toString('base64') +
  '">'
const labels = [
  ['area', '面積 px²'],
  ['length', '配線長 px'],
  ['crossings', '交差'],
  ['bends', '曲がり'],
  ['missingArrows', '矢印不足'],
  ['subtotal', '部分点'],
]

function section(drawing, summary) {
  const { top, comparison, view, attempts } = drawing
  const initial = render(top, comparison.before)
  const w = Math.max(initial.frame.w, view.frame.w) + 20
  const a = comparison.baseline.metrics,
    b = comparison.report.metrics
  const items = labels
    .map(
      ([k, label]) =>
        `<div><span>${label}</span><strong>${number(b[k])}</strong><small>調整前 ${number(a[k])}（${direction(b[k] - a[k])}）</small></div>`,
    )
    .join('')
  const warnings = comparison.report.warnings
    .map(
      (x) => '<li>' + esc(x.rule + ' · ' + x.id + '　' + x.message) + '</li>',
    )
    .join('')
  const candidates = attempts
    .map((e) => {
      const status = e.error
        ? '失敗'
        : e.rejected
          ? '除外'
          : e.selected
            ? '採用'
            : e.baseline
              ? '調整前'
              : e.pareto
                ? 'パレート候補'
                : '候補'
      const cells = labels
        .map(([k]) => '<td>' + number(e[k]) + '</td>')
        .join('')
      return (
        '<tr' +
        (e.selected ? ' class="selected"' : '') +
        '><td>' +
        esc(caption(e)) +
        '</td>' +
        cells +
        '<td>' +
        esc(e.error ?? e.rejected?.join(', ') ?? status) +
        '</td></tr>'
      )
    })
    .join('')
  const hasCandidates = attempts.some((a) => a.variant)
  return `<section><h2>${esc(top.name)} <code>${top.id}</code></h2>
  <p>${esc(summary.reason)}　部分点の上限は ${b.maximum} 点です。</p>
  <div class="stats">${items}</div>
  <div class="pair">${summary.changed ? '<figure><figcaption>調整前</figcaption>' + image(initial, w, '調整前') + '</figure>' : ''}
  <figure><figcaption>採用案</figcaption>${image(view, w, '採用案')}</figure></div>
  ${warnings ? '<ul>' + warnings + '</ul>' : ''}
  ${hasCandidates ? '<details open><summary>候補の比較</summary><div class="table"><table><thead><tr><th>配置 × 横 / 縦</th>' + labels.map(([, label]) => '<th>' + label + '</th>').join('') + '<th>判定・除外理由</th></tr></thead><tbody>' + candidates + '</tbody></table></div></details>' : ''}</section>`
}
export function comparisonReport(drawings, files) {
  const definitions = [],
    sections = []
  for (const [id, drawing] of drawings) {
    const { l, comparison, attempts } = drawing
    const { baseline, report, before } = comparison
    check(baseline.topology === report.topology, 'resource/net mismatch ' + id)
    const changed = hash(json(before)) !== hash(json(l))
    const selected = attempts.find((a) => a.selected)
    const reason = changed
      ? '同じ接続を保ち、' +
        (report.metrics.missingArrows < baseline.metrics.missingArrows
          ? '矢印用の空間を確保'
          : '配置コストを削減') +
        '。'
      : !selected || selected.variant === 'fixed'
        ? '指定された座標を保持。'
        : '制約を満たし、さらに評価が改善する調整案はなし。'
    const summary = {
      id,
      changed,
      reason,
      layout_hash: hash(json(l)),
      initial_hash: hash(json(before)),
      before: baseline.metrics,
      after: report.metrics,
      topology: report.topology,
      points: report.points,
      nodes: report.nodes,
      groups: report.groups,
      crossings: report.crossingPairs,
      warnings: report.warnings,
      attempts: attempts.map(({ centers, ...entry }) => entry),
    }
    if (changed) {
      const prefix = 'quality/before-' + Buffer.from(id).toString('hex')
      summary.before_svg = prefix + '.svg'
      summary.before_layout = prefix + '.json'
      files[summary.before_svg] = svg(render(drawing.top, before))
      files[summary.before_layout] = json(before)
    }
    definitions.push(summary)
    sections.push(section(drawing, summary))
  }
  files['quality.json'] = json({
    schema_version: '0.1',
    scope: 'geometry-only',
    score: null,
    definitions,
  })
  files['quality.html'] = `<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>配置の比較</title><style>
body{font:15px/1.55 system-ui;background:#edf2f6;color:#20344a;margin:2rem auto;padding:0 2%;max-width:1280px}
header,section{background:white;margin:1rem 0;padding:1.25rem}
header{background:#20344a;color:white}h1,h2,p{margin:0 0 .6rem}
code,span,small{font-size:13px;color:#45627b}
.stats,.pair{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.stats div{background:#eff6f6;padding:10px}strong{display:block;font-size:22px}
.pair{grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr))}
figure{margin:16px 0}figcaption{font-weight:bold}img{display:block;margin:0 auto}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
td,th{padding:8px;text-align:right;border-bottom:1px solid #cedbe5;white-space:nowrap}
td:first-child,th:first-child,td:last-child{text-align:left}td:last-child{white-space:normal;overflow-wrap:anywhere}
.selected{background:#d4f1e4}summary{cursor:pointer;font-weight:bold}.table{overflow:auto}
</style><header><h1>配置の比較</h1>設計レビュー用・未承認　／　同一モジュール内の図は同じ縮尺です。部分点は配線・密度・文字・縦横比の参考値です。</header>
${sections.join('')}</html>\n`
  return definitions
}
