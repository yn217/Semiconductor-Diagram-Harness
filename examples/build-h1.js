import { mkdirSync, writeFileSync } from 'node:fs'
const revision = 'h1-v1',
  modules = [],
  plans = {}
const descriptions = {
  tag: [
    40,
    ['ram', 'Tag RAM', 'memory', 56],
    ['capture', 'Tag FF', 'register', 56],
    ['compare', 'Tag compare', 'compute', 8],
    ['result', 'Status FF', 'register', 8],
  ],
  data: [
    12,
    ['ram', 'Data RAM', 'memory', 576],
    ['capture', 'Code FF', 'register', 576],
    ['ecc', 'ECC decode', 'compute', 512],
    ['result', 'Line FF', 'register', 512],
  ],
  miss: [
    40,
    ['match', 'Miss CAM', 'memory', 48],
    ['allocate', 'Slot allocate', 'compute', 48],
    ['mshr', 'MSHR', 'memory', 48],
    ['request', 'Miss FIFO', 'fifo', 48],
  ],
  refill: [
    512,
    ['buffer', 'Refill FIFO', 'fifo', 512],
    ['encode', 'ECC encode', 'compute', 576],
    ['pack', 'Line pack', 'compute', 576],
    ['write', 'Write FF', 'register', 576],
  ],
  writeback: [
    576,
    ['victim', 'Victim RAM', 'memory', 576],
    ['decode', 'ECC decode', 'compute', 512],
    ['queue', 'WB FIFO', 'fifo', 512],
    ['send', 'Send FF', 'register', 512],
  ],
  ticket: [
    16,
    ...[1, 2, 3].map((i) => ['ff' + i, 'ID FF' + i, 'register', 16]),
  ],
  address: [
    40,
    ...[1, 2, 3].map((i) => ['ff' + i, 'PA FF' + i, 'register', 40]),
  ],
}
const rows = Object.keys(descriptions)
function moduleDef(id) {
  const m = {
    id,
    name: 'L2  /  ' + id,
    instances: [],
    ports: [],
    nets: [],
    groups: [],
  }
  modules.push(m)
  plans[id] = {
    schema_version: '0.1',
    circuit_revision: revision,
    id,
    centers: {},
    via: {},
    pins: {},
  }
  return m
}
function node(m, id, type, label, x, y) {
  const n = { id, type, label, ports: [] }
  if (type === 'register') n.clock_domain = 'core'
  m.instances.push(n)
  plans[m.id].centers[id] = [x, y]
  return n
}
function wire(m, a, b, p, q, w) {
  const port = { width_bits: w, kind: 'data' }
  ;(a ?? m).ports.push({ ...port, id: p, direction: a ? 'out' : 'in' })
  ;(b ?? m).ports.push({ ...port, id: q, direction: b ? 'in' : 'out' })
  const id = (a?.id ?? 'in') + '_' + p
  m.nets.push({
    id,
    kind: 'data',
    physical_width_bits: w,
    payload_width_bits: w,
    source: { instance_id: a?.id ?? null, port_id: p },
    sinks: [{ instance_id: b?.id ?? null, port_id: q }],
  })
  return id
}
function leaf(id) {
  const m = moduleDef(id),
    [initial, ...parts] = descriptions[id]
  const plan = plans[id]
  let a = null,
    w = initial
  plan.centers['boundary_in' + id] = [0, 0]
  for (const [i, [name, label, type, width]] of parts.entries()) {
    const b = node(m, name, type, label, (i + 1) * 168, 0)
    wire(m, a, b, a ? 'q' : 'in' + id, 'd', w)
    w = width
    a = b
  }
  wire(m, a, null, 'q', 'out' + id, w)
  plan.centers['boundary_out' + id] = [(parts.length + 1) * 168, 0]
  m.groups.push({
    id: 'pipe',
    label: id + ' path',
    member_ids: m.instances.map((n) => n.id),
    parent_module_id: id,
    reason: 'One bank channel',
  })
  return { id, channels: [id] }
}
function wrap(id, ...items) {
  const m = moduleDef(id),
    plan = plans[id],
    channels = items.flatMap((i) => i.channels)
  let offset = 0
  for (const item of items) {
    const cy = (offset + (item.channels.length - 1) / 2) * 64
    const n = node(m, item.id, 'module', item.id, 0, cy)
    n.module_ref = item.id
    for (const channel of item.channels) {
      const y = offset++ * 64,
        p = 'in' + channel,
        q = 'out' + channel
      plan.centers['boundary_' + p] = [-210, y]
      plan.centers['boundary_' + q] = [210, y]
      plan.pins[n.id + '.' + p] = { side: 'left', offset: y - cy }
      plan.pins[n.id + '.' + q] = { side: 'right', offset: y - cy }
      wire(m, null, n, p, p, descriptions[channel][0])
      wire(m, n, null, q, q, descriptions[channel].at(-1)[3])
    }
  }
  return { id, channels }
}
wrap(
  'bank',
  wrap('lookup', wrap('arrays', leaf('tag'), leaf('data')), leaf('miss')),
  wrap('service', leaf('refill'), leaf('writeback')),
  wrap('context', leaf('ticket'), leaf('address')),
)
const root = moduleDef('L2'),
  plan = plans.L2
const issue = node(root, 'issue', 'switch', 'Issue', -205, 0),
  arb = node(root, 'arb', 'switch', 'Arbiter', 205, 0)
const comparisons = [],
  ops = { Read: [], Refill: [] }
for (let i = 0; i < 4; i++) {
  const id = 'bank' + i,
    cy = (i - 1.5) * 336
  const n = node(root, id, 'module', 'Bank ' + i, 0, cy)
  n.module_ref = 'bank'
  n.parameters = { BANK_ID: i, LINE: 512 }
  n.generate_index = i
  for (const [j, s] of rows.entries()) {
    const offset = (j - 3) * 44,
      y = cy + offset,
      p = 'in' + s,
      q = 'out' + s,
      k = id + '_' + s
    plan.pins['issue.' + k] = { side: 'right', offset: y }
    plan.pins['arb.' + k] = { side: 'left', offset: y }
    plan.pins[id + '.' + p] = { side: 'left', offset }
    plan.pins[id + '.' + q] = { side: 'right', offset }
    const a = wire(root, issue, n, k, p, descriptions[s][0])
    const b = wire(root, n, arb, q, k, descriptions[s].at(-1)[3])
    if (i === 0 && ['tag', 'data'].includes(s)) ops.Read.push([a, b])
    if (i === 1 && s === 'refill') ops.Refill.push([a, b])
  }
  comparisons.push({
    id: 'sync' + i,
    start: 'L2/issue',
    end: 'L2/arb',
    inputs: [id + '_ticket', id + '_address'],
    launch_ports: [id + '_ticket', id + '_address'],
    through: 'L2/' + id + '/context',
    clock_domain: 'core',
    transaction: 'Bank ' + i + ' request',
    condition: 'Accepted on same edge, no stall',
    expected: 3,
  })
}
for (const m of [root, ...modules.filter((m) => m.id === 'bank')]) {
  for (const p of m === root
    ? root.instances.filter((n) => n.module_ref).flatMap((n) => n.ports)
    : m.ports)
    if (['inrefill', 'outdata', 'outwriteback'].includes(p.id))
      p.width_parameter = 'LINE'
}
const operations = {}
for (const [k, pairs] of Object.entries(ops))
  operations[k] = [0, 1].map((i) => [
    pairs.map((pair) => pair[i]).join(' '),
    i ? 'Present response candidates' : 'Issue bank request',
  ])
const circuit = {
  schema_version: '0.1',
  revision,
  source: 'Synthetic L2 / docs/25-h1.md',
  assumptions: [
    'Independent bank channels. Control and SRAM commit are outside this model.',
  ],
  top_module_id: 'L2',
  modules,
  expansion: { partial: ['L2/bank0', 'L2/bank1'], comparisons },
}
delete plans.L2
const placement = { ...plan, modules: plans }
mkdirSync('examples/h1', { recursive: true })
for (const [name, value] of Object.entries({ circuit, placement, operations }))
  writeFileSync(
    'examples/h1/' + name + '.json',
    JSON.stringify(value, null, 2) + '\n',
  )
