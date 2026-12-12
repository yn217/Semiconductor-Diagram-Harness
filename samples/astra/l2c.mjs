import { design } from './design.mjs'
const d = design('L2C', 'L2 / 128 KiB nonblocking cache')
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('L2C', 'L2 / 4 banks, 2 requesters')
  n('issue', 'switch', 'Bank dispatch', '2 x 4 RR')
  n('reply', 'switch', 'Response', '4 x 2 RR')
  n('mem', 'switch', 'Memory arb', '4 to 1')
  n('fill', 'switch', 'Fill demux', '1 to 4')
  n('cmd', 'fifo', 'Mem Q', '4 x 560')
  n('ret', 'fifo', 'Return Q', '4 x 520')
  w('memory', 560, 'mem', 'cmd')
  w('response', 520, 'ret', 'fill')
  for (let i = 0; i < 2; i++) {
    n('req' + i, 'fifo', 'Req ' + i, '4 x 200')
    n('out' + i, 'fifo', 'Rsp ' + i, '4 x 144')
    w('in' + i, 200, 'req' + i, 'issue')
    w('out' + i, 144, 'reply', 'out' + i)
  }
  for (let i = 0; i < 4; i++) {
    const b = 'b' + i
    n(b, '/Bank', 'Bank ' + i, '32 KiB').generate_index = i
    w('req' + i, 200, 'issue', b + '.req')
    w('rsp' + i, 144, b + '.rsp', 'reply')
    w('cmd' + i, 560, b + '.cmd', 'mem')
    w('fill' + i, 520, 'fill', b + '.fill')
  }
  g('front', 'Admission', 'req0 req1 issue')
  g('egress', 'Completion', 'reply out0 out1')
  g('lower', 'Memory interface', 'mem cmd ret fill')
  op(
    'ReadHit',
    'in0|Accept client 0',
    'req0|Probe bank 0',
    'rsp0|Hit data',
    'out0|Return to client 0',
  )
  op(
    'ReadMiss',
    'in1|Accept client 1',
    'req2|Probe bank 2',
    'cmd2|Allocate miss',
    'memory|Send line read',
  )
  op(
    'Refill',
    'response|Receive line',
    'fill2|Route by bank ID',
    'rsp2|Complete MSHR',
    'out1|Return client 1',
  )
  op(
    'Writeback',
    'cmd1|Dirty victim from bank 1',
    'memory|Write line to memory',
  )
  op(
    'Eviction',
    'in0|New conflicting request',
    'req1|Replace in bank 1',
    'cmd1|Present dirty victim',
  )
  op(
    'Conflict',
    'in0 in1|Both target bank 0',
    'req0|Grant client 0, hold 1',
    'rsp0|Hit for client 0',
    'out0|Complete first request',
  )
}
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('Bank', 'Bank / concurrent lookup and fill')
  n('launch', 'register', 'Req FF', '200 bit')
  n('array', '/Arrays', 'Tag + data', '2 ways')
  n('probe', '/Lookup', 'Lookup', 'hit / victim')
  n('miss', '/Miss', 'Miss unit', '8 slots')
  n('victim', '/Evict', 'Eviction', 'dirty only')
  n('install', '/Install', 'Refill', 'line + ID')
  n('update', 'switch', 'Write arb', '560 bit')
  n('reply', 'switch', 'Reply arb', '144 bit')
  n('lower', 'switch', 'WB priority', '560 bit')
  w('input', 200, '@.req', 'launch')
  w('query', 200, 'launch', 'array.query')
  w('ways', 1276, 'array.ways', 'probe.record')
  w('hit', 144, 'probe.hit', 'reply')
  w('allocate', 208, 'probe.miss', 'miss.alloc')
  w('evict', 560, 'probe.victim', 'victim.take')
  w('dirty', 1, 'probe.dirty', 'victim.dirty', 'control')
  w('writeback', 560, 'victim.wb', 'lower')
  w('read', 560, 'miss.read', 'lower')
  w('command', 560, 'lower', '@.cmd')
  w('line', 520, '@.fill', 'install.line')
  w('slot', 3, 'install.slot', 'miss.slot', 'address')
  w('pending', 416, 'miss.pending', 'install.pending')
  w('release', 1, 'install.done', 'miss.done', 'control')
  w('refilled', 144, 'install.rsp', 'reply')
  w('return', 144, 'reply', '@.rsp')
  w('store', 560, 'probe.store', 'update')
  w('refill', 560, 'install.write', 'update')
  w('commit', 560, 'update', 'array.write')
  g('lookup', 'Probe', 'launch array probe')
  g('memory', 'Miss traffic', 'victim miss lower')
  op(
    'ReadHit',
    'input|Latch request',
    'query|Read both ways',
    'ways|Select hit word',
    'hit|Arbitrate response',
    'return|Send reply',
  )
  op(
    'ReadMiss',
    'query|Lookup',
    'ways|Miss in both ways',
    'allocate|Reserve MSHR',
    'read|Present read',
    'command|Issue memory command',
  )
  op('Eviction', 'ways|Select replacement', 'evict|Capture victim')
  op(
    'Writeback',
    'evict|Dirty victim',
    'writeback|Drain victim queue',
    'command|Write before refill',
  )
  op(
    'Refill',
    'line|Receive fill',
    'slot|Identify MSHR',
    'pending|Restore waiting clients',
    'refill refilled|Install and respond',
    'commit return|Update RAM and return',
  )
  op(
    'Store',
    'ways|Hit selected way',
    'store|Merge enabled bytes',
    'commit|Write data and tag',
  )
}
{
  const {
    node: n,
    net: w,
    group: g,
    op,
  } = d.module('Arrays', 'Way arrays / synchronous lookup')
  n('split', 'compute', 'Set decode', 'PA 15:8')
  n('steer', 'switch', 'Write steer', 'way / set')
  n('delay', 'register', 'Req align', '200 bit')
  n('join', 'compute', 'Read bundle', '2 ways + req')
  w('query', 200, '@.query', 'split delay')
  w('write', 560, '@.write', 'steer')
  w('aligned', 200, 'delay', 'join')
  w('record', 1276, 'join', '@.ways')
  for (let i = 0; i < 2; i++) {
    n('tag' + i, 'memory', 'Tag ' + i, '256 x 26')
    n('data' + i, 'memory', 'Data ' + i, '256 x 512')
    w('tagWrite' + i, 34, 'steer', 'tag' + i)
    w('dataWrite' + i, 520, 'steer', 'data' + i)
    w('tagRead' + i, 26, 'tag' + i, 'join')
    w('dataRead' + i, 512, 'data' + i, 'join')
    g('way' + i, 'Way ' + i, 'tag' + i + ' data' + i)
  }
  w('set', 8, 'split', 'tag0 data0 tag1 data1', 'address')
  op(
    'Lookup',
    'query|Capture request',
    'set|Address tag and data',
    'aligned tagRead0 dataRead0 tagRead1 dataRead1|Both ways and request',
    'record|Return lookup record',
  )
  op('WriteWay0', 'write|Accept update', 'tagWrite0 dataWrite0|Replace way 0')
}
{
  const {
    node: n,
    net: w,
    group: g,
  } = d.module('Lookup', 'Lookup / tag and byte selection')
  n('unpack', 'compute', 'Unpack', '1276 bit')
  n('cmp0', 'compute', 'Tag EQ 0', 'valid + tag')
  n('cmp1', 'compute', 'Tag EQ 1', 'valid + tag')
  n('choose', 'control', 'Way select', 'RR victim')
  n('select', 'switch', 'Line select', 'hit / victim')
  n('word', 'compute', 'Word mux', '512 to 128')
  n('merge', 'compute', 'Byte merge', '16 lanes')
  n('addr', 'compute', 'Victim PA', 'old tag + set')
  n('retry', 'compute', 'Miss record', 'way + request')
  n('result', 'register', 'Hit FF', '144 bit')
  w('record', 1276, '@.record', 'unpack')
  for (let i = 0; i < 2; i++) {
    w('tag' + i, 50, 'unpack', 'cmp' + i)
    w('compare' + i, 2, 'cmp' + i, 'choose', 'control')
    w('way' + i, 538, 'unpack', 'select')
  }
  w('index', 8, 'unpack', 'choose', 'address')
  w('way', 1, 'choose', 'select retry merge', 'control')
  w('dirty', 1, 'choose', '@.dirty', 'control')
  w('request', 200, 'unpack', 'word merge addr retry')
  w('selected', 538, 'select', 'word merge addr')
  w('word', 144, 'word', 'result')
  w('hit', 144, 'result', '@.hit')
  w('store', 560, 'merge', '@.store')
  w('victim', 560, 'addr', '@.victim')
  w('miss', 208, 'retry', '@.miss')
  g('tags', 'Hit detection', 'cmp0 cmp1 choose')
  g('hitPath', 'Word response', 'word result')
}
{
  const { node: n, net: w, op } = d.module('Miss', 'MSHR / merge and replay')
  n('match', 'compute', 'Line CAM', '8 x 34')
  n('reserve', 'control', 'Allocator', '8 slots')
  n('table', 'memory', 'Waiters', '8 x 416')
  n('packet', 'compute', 'Read pack', 'PA + slot')
  n('queue', 'fifo', 'Read Q', '4 x 560')
  w('input', 208, '@.alloc', 'match table packet')
  w('match', 4, 'match', 'reserve', 'control')
  w('index', 3, 'reserve', 'table packet match', 'address')
  w('slot', 3, '@.slot', 'table reserve', 'address')
  w('ready', 1, '@.done', 'reserve', 'control')
  w('readers', 416, 'table', '@.pending')
  w('new', 1, 'reserve', 'packet', 'control')
  w('command', 560, 'packet', 'queue')
  w('request', 560, 'queue', '@.read')
  op(
    'NewMiss',
    'input|Find matching line',
    'index|Reserve slot',
    'command|Pack memory read',
    'request|Issue one read',
  )
  op('Replay', 'slot|Select slot', 'readers|Return saved requests')
}
{
  const { node: n, net: w, op } = d.module('Evict', 'Eviction / victim buffer')
  n('hold', 'register', 'Victim FF', '560 bit')
  n('fifo', 'fifo', 'WB FIFO', '4 x 560')
  w('accept', 560, '@.take', 'hold')
  w('dirty', 1, '@.dirty', 'hold', 'control')
  w('push', 560, 'hold', 'fifo')
  w('pop', 560, 'fifo', '@.wb')
  op(
    'Dirty',
    'accept|Capture victim',
    'push|Enqueue dirty line',
    'pop|Drain writeback',
  )
}
{
  const { node: n, net: w, op } = d.module('Install', 'Refill / merge and wake')
  n('buffer', 'fifo', 'Fill queue', '4 x 520')
  n('split', 'compute', 'Decode ID', 'bank + slot')
  n('merge', 'compute', 'Store merge', 'byte mask')
  n('replay', 'switch', 'Replay mux', '2 waiters')
  n('word', 'compute', 'Word mux', '512 to 128')
  n('reply', 'register', 'Fill FF', '144 bit')
  w('line', 520, '@.line', 'buffer')
  w('head', 520, 'buffer', 'split')
  w('slot', 3, 'split', '@.slot', 'address')
  w('data', 512, 'split', 'merge')
  w('pending', 416, '@.pending', 'replay')
  w('saved', 208, 'replay', 'merge word')
  w('update', 560, 'merge', '@.write word')
  w('response', 144, 'word', 'reply')
  w('reply', 144, 'reply', '@.rsp')
  w('release', 1, 'replay', '@.done', 'control')
  op(
    'Fill',
    'line|Queue line',
    'head|Extract ID',
    'slot|Read MSHR',
    'pending|Restore waiters',
    'data saved|Merge word',
    'update|Write line and select word',
    'response|Capture result',
    'reply|Complete',
  )
}
d.save()
