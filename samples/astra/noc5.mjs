import { design } from './design.mjs'
const d = design('NOC5', 'Five-port VC mesh router')
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('NOC5', 'Mesh router / 5 ports, 2 VCs')
  n('x', 'switch', 'Crossbar', '5 x 5')
  n('sa', 'control', 'Output RR', '5 grants')
  for (const p of ['N', 'S', 'W', 'E', 'L']) {
    n('i' + p, '/Ingress', p + ' input', '2 VC x 4')
    n('o' + p, '/Egress', p + ' output', 'credit x 2')
    w('rx' + p, 64, '@', 'i' + p + '.rx')
    w('head' + p, 64, 'i' + p + '.head', 'x')
    w('out' + p, 64, 'x', 'o' + p + '.out')
    w('tx' + p, 64, 'o' + p + '.tx', '@')
    for (const [key, b, a, z] of [
      ['request', 10, 'i' + p + '.request', 'sa'],
      ['accept', 1, 'sa', 'i' + p + '.accept'],
      ['permit', 2, 'o' + p + '.permit', 'sa'],
      ['grant', 2, 'sa', 'o' + p + '.grant'],
      ['back', 2, 'i' + p + '.back', '@'],
      ['credit', 2, '@', 'o' + p + '.credit'],
    ])
      w(key + p, b, a, z, 'control')
  }
  w('select', 15, 'sa', 'x', 'control')
  g('fabric', 'Switch fabric', 'x sa')
  op(
    'Transit',
    'rxW|Receive VC0',
    'headW|Win east',
    'outE|Cross W to E',
    'txE|Launch',
  )
  op(
    'Parallel',
    'headW headN|Disjoint requests',
    'outE outS|Two grants',
    'txE txS|Concurrent launch',
  )
  op(
    'Contest',
    'headW headL|Both want east',
    'outE|West wins, local waits',
    'txE|Send west flit',
  )
  op(
    'Resume',
    'headL|Held until credit returns',
    'outE|Grant local',
    'txE|Consume returned credit',
  )
}
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('Ingress', 'Ingress / VC queues and XY routing')
  n('ff', 'register', 'RX FF')
  n('demux', 'switch', 'VC demux')
  w('rx', 64, '@', 'ff')
  w('flit', 64, 'ff', 'demux')
  n('pick', 'control', 'Input RR')
  n('mux', 'switch', 'VC MUX')
  n('ret', 'register', 'Credit FF')
  for (let i = 0; i < 2; i++) {
    n('q' + i, 'fifo', 'VC ' + i, '4 x 64')
    n('xy' + i, 'compute', 'XY ' + i, 'compare')
    w('push' + i, 64, 'demux', 'q' + i)
    w('peek' + i, 64, 'q' + i, 'mux xy' + i)
    w('target' + i, 5, 'xy' + i, 'pick', 'control')
    w('pop' + i, 1, 'pick', 'q' + i + ' ret', 'control')
    g('lane' + i, 'Queue ' + i, 'q' + i + ' xy' + i)
  }
  w('sel', 1, 'pick', 'mux', 'control')
  w('accept', 1, '@', 'pick', 'control')
  w('request', 10, 'pick', '@', 'control')
  w('back', 2, 'ret', '@', 'control')
  w('head', 64, 'mux', '@')
  op(
    'VC1',
    'rx|Capture',
    'push1|Enqueue VC1',
    'peek1|Decode XY',
    'head|Select VC1',
  )
}
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('Egress', 'Egress / downstream capacity')
  n('pipe', 'register', 'TX FF', '64 bit')
  w('out', 64, '@', 'pipe')
  w('tx', 64, 'pipe', '@')
  n('split', 'control', 'Delta', 'return - grant')
  n('ready', 'control', 'Pack permit')
  w('credit', 2, '@', 'split', 'control')
  w('grant', 2, '@', 'split pipe', 'control')
  for (let i = 0; i < 2; i++) {
    n('add' + i, 'compute', 'Update ' + i, '+ / - 1')
    n('cnt' + i, 'register', 'Credit ' + i, '0 to 4')
    n('nz' + i, 'compute', 'Nonzero ' + i, '> 0')
    w('delta' + i, 2, 'split', 'add' + i, 'control')
    w('next' + i, 3, 'add' + i, 'cnt' + i)
    w('count' + i, 3, 'cnt' + i, 'add' + i + ' nz' + i)
    w('ok' + i, 1, 'nz' + i, 'ready', 'control')
    g('vc' + i, 'VC ' + i, 'add' + i + ' cnt' + i + ' nz' + i)
  }
  w('permit', 2, 'ready', '@', 'control')
  op('Count', 'count0|Sample available slots', 'next0|Commit new capacity')
}
d.save()
