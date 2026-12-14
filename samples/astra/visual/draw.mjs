import fs from 'node:fs'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { width } from '../../../harness/layout.js'
const base = 'samples/results/'
const fontFiles = [
  'C:/Windows/Fonts/arial.ttf',
  'C:/Windows/Fonts/arialbd.ttf',
].filter((p) => fs.existsSync(p))
export const save = (p, d) =>
  fs.writeFileSync(
    p,
    typeof d === 'string' || Buffer.isBuffer(d)
      ? d
      : JSON.stringify(d, null, 2) + '\n',
  )
export function draw(scope, title, caption, W, H) {
  if (process.argv.length > 2 && !process.argv.includes(scope))
    return { box() {}, wire() {}, frame() {}, finish() {}, dot() {} }
  const id =
      { Bank: 'L2C', Ingress: 'NOC5', Stream: 'DMA2', Egress: 'NOC5' }[scope] ||
      scope,
    src = base + id + '/',
    dir = src + 'visual/' + scope + '/'
  fs.mkdirSync(dir, { recursive: true })
  const read = (f) => JSON.parse(fs.readFileSync(src + f + '.json'))
  const m = read('circuit').modules.find((x) => x.id === scope),
    nets = m.nets.filter((n) => n.kind !== 'control'),
    nodes = {},
    routes = [],
    groups = [],
    dots = []
  function box(k, x, y, w, h, label, sub = '', type = '') {
    const n = m.instances.find((i) => i.id === k)
    nodes[k] = {
      x,
      y,
      w,
      h,
      label: label || n.label,
      sub,
      type: type || n.type,
    }
  }
  const frame = (label, x, y, w, h) => groups.push({ label, x, y, w, h })
  const dot = (x, y) => dots.push([x, y])
  function wire(k, color, ...pts) {
    const n = nets.find((n) => n.id === k),
      sink = n.sinks[routes.filter((r) => r.k === k).length]
    routes.push({
      k,
      color,
      pts,
      bits: n.physical_width_bits,
      src: n.source,
      dst: sink,
    })
  }
  const data = { scope, title, caption, W, H, nodes, routes, groups, dots }
  function finish(intent) {
    assert.deepEqual(
      Object.keys(nodes)
        .filter((k) => !k.startsWith('@'))
        .sort(),
      m.instances.map((i) => i.id).sort(),
    )
    for (const n of nets)
      assert.equal(
        routes.filter((r) => r.k === n.id).length,
        n.sinks.length,
        n.id,
      )
    for (const r of routes)
      for (const [p, end] of [
        [r.pts[0], r.src],
        [r.pts.at(-1), r.dst],
      ]) {
        const { x, y, w, h } = nodes[end.instance_id || '@' + end.port_id],
          [u, v] = p
        assert(
          u >= x &&
            v >= y &&
            u <= x + w &&
            v <= y + h &&
            [u - x, v - y, u - x - w, v - y - h].includes(0),
          r.k + ' ' + p,
        )
      }
    assert.equal(metrics(data).diagonals, 0, scope + ' diagonal')
    assert.equal(metrics(data).through, 0, scope + ' obstacle')
    assert.equal(metrics(data).overlap, 0, scope + ' shared tracks')
    save(dir + 'intent.json', {
      scope,
      groups: m.groups,
      children: m.instances
        .filter((i) => i.module_ref)
        .map((i) => [i.id, i.module_ref]),
      hiddenControl: m.nets
        .filter((n) => n.kind === 'control')
        .map((n) => n.id),
      fixedReference: { clockMHz: 1000, baseView: 'datapath' },
      ...intent,
    })
    save(dir + 'pins.json', data)
    save(dir + 'metrics.json', metrics(data))
    render(data, dir + 'base')
    for (const [key, steps] of Object.entries(read('operations'))) {
      let [a, b] = key.split('/')
      if ((b ? a : id) === scope) render(data, dir + (b || a), b || a, steps)
    }
  }
  return { box, frame, wire, dot, finish }
}
export function metrics({ routes, nodes, W, H }) {
  let length = 0,
    bends = 0,
    crossings = 0,
    through = 0,
    overlap = 0,
    outer = 0,
    diagonals = 0
  const seg = [],
    boxes = Object.values(nodes)
  for (const { k, pts } of routes) {
    bends += pts.length - 2
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i - 1],
        [u, v] = pts[i],
        a = Math.min(x, u),
        b = Math.max(x, u),
        c = Math.min(y, v),
        d = Math.max(y, v)
      if (x !== u && y !== v) diagonals++
      length += b - a + d - c
      for (const t of seg)
        if (t.k !== k) {
          if (
            (a < t.a && t.a < b && t.c < c && c < t.d) ||
            (t.a < a && a < t.b && c < t.c && t.c < d)
          )
            crossings++
          if (
            (a === b &&
              a === t.a &&
              a === t.b &&
              Math.min(d, t.d) > Math.max(c, t.c)) ||
            (c === d &&
              c === t.c &&
              c === t.d &&
              Math.min(b, t.b) > Math.max(a, t.a))
          )
            overlap++
        }
      for (const r of boxes)
        if (b > r.x && a < r.x + r.w && d > r.y && c < r.y + r.h) through++
      if (
        b < Math.min(...boxes.map((r) => r.x)) ||
        a > Math.max(...boxes.map((r) => r.x + r.w)) ||
        d < Math.min(...boxes.map((r) => r.y)) ||
        c > Math.max(...boxes.map((r) => r.y + r.h))
      )
        outer += b - a + d - c
      seg.push({ a, b, c, d, k })
    }
  }
  return {
    length: +length.toFixed(2),
    bends,
    crossings,
    through,
    overlap,
    outer: +outer.toFixed(2),
    diagonals,
    area: W * H,
    fill: +(boxes.reduce((s, b) => s + b.w * b.h, 0) / (W * H)).toFixed(3),
  }
}
const ink = '#172e48',
  colors = ['#24528a', '#08796c', '#a04b28', '#714ea3', '#415671']
export function render(data, file, op = '', steps = []) {
  const { W, H, nodes, routes, title, caption, groups, dots, scope } = data
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    W +
    '" height="' +
    H +
    '" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" font-family="Arial" fill="' +
    ink +
    '">'
  const rect = (x, y, w, h, f, s = 'none', attr = '') =>
    (svg +=
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      h +
      '" fill="' +
      f +
      '" stroke="' +
      s +
      '" ' +
      attr +
      '/>')
  const text = (x, y, s, size = 14, c = ink, weight = 400, anchor = 'middle') =>
    (svg +=
      '<text x="' +
      x +
      '" y="' +
      y +
      '" fill="' +
      c +
      '" font-size="' +
      size +
      '" font-weight="' +
      weight +
      '" text-anchor="' +
      anchor +
      '">' +
      s +
      '</text>')
  const path = (p, s, w, a = '') =>
    (svg +=
      '<polyline points="' +
      p.join(' ') +
      '" fill="none" stroke="' +
      s +
      '" stroke-width="' +
      w +
      '" ' +
      a +
      '/>')
  rect(0, 0, W, H, 'white')
  rect(0, 0, W, 63, '#f0f5fa')
  text(24, 28, title, 21, ink, 700, 'start')
  text(24, 49, caption, 14, '#405674', 400, 'start')
  text(W - 22, 30, op || 'BASE', 18, ink, 700, 'end')
  text(W - 22, 49, '1 GHz   /   widths in bits', 13, ink, 400, 'end')
  if (data.legend) {
    const item = (W - 48) / data.legend.length
    for (const [i, { name, width, color, stroke }] of data.legend.entries()) {
      const x = 24 + i * item
      path(
        [
          [x, 82],
          [x + 28, 82],
        ],
        data.monochrome ? ink : color,
        stroke,
      )
      text(x + 36, 86, name + '  ' + width + ' bit', 13, ink, 400, 'start')
    }
  }
  const explanations = steps.map(([_, s], i) => i + 1 + ' ' + s)
  if (explanations.length) {
    const rows = Math.ceil(explanations.length / 3),
      item = (W - 48) / 3
    svg = svg.replace(
      'height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '"',
      'height="' +
        (H + 28 * rows + 18) +
        '" viewBox="0 0 ' +
        W +
        ' ' +
        (H + 28 * rows + 18) +
        '"',
    )
    rect(0, H, W, 28 * rows + 18, '#f0f5fa')
    explanations.forEach((s, i) =>
      text(
        24 + (i % 3) * item,
        H + 26 + Math.floor(i / 3) * 28,
        s,
        14,
        ink,
        400,
        'start',
      ),
    )
  }
  for (const { label, x, y, w, h, heading } of groups) {
    rect(x, y, w, h, '#fafcfe', '#849bb2', 'rx="9" stroke-dasharray="4 4"')
    text(
      heading?.[0] ?? x + 12,
      heading?.[1] ?? y + 19,
      label,
      13,
      '#506882',
      700,
      'start',
    )
  }
  for (const [
    k,
    { x, y, w, h, label, sub, type, symbolType, longSide },
  ] of Object.entries(nodes)) {
    const X = x + w / 2,
      Y = y + h / 2
    svg += '<g id="node-' + k + '">'
    const fill =
      {
        fifo: '#edf3fa',
        module: '#e1f3f0',
        switch: '#fff0d9',
        control: '#eeeaf8',
        register: '#eaf2ff',
        compute: '#fff1de',
        port: '#f1f5f9',
      }[type] || '#eef4fa'
    if (symbolType === 'selector' || symbolType === 'distributor') {
      const textSpan = Math.max(width(label, 12), width(sub, 11))
      const inset = Math.max(0, Math.min(9, (w - textSpan - 10) / 2))
      const side = longSide ?? (symbolType === 'selector' ? 'W' : 'E')
      const bevel = {
        W: [
          [x, y],
          [x + w, y + inset],
          [x + w, y + h - inset],
          [x, y + h],
        ],
        E: [
          [x, y + inset],
          [x + w, y],
          [x + w, y + h],
          [x, y + h - inset],
        ],
        N: [
          [x, y],
          [x + w, y],
          [x + w - inset, y + h],
          [x + inset, y + h],
        ],
        S: [
          [x + inset, y],
          [x + w - inset, y],
          [x + w, y + h],
          [x, y + h],
        ],
      }[side]
      for (const route of routes) {
        const p =
          route.src?.instance_id === k
            ? route.pts[0]
            : route.dst?.instance_id === k
              ? route.pts.at(-1)
              : null
        if (!p) continue
        const [px, py] = p
        const vertical = px === x || px === x + w
        const intersections = bevel.flatMap(([a, b], i) => {
          const [u, v] = bevel[(i + 1) % bevel.length]
          const t = vertical ? (py - b) / (v - b) : (px - a) / (u - a)
          return Number.isFinite(t) && t >= 0 && t <= 1
            ? [[a + (u - a) * t, b + (v - b) * t]]
            : []
        })
        intersections.sort(
          (a, b) =>
            Math.hypot(a[0] - px, a[1] - py) - Math.hypot(b[0] - px, b[1] - py),
        )
        const edge = intersections[0]
        if (edge && Math.hypot(edge[0] - px, edge[1] - py) > 0.05)
          path([p, edge], ink, 1.25)
      }
      svg +=
        '<polygon points="' +
        bevel.join(' ') +
        '" fill="' +
        fill +
        '" stroke="' +
        ink +
        '" stroke-width="1.6"/>'
    } else rect(x, y, w, h, fill, ink, 'stroke-width="1.6"')
    if (type === 'fifo')
      for (let j of [5, 10])
        path(
          [
            [x + j, y],
            [x + j, y + h],
          ],
          ink,
          1,
        )
    if (type === 'register')
      path(
        [
          [x + 6, y + h],
          [x + 12, y + h - 8],
          [x + 18, y + h],
        ],
        ink,
        1.4,
      )
    if (type === 'module')
      path(
        [
          [x + 5, y + 1],
          [x + 5, y + h - 1],
        ],
        '#178177',
        3,
      )
    if (!symbolType && (type === 'switch' || type === 'control')) {
      let t = label.includes('demux') || label.includes('ID')
      const p = [
        [-10, -6],
        [10, -10],
        [10, 10],
        [-10, 6],
        [-10, -6],
      ]
      if (h > 76)
        path(
          p.map(([u, v]) => [X + (t ? u : -u), Y - 28 + v]),
          '#8c5422',
          2,
        )
      else
        path(
          p.map(([u, v]) => [x + 16 + (t ? u : -u) * 0.65, Y + v]),
          '#8c5422',
          1.6,
        )
    }
    const cx =
      X +
      (type === 'fifo'
        ? 5
        : !symbolType && (type === 'switch' || type === 'control') && h <= 76
          ? 11
          : 0)
    text(cx, Y + (sub ? -7 : 4), label, 12, ink, 700)
    if (sub) text(cx, Y + 7, sub, 11, '#35506c')
    svg += '</g>'
  }
  const badges = []
  for (const { k, pts, bits, color, badge, stroke } of routes) {
    const idx = steps.findIndex(([ids]) => ids.split(' ').includes(k))
    const wait =
      idx >= 0 &&
      ((op === 'Conflict' && k === 'in1') ||
        (op === 'Contest' && ['headL', 'beat1'].includes(k)))
    const active = idx >= 0
    const c = active
      ? wait
        ? '#bb5317'
        : '#00766a'
      : op
        ? '#bbc6d2'
        : data.monochrome
          ? ink
          : (data.palette ?? colors)[color]
    const width = active
      ? data.busCap
        ? 3.5
        : 4
      : (stroke ?? Math.min(data.busCap ?? 3.3, 1 + Math.log2(bits) / 5))
    svg +=
      '<g data-net="' +
      k +
      '" data-width="' +
      bits +
      '"><title>' +
      k +
      ' · ' +
      bits +
      ' bit</title>'
    path(pts, 'white', width + 3)
    path(
      pts,
      c,
      width,
      (wait ? 'stroke-dasharray="6 4" ' : '') +
        (active && data.operationNumberOnly ? 'stroke-opacity=".82"' : ''),
    )
    const [x, y] = pts.at(-1),
      [u, v] = pts.at(-2),
      dx = Math.sign(x - u),
      dy = Math.sign(y - v)
    if (wait)
      path(
        [
          [x - 6 * dx - 7 * dy, y - 6 * dy - 7 * dx],
          [x - 6 * dx + 7 * dy, y - 6 * dy + 7 * dx],
        ],
        c,
        4,
      )
    else
      svg +=
        '<polygon fill="' +
        c +
        '" points="' +
        [
          [x, y],
          [x - 10 * dx - 5 * dy, y - 10 * dy - 5 * dx],
          [x - 10 * dx + 5 * dy, y - 10 * dy + 5 * dx],
        ].join(' ') +
        '"/>'
    const segments = pts
      .slice(1)
      .map(([a, b], i) => [pts[i][0], pts[i][1], a, b])
    let [a, b, e, f] = segments.sort(
      ([a, b, e, f], [i, j, l, m]) =>
        Math.abs(l - i) + Math.abs(m - j) - Math.abs(e - a) - Math.abs(f - b),
    )[0]
    let X = (a + e) / 2,
      Y = (b + f) / 2
    if (scope === 'L2C' && /^(req|rsp|cmd|fill)\d/.test(k)) {
      X = ['req', 'fill'].includes(k.slice(0, -1)) ? 468 : 682
      Y = k.startsWith('req') || k.startsWith('fill') ? y : pts[0][1]
    }
    if (scope === 'DMA2' && k.startsWith('ticket') && pts.length === 2) X = 342
    if (scope === 'Bank' && k === 'allocate') Y = 262
    if (scope === 'Ingress' && k === 'push1') {
      X = 426
      Y = 338
    }
    if (badge) [X, Y] = badge
    badges.push([
      X,
      Y,
      active
        ? wait
          ? 'HOLD'
          : data.operationNumberOnly
            ? String(idx + 1)
            : String(idx + 1) + ' · ' + bits
        : String(bits),
      c,
      active,
    ])
    svg += '</g>'
  }
  for (const [x, y] of dots)
    svg += '<circle cx="' + x + '" cy="' + y + '" r="5" fill="' + ink + '"/>'
  for (const [x, y, s, c, on] of badges) {
    const w = s.length * 8 + 8
    rect(x - w / 2, y - 9, w, 18, on ? c : 'white', 'none', 'rx="4"')
    text(x, y + 4.5, s, 13, on ? 'white' : c, 700)
  }
  svg += '</svg>'
  save(file + '.svg', svg)
  save(
    file + '.png',
    new Resvg(svg, {
      font: {
        defaultFontFamily: 'Arial',
        loadSystemFonts: !fontFiles.length,
        fontFiles,
      },
      fitTo: { mode: 'zoom', value: 1.5 },
    })
      .render()
      .asPng(),
  )
}
