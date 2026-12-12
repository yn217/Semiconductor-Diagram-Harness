// This function is embedded into the standalone HTML. It has no network
// dependencies and treats labels from the circuit strictly as text.
export function startViewer(data, doc = document) {
  const definitions = new Map(data.tree.definitions.map((d) => [d.id, d]))
  const stack = [
    { module: definitions.get(data.tree.root), name: data.tree.root },
  ]
  const byId = (id) => doc.getElementById(id)
  function add(parent, tag, label = '') {
    const el = doc.createElement(tag)
    el.textContent = label
    parent.append(el)
    return el
  }
  function button(parent, label, click) {
    const b = add(parent, 'button', label)
    b.onclick = click
    return b
  }
  function update() {
    const { module: m, via } = stack.at(-1)
    const path = byId('path'),
      views = byId('views'),
      links = byId('links'),
      pins = byId('pins'),
      hot = byId('hot')
    for (const el of [path, views, links, pins, hot]) el.replaceChildren()
    stack.forEach(({ name }, i) => {
      if (i) add(path, 'span', '/')
      if (i === stack.length - 1) add(path, 'strong', name)
      else
        button(path, name, () => {
          stack.splice(i + 1)
          update()
        })
    })
    byId('title').textContent = m.name + '  ·  ' + m.id
    const current = stack.at(-1).operation ?? m.svg
    const available = data.layers.filter((layer) => layer.scope === m.id)
    if (available.length) {
      for (const { id: label, svg: src } of [
        { id: '基本図', svg: m.svg },
        ...available,
      ]) {
        const b = button(views, label, () => {
          stack.at(-1).operation = src
          update()
        })
        b.setAttribute('aria-pressed', String(src === current))
      }
    }
    const img = byId('image')
    img.hidden = m.black_box
    byId('unknown').hidden = !m.black_box
    if (!m.black_box) {
      img.src = data.sources[current]
      img.alt = stack.map((s) => s.name).join('/') + ' ' + m.name
      const { x, y, w, h } = m.frame
      hot.style.aspectRatio = w + 20 + ' / ' + (h + 20)
      for (const child of m.children) {
        const target = definitions.get(child.definition)
        const open = () => {
          stack.push({ name: child.instance, module: target, via: child })
          update()
        }
        const label =
          child.instance +
          ' · ' +
          child.label +
          (target.black_box ? ' (内部未定義)' : '')
        button(links, label, open)
        const b = button(hot, '', open)
        b.title = label
        b.setAttribute('aria-label', label)
        const r = child.rect
        Object.assign(b.style, {
          left: (100 * (r.x - x + 10)) / (w + 20) + '%',
          top: (100 * (r.y - y + 10)) / (h + 20) + '%',
          width: (100 * r.w) / (w + 20) + '%',
          height: (100 * r.h) / (h + 20) + '%',
        })
      }
    }
    if (via || m.ports.length) {
      add(pins, 'h3', '境界端子')
      const table = add(pins, 'table')
      const row = add(table, 'tr')
      for (const title of [
        '親側ネット',
        '端子',
        '方向',
        '種別',
        '幅',
        '内部ネット',
      ])
        add(row, 'th', title)
      const ports = via
        ? via.links
        : m.ports.map((p) => ({
            ...p,
            child_net: m.boundaries.find((b) => b.port_id === p.id)?.net,
          }))
      for (const p of ports) {
        const tr = add(table, 'tr')
        for (const value of [
          p.parent_net ?? '—',
          p.id,
          p.direction,
          p.kind,
          p.width_bits + ' bit',
          p.child_net ?? '未定義',
        ])
          add(tr, 'td', value)
      }
    }
  }
  update()
}

export function viewer(files, layers, tree) {
  const names = new Set([
    ...layers.map((v) => v.svg),
    ...tree.definitions.filter((d) => d.svg).map((d) => d.svg),
  ])
  const sources = Object.fromEntries(
    [...names].map((name) => [
      name,
      'data:image/svg+xml;base64,' +
        Buffer.from(files[name]).toString('base64'),
    ]),
  )
  const payload = JSON.stringify({ layers, tree, sources }).replaceAll(
    '<',
    '\\u003c',
  )
  return `<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>データパスレビュー</title>
<style>
html{scrollbar-gutter:stable;background:#edf2f6;color:#20344a;font:15px system-ui}
body{margin:1.5rem auto;max-width:1060px;padding:0 2%}
header,nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:14px}
nav:empty{display:none}
header strong{font-size:19px;margin-right:auto}
small{color:#86451d;background:#ffecd9;padding:5px 10px}
button{font:inherit;color:inherit;border:1px solid #bbc7d2;background:white;padding:6px 15px;cursor:pointer}
button[aria-pressed=true]{background:#20344a;color:white}
figure{position:relative;margin:0 0 12px}
img{width:100%;vertical-align:top}
#hot{position:absolute;inset:0 auto auto 0;width:100%;pointer-events:none}
#hot button{position:absolute;pointer-events:auto;background:transparent;border:none;padding:0}
#hot button:hover,#hot button:focus-visible{outline:3px solid #007b8e;background:#0088aa14}
#pins{overflow:auto}
table{border-collapse:collapse;width:100%;background:white;text-align:left}
td,th{padding:8px 12px;border-bottom:1px solid #d4dfe7}
th{background:#20344a;color:white}
</style><header><strong id="title"></strong><small>未承認・検査項目あり</small></header>
${files['expansion.json'] ? '<nav><a href="modules/full.svg">全展開図</a><a href="modules/partial.svg">部分展開図</a><a href="expansion.json">階層横断の段数</a></nav>' : ''}
<nav id="path" aria-label="階層"></nav><nav id="views" aria-label="動作"></nav>
<figure><img id="image" alt=""><div id="hot"></div></figure>
<p id="unknown" hidden>内部回路は未定義です。親側の接続と端子宣言を表示しています。</p>
<nav id="links" aria-label="下位モジュール"></nav><section id="pins"></section>
<script>(${startViewer.toString()})(${payload})</script></html>\n`
}
