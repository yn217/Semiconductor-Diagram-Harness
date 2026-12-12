import { mkdirSync, writeFileSync } from 'node:fs'
const m = {
  id: 'dot',
  name: 'Vector MAC   /   shared coefficient and reduction',
  instances: [],
  ports: [],
  groups: [],
  nets: [],
}
const circuit = {
  schema_version: '0.1',
  revision: 'dot1',
  source: 'Synthetic signed MAC / docs/26-vector-detail.md',
  assumptions: [
    'Common clock and bank select. Accumulators cleared before first product.',
  ],
  top_module_id: m.id,
  modules: [m],
}
const placement = {
  schema_version: '0.1',
  id: 'fixed',
  circuit_revision: 'dot1',
  centers: {},
  pins: {},
  via: {},
}
const P = placement
function node(id, label, type, x, y, detail) {
  const n = { id, label, type, ports: [] }
  if (detail) n.detail = detail
  if (type === 'register') n.clock_domain = 'core'
  m.instances.push(n)
  P.centers[id] = [x, y]
  return n
}
function net(id, width, a, targets, via = [], kind = 'data') {
  const port = { width_bits: width, kind }
  a.ports.push({ ...port, id: 'q' + id, direction: 'out' })
  const sinks = targets.map(([b, p, side, offset = 0]) => {
    b.ports.push({ ...port, id: p, direction: 'in' })
    if (side) P.pins[b.id + '.' + p] = { side, offset }
    return { instance_id: b.id, port_id: p }
  })
  m.nets.push({
    id,
    kind,
    physical_width_bits: width,
    payload_width_bits: width,
    source: { instance_id: a.id, port_id: 'q' + id },
    sinks,
  })
  if (via.length) P.via[id] = via
}
const source = node('coeff', 'Coeff FF', 'register', 164, -109)
const banks = node('mode', 'Bank bit', 'register', 8, -109)
const mux = [],
  mul = [],
  acc = [],
  add = []
const pairs = [0, 1].map((i) =>
  node('pair' + i, 'ADD', 'compute', 790, 104 + i * 416, '41 bit'),
)
for (let i = 0; i < 4; i++) {
  const y = i * 208
  const a = node('a' + i, 'RAM A' + i, 'memory', 0, y - 34)
  const b = node('b' + i, 'RAM B' + i, 'memory', 0, y + 34)
  const s = node('sel' + i, 'Input', 'switch', 148, y)
  s.gate = 'SEL'
  s.select = {
    signal: 'mode',
    meaning: 'Select local RAM B when high',
    zero: 'a',
    one: 'b',
  }
  mux.push(s)
  const t = node('mul' + i, 'MUL ' + i, 'compute', 319, y, '16 x 16')
  mul.push(t)
  const p = node('prod' + i, 'P' + i, 'register', 424, y, '32 bit')
  const h = node('sum' + i, 'ADD', 'compute', 534, y, '40 bit')
  add.push(h)
  const r = node('acc' + i, 'Acc ' + i, 'register', 639, y, '40 bit')
  acc.push(r)
  m.groups.push({
    id: 'lane' + i,
    label: 'Lane ' + i,
    parent_module_id: 'dot',
    member_ids: [a, b, s, t, p, h, r].map((x) => x.id),
    reason: 'Local accumulation',
  })
  net(
    'a' + i,
    16,
    a,
    [[s, 'a']],
    [
      [76, y - 34],
      [76, y - 8],
    ],
  )
  net(
    'b' + i,
    16,
    b,
    [[s, 'b']],
    [
      [76, y + 34],
      [76, y + 8],
    ],
  )
  net('operand' + i, 16, s, [[t, 'operand', 'left']])
  net('product' + i, 32, t, [[p, 'd']])
  net('extended' + i, 32, p, [[h, 'product', 'left']])
  net('next' + i, 40, h, [[r, 'd']])
}
net(
  'mode',
  1,
  banks,
  mux.map((n) => [n, 'sel']),
  [],
  'control',
)
net(
  'weight',
  16,
  source,
  [3, 2, 1, 0].map((i) => [mul[i], 'w', 'top']),
  [
    [235, -109],
    [235, 3 * 208 - 71],
    [319, 3 * 208 - 71],
  ],
)
for (let i = 0; i < 4; i++) {
  const y = 208 * i,
    j = i % 2 ? -1 : 1
  net(
    'total' + i,
    40,
    acc[i],
    [
      [pairs[i >> 1], j === 1 ? 'a' : 'b', 'left', -j * 9],
      [add[i], 'prev', 'bottom'],
    ],
    [
      [719, y],
      [719, y + j * 95],
    ],
  )
}
const sum = node('total', 'ADD', 'compute', 922, 312, '42 bit')
for (const [i, pair] of pairs.entries())
  net(
    'partial' + i,
    41,
    pair,
    [[sum, i ? 'b' : 'a', 'left', i ? 9 : -9]],
    [
      [852, 104 + 416 * i],
      [852, 312 + (i ? 9 : -9)],
    ],
  )
const shift = node('scale', 'ASR', 'compute', 1035, 312, '42 bit'),
  sat = node('sat', 'SAT', 'compute', 1035, 422, '16 bit'),
  out = node('result', 'Output', 'register', 1035, 530)
net('sum', 42, sum, [[shift, 'x']])
net('scale', 42, shift, [[sat, 'x']])
net('clip', 16, sat, [[out, 'd']])
const all = (s) => [0, 1, 2, 3].map((i) => s + i).join(' ')
const totals = (feedback) =>
  [0, 1, 2, 3]
    .map(
      (i) =>
        'total' +
        i +
        '@' +
        (feedback
          ? 'sum' + i + '.prev'
          : 'pair' + (i >> 1) + '.' + (i % 2 ? 'b' : 'a')),
    )
    .join(' ')
const operations = {
  Accumulate: [
    [all('a'), 'Read local A'],
    [all('operand') + ' weight', 'Supply operands'],
    [all('product'), 'Register products'],
    [all('extended') + ' ' + totals(true), 'Present product and previous sum'],
    [all('next'), 'Update accumulators'],
  ],
  Reduce: [
    [totals(false), 'Present four sums'],
    ['partial0 partial1', 'Combine pair sums'],
    ['sum', 'Shift full sum'],
    ['scale', 'Limit to signed 16 bits'],
    ['clip', 'Store output'],
  ],
}
mkdirSync('examples/detail', { recursive: true })
for (const [name, value] of Object.entries({ circuit, placement, operations }))
  writeFileSync(
    'examples/detail/' + name + '.json',
    JSON.stringify(value, null, 2) + '\n',
  )
