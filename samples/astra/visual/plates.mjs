import { draw } from './draw.mjs'
{
  const {
    box: n,
    wire: w,
    frame: g,
    finish,
  } = draw(
    'L2C',
    'L2 cache   /   128 KiB',
    '4 banks   ·   2 ways   ·   64 B lines      |      Clients  2 × 16 GB/s      |      Line port  64 GB/s peak',
    1150,
    770,
  )
  g('REQUEST', 24, 176, 318, 448)
  g('RESPONSE', 808, 176, 318, 448)
  g('MEMORY   /   REFILL', 156, 76, 365, 90)
  g('CMD', 629, 642, 365, 100)
  n('ret', 174, 104, 116, 50, 'Return Q', '4 × 520')
  n('fill', 344, 104, 157, 50, 'Fill demux', '1 : 4')
  n('mem', 649, 674, 157, 54, 'Memory arb', '4 : 1')
  n('cmd', 860, 674, 116, 54, 'Mem Q', '4 × 560')
  w('response', 1, [290, 129], [344, 129])
  w('memory', 2, [806, 701], [860, 701])
  n('issue', 226, 211, 102, 397, 'Dispatch', '2 × 4 RR')
  n('reply', 822, 211, 102, 397, 'Response', '4 × 2 RR')
  for (let i = 0; i < 2; i++) {
    const y = 288 + 220 * i
    n('req' + i, 40, y - 30, 108, 60, 'Req ' + i, '4 × 200')
    n('out' + i, 1002, y - 30, 108, 60, 'Rsp ' + i, '4 × 144')
    w('in' + i, 0, [148, y], [226, y])
    w('out' + i, 3, [924, y], [1002, y])
  }
  for (let i = 0; i < 4; i++) {
    const y = 210 + i * 108,
      a = 430 - 22 * i,
      b = 784 - 22 * i
    n('b' + i, 500, y, 150, 76, 'Bank ' + i, '32 KiB  /  8 MSHR')
    w('req' + i, 0, [328, y + 55], [500, y + 55])
    w('rsp' + i, 3, [650, y + 21], [822, y + 21])
    w('fill' + i, 1, [a, 154], [a, y + 21], [500, y + 21])
    w('cmd' + i, 2, [650, y + 55], [b, y + 55], [b, 674])
  }
  finish({
    array: {
      members: ['b0', 'b1', 'b2', 'b3'],
      axis: 'y',
      uniform: true,
      pitch: 108,
    },
    relative: { issue: 'W', reply: 'E', fill: 'NW', mem: 'SE' },
    ports: { W: ['fill', 'req'], E: ['rsp', 'cmd'] },
    channels: ['req', 'rsp', 'fill', 'cmd'],
    order: ['issue', 'b*', 'reply'],
    feedback: ['mem', 'fill'],
    priority: ['connectivity', 'alignment', 'short perimeter', 'crossings'],
  })
}
{
  const {
    box: n,
    wire: w,
    frame: g,
    finish,
  } = draw(
    'Bank',
    'L2   /   bank datapath',
    '2 ways × 256 sets     |     8 MSHRs   ·   2 readers per line     |     Dirty victims before line reads',
    1300,
    593,
  )
  g('PROBE', 135, 94, 566, 154)
  g('MISS TRAFFIC', 517, 262, 631, 172)
  for (const [p, x, y] of [
    ['req', 20, 152],
    ['rsp', 1190, 152],
    ['cmd', 1190, 350],
    ['fill', 778, 518],
  ])
    n('@' + p, x, y, 90, 48, p.toUpperCase(), '', 'port')
  n('launch', 170, 146, 90, 60, 'Req FF', '200 bit')
  n('array', 326, 146, 134, 60, 'Tag + data', '2 ways')
  n('probe', 540, 146, 140, 60, 'Lookup', 'hit / victim')
  n('reply', 976, 146, 145, 60, 'Reply arb', '144 bit')
  n('miss', 540, 344, 140, 60, 'Miss unit', '8 slots')
  n('victim', 750, 294, 130, 60, 'Eviction', 'dirty only')
  n('lower', 976, 344, 145, 60, 'WB priority', '560 bit')
  n('install', 540, 492, 140, 60, 'Refill', 'line + ID')
  n('update', 320, 492, 145, 60, 'Write arb', '560 bit')
  w('input', 0, [110, 176], [170, 176])
  w('query', 0, [260, 176], [326, 176])
  w('ways', 0, [460, 176], [540, 176])
  w('hit', 3, [680, 176], [976, 176])
  w('return', 3, [1121, 176], [1190, 176])
  w('evict', 2, [658, 206], [658, 229], [815, 229], [815, 294])
  w('allocate', 0, [591, 206], [591, 344])
  w('writeback', 2, [880, 324], [1060, 324], [1060, 344])
  w('read', 2, [680, 382], [976, 382])
  w('command', 2, [1121, 374], [1190, 374])
  w('line', 1, [778, 542], [680, 542])
  w('slot', 0, [578, 492], [578, 404])
  w('pending', 1, [645, 404], [645, 492])
  w('refilled', 3, [680, 503], [922, 503], [922, 199], [976, 199])
  w(
    'store',
    0,
    [551, 206],
    [551, 222],
    [493, 222],
    [493, 460],
    [431, 460],
    [431, 492],
  )
  w('refill', 1, [540, 522], [465, 522])
  w('commit', 1, [373, 492], [373, 206])
  finish({
    order: ['launch', 'array', 'probe', 'reply'],
    feedback: ['store', 'refill', 'commit'],
    proximity: [
      ['install', 'miss'],
      ['array', 'update'],
    ],
    channels: ['hit', 'read', 'writeback', 'refilled'],
  })
}
{
  const {
    box: n,
    wire: w,
    frame: g,
    finish,
    dot,
  } = draw(
    'DMA2',
    'Scatter / gather DMA',
    '16 outstanding     |     Read  32 GB/s     →     Write  16 GB/s shared   ·   2 beats per transfer',
    1210,
    612,
  )
  g('READ REQUEST', 24, 286, 300, 114)
  g('WRITE DATA', 638, 286, 298, 114)
  for (const [k, x, l, s] of [
    ['rq', 40, 'Read Q', '4 × 48'],
    ['ar', 190, 'Read RR', '2 : 1'],
    ['r', 340, 'R beats', '4 × 264'],
    ['rd', 494, 'R ID', '1 : 2'],
    ['wa', 650, 'Write RR', 'lock pair'],
    ['wq', 813, 'Write Q', '4 × 176'],
    ['bd', 949, 'B ID', '1 : 2'],
    ['b', 1090, 'B status', '4 × 8'],
  ])
    n(k, x, 322, 105, 60, l, s)
  w('issue', 0, [190, 352], [145, 352])
  w('returned', 1, [445, 352], [494, 352])
  w('send', 2, [755, 352], [813, 352])
  w('status', 3, [1090, 352], [1054, 352])
  for (let i = 0; i < 2; i++) {
    const y = 169 + 340 * i
    g('CHANNEL ' + i, 24, y - 92, 1174, 142)
    n('desc' + i, 40, y - 30, 105, 60, 'Desc ' + i, '4 × 128')
    n('a' + i, 185, y - 30, 120, 60, 'AGU ' + i, '8 slots')
    n('s' + i, 470, y - 30, 153, 60, 'Stream ' + i, '256 → 128')
    n('c' + i, 939, y - 30, 125, 60, 'Retire ' + i, 'join pair')
    n('done' + i, 1110, y - 30, 80, 60, 'Done ' + i, '4 × 16')
    w('desc' + i, 0, [145, y], [185, y])
    const t = i ? y - 30 : y + 30,
      z = i ? 382 : 322
    w('read' + i, 0, [242, t], [242, z])
    w('data' + i, 1, [546, z], [546, t])
    w('ack' + i, 3, [1002, z], [1002, t])
    w('ticket' + i, 4, [305, y], [470, y])
    w(
      'ticket' + i,
      4,
      [305, y],
      [388, y],
      [388, y - 62],
      [1000, y - 62],
      [1000, y - 30],
    )
    dot(388, y)
    w('beat' + i, 2, [623, y], [704, y], [704, z])
    w('done' + i, 3, [1064, y], [1110, y])
  }
  finish({
    array: {
      members: [
        ['desc0', 'a0', 's0', 'c0', 'done0'],
        ['desc1', 'a1', 's1', 'c1', 'done1'],
      ],
      axis: 'y',
      uniform: true,
    },
    between: ['read ports', 'write ports'],
    channels: ['read', 'ticket', 'data', 'beat', 'ack'],
    symmetry: 'reflect shared pins',
    feedback: ['release0', 'release1'],
  })
}
{
  const {
    box: n,
    wire: w,
    frame: g,
    finish,
  } = draw(
    'NOC5',
    'Mesh router   /   5 ports',
    '2 VCs × 4 flits per input     |     6 GB/s payload per output     |     30 GB/s across disjoint outputs',
    1110,
    812,
  )
  g('SWITCH FABRIC', 359, 240, 418, 310)
  n('x', 421, 320, 335, 146, 'Crossbar', '5 × 5  /  64 bit')
  n('sa', 373, 269, 130, 42, 'Output RR', '')
  for (const [p, axis, x, y, h, k] of [
    ['N', 'top', 469, 177, 509, 609],
    ['S', 'bottom', 420, 594, 454, 534],
    ['L', 'bottom', 620, 594, 654, 745],
    ['W', 'left', 149, 340, 362, 423],
    ['E', 'right', 836, 340, 362, 423],
  ]) {
    const top = axis === 'top',
      side = axis === 'left' || axis === 'right'
    if (side) {
      const left = axis === 'left',
        near = left ? x + 122 : x,
        far = left ? x : x + 122,
        fabric = left ? 421 : 756,
        px = left ? 28 : 1000,
        edge = left ? 108 : 1000
      g(p, left ? 20 : 824, 300, left ? 264 : 266, 169)
      n('i' + p, x, h - 23, 122, 46, p + ' input', '2 VC × 4')
      n('o' + p, x, k - 23, 122, 46, p + ' output', '2 credits')
      n('@rx' + p, px, h - 18, 80, 36, 'RX ' + p, '', 'port')
      n('@tx' + p, px, k - 18, 80, 36, 'TX ' + p, '', 'port')
      const e = edge
      w('rx' + p, 0, [e, h], [far, h])
      w('head' + p, 0, [near, h], [fabric, h])
      w('out' + p, 1, [fabric, k], [near, k])
      w('tx' + p, 1, [far, k], [e, k])
    } else {
      const start = top ? 85 : 567
      g(p, x - 18, start, 208, top ? 151 : 218)
      const outX = x + 100,
        portY = top ? 115 : 730,
        b1 = top ? y : y + 48,
        b2 = top ? y + 48 : y,
        ed = top ? 151 : 730,
        fab = top ? 320 : 466
      n('i' + p, x, y, 80, 48, p + ' input', '2 VC × 4')
      n('o' + p, outX, y, 80, 48, p + ' output', '2 credits')
      n('@rx' + p, h - 33, portY, 66, 36, 'RX ' + p, '', 'port')
      n('@tx' + p, k - 33, portY, 66, 36, 'TX ' + p, '', 'port')
      w('rx' + p, 0, [h, ed], [h, b1])
      w('head' + p, 0, [h, b2], [h, fab])
      w('out' + p, 1, [k, fab], [k, b2])
      w('tx' + p, 1, [k, b1], [k, ed])
    }
  }
  finish({
    directions: {
      N: 'north',
      S: 'south',
      W: 'west',
      E: 'east',
      L: 'core side',
    },
    proximity: ['x', 'sa'],
    channels: ['rx', 'tx'],
    states: ['transfer', 'hold', 'backpressure', 'inactive'],
  })
}
{
  const {
    box: n,
    wire: w,
    frame: g,
    finish,
    dot,
  } = draw(
    'Ingress',
    'Mesh router   /   ingress VC pair',
    '2 queues × 4 flits     |     X then Y     |     Dequeue only on grant',
    1030,
    470,
  )
  g('VC 0', 369, 90, 284, 110)
  g('VC 1', 369, 288, 284, 110)
  g('GRANT / CREDIT RETURN', 685, 92, 318, 101)
  n('@rx', 20, 217, 70, 42, 'RX', '', 'port')
  n('ff', 139, 210, 102, 56, 'RX FF')
  n('demux', 285, 210, 125, 56, 'VC demux')
  n('q0', 456, 120, 90, 58, 'VC 0', '4 × 64')
  n('q1', 456, 309, 90, 58, 'VC 1', '4 × 64')
  n('xy0', 584, 114, 56, 36, 'XY 0')
  n('xy1', 584, 327, 56, 36, 'XY 1')
  n('pick', 699, 124, 127, 46, 'Input RR')
  n('ret', 855, 124, 128, 46, 'Credit FF')
  n('mux', 724, 213, 110, 50, 'VC MUX')
  n('@head', 920, 218, 86, 40, 'HEAD', '', 'port')
  w('rx', 0, [90, 238], [139, 238])
  w('flit', 0, [241, 238], [285, 238])
  w('push0', 0, [387, 210], [387, 149], [456, 149])
  w('push1', 0, [387, 266], [387, 338], [456, 338])
  w('peek0', 1, [546, 160], [682, 160], [682, 225], [724, 225])
  w('peek0', 1, [546, 160], [566, 160], [566, 132], [584, 132])
  dot(566, 160)
  w('peek1', 3, [546, 318], [682, 318], [682, 251], [724, 251])
  w('peek1', 3, [546, 318], [566, 318], [566, 345], [584, 345])
  dot(566, 318)
  w('head', 0, [834, 238], [920, 238])
  finish({
    array: {
      members: [
        ['q0', 'xy0'],
        ['q1', 'xy1'],
      ],
      axis: 'y',
      uniform: true,
    },
    symmetry: 'two VC lanes',
    proximity: [
      ['pick', 'mux'],
      ['pick', 'ret'],
    ],
  })
}
{
  const {
    box: n,
    wire: w,
    frame: g,
    finish,
    dot,
  } = draw(
    'Stream',
    'DMA   /   reorder and downsize',
    '8 read slots     |     256 bit → two 128 bit writes     |     2-entry elastic output',
    1240,
    440,
  )
  g('IN-ORDER DRAIN', 116, 93, 289, 269)
  g('WIDTH CONVERSION', 439, 93, 365, 269)
  g('ELASTIC OUTPUT', 829, 93, 264, 269)
  for (const [k, x, y, v, h, label, sub, type] of [
    ['@ticket', 14, 156, 81, 40, 'TICKET', '', 'port'],
    ['@data', 14, 258, 81, 40, 'DATA', '', 'port'],
    ['@beat', 1124, 217, 91, 40, 'BEAT', '', 'port'],
    ['order', 147, 150, 118, 54, 'Order Q', '8 × 64'],
    ['rob', 147, 251, 118, 54, 'R buffer', '8 × 264'],
    ['valid', 275, 109, 117, 44, 'Head valid'],
    ['pair', 295, 209, 105, 65, 'Pair FF', '328 bit'],
    ['sel', 520, 153, 128, 50, 'Half MUX'],
    ['phase', 524, 108, 120, 40, 'Phase FF'],
    ['add', 520, 280, 128, 52, 'Write PA', '+0 / +16'],
    ['pack', 681, 212, 110, 49, 'Attach ID'],
    ['skid', 872, 210, 100, 54, 'Skid', '2 × 176'],
    ['ready', 872, 290, 100, 48, 'Ready FF'],
  ])
    n(k, x, y, v, h, label, sub, type)
  w('ticket', 0, [95, 176], [147, 176])
  w('data', 1, [95, 278], [147, 278])
  w('head', 0, [265, 180], [284, 180], [284, 226], [295, 226])
  w('head', 0, [265, 180], [284, 180], [284, 153])
  dot(284, 180)
  w('word', 1, [265, 268], [295, 268])
  w('lo', 1, [400, 223], [460, 223], [460, 171], [520, 171])
  w('hi', 1, [400, 240], [481, 240], [481, 191], [520, 191])
  w('addr', 0, [400, 257], [462, 257], [462, 306], [520, 306])
  w('pa', 0, [648, 306], [727, 306], [727, 261])
  w('payload', 1, [648, 178], [727, 178], [727, 212])
  w('packet', 2, [791, 236], [872, 236])
  w('beat', 2, [972, 237], [1124, 237])
  finish({
    order: ['rob', 'pair', 'sel', 'pack', 'skid'],
    proximity: [
      ['phase', 'sel'],
      ['skid', 'ready'],
    ],
    channels: ['lo', 'hi', 'addr'],
    elastics: ['skid', 'ready'],
  })
}
{
  const {
    box: n,
    wire: w,
    frame: g,
    finish,
    dot,
  } = draw(
    'Egress',
    'Mesh router   /   egress credits',
    '4 slots per downstream VC     |     + return − grant     |     Return at empty enables the next cycle',
    955,
    455,
  )
  g('VC 0', 162, 136, 600, 102)
  g('VC 1', 162, 253, 600, 102)
  n('split', 22, 219, 124, 48, 'Delta', 'return − grant')
  n('ready', 784, 219, 151, 48, 'Pack permit')
  n('pipe', 423, 379, 104, 45, 'TX FF')
  n('@out', 257, 380, 86, 42, 'OUT', '', 'port')
  n('@tx', 613, 380, 86, 42, 'TX', '', 'port')
  w('out', 0, [343, 401], [423, 401])
  w('tx', 0, [527, 401], [613, 401])
  for (let i = 0; i < 2; i++) {
    const y = 166 + 117 * i
    n('add' + i, 192, y, 134, 53, 'Update ' + i, '+ / − 1')
    n('cnt' + i, 410, y, 130, 53, 'Credit ' + i, '0 to 4')
    n('nz' + i, 617, y, 124, 53, 'Nonzero ' + i, '> 0')
    w('next' + i, 0, [326, y + 14], [410, y + 14])
    w(
      'count' + i,
      1,
      [540, y + 27],
      [567, y + 27],
      [567, y + 65],
      [372, y + 65],
      [372, y + 38],
      [326, y + 38],
    )
    dot(567, y + 27)
    w('count' + i, 1, [540, y + 27], [617, y + 27])
  }
  finish({
    array: {
      members: [
        ['add0', 'cnt0', 'nz0'],
        ['add1', 'cnt1', 'nz1'],
      ],
      axis: 'y',
      uniform: true,
    },
    feedback: ['count0', 'count1'],
    proximity: [
      ['split', 'add0', 'add1'],
      ['nz0', 'nz1', 'ready'],
    ],
  })
}
