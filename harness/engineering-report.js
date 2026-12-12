import { width } from './layout.js'
import { hash, json } from './model.js'
import { analyze } from './performance.js'

const esc = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const fmt = (x) =>
  x == null
    ? '未評価'
    : Number.isInteger(x)
      ? String(x)
      : String(Number(x.toPrecision(5)))
const encoded = (source) =>
  'data:image/svg+xml;base64,' + Buffer.from(source).toString('base64')
const cell = (x) => (typeof x === 'number' || x == null ? fmt(x) : esc(x))
function table(headers, rows) {
  return (
    '<div class="scroll"><table><thead><tr>' +
    headers.map((h) => '<th>' + h + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        ({ values, warn, net }) =>
          '<tr' +
          (warn ? ' class="warn"' : '') +
          '>' +
          values
            .map(
              (v, i) =>
                '<td>' +
                (net && i === 0
                  ? '<button data-net="' +
                    net +
                    '" aria-pressed="false">' +
                    cell(v) +
                    '</button>'
                  : cell(v)) +
                '</td>',
            )
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  )
}
function list(strings) {
  return (
    '<ul>' + strings.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>'
  )
}
export function floorplan(p, plan) {
  const { w, h } = p.die,
    scale = Math.min(920 / w, 530 / h)
  const x0 = 40,
    y0 = 70
  const X = (x) => x0 + x * scale,
    Y = (y) => y0 + y * scale
  const parts = []
  function rect(r, fill, stroke, dash = '') {
    parts.push(
      `<rect x="${X(r.x)}" y="${Y(r.y)}" width="${r.w * scale}" height="${r.h * scale}" fill="${fill}" stroke="${stroke}" stroke-dasharray="${dash || 'none'}"/>`,
    )
  }
  function label(x, y, t, size = 13, anchor = 'middle', color = '#17354a') {
    parts.push(
      `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}">${esc(t)}</text>`,
    )
  }
  label(x0, 29, 'L1   /   ' + plan.id, 21, 'start')
  label(
    x0,
    51,
    fmt(w) +
      ' × ' +
      fmt(h) +
      ' ' +
      p.units +
      '    ·    Pin-to-pin estimate    ·    Linear delay model',
    13,
    'start',
    '#486079',
  )
  rect({ x: 0, y: 0, w, h: h }, '#f6f9fc', '#435e73')
  for (const b of p.keepouts) rect(b, '#f3d8d2', '#b05948', '4 3')
  for (const [i, m] of plan.macros.entries()) {
    const { x, y, w, h, halo: r } = m
    if (r)
      rect(
        { x: x - r, y: y - r, w: w + 2 * r, h: h + 2 * r },
        'none',
        '#8092a4',
        '3 3',
      )
    rect(m, '#d4e7f5', '#326487')
    const short = width(m.id, 13) + 8 > w * scale
    const cx = X(x + w / 2),
      cy = Y(y + h / 2)
    if (h * scale >= 16 && w * scale >= 16)
      label(cx, cy + (h * scale >= 42 ? -2 : 4), short ? i + 1 : m.id)
    if (h * scale >= 42 && w * scale >= 36)
      label(cx, cy + 16, m.orientation, 11, 'middle', '#486079')
  }
  for (const path of plan.paths) {
    if (!path.points) continue
    const points = path.points.map(([x, y]) => [X(x), Y(y)].join(',')).join(' ')
    parts.push(
      `<polyline points="${points}" stroke="#096e73" stroke-width="3" fill="none"><title>${esc(path.id)}</title></polyline>`,
    )
    for (const [x, y] of [path.points[0], path.points.at(-1)])
      parts.push(`<circle cx="${X(x)}" cy="${Y(y)}" r="4" fill="#096e73"/>`)
    for (const [x, y] of path.locations)
      parts.push(
        `<rect x="${X(x) - 5}" y="${Y(y) - 5}" width="10" height="10" fill="#df640e" stroke="#8c3900"/>`,
      )
  }
  for (let i = 0; i <= 5; i++) {
    label(X((w * i) / 5), Y(h) + 18, fmt((w * i) / 5), 11)
    if (h * scale >= 120)
      label(X(0) - 6, Y((h * i) / 5) + 4, fmt((h * i) / 5), 11, 'end')
  }
  const bottom = Y(h) + 50
  label(40, bottom, 'Pins / routes', 13, 'start', '#096e73')
  label(180, bottom, 'Square = proposed FF', 13, 'start', '#b54b00')
  label(395, bottom, 'Dashed = halo', 13, 'start')
  label(550, bottom, 'Red zone = keepout', 13, 'start', '#9b4432')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${bottom + 19}" font-family="Arial, sans-serif"><rect width="100%" height="100%" fill="white"/>${parts.join('')}</svg>`
}

function logical(report, tree, files) {
  let body = ''
  for (const m of report.modules) {
    const def = tree.definitions.find((d) => d.id === m.id)
    if (!def || !m.nets.length) continue
    const rows = m.nets.map((n) => ({
      warn: n.shortage,
      net: n.id,
      values: [
        n.id,
        n.source,
        n.sinks.join(', '),
        n.payload_bits + ' / ' + n.physical_bits,
        n.frequency_mhz,
        n.peak_GBps,
        n.effective_GBps,
        n.required_GBps,
        n.margin_GBps,
        n.latency_cycles,
        n.latency_ns,
      ],
    }))
    body +=
      '<section><h2>' +
      esc(def.name) +
      ' · ' +
      m.id +
      '</h2><p>論理図・縮尺なし。帯域は十進 GB/s。遅延は入力で指定された転送分のみ。</p>' +
      '<div class="logic">' +
      files[def.svg].replaceAll(' id="', ' id="' + m.id + '.') +
      '</div><p>ネット名を選ぶと図中の経路を強調します。もう一度選ぶと解除します。</p>' +
      table(
        [
          'ネット',
          '送信元',
          '宛先',
          '有効 / 物理 bit',
          'MHz',
          'ピーク',
          '実効',
          '要求',
          '余裕',
          'cycle',
          'ns',
        ],
        rows,
      ) +
      '</section>'
  }
  return body
}
function scenario(report) {
  if (!report.merges.length) return ''
  return (
    '<section><h2>合流点の帯域 · ' +
    report.module_id +
    '</h2><p>入力要求を出力の実効帯域と比較。単位は GB/s。赤い行は設計上の不足を示します。</p>' +
    table(
      [
        '条件 ID',
        '合流点',
        '入力',
        '出力',
        '同時性',
        '要求',
        '実効',
        '余裕',
        '判定',
      ],
      report.merges.map((m) => ({
        warn: m.shortage,
        values: [
          m.id,
          m.instance_id,
          m.inputs.join(' + '),
          m.output,
          { simultaneous: '同時', exclusive: '排他', unknown: '不明' }[
            m.concurrency
          ],
          m.required_GBps,
          m.effective_GBps,
          m.margin_GBps,
          m.shortage == null ? '未評価' : m.shortage ? '不足' : '要求内',
        ],
      })),
    ) +
    list(report.merges.map((m) => m.id + ' · ' + m.reason)) +
    '</section>'
  )
}
function physical(report, files) {
  const p = report.physical
  if (!p) return ''
  const t = p.technology,
    rows = []
  const figures = p.layouts.map((plan, i) => {
    const name = 'physical/plan-' + (i + 1) + '.svg'
    files[name] = floorplan(p, plan)
    plan.svg = name
    for (const route of plan.paths) {
      const tm = route.timing
      rows.push({
        warn: route.cdc || route.reason != null,
        values: [
          plan.id,
          route.id,
          route.manhattan_mm,
          route.route_mm,
          tm?.delay_ps,
          tm?.budget_ps,
          tm?.stages,
          tm?.intermediate_ff,
          tm?.transfer_ns,
          route.ff_bits,
          route.ff_area_um2,
          route.ff_power_uw,
          route.reason ??
            (route.cdc === null
              ? 'ドメイン未確認'
              : route.cdc
                ? 'CDC 要確認'
                : '同一ドメイン'),
        ],
      })
    }
    return (
      '<figure><img alt="' +
      plan.id +
      '" src="' +
      encoded(files[name]) +
      '"><figcaption>' +
      plan.macros
        .map((m, j) => j + 1 + ' ' + m.id + ' (' + m.orientation + ')')
        .join('　') +
      '</figcaption></figure>'
    )
  })
  return (
    '<section><h2>物理配置候補 · ' +
    report.module_id +
    '</h2><p>ピン間の線形推定。中間 FF は均等分割した候補位置で、回路には未反映です。既存段、CDC、ホールド、制御信号とデータの整合、バックプレッシャーを別途確認してください。</p>' +
    '<p>' +
    esc(t.source) +
    ' · ' +
    esc(t.model_version) +
    ' · Metal ' +
    esc(t.metal) +
    ' · PVT ' +
    esc(t.pvt ?? '不明（' + t.unknown_reason + '）') +
    ' · ' +
    fmt(t.wire_ps_per_mm) +
    ' ps/mm · 固定費 ' +
    fmt(t.overhead_ps) +
    ' ps/段</p>' +
    '<div class="plans">' +
    figures.join('') +
    '</div>' +
    table(
      [
        '配置',
        'ネット / 宛先',
        '最短 mm',
        '推定 mm',
        '配線 ps',
        '予算 ps',
        '転送段',
        '中間 FF 段',
        '候補 ns',
        'FF bit',
        'FF µm²',
        'FF µW',
        '状態',
      ],
      rows,
    ) +
    '<p>片道の転送段数から求めた候補時間です。処理時間、配線混雑、バンク競合、分岐の共有部分は未評価です。FF コストは物理幅1チャネル分の参考値で、合算できません。</p>' +
    table(
      ['配置', 'ダイ mm²', '配置資源 mm²', '混雑'],
      p.layouts.map((l) => ({
        values: [l.id, l.die_area_mm2, l.macro_area_mm2, l.congestion],
      })),
    ) +
    '</section>'
  )
}
export function engineeringReport(circuit, input, tree, files) {
  const report = analyze(circuit, input)
  const roundTrips = report.round_trips.flatMap((pair) =>
    (report.physical?.layouts ?? [null]).map((plan) => ({
      values: [
        pair.id,
        pair.request,
        pair.response,
        plan?.id ?? '—',
        pair.declared_transfer_ns,
        plan?.round_trips.find((r) => r.id === pair.id)?.proposed_transfer_ns,
      ],
    })),
  )
  const html =
    scenario(report) +
    logical(report, tree, files) +
    physical(report, files) +
    (roundTrips.length
      ? '<section><h2>往復の転送時間</h2>' +
        table(
          ['ID', '要求', '応答', '配置', '宣言 ns', '候補 ns'],
          roundTrips,
        ) +
        '</section>'
      : '')
  report.logical_hashes = Object.fromEntries(
    tree.definitions
      .filter((d) => d.svg)
      .map((d) => [d.id, hash(files[d.svg])]),
  )
  files['performance.json'] = json(report)
  files['performance.html'] =
    `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>帯域と配置の比較</title><style>
body{margin:1.2rem auto;max-width:1450px;padding:0 2%;font:15px/1.55 system-ui;color:#20344a;background:#edf2f6}
header,section{padding:18px 22px;background:white;margin:16px 0}
header{background:#20344a;color:white}h1,h2{margin:0;font-size:21px}
img{width:100%;display:block}.logic{max-width:880px;margin:15px auto}
.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(400px,100%),1fr));gap:10px}
figure{margin:6px 0 16px;border:1px solid #d9e3eb}figcaption{font-size:12px;padding:8px}
.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}
td,th{text-align:right;padding:8px;white-space:nowrap;border-bottom:1px solid #d9e3eb}
td:first-child,th:first-child{text-align:left}th{background:#e7f1f2}.warn{color:#8d310a;background:#fff2e7}
button{font:inherit;font-weight:600;color:#185875;border:1px solid #9fbaca;background:white;cursor:pointer;padding:4px 9px}
button[aria-pressed=true]{background:#a13f00;color:white}
.trace polyline{stroke:#d64d00}.trace path,.trace circle,.trace text{fill:#d64d00}
</style><header><h1>帯域・転送時間・配置の比較</h1>設計検討用　／　帯域不足 ${report.warnings.length} 件　／　未承認</header>
${html}<section><h2>入力の出典と仮定</h2>${list([report.source, ...report.assumptions, ...(report.analysis_source ? [report.analysis_source, ...report.analysis_assumptions] : [])])}</section>
<script>
for(const button of document.querySelectorAll('[data-net]'))button.onclick=()=>{
  const section=button.closest('section')
  const pressed=button.getAttribute('aria-pressed')!=='true'
  for(const b of section.querySelectorAll('[data-net]'))b.setAttribute('aria-pressed',String(b===button&&pressed))
  for(const title of section.querySelectorAll('svg g > title'))title.parentNode.classList.toggle('trace',pressed&&title.textContent===button.dataset.net)
}
</script></html>\n`
  return report
}
