// Original illustrative datapaths. Regenerate inputs with node examples/build.js.
import { mkdirSync, writeFileSync } from 'node:fs'
import { json } from '../harness/model.js'

function example(id, name) {
  const top = { id, name, instances: [], ports: [], nets: [], groups: [] }
  const circuit = {
    schema_version: '0.1',
    revision: 'demo1',
    source: 'Synthetic example / ' + id,
    assumptions: [
      'Illustrative widths and depths. Timing, control details and physical dimensions unspecified.',
    ],
    top_module_id: id,
    modules: [top],
  }
  const plan = {
    schema_version: '0.1',
    id: id + '_plan',
    circuit_revision: circuit.revision,
    centers: {},
    via: {},
  }
  function node(id, type, label, detail, x, y) {
    top.instances.push({
      id,
      type,
      label,
      ...(detail ? { detail } : {}),
      ports: [],
    })
    if (x !== undefined) plan.centers[id] = [x, y]
  }
  const pending = []
  function net(id, from, to, w, kind = 'data', via = []) {
    function endpoint(instance_id, direction) {
      const port_id = direction + '_' + id
      top.instances
        .find((n) => n.id === instance_id)
        .ports.push({ id: port_id, direction, kind, width_bits: w })
      return { instance_id, port_id }
    }
    pending.push(() => {
      top.nets.push({
        id,
        source: endpoint(from, 'out'),
        sinks: [to].flat().map((target) => endpoint(target, 'in')),
        kind,
        payload_width_bits: w,
        physical_width_bits: w,
      })
    })
    if (via.length) plan.via[id] = via
  }
  function group(id, label, reason, ...member_ids) {
    top.groups.push({ id, label, reason, member_ids, parent_module_id: top.id })
  }
  function save(operations) {
    pending.forEach((connect) => connect())
    const dir = new URL(id + '/', import.meta.url)
    mkdirSync(dir, { recursive: true })
    for (const [name, data] of Object.entries({
      circuit,
      ...(Object.keys(plan.centers).length ? { placement: plan } : {}),
      operations,
    }))
      writeFileSync(new URL(name + '.json', dir), json(data))
  }
  return { node, net, group, save, plan }
}
{
  const { node, net, group, save } = example(
    'cache',
    'L2 slice   /   Lookup and refill',
  )
  node('req', 'interface', 'Request', 'PA [39:0]', 0, 0)
  node('idx', 'compute', 'Address split', 'tag / set', 155, 0)
  node('tag', 'memory', 'Tag SRAM', '1K x 24   1R', 315, 0)
  node('match', 'control', 'Tag compare', '24 bit', 475, 0)
  node('bank', 'memory', 'Data SRAM', '1K x 512   1R1W', 155, 120)
  node('out', 'register', 'Response FF', '512 bit', 0, 120)
  node('miss', 'fifo', 'MSHR', '40 x 8', 475, 120)
  node('mem', 'interface', 'Refill port', 'line / address', 315, 120)
  net('pa', 'req', 'idx', 40, 'address')
  net('setTag', 'idx', 'tag', 10, 'address')
  net('stored', 'tag', 'match', 24)
  net('requested', 'idx', 'match', 24, 'address', [
    [155, -72],
    [475, -72],
  ])
  net('setData', 'idx', 'bank', 10, 'address')
  net('line', 'bank', 'out', 512)
  net('allocate', 'req', 'miss', 40, 'address', [
    [0, -122],
    [567, -122],
    [567, 120],
  ])
  net('missAddr', 'miss', 'mem', 40, 'address')
  net('refill', 'mem', 'bank', 512)
  net('hit', 'match', 'out', 1, 'control')
  group('lookup', 'Tag lookup', 'Read and compare tag', 'tag', 'match')
  group('return', 'Read data', 'Line storage and response', 'out', 'bank')
  group('refilling', 'Miss handling', 'Track outstanding lines', 'miss', 'mem')
  save({
    Read: [
      ['pa', 'Decode request'],
      ['setTag setData', 'Read both arrays'],
      ['stored', 'Compare tag'],
      ['line', 'Return on hit'],
    ],
    Write: [
      ['missAddr', 'Request missing line'],
      ['refill', 'Write returned line'],
    ],
    Retry: [
      ['pa', 'Reissue address'],
      ['setData', 'Index updated bank'],
      ['line', 'Return on hit'],
    ],
  })
}
{
  const { node, net, group, save } = example(
    'noc',
    'NoC router   /   Four directional inputs',
  )
  node('xbar', 'switch', '4 x 4 switch', '128 bit / lane', 0, 0)
  for (const [id, name, x, y] of [
    ['n', 'North', 0, -1],
    ['s', 'South', 0, 1],
    ['w', 'West', -1, 0],
    ['e', 'East', 1, 0],
  ]) {
    node(id, 'fifo', name + ' FIFO', '128 x 4', x * 162, y * 106)
    node(id + 'rx', 'interface', name + ' RX', '', x * 302, y * 204)
    net(id + 'In', id + 'rx', id, 128)
    net(id + 'Flit', id, 'xbar', 128)
    group(
      id + 'group',
      id.toUpperCase() + ' RX',
      'Buffer ingress flits',
      id,
      id + 'rx',
    )
  }
  save({
    Ingress: [
      ['wIn nIn', 'Accept west and north'],
      ['wFlit nFlit', 'Forward granted flits'],
    ],
  })
}
{
  const { node, net, group, save } = example(
    'mac',
    'MAC tile   /   Two parallel lanes',
  )
  node('reduce', 'compute', 'Add  +', '33 bit', 320, 0)
  node('reg', 'register', 'Sum FF', '33 bit', 475, 0)
  net('sum', 'reduce', 'reg', 33)
  for (const [i, y] of [
    [0, -110],
    [1, 110],
  ]) {
    node('ram' + i, 'memory', 'SRAM ' + i, '256 x 32   1R', 0, y)
    node('ff' + i, 'register', 'Pair FF ' + i, '2 x 16 bit', 160, y)
    node('mul' + i, 'compute', 'MAC ' + i, '16 x 16 + acc32', 320, y)
    net('pair' + i, 'ram' + i, 'ff' + i, 32)
    net('operands' + i, 'ff' + i, 'mul' + i, 32)
    net('acc' + i, 'mul' + i, 'reduce', 32)
    group(
      'lane' + i,
      'Lane ' + i,
      'Packed operand pair and local accumulation',
      'ram' + i,
      'ff' + i,
      'mul' + i,
    )
  }
  group('sumGroup', 'Sum', 'Combine lane results', 'reduce', 'reg')
  save({
    Reduce: [
      ['pair0 pair1', 'Load operand pairs'],
      ['operands0 operands1', 'Accumulate locally'],
      ['acc0 acc1', 'Reduce both lanes'],
      ['sum', 'Latch sum'],
    ],
  })
}

{
  const { node, net, group, save } = example(
    'vector',
    'Vector tile   /   Four independent MAC lanes',
  )
  const lanes = [0, 1, 2, 3]
  for (const i of lanes) {
    node('src' + i, 'memory', 'Operand RAM', '256 x 32   1R')
    node('stage' + i, 'register', 'Input FF', '2 x 16 bit')
    node('mac' + i, 'compute', 'MAC ' + i, '16 x 16 + acc32')
    node('clip' + i, 'compute', 'Saturate', '32 to 8 bit')
    node('dst' + i, 'fifo', 'Result FIFO', '8 x 16')
    net('read' + i, 'src' + i, 'stage' + i, 32)
    net('pair' + i, 'stage' + i, 'mac' + i, 32)
    net('sum' + i, 'mac' + i, 'clip' + i, 32)
    net('store' + i, 'clip' + i, 'dst' + i, 8)
    group(
      'lane' + i,
      'Lane ' + i,
      'Private storage and arithmetic',
      'src' + i,
      'stage' + i,
      'mac' + i,
      'clip' + i,
      'dst' + i,
    )
  }
  const refs = (prefix) => lanes.map((i) => prefix + i).join(' ')
  save({
    Compute: [
      [refs('read'), 'Fetch operand pairs'],
      [refs('pair'), 'Multiply and accumulate'],
      [refs('sum'), 'Clamp signed results'],
      [refs('store'), 'Enqueue in each lane'],
    ],
  })
}

{
  const { node, net, group, save } = example(
    'broadcast',
    'Coefficient broadcast   /   Four parallel multipliers',
  )
  node('coeff', 'register', 'Weight FF', '16 bit', 0, 0)
  for (let i = 0; i < 4; i++) {
    const x = 145 + i * 175
    node('mul' + i, 'compute', 'MUL ' + i, '16 x 16', x, 120)
    node('data' + i, 'memory', 'RAM ' + i, '128 x 16  1R', x, 230)
    node('reg' + i, 'register', 'P' + i, '32 bit', x + 97, 120)
    group(
      'lane' + i,
      'L' + i,
      'Local operand and registered product',
      'data' + i,
      'mul' + i,
      'reg' + i,
    )
  }
  net('weight', 'coeff', ['mul3', 'mul0', 'mul1', 'mul2'], 16, 'data', [
    [670, 0],
  ])
  for (let i = 0; i < 4; i++) {
    net('operand' + i, 'data' + i, 'mul' + i, 16)
    net('product' + i, 'mul' + i, 'reg' + i, 32)
  }
  save({
    Multiply: [
      [
        'weight operand0 operand1 operand2 operand3',
        'Broadcast weight and read local operands',
      ],
      ['product0 product1 product2 product3', 'Capture four products'],
    ],
  })
}

{
  const { node, net, plan, group, save } = example(
    'reduction',
    'Reduction tree   /   Four signed inputs',
  )
  plan.auto = true
  plan.pins = {}
  for (const i of [0, 1, 2, 3]) {
    node('src' + i, 'register', 'Input ' + i, '16 bit', 0, 70 * i)
    net('term' + i, 'src' + i, 'add' + Math.floor(i / 2), 16)
    plan.pins['add' + Math.floor(i / 2) + '.in_term' + i] = {
      side: 'left',
      offset: i % 2 ? 10 : -10,
    }
  }
  for (const i of [0, 1]) {
    node('add' + i, 'compute', 'Add ' + i, '17 bit', 186, i * 140 + 35)
    net('pair' + i, 'add' + i, 'total', 17)
    plan.pins['total.in_pair' + i] = { side: 'left', offset: i ? 10 : -10 }
    group(
      'pairGroup' + i,
      'Pair ' + i,
      'First-stage sum',
      'src' + i * 2,
      'src' + (i * 2 + 1),
      'add' + i,
    )
  }
  node('total', 'compute', 'Add', '18 bit', 360, 105)
  node('reg', 'register', 'Sum FF', '18 bit', 500, 105)
  net('result', 'total', 'reg', 18)
  save({
    Sum: [
      ['term0 term1 term2 term3', 'Read four signed operands'],
      ['pair0 pair1', 'Combine two partial sums'],
      ['result', 'Latch the full precision sum'],
    ],
  })
}
