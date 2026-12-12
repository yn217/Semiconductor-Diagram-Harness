import { check, visible, hash, json, key } from './model.js'
import { pen, width } from './layout.js'
import { occurrenceFiles } from './occurrences.js'
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const ink = '#20344a'
const text = (x, y, s, size = 12, align = 'middle', color = ink) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" fill="' +
  color +
  '" text-anchor="' +
  align +
  '" font-size="' +
  size +
  '">' +
  esc(s) +
  '</text>'
const box = (x, y, w, h, fill, stroke = ink, attr = '') =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" fill="' +
  fill +
  '" stroke="' +
  stroke +
  '" ' +
  attr +
  '/>'
const palette = {
  compute: '#ffe6bc',
  fifo: '#e6ddfa',
  memory: '#e6ddfa',
  register: '#c9edda',
  switch: '#e0effe',
  interface: '#ffe7e8',
}
const inside = (id, path) => id.startsWith(path + '/')

// For a banked interface, each independent bus gets one horizontal track.
// Refuse an ambiguous branch or feedback loop rather than omitting a link.
function tracks(g) {
  const outputs = new Map(),
    incoming = new Set()
  for (const edge of g.paths.filter(visible)) {
    const a = edge.source.instance_id
    if (!outputs.has(a)) outputs.set(a, [])
    outputs.get(a).push(edge)
    incoming.add(edge.sink.instance_id)
  }
  const sources = g.leaves.filter((n) => !incoming.has(n.id)),
    ends = g.leaves.filter((n) => !outputs.has(n.id))
  check(
    sources.length === 1 && ends.length === 1,
    'expansion requires one dispatch and one collector',
  )
  const rows = outputs.get(sources[0].id).map((edge) => {
    const links = [],
      ids = []
    while (edge) {
      links.push(edge)
      const id = edge.sink.instance_id
      if (id === ends[0].id) break
      check(
        !ids.includes(id) && outputs.get(id)?.length === 1,
        'nonlinear bank channel ' + id,
      )
      ids.push(id)
      edge = outputs.get(id)[0]
    }
    check(ids.length && ids[0].split('/').length > 2, 'empty bank track')
    return { links, ids }
  })
  check(
    new Set(rows.flatMap((r) => r.ids)).size === g.leaves.length - 2 &&
      rows.flatMap((r) => r.ids).length === g.leaves.length - 2,
    'track coverage',
  )
  return { source: sources[0], end: ends[0], rows }
}

export function coverage(g, view, source) {
  const occurred = [...source.matchAll(/data-leaf="([^"]+)"/g)].map((m) => m[1])
  const wanted = g.leaves
    .map((n) => n.id)
    .filter((id) => !view.folded.some((path) => inside(id, path)))
  check(
    json(occurred.sort()) === json(wanted.sort()),
    'leaf coverage ' + view.name,
  )
  const nets = [...source.matchAll(/data-net="([^"]+)"/g)].map((m) => m[1])
  const required = g.nets
    .filter(visible)
    .filter((n) => !view.folded.some((p) => inside(n.id, p)))
    .map((n) => n.id)
  check(
    json(nets.sort()) === json(required.sort()),
    'expanded net coverage ' + view.name,
  )
  return {
    visible_leaves: wanted.length,
    hidden_leaves: g.leaves.length - wanted.length,
    visible_nets: nets.length,
  }
}
export function expand(g, selected) {
  const { source, end, rows } = tracks(g)
  const modules = g.modules.filter((m) => m.depth),
    children = modules.filter((m) => m.depth === 1)
  check(
    !selected || selected.every((id) => children.some((m) => m.path === id)),
    'unknown partial instance',
  )
  const folded = selected
    ? children.filter((m) => !selected.includes(m.path)).map((m) => m.path)
    : []
  const open = modules.filter((m) => !folded.some((p) => inside(m.path, p)))
  const leaves = new Map(g.leaves.map((n) => [n.id, n]))
  const span = new Map(),
    d = g.max_depth - 1
  let y = 50
  for (const [i, row] of rows.entries()) {
    const parents = open.filter((m) => row.ids.some((id) => inside(id, m.path)))
    row.parents = parents
    row.fold = folded.find((path) => inside(row.ids[0], path))
    y += parents.filter((m) => !span.has(m.path)).length * 21 + 26
    row.y = y
    for (const m of parents) {
      const s = span.get(m.path) ?? { first: i, last: i }
      check(s.last === i || s.last === i - 1, 'interleaved instances ' + m.path)
      s.last = i
      span.set(m.path, s)
    }
    y +=
      26 +
      parents.filter((m) => !rows[i + 1]?.ids.some((id) => inside(id, m.path)))
        .length *
        8
  }
  const labelWidth = Math.max(90, ...g.leaves.map((n) => width(n.label) + 22))
  const maxCols = Math.max(...rows.map((r) => r.ids.length))
  const gap = 76,
    L = 32 + labelWidth + gap + d * 17,
    R = L + maxCols * (labelWidth + gap) - gap
  const W = R + L,
    H = y + 36
  let body = box(0, 0, W, H, 'white', 'none')
  const name = selected ? 'partial' : 'full'
  body += text(
    24,
    29,
    g.root + '   /   ' + name + '   /   depth ' + g.max_depth,
    17,
    'start',
  )
  body += text(
    W - 22,
    29,
    'Bus width in bits    •    Boundary pin    /    Control hidden',
    12,
    'end',
  )
  for (const m of open) {
    const s = span.get(m.path)
    check(s, 'unplaced module ' + m.path)
    const offset = d - m.depth + 1,
      x = L - offset * 17 - 12,
      t =
        rows[s.first].y -
        24 -
        (rows[s.first].parents.length - m.depth + 1) * 21,
      b = rows[s.last].y + 20 + (rows[s.last].parents.length - m.depth + 1) * 8
    const closed = folded.includes(m.path)
    const caption =
      m.path +
      (m.generate_index == null ? '' : '   [' + m.generate_index + ']') +
      '   /   ' +
      m.count +
      (closed ? ' leaves hidden' : ' leaves')
    body +=
      '<g data-instance="' +
      m.path +
      '">' +
      box(
        x,
        t,
        W - 2 * x,
        b - t,
        closed ? '#e8edf2' : m.depth % 2 ? '#f0f5fa' : '#fff',
        '#70869a',
      ) +
      text(x + 9, t + 15, caption, 11, 'start', '#365574') +
      '</g>'
    m.boundaryX = x
  }
  function resource(n, x, y, h) {
    const w = labelWidth
    let shape = box(x, y, w, h, palette[n.type] ?? '#fff')
    if (n.type === 'memory' || n.type === 'fifo')
      shape += box(x + 3, y + 3, w - 6, h - 6, 'none')
    if (n.type === 'register')
      shape +=
        '<path d="M' +
        x +
        ' ' +
        (y + h - 11) +
        'l5 5 -5 5" stroke="' +
        ink +
        '" fill="none"/>'
    return (
      '<g data-leaf="' +
      n.id +
      '"><title>' +
      esc(n.id) +
      '</title>' +
      shape +
      text(x + w / 2, y + h / 2 + 4, n.label) +
      '</g>'
    )
  }
  const startY = rows[0].y - 17,
    ht = rows.at(-1).y + 17 - startY
  body +=
    resource(source, 32, startY, ht) +
    resource(end, W - 32 - labelWidth, startY, ht)
  const nets = new Map(g.nets.map((n) => [n.id, n]))
  function link(a, b, row, edge, parts) {
    const yy = row.y
    let x = a
    for (const [i, id] of parts.entries()) {
      const net = nets.get(id)
      const boundary = row.parents.find(
        (m) =>
          m.path === net.sinks[0].instance_id ||
          (m.path === net.source.instance_id &&
            net.sinks[0].instance_id === net.scope),
      )
      const next =
        i === parts.length - 1
          ? b
          : net.sinks[0].instance_id === net.scope
            ? W - row.parents.find((m) => m.path === net.scope).boundaryX
            : boundary?.boundaryX
      check(next > x, 'unaligned boundary ' + id)
      body +=
        '<g data-net="' +
        id +
        '"><title>' +
        esc(id) +
        '</title><path d="M' +
        x +
        ' ' +
        yy +
        'H' +
        next +
        '" stroke="' +
        ink +
        '" stroke-width="' +
        pen(edge.width) +
        '"/></g>'
      if (next !== b || row.fold)
        body +=
          '<circle cx="' + next + '" cy="' + yy + '" r="3.5" fill="#05776f"/>'
      x = next
    }
    body += '<path d="M' + b + ' ' + yy + 'l-9 -5v10Z" fill="' + ink + '"/>'
    body += text(
      b === W - 32 - labelWidth ? b - 32 : a + Math.min(29, (b - a) / 2),
      yy - 7,
      edge.width,
      11,
    )
  }
  for (const row of rows) {
    const { links, ids, y } = row
    if (row.fold) {
      const x = row.parents[0].boundaryX
      link(32 + labelWidth, x, row, links[0], links[0].segments.slice(0, 1))
      link(
        W - x,
        W - 32 - labelWidth,
        row,
        links.at(-1),
        links.at(-1).segments.slice(-1),
      )
      body +=
        text(x + 10, y + 4, links[0].source.port_id, 12, 'start') +
        text(W - x - 10, y + 4, links.at(-1).sink.port_id, 12, 'end')
      continue
    }
    const step = (R - L - labelWidth) / Math.max(1, ids.length - 1)
    let a = 32 + labelWidth
    for (const [i, id] of ids.entries()) {
      const x = L + i * step
      link(a, x, row, links[i], links[i].segments)
      body += resource(leaves.get(id), x, y - 15, 30)
      a = x + labelWidth
    }
    link(a, W - 32 - labelWidth, row, links.at(-1), links.at(-1).segments)
  }
  for (const m of open) delete m.boundaryX
  const view = {
    name,
    folded,
    width: W,
    height: H,
    area: W * H,
    tracks: rows.length,
    bends: 0,
    crossings: 0,
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    W +
    '" height="' +
    H +
    '" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" font-family="Arial,sans-serif">' +
    body +
    '</svg>'
  return {
    svg,
    metrics: { ...view, ...coverage(g, view, svg), hash: hash(svg) },
  }
}

export function expandedFiles(circuit, files) {
  if (!circuit.expansion) return []
  const g = occurrenceFiles(circuit, files)
  const views = [expand(g), expand(g, circuit.expansion.partial)]
  for (const v of views) files['modules/' + v.metrics.name + '.svg'] = v.svg
  files['expansion.json'] = json({
    depth: g.max_depth,
    leaves: g.leaves.length,
    views: views.map((v) => v.metrics),
    comparisons: g.comparisons,
  })
  return g.comparisons
    .filter((r) => r.status !== 'MATCH')
    .map((r) => ({ kind: 'hierarchy', id: r.id, status: r.status }))
}
