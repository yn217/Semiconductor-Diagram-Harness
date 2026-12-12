import { writeFileSync, mkdirSync } from 'node:fs'
import { json } from '../harness/model.js'

const port = (id, direction, width_bits, kind = 'data') => ({
  id,
  direction,
  kind,
  width_bits,
})
const input = (name, bits) => port(name, 'in', bits)
const output = (name, bits) => port(name, 'out', bits)
const rst = port('rst', 'in', 1, 'reset')
const node = (id, type, label, detail, ports) => ({
  id,
  type,
  label,
  detail,
  ports,
})
const ref = (id, label, def) => ({
  ...node(id, 'module', label, def.id, def.ports),
  module_ref: def.id,
})
function net(id, width, src, ...targets) {
  function endpoint(s) {
    const [name, port_id] = s.split('.')
    return { instance_id: name === '@' ? null : name, port_id }
  }
  return {
    id,
    kind: id === 'reset' ? 'reset' : 'data',
    source: endpoint(src),
    sinks: targets.map(endpoint),
    payload_width_bits: width,
    physical_width_bits: width,
  }
}
function group(parent_module_id, id, label, member_ids, reason) {
  return { parent_module_id, id, label, member_ids, reason }
}
const memory = {
  id: 'operandRAM',
  name: 'Local operand buffer',
  black_box: true,
  ports: [output('pair', 32)],
  instances: [],
  groups: [],
  nets: [],
}
const mac = {
  id: 'macPipe',
  name: 'Signed MAC   /   Accumulation pipeline',
  ports: [input('pair', 32), output('acc', 32), rst],
  instances: [
    node('mul', 'compute', 'MUL', '16 x 16', [
      input('pair', 32),
      output('p', 32),
    ]),
    node('add', 'compute', 'ADD', 'wrap 32', [
      input('p', 32),
      input('prev', 32),
      output('sum', 32),
    ]),
    node('ff', 'register', 'Acc FF', '32 bit', [
      input('sum', 32),
      output('q', 32),
      rst,
    ]),
  ],
  nets: [
    net('packed', 32, '@.pair', 'mul.pair'),
    net('prod', 32, 'mul.p', 'add.p'),
    net('next', 32, 'add.sum', 'ff.sum'),
    net('state', 32, 'ff.q', '@.acc', 'add.prev'),
    net('reset', 1, '@.rst', 'ff.rst'),
  ],
  groups: [
    group(
      'macPipe',
      'stateGroup',
      'Accumulator',
      ['add', 'ff'],
      'State and update logic',
    ),
  ],
}
const tile = {
  id: 'tile',
  name: 'Compute tile   /   Signed result',
  ports: [input('pair', 32), output('result', 16), rst],
  instances: [
    ref('pipe', 'MAC pipeline', mac),
    node('clip', 'compute', 'Saturate', '32 to 16', [
      input('value', 32),
      output('out', 16),
    ]),
    node('outFF', 'register', 'Result FF', '16 bit', [
      input('value', 16),
      output('q', 16),
      rst,
    ]),
  ],
  nets: [
    net('args', 32, '@.pair', 'pipe.pair'),
    net('partial', 32, 'pipe.acc', 'clip.value'),
    net('limited', 16, 'clip.out', 'outFF.value'),
    net('result', 16, 'outFF.q', '@.result'),
    net('reset', 1, '@.rst', 'pipe.rst', 'outFF.rst'),
  ],
  groups: [
    group(
      'tile',
      'writeback',
      'Writeback',
      ['clip', 'outFF'],
      'Limit precision and latch output',
    ),
    {
      ...group(
        'tile',
        'arithmetic',
        'Arithmetic',
        ['pipe', 'clip'],
        'Alternate classification of arithmetic',
      ),
      display: false,
    },
  ],
}
const top = {
  id: 'cluster',
  name: 'Dual tile   /   Signed dot products',
  ports: [output('sum', 17), rst],
  instances: [
    node('add', 'compute', 'ADD', '17 bit', [
      input('a', 16),
      input('b', 16),
      output('sum', 17),
    ]),
  ],
  nets: [
    net('sum', 17, 'add.sum', '@.sum'),
    net('reset', 1, '@.rst', 'tile0.rst', 'tile1.rst'),
  ],
  groups: [],
}
for (const i of [0, 1]) {
  top.instances.push(
    ref('ram' + i, 'RAM ' + i, memory),
    ref('tile' + i, 'Tile ' + i, tile),
  )
  top.nets.push(
    net('read' + i, 32, 'ram' + i + '.pair', 'tile' + i + '.pair'),
    net('lane' + i, 16, 'tile' + i + '.result', 'add.' + (i ? 'b' : 'a')),
  )
  top.groups.push(
    group(
      'cluster',
      'lane' + i,
      'Lane ' + i,
      ['ram' + i, 'tile' + i],
      'Private operand source and compute tile',
    ),
  )
}
const circuit = {
  schema_version: '0.1',
  revision: 'tile1',
  source: 'Synthetic two-tile review example',
  top_module_id: top.id,
  assumptions: [
    'Packed signed 16-bit operand pairs. MAC wraps at 32 bits. Each tile clamps to 16 signed bits before final addition.',
    'Reset clears state. Memory internals, timing and clock distribution are outside this view.',
  ],
  modules: [top, tile, mac, memory],
}
const plan = (id, centers) => ({
  schema_version: '0.1',
  id,
  circuit_revision: 'tile1',
  auto: true,
  centers,
  via: {},
})
const placement = plan('cluster_view', {
  ram0: [0, 0],
  tile0: [150, 0],
  ram1: [0, 124],
  tile1: [150, 124],
  add: [322, 62],
  boundary_sum: [466, 62],
})
placement.pins = {
  'add.a': { side: 'left', offset: -10 },
  'add.b': { side: 'left', offset: 10 },
}
placement.modules = {
  tile: plan('tile_view', {
    boundary_pair: [0, 0],
    pipe: [165, 0],
    clip: [330, 0],
    outFF: [330, 112],
    boundary_result: [165, 112],
  }),
  macPipe: plan('pipe_view', {
    boundary_pair: [0, 0],
    mul: [132, 0],
    add: [266, 0],
    ff: [406, 0],
    boundary_acc: [558, 0],
  }),
}
const operations = {
  Compute: [
    ['read0 read1', 'Fetch both operand pairs'],
    ['lane0 lane1', 'Read registered tile results'],
    ['sum', 'Combine signed results'],
  ],
}
const dir = new URL('tile/', import.meta.url)
operations['tile/Writeback'] = [
  ['args', 'Accept packed operands'],
  ['partial', 'Clamp the accumulator'],
  ['limited', 'Latch the signed result'],
  ['result', 'Return the registered value'],
]
operations['macPipe/Accumulate'] = [
  ['packed', 'Read the signed pair'],
  ['prod', 'Multiply the two operands'],
  ['next', 'Register the updated sum'],
  ['state', 'Return the value and feed it back'],
]
mkdirSync(dir, { recursive: true })
for (const [name, v] of Object.entries({ circuit, placement, operations }))
  writeFileSync(new URL(name + '.json', dir), json(v))
