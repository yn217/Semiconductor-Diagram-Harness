import { design } from './design.mjs'
const d = design('DMA2', 'Dual scatter/gather DMA')
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('DMA2', 'DMA / 2 channels, 16 outstanding')
  for (const [id, type, label, detail] of [
    ['ar', 'switch', 'Read RR', '2 to 1'],
    ['rq', 'fifo', 'Read cmd', '4 x 48'],
    ['r', 'fifo', 'R beats', '4 x 264'],
    ['rd', 'switch', 'R ID', '1 to 2'],
    ['wa', 'switch', 'Write RR', 'lock pair'],
    ['wq', 'fifo', 'Write cmd', '4 x 176'],
    ['b', 'fifo', 'B status', '4 x 8'],
    ['bd', 'switch', 'B ID', '1 to 2'],
  ])
    n(id, type, label, detail)
  w('issue', 48, 'ar', 'rq')
  w('returned', 264, 'r', 'rd')
  w('send', 176, 'wa', 'wq')
  w('status', 8, 'b', 'bd')
  for (let i = 0; i < 2; i++) {
    n('desc' + i, 'fifo', 'Desc ' + i, '4 x 128')
    n('a' + i, '/Issue', 'AGU ' + i, '8 slots')
    n('s' + i, '/Stream', 'Stream ' + i, '256 to 128')
    n('c' + i, '/Retire', 'Retire ' + i, 'join pair')
    n('done' + i, 'fifo', 'Done ' + i, '4 x 16')
    w('desc' + i, 128, 'desc' + i, 'a' + i + '.desc')
    w('read' + i, 48, 'a' + i + '.read', 'ar', 'address')
    w(
      'ticket' + i,
      64,
      'a' + i + '.ticket',
      's' + i + '.ticket c' + i + '.ticket',
    )
    w('data' + i, 264, 'rd', 's' + i + '.data')
    w('beat' + i, 176, 's' + i + '.beat', 'wa')
    w('ack' + i, 8, 'bd', 'c' + i + '.ack')
    w('done' + i, 16, 'c' + i + '.done', 'done' + i)
    w('release' + i, 3, 'c' + i + '.release', 'a' + i + '.release', 'control')
  }
  g('reader', 'Read port', 'ar rq')
  g('writer', 'Write port', 'wa wq')
  op(
    'Launch',
    'desc0|Load descriptor',
    'read0|Reserve slot',
    'issue|Issue 32 bytes',
  )
  op(
    'Copy',
    'returned|Receive tagged beat',
    'data1|Match channel 1',
    'beat1|Split into two beats',
    'send|Write pair',
  )
  op('Contest', 'beat0 beat1|Both request', 'send|Lock for two beats')
  op(
    'Complete',
    'status|Second response',
    'ack0|Match slot',
    'done0|Publish cookie',
  )
}
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('Issue', 'Issue / atomic ticket reservation')
  n('ctx', 'register', 'Context', '128 bits')
  n('inc', 'compute', 'Advance', '+32 B')
  n('left', 'compute', 'Remaining', 'count - 1')
  n('free', 'memory', 'Free IDs', '8 x 1')
  n('pick', 'control', 'Priority', 'encode')
  n('join', 'compute', 'Pack', 'ID + PA')
  n('ar', 'register', 'AR FF')
  n('meta', 'fifo', 'Ticket Q', '8 x 64')
  w('desc', 128, '@', 'ctx')
  w('base', 80, 'ctx', 'inc join')
  w('count', 16, 'ctx', 'left')
  w('cookie', 32, 'ctx', 'join')
  w('next', 80, 'inc', 'ctx')
  w('rest', 16, 'left', 'ctx join')
  w('release', 3, '@', 'free', 'control')
  w('map', 8, 'free', 'pick')
  w('slot', 3, 'pick', 'join free')
  w('src', 48, 'join', 'ar', 'address')
  w('dst', 64, 'join', 'meta')
  w('read', 48, 'ar', '@', 'address')
  w('ticket', 64, 'meta', '@')
  g('ag', 'Address loop', 'ctx inc left')
  op(
    'Reserve',
    'map|Check slots',
    'slot|Allocate',
    'dst|Keep destination',
    'src|Form read',
  )
}
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('Stream', 'Stream / reorder and downsize')
  n('order', 'fifo', 'Order Q', '8 x 64')
  n('rob', 'memory', 'R buffer', '8 x 264')
  n('valid', 'control', 'Head valid')
  n('pair', 'register', 'Pair FF', '328 bits')
  n('sel', 'switch', 'Half MUX', '2 to 1')
  n('phase', 'register', 'Phase FF')
  n('add', 'compute', 'Write PA', '+0 / +16')
  n('pack', 'compute', 'Attach ID')
  n('skid', 'fifo', 'Skid', '2 x 176')
  n('ready', 'register', 'Ready FF')
  w('ticket', 64, '@', 'order')
  w('data', 264, '@', 'rob')
  w('head', 64, 'order', 'pair valid')
  w('mask', 8, 'rob', 'valid', 'control')
  w('index', 3, 'valid', 'rob', 'control')
  w('word', 264, 'rob', 'pair')
  w('lo', 128, 'pair', 'sel')
  w('hi', 128, 'pair', 'sel')
  w('addr', 48, 'pair', 'add')
  w('half', 1, 'phase', 'sel add', 'control')
  w('pa', 48, 'add', 'pack', 'address')
  w('payload', 128, 'sel', 'pack')
  w('packet', 176, 'pack', 'skid')
  w('beat', 176, 'skid', '@')
  w('space', 1, 'skid', 'ready', 'control')
  w('enable', 1, 'ready', 'phase pair', 'control')
  g('sort', 'In-order drain', 'order rob valid')
  g('elastic', 'Elastic output', 'skid ready')
  op(
    'Drain',
    'head|Oldest slot',
    'word|Read returned data',
    'lo|Select low half',
    'packet|Store beat',
  )
  op(
    'High',
    'hi|Select high half',
    'pa|Add 16 bytes',
    'packet|Retain on stall',
    'beat|Resume',
  )
}
{
  const {
    node: n,
    net: w,
    op,
  } = d.module('Retire', 'Retire / completion scoreboard')
  n('meta', 'memory', 'Cookie RAM', '8 x 64')
  n('decode', 'compute', 'Decode B')
  n('seen', 'memory', 'Beat mask', '8 x 2')
  n('both', 'control', 'Both seen')
  n('order', 'fifo', 'Slot order', '8 x 3')
  n('head', 'compute', 'In-order pop')
  n('end', 'register', 'Done FF')
  w('ticket', 64, '@', 'meta order')
  w('ack', 8, '@', 'decode')
  w('update', 5, 'decode', 'seen')
  w('mask', 16, 'seen', 'both')
  w('valid', 8, 'both', 'head', 'control')
  w('first', 3, 'order', 'head')
  w('index', 3, 'head', 'meta seen', 'control')
  w('release', 3, 'head', '@', 'control')
  w('cookie', 16, 'meta', 'end')
  w('done', 16, 'end', '@')
  op(
    'Join',
    'ack|Identify half',
    'update|Mark beat',
    'mask|Check pair',
    'cookie|Last slot of descriptor',
  )
}
d.save()
