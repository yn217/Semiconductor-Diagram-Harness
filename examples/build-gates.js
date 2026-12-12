import { mkdirSync, writeFileSync } from 'node:fs'
export function fixture(short = false) {
  const m = {
    id: 'mask',
    name: 'Mask combine  /  32 parallel bits',
    instances: [],
    nets: [],
    ports: [],
    groups: [],
    pipelines: [],
  }
  const revision = short ? 'mask-short' : 'mask-v1'
  const circuit = {
    schema_version: '0.1',
    revision,
    source: 'Synthetic mask datapath / docs/24-gates.md',
    assumptions: [
      '32 bit lanes, same transaction at launch. Mode is stable during transfer. Positive-edge D flip-flops.',
    ],
    top_module_id: m.id,
    modules: [m],
  }
  const placement = {
    schema_version: '0.1',
    id: 'fixed',
    circuit_revision: revision,
    centers: {},
    via: {},
    pins: {},
  }
  function node(id, gate, x, y) {
    const type = !gate
      ? 'interface'
      : gate === 'SEL'
        ? 'switch'
        : gate === 'DFF'
          ? 'register'
          : 'compute'
    const n = { id, type, label: id, ports: [] }
    // Launch and Result are the circuit's external inputs and output.
    if (!gate) n.external_ports = true
    if (gate) n.gate = gate
    if (type === 'register') n.clock_domain = 'core'
    m.instances.push(n)
    placement.centers[id] = [x, y]
    return n
  }
  function wire(a, b, port = 'd', via = [], control = false) {
    const id = control ? 'mode' : a.id + '_' + b.id
    const from = 'q' + a.ports.length
    const width_bits = control ? 1 : 32,
      kind = control ? 'control' : 'data'
    a.ports.push({ id: from, direction: 'out', width_bits, kind })
    b.ports.push({ id: port, direction: 'in', width_bits, kind })
    m.nets.push({
      id,
      source: { instance_id: a.id, port_id: from },
      sinks: [{ instance_id: b.id, port_id: port }],
      kind,
      physical_width_bits: width_bits,
      payload_width_bits: width_bits,
    })
    if (via.length) placement.via[id] = via
    return id
  }
  const input = node('Launch', null, 0, 0),
    lanes = [],
    steps = [[], [], [], [], [], [], [], []]
  for (let i = 0; i < 4; i++) {
    const y = i * 112 - 168
    let a = node('term' + i, ['AND', 'OR', 'XOR', 'AND'][i], 248, y)
    for (const j of [-1, 1]) {
      const ky = y + 28 * j
      const inv = node('inv' + i + (j < 0 ? 'a' : 'b'), 'NOT', 120, ky)
      placement.pins['Launch.q' + input.ports.length] = {
        side: 'right',
        offset: ky,
      }
      steps[0].push(wire(input, inv))
      steps[1].push(
        wire(inv, a, j < 0 ? 'a' : 'b', [
          [182, ky],
          [182, y + 8 * j],
        ]),
      )
    }
    for (let s = 1; s <= 3; s++) {
      if (short && i === 3 && s === 3) continue
      const ff = node('p' + i + 'r' + s, 'DFF', 248 + 112 * s, y)
      steps[s + 1].push(wire(a, ff))
      a = ff
    }
    lanes.push(a)
  }
  const mux = node('choose', 'SEL', 856, 0)
  mux.select = {
    signal: 'mode',
    meaning: 'High selects upper pair, low selects lower pair',
    one: 'upper',
    zero: 'lower',
  }
  wire(input, mux, 'sel', [], true)
  for (const j of [-1, 1]) {
    const gate = node(
      j < 0 ? 'pairA' : 'pairB',
      j < 0 ? 'NAND' : 'NOR',
      718,
      112 * j,
    )
    for (const i of [-1, 1]) {
      const y = 112 * j
      steps[5].push(
        wire(lanes.shift(), gate, i < 0 ? 'a' : 'b', [
          [650, y + 56 * i],
          [650, y + 8 * i],
        ]),
      )
    }
    steps[6].push(
      wire(gate, mux, j < 0 ? 'upper' : 'lower', [
        [795, 112 * j],
        [795, 8 * j],
      ]),
    )
  }
  const inv = node('complement', 'NOT', 969, 0)
  steps[7].push(wire(mux, inv))
  const out = node('Result', null, 1080, 0)
  steps.push([wire(inv, out)])
  for (const end of ['pairA', 'pairB', 'choose'])
    m.pipelines.push({
      id: 'check_' + end,
      start: 'Launch',
      end,
      clock_domain: 'core',
      condition: 'Mode stable, all lanes enabled',
      transaction: 'Same mask input vector',
      expected: 3,
    })
  const captions = [
    'Input words',
    'Complemented words',
    'Terms to first bank',
    'First to second bank',
    'Second to third bank',
    'Registered terms to pair gates',
    'Pair outputs to selector',
    'Selected word',
    'Complemented result',
  ]
  const operations = {}
  for (const [op, k] of [
    ['High', 0],
    ['Low', 1],
  ]) {
    const ids = new Set([
      'Launch',
      'choose',
      'complement',
      'Result',
      k ? 'pairB' : 'pairA',
    ])
    for (let i = 2 * k; i < 2 * k + 2; i++)
      for (const name of [
        'inv' + i + 'a',
        'inv' + i + 'b',
        'term' + i,
        'p' + i + 'r1',
        'p' + i + 'r2',
        'p' + i + 'r3',
      ])
        ids.add(name)
    operations[op] = steps
      .map((s, i) => [
        s.filter((id) => id.split('_').every((x) => ids.has(x))).join(' '),
        captions[i],
      ])
      .filter(([s]) => s)
  }
  return { circuit, placement, operations }
}
for (const short of [false, true]) {
  const folder = 'examples/' + (short ? 'gates-short' : 'gates')
  mkdirSync(folder, { recursive: true })
  for (const [file, obj] of Object.entries(fixture(short)))
    writeFileSync(
      folder + '/' + file + '.json',
      JSON.stringify(obj, null, 2) + '\n',
    )
}
