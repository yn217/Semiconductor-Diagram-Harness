// 2-channel scatter/gather DMA (DMA2 v2), rebuilt from research recorded in examples/dma2-v2/understanding.md
// (PULP iDMA front/mid/back-end, AMD PG021 AXI DMA, AXI4 channel rules). Claude-authored fixture; no timing claimed.
// Parameters: addr 48, data 128, AXI ID 5 = {channel, isDesc, slot[2:0]}, descriptor 256 b, 8 slots per channel.
import { writeFileSync, mkdirSync } from 'node:fs'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const D = 'data', C = 'control', A = 'address'
const i_ = (id, type, label, detail, ports, extra = {}) => ({ id, type, label, ...(detail ? { detail } : {}), ports, ...extra })
const N = (id, kind, w, src, sinks) => ({
  id, kind, payload_width_bits: w, physical_width_bits: w,
  source: { instance_id: src[0], port_id: src[1] },
  sinks: sinks.map(([i, p]) => ({ instance_id: i, port_id: p })),
})
const W = { ar: 66, aw: 66, w: 145, b: 7, r: 136, desc: 256 }
const pi = (id, k, w) => P(id, 'in', k, w), po = (id, k, w) => P(id, 'out', k, w)

// ---------- Fetch (descriptor fetch engine, per channel) ----------
const fetch = {
  id: 'Fetch', name: 'Descriptor fetch engine',
  ports: [pi('head', A, 48), pi('kick', C, 1), pi('r', D, W.r), pi('full', C, 1), po('ar', D, W.ar), po('desc', D, 304)],
  instances: [
    i_('run', 'control', 'Fetch FSM', 'start on kick, follow next, stop at end marker or full queue', [pi('kick', C, 1), pi('endf', C, 1), pi('full', C, 1), po('selh', C, 1), po('go', C, 1)]),
    i_('pmux', 'switch', 'Head / next', 'select first or chained pointer', [pi('head', A, 48), pi('next', A, 48), pi('sel', C, 1), po('o', A, 48)]),
    i_('ptr', 'register', 'Descriptor ptr', '48 bits', [pi('d', A, 48), pi('en', C, 1), po('q', A, 48)], { clock_domain: 'core' }),
    i_('argen', 'compute', 'AR generator', '2 beats x 128 b, ID {ch,1,0}', [pi('ptr', A, 48), po('ar', D, W.ar)]),
    i_('arff', 'register', 'AR FF', '', [pi('d', D, W.ar), po('q', D, W.ar)], { clock_domain: 'core' }),
    i_('asm', 'register', 'Desc assembler', '2 R beats -> 256 b', [pi('r', D, W.r), po('desc', D, W.desc)], { clock_domain: 'core' }),
    i_('nx', 'compute', 'Next pointer', 'field next; all-ones = end', [pi('desc', D, W.desc), po('next', A, 48), po('endf', C, 1)]),
    i_('pack', 'compute', 'Pack', 'desc + own address', [pi('desc', D, W.desc), pi('addr', A, 48), po('o', D, 304)]),
  ],
  nets: [
    N('head', A, 48, [null, 'head'], [['pmux', 'head']]),
    N('kick', C, 1, [null, 'kick'], [['run', 'kick']]),
    N('full', C, 1, [null, 'full'], [['run', 'full']]),
    N('selh', C, 1, ['run', 'selh'], [['pmux', 'sel']]),
    N('go', C, 1, ['run', 'go'], [['ptr', 'en']]),
    N('pnext', A, 48, ['pmux', 'o'], [['ptr', 'd']]),
    N('cur', A, 48, ['ptr', 'q'], [['argen', 'ptr'], ['pack', 'addr']]),
    N('arq', D, W.ar, ['argen', 'ar'], [['arff', 'd']]),
    N('ar', D, W.ar, ['arff', 'q'], [[null, 'ar']]),
    N('r', D, W.r, [null, 'r'], [['asm', 'r']]),
    N('dsc', D, W.desc, ['asm', 'desc'], [['nx', 'desc'], ['pack', 'desc']]),
    N('nxt', A, 48, ['nx', 'next'], [['pmux', 'next']]),
    N('endf', C, 1, ['nx', 'endf'], [['run', 'endf']]),
    N('desc', D, 304, ['pack', 'o'], [[null, 'desc']]),
  ],
  groups: [{ id: 'g_chain', parent_module_id: 'Fetch', label: 'Chain-following loop', member_ids: ['pmux', 'ptr', 'nx', 'run'], reason: 'next pointer feeds the next fetch (descriptor chain)' }],
}

// ---------- Issue (burst splitter, ID/slot allocation) ----------
const issue = {
  id: 'Issue', name: 'Burst splitter and slot allocator',
  ports: [pi('cmd', D, 128), pi('release', C, 3), po('ar', D, W.ar), po('rtick', D, 16), po('wtick', D, 64), po('ord', D, 4)],
  instances: [
    i_('ctx', 'register', 'Transfer ctx', 'src 48, dst 48, len 32', [pi('cmd', D, 128), pi('next', D, 128), po('cur', D, 128)], { clock_domain: 'core' }),
    i_('split', 'compute', 'Burst splitter', 'min(rest, to 4 KB src, to 4 KB dst, 16 beats)', [pi('cur', D, 128), po('burst', D, 104), po('nbytes', D, 16)]),
    i_('adv', 'compute', 'Advance', 'src+n, dst+n, len-n', [pi('cur', D, 128), pi('nbytes', D, 16), po('next', D, 128), po('lastb', C, 1)]),
    i_('free', 'memory', 'Free slots', '8 x 1', [pi('release', C, 3), pi('slot', C, 3), po('map', D, 8)]),
    i_('pick', 'control', 'Priority', 'lowest free slot; stall if none', [pi('map', D, 8), po('slot', C, 3)]),
    i_('pack', 'compute', 'Pack', 'AR + tickets', [pi('burst', D, 104), pi('slot', C, 3), pi('lastb', C, 1), po('ar', D, W.ar), po('rtick', D, 16), po('wtick', D, 64), po('ord', D, 4)]),
    i_('arff', 'register', 'AR FF', '', [pi('d', D, W.ar), po('q', D, W.ar)], { clock_domain: 'core' }),
  ],
  nets: [
    N('cmd', D, 128, [null, 'cmd'], [['ctx', 'cmd']]),
    N('release', C, 3, [null, 'release'], [['free', 'release']]),
    N('cur', D, 128, ['ctx', 'cur'], [['split', 'cur'], ['adv', 'cur']]),
    N('burst', D, 104, ['split', 'burst'], [['pack', 'burst']]),
    N('nbytes', D, 16, ['split', 'nbytes'], [['adv', 'nbytes']]),
    N('next', D, 128, ['adv', 'next'], [['ctx', 'next']]),
    N('lastb', C, 1, ['adv', 'lastb'], [['pack', 'lastb']]),
    N('map', D, 8, ['free', 'map'], [['pick', 'map']]),
    N('slot', C, 3, ['pick', 'slot'], [['pack', 'slot'], ['free', 'slot']]),
    N('arq', D, W.ar, ['pack', 'ar'], [['arff', 'd']]),
    N('ar', D, W.ar, ['arff', 'q'], [[null, 'ar']]),
    N('rtick', D, 16, ['pack', 'rtick'], [[null, 'rtick']]),
    N('wtick', D, 64, ['pack', 'wtick'], [[null, 'wtick']]),
    N('ord', D, 4, ['pack', 'ord'], [[null, 'ord']]),
  ],
  groups: [{ id: 'g_split', parent_module_id: 'Issue', label: 'Address loop', member_ids: ['ctx', 'split', 'adv'], reason: 'one transfer becomes legal bursts, rest returns to ctx' },
    { id: 'g_slot', parent_module_id: 'Issue', label: 'Slot allocation', member_ids: ['free', 'pick'], reason: 'ID/slot lifecycle, max 8 reads in flight per channel' }],
}

// ---------- Rob (reorder buffer + in-order drain) ----------
const rob = {
  id: 'Rob', name: 'Reorder buffer',
  ports: [pi('r', D, W.r), pi('rtick', D, 16), pi('stall', C, 1), po('beat', D, 129), po('rdone', D, 5)],
  instances: [
    i_('rdec', 'compute', 'R decode', 'ID -> slot, strip', [pi('r', D, W.r), po('entry', D, 131), po('slot', C, 3), po('rlast', C, 1)]),
    i_('rob', 'memory', 'Reorder buffer', '8 slots x 16 beats x 128 b', [pi('wr', D, 131), pi('wslot', C, 3), pi('rslot', C, 3), po('beat', D, 131)]),
    i_('valid', 'memory', 'Burst complete', '8 x 1, set on RLAST', [pi('slot', C, 3), pi('last', C, 1), po('ready', D, 8)]),
    i_('order', 'fifo', 'Issue order Q', '8 x 16', [pi('in', D, 16), pi('pop', C, 1), po('head', D, 16)], { timing: 'variable' }),
    i_('drain', 'control', 'In-order drain', 'head slot complete and buffer not full', [pi('head', D, 16), pi('ready', D, 8), pi('stall', C, 1), po('rslot', C, 3), po('pop', C, 1), po('done', D, 5)]),
    i_('pack', 'compute', 'Pack', 'data + burst-last', [pi('beat', D, 131), po('o', D, 129)]),
    i_('skid', 'fifo', 'Skid buffer', '2 x 129', [pi('in', D, 129), po('out', D, 129)]),
  ],
  nets: [
    N('r', D, W.r, [null, 'r'], [['rdec', 'r']]),
    N('rtick', D, 16, [null, 'rtick'], [['order', 'in']]),
    N('stall', C, 1, [null, 'stall'], [['drain', 'stall']]),
    N('entry', D, 131, ['rdec', 'entry'], [['rob', 'wr']]),
    N('slot', C, 3, ['rdec', 'slot'], [['rob', 'wslot'], ['valid', 'slot']]),
    N('rlast', C, 1, ['rdec', 'rlast'], [['valid', 'last']]),
    N('ready', D, 8, ['valid', 'ready'], [['drain', 'ready']]),
    N('head', D, 16, ['order', 'head'], [['drain', 'head']]),
    N('pop', C, 1, ['drain', 'pop'], [['order', 'pop']]),
    N('rslot', C, 3, ['drain', 'rslot'], [['rob', 'rslot']]),
    N('rbeat', D, 131, ['rob', 'beat'], [['pack', 'beat']]),
    N('pk', D, 129, ['pack', 'o'], [['skid', 'in']]),
    N('beat', D, 129, ['skid', 'out'], [[null, 'beat']]),
    N('rdone', D, 5, ['drain', 'done'], [[null, 'rdone']]),
  ],
  groups: [{ id: 'g_order', parent_module_id: 'Rob', label: 'In-order release', member_ids: ['valid', 'order', 'drain'], reason: 'R beats arrive out of order across IDs; drain follows issue order' }],
}

// ---------- WrGen (write address/data generation) ----------
const wr = {
  id: 'WrGen', name: 'Write burst generator',
  ports: [pi('wtick', D, 64), pi('beat', D, 129), po('dfull', C, 1), po('aw', D, W.aw), po('w', D, W.w)],
  instances: [
    i_('tq', 'fifo', 'AW ticket Q', '8 x 64', [pi('in', D, 64), po('out', D, 64)], { timing: 'variable' }),
    i_('wq', 'fifo', 'W count Q', '8 x 16', [pi('in', D, 64), po('out', D, 16)], { timing: 'variable' }),
    i_('awg', 'compute', 'AW generator', 'addr, len-1, ID {ch,0,slot}', [pi('t', D, 64), po('aw', D, W.aw)]),
    i_('awff', 'register', 'AW FF', '', [pi('d', D, W.aw), po('q', D, W.aw)], { clock_domain: 'core' }),
    i_('dbuf', 'fifo', 'Data buffer', '16 x 129', [pi('in', D, 129), po('out', D, 129), po('full', C, 1)], { timing: 'variable' }),
    i_('wgen', 'compute', 'W generator', 'beat counter, WLAST, strobe all ones', [pi('cnt', D, 16), pi('beat', D, 129), po('w', D, W.w)]),
    i_('wff', 'register', 'W FF', '', [pi('d', D, W.w), po('q', D, W.w)], { clock_domain: 'core' }),
  ],
  nets: [
    N('wtick', D, 64, [null, 'wtick'], [['tq', 'in'], ['wq', 'in']]),
    N('beat', D, 129, [null, 'beat'], [['dbuf', 'in']]),
    N('tick', D, 64, ['tq', 'out'], [['awg', 't']]),
    N('cnt', D, 16, ['wq', 'out'], [['wgen', 'cnt']]),
    N('awq', D, W.aw, ['awg', 'aw'], [['awff', 'd']]),
    N('aw', D, W.aw, ['awff', 'q'], [[null, 'aw']]),
    N('dout', D, 129, ['dbuf', 'out'], [['wgen', 'beat']]),
    N('dfull', C, 1, ['dbuf', 'full'], [[null, 'dfull']]),
    N('wgq', D, W.w, ['wgen', 'w'], [['wff', 'd']]),
    N('w', D, W.w, ['wff', 'q'], [[null, 'w']]),
  ],
  groups: [],
}

// ---------- Retire (scoreboard, status write-back, done) ----------
const ret = {
  id: 'Retire', name: 'Retire scoreboard and write-back',
  ports: [pi('rdone', D, 5), pi('b', D, W.b), pi('ord', D, 4), pi('dmeta', D, 96), po('release', C, 3), po('wbaw', D, W.aw), po('wbw', D, W.w), po('wbsel', C, 1), po('done', C, 4)],
  instances: [
    i_('bdec', 'compute', 'B decode', 'isDesc: status B; else slot + resp', [pi('b', D, W.b), po('bd', D, 5), po('wback', C, 1)]),
    i_('seen', 'memory', 'Seen flags', '8 x 2: drained, B received', [pi('rd', D, 5), pi('bd', D, 5), pi('clr', C, 3), po('flags', D, 16)]),
    i_('order', 'fifo', 'Issue order Q', '8 x 4', [pi('in', D, 4), pi('pop', C, 1), po('head', D, 4)], { timing: 'variable' }),
    i_('both', 'control', 'Both seen', 'head slot drained and B received', [pi('flags', D, 16), pi('head', D, 4), po('rel', C, 3), po('lastc', C, 1), po('pop', C, 1)]),
    i_('acc', 'register', 'Status accum', 'RRESP/BRESP error, burst count', [pi('rd', D, 5), pi('bd', D, 5), pi('clr', C, 1), po('stat', D, 16)], { clock_domain: 'core' }),
    i_('mq', 'fifo', 'Desc meta Q', '4 x 96', [pi('in', D, 96), pi('pop', C, 1), po('head', D, 96)], { timing: 'variable' }),
    i_('wbfsm', 'control', 'Write-back FSM', 'after last burst: AW+W status, wait B, then done', [pi('lastc', C, 1), pi('wback', C, 1), pi('stat', D, 16), pi('meta', D, 96), po('wb', D, 64), po('wbsel', C, 1), po('mpop', C, 1), po('done', C, 4), po('aclr', C, 1)]),
    i_('wbgen', 'compute', 'Status AW/W', 'Cmplt, error, bytes -> descriptor status', [pi('wb', D, 64), po('aw', D, W.aw), po('w', D, W.w)]),
  ],
  nets: [
    N('rdone', D, 5, [null, 'rdone'], [['seen', 'rd'], ['acc', 'rd']]),
    N('b', D, W.b, [null, 'b'], [['bdec', 'b']]),
    N('ordin', D, 4, [null, 'ord'], [['order', 'in']]),
    N('dmeta', D, 96, [null, 'dmeta'], [['mq', 'in']]),
    N('bd', D, 5, ['bdec', 'bd'], [['seen', 'bd'], ['acc', 'bd']]),
    N('wback', C, 1, ['bdec', 'wback'], [['wbfsm', 'wback']]),
    N('flags', D, 16, ['seen', 'flags'], [['both', 'flags']]),
    N('ohead', D, 4, ['order', 'head'], [['both', 'head']]),
    N('rel', C, 3, ['both', 'rel'], [[null, 'release'], ['seen', 'clr']]),
    N('lastc', C, 1, ['both', 'lastc'], [['wbfsm', 'lastc']]),
    N('opop', C, 1, ['both', 'pop'], [['order', 'pop']]),
    N('stat', D, 16, ['acc', 'stat'], [['wbfsm', 'stat']]),
    N('aclr', C, 1, ['wbfsm', 'aclr'], [['acc', 'clr']]),
    N('mhead', D, 96, ['mq', 'head'], [['wbfsm', 'meta']]),
    N('mpop', C, 1, ['wbfsm', 'mpop'], [['mq', 'pop']]),
    N('wb', D, 64, ['wbfsm', 'wb'], [['wbgen', 'wb']]),
    N('wbsel', C, 1, ['wbfsm', 'wbsel'], [[null, 'wbsel']]),
    N('wbaw', D, W.aw, ['wbgen', 'aw'], [[null, 'wbaw']]),
    N('wbw', D, W.w, ['wbgen', 'w'], [[null, 'wbw']]),
    N('done', C, 4, ['wbfsm', 'done'], [[null, 'done']]),
  ],
  groups: [{ id: 'g_sb', parent_module_id: 'Retire', label: 'Retire scoreboard', member_ids: ['seen', 'order', 'both'], reason: 'slot is released only after the read drained and the write B arrived; commits in issue order' }],
}

// ---------- Chan (one channel) ----------
const modOf = (m, id, label, detail) => i_(id, 'module', label, detail, m.ports.map((p) => ({ ...p })), { module_ref: m.id })
const chan = {
  id: 'Chan', name: 'DMA channel',
  ports: [pi('head', A, 48), pi('kick', C, 1), pi('r', D, W.r), pi('b', D, W.b), po('ar', D, W.ar), po('aw', D, W.aw), po('w', D, W.w), po('done', C, 4)],
  instances: [
    modOf(fetch, 'fetch', 'Descriptor fetch', 'chain, prefetch to queue'),
    i_('dq', 'fifo', 'Descriptor Q', '4 x 304 (prefetch depth)', [pi('in', D, 304), po('out', D, 304), po('full', C, 1)], { timing: 'variable' }),
    i_('fork', 'compute', 'Descriptor fork', 'cmd to Issue, meta to Retire', [pi('desc', D, 304), po('cmd', D, 128), po('meta', D, 96)]),
    modOf(issue, 'issue', 'Issue', '8 slots'),
    modOf(rob, 'rob', 'Reorder buffer', 'in-order drain'),
    modOf(wr, 'wr', 'Write generator', 'AW + W'),
    modOf(ret, 'ret', 'Retire', 'scoreboard + write-back'),
    i_('armux', 'switch', 'AR mux', 'descriptor fetch over data read', [pi('i0', D, W.ar), pi('i1', D, W.ar), po('o', D, W.ar)]),
    i_('rsplit', 'switch', 'R split', 'ID isDesc bit', [pi('r', D, W.r), po('od', D, W.r), po('or', D, W.r)]),
    i_('awmux', 'switch', 'AW mux', 'data or status write-back', [pi('i0', D, W.aw), pi('i1', D, W.aw), pi('sel', C, 1), po('o', D, W.aw)]),
    i_('wmux', 'switch', 'W mux', 'data or status write-back', [pi('i0', D, W.w), pi('i1', D, W.w), pi('sel', C, 1), po('o', D, W.w)]),
  ],
  nets: [
    N('head', A, 48, [null, 'head'], [['fetch', 'head']]),
    N('kick', C, 1, [null, 'kick'], [['fetch', 'kick']]),
    N('r', D, W.r, [null, 'r'], [['rsplit', 'r']]),
    N('b', D, W.b, [null, 'b'], [['ret', 'b']]),
    N('rd', D, W.r, ['rsplit', 'od'], [['fetch', 'r']]),
    N('rr', D, W.r, ['rsplit', 'or'], [['rob', 'r']]),
    N('dar', D, W.ar, ['fetch', 'ar'], [['armux', 'i0']]),
    N('rar', D, W.ar, ['issue', 'ar'], [['armux', 'i1']]),
    N('ar', D, W.ar, ['armux', 'o'], [[null, 'ar']]),
    N('desc', D, 304, ['fetch', 'desc'], [['dq', 'in']]),
    N('dfull', C, 1, ['dq', 'full'], [['fetch', 'full']]),
    N('dout', D, 304, ['dq', 'out'], [['fork', 'desc']]),
    N('cmd', D, 128, ['fork', 'cmd'], [['issue', 'cmd']]),
    N('meta', D, 96, ['fork', 'meta'], [['ret', 'dmeta']]),
    N('rtick', D, 16, ['issue', 'rtick'], [['rob', 'rtick']]),
    N('wtick', D, 64, ['issue', 'wtick'], [['wr', 'wtick']]),
    N('ord', D, 4, ['issue', 'ord'], [['ret', 'ord']]),
    N('release', C, 3, ['ret', 'release'], [['issue', 'release']]),
    N('beat', D, 129, ['rob', 'beat'], [['wr', 'beat']]),
    N('rdone', D, 5, ['rob', 'rdone'], [['ret', 'rdone']]),
    N('stall', C, 1, ['wr', 'dfull'], [['rob', 'stall']]),
    N('daw', D, W.aw, ['wr', 'aw'], [['awmux', 'i0']]),
    N('sa', D, W.aw, ['ret', 'wbaw'], [['awmux', 'i1']]),
    N('dw', D, W.w, ['wr', 'w'], [['wmux', 'i0']]),
    N('sw', D, W.w, ['ret', 'wbw'], [['wmux', 'i1']]),
    N('wbsel', C, 1, ['ret', 'wbsel'], [['awmux', 'sel'], ['wmux', 'sel']]),
    N('aw', D, W.aw, ['awmux', 'o'], [[null, 'aw']]),
    N('w', D, W.w, ['wmux', 'o'], [[null, 'w']]),
    N('done', C, 4, ['ret', 'done'], [[null, 'done']]),
  ],
  groups: [
    { id: 'g_front', parent_module_id: 'Chan', label: 'Descriptor path', member_ids: ['fetch', 'dq', 'fork'], reason: 'scatter/gather: descriptors are fetched from memory by the DMA' },
    { id: 'g_rd', parent_module_id: 'Chan', label: 'Read path', member_ids: ['issue', 'rob'], reason: 'burst splitter, reads with slot IDs, reorder buffer' },
    { id: 'g_wr', parent_module_id: 'Chan', label: 'Write path', member_ids: ['wr', 'ret', 'awmux', 'wmux'], reason: 'write bursts, retire, status write-back' },
  ],
}

// ---------- Csr ----------
const csr = {
  id: 'Csr', name: 'CSR block',
  ports: [pi('req', D, 64), pi('dn0', C, 4), pi('dn1', C, 4), po('rsp', D, 32), po('irq', C, 1), po('hd0', A, 48), po('k0', C, 1), po('hd1', A, 48), po('k1', C, 1)],
  instances: [
    i_('dec', 'compute', 'Register decode', 'write/read strobes by offset', [pi('req', D, 64), po('d0', A, 48), po('w0', C, 1), po('d1', A, 48), po('w1', C, 1), po('cfg', C, 4), po('ack', C, 4), po('rsel', C, 4)]),
    i_('head0', 'register', 'HEAD0', 'first descriptor address', [pi('d', A, 48), pi('en', C, 1), po('q', A, 48), po('kick', C, 1)], { clock_domain: 'core' }),
    i_('head1', 'register', 'HEAD1', 'first descriptor address', [pi('d', A, 48), pi('en', C, 1), po('q', A, 48), po('kick', C, 1)], { clock_domain: 'core' }),
    i_('ie', 'register', 'IRQ enable', '2 channels + error', [pi('d', C, 4), po('q', C, 4)], { clock_domain: 'core' }),
    i_('sts', 'memory', 'Status', 'done count, error, pending (W1C)', [pi('dn0', C, 4), pi('dn1', C, 4), pi('clr', C, 4), po('pend', C, 4), po('sv', D, 32)]),
    i_('irqg', 'compute', 'IRQ combine', 'pending AND enable, OR', [pi('pend', C, 4), pi('ie', C, 4), po('irq', C, 1)]),
    i_('rmux', 'switch', 'Read mux', 'status or enable', [pi('sv', D, 32), pi('ie', C, 4), pi('rsel', C, 4), po('o', D, 32)]),
  ],
  nets: [
    N('req', D, 64, [null, 'req'], [['dec', 'req']]),
    N('dn0', C, 4, [null, 'dn0'], [['sts', 'dn0']]),
    N('dn1', C, 4, [null, 'dn1'], [['sts', 'dn1']]),
    N('d0', A, 48, ['dec', 'd0'], [['head0', 'd']]),
    N('w0', C, 1, ['dec', 'w0'], [['head0', 'en']]),
    N('d1', A, 48, ['dec', 'd1'], [['head1', 'd']]),
    N('w1', C, 1, ['dec', 'w1'], [['head1', 'en']]),
    N('cfg', C, 4, ['dec', 'cfg'], [['ie', 'd']]),
    N('ack', C, 4, ['dec', 'ack'], [['sts', 'clr']]),
    N('rsel', C, 4, ['dec', 'rsel'], [['rmux', 'rsel']]),
    N('hd0', A, 48, ['head0', 'q'], [[null, 'hd0']]),
    N('k0', C, 1, ['head0', 'kick'], [[null, 'k0']]),
    N('hd1', A, 48, ['head1', 'q'], [[null, 'hd1']]),
    N('k1', C, 1, ['head1', 'kick'], [[null, 'k1']]),
    N('iev', C, 4, ['ie', 'q'], [['irqg', 'ie'], ['rmux', 'ie']]),
    N('pend', C, 4, ['sts', 'pend'], [['irqg', 'pend']]),
    N('sv', D, 32, ['sts', 'sv'], [['rmux', 'sv']]),
    N('irq', C, 1, ['irqg', 'irq'], [[null, 'irq']]),
    N('rsp', D, 32, ['rmux', 'o'], [[null, 'rsp']]),
  ],
  groups: [],
}

// ---------- Top ----------
const top = {
  id: 'DMA2V2', name: '2-channel scatter/gather DMA  /  AXI master',
  ports: [pi('csr_req', D, 64), po('csr_rsp', D, 32), po('irq', C, 1), po('m_ar', D, W.ar), pi('m_r', D, W.r), po('m_aw', D, W.aw), po('m_w', D, W.w), pi('m_b', D, W.b)],
  instances: [
    modOf(csr, 'csr', 'CSR', 'doorbell, status, IRQ'),
    modOf(chan, 'ch0', 'Channel 0', 'fetch, split, ROB, retire'),
    modOf(chan, 'ch1', 'Channel 1', 'fetch, split, ROB, retire'),
    i_('ar_arb', 'switch', 'AR arbiter', 'round-robin between channels', [pi('i0', D, W.ar), pi('i1', D, W.ar), po('o', D, W.ar)]),
    i_('r_dmx', 'switch', 'R demux', 'by ID[4] = channel', [pi('r', D, W.r), po('o0', D, W.r), po('o1', D, W.r)]),
    i_('aw_arb', 'switch', 'AW arbiter', 'round-robin; grant recorded for W', [pi('i0', D, W.aw), pi('i1', D, W.aw), po('o', D, W.aw), po('gnt', C, 1)]),
    i_('w_ord', 'fifo', 'W order Q', 'channel of each granted AW, 8 x 1', [pi('push', C, 1), pi('pop', C, 1), po('sel', C, 1)], { timing: 'variable' }),
    i_('w_mux', 'switch', 'W mux', 'channel at W order Q head', [pi('i0', D, W.w), pi('i1', D, W.w), pi('sel', C, 1), po('o', D, W.w), po('wlast', C, 1)]),
    i_('b_dmx', 'switch', 'B demux', 'by ID[4] = channel', [pi('b', D, W.b), po('o0', D, W.b), po('o1', D, W.b)]),
  ],
  nets: [
    N('csr_req', D, 64, [null, 'csr_req'], [['csr', 'req']]),
    N('csr_rsp', D, 32, ['csr', 'rsp'], [[null, 'csr_rsp']]),
    N('irq', C, 1, ['csr', 'irq'], [[null, 'irq']]),
    N('hd0', A, 48, ['csr', 'hd0'], [['ch0', 'head']]),
    N('k0', C, 1, ['csr', 'k0'], [['ch0', 'kick']]),
    N('hd1', A, 48, ['csr', 'hd1'], [['ch1', 'head']]),
    N('k1', C, 1, ['csr', 'k1'], [['ch1', 'kick']]),
    N('dn0', C, 4, ['ch0', 'done'], [['csr', 'dn0']]),
    N('dn1', C, 4, ['ch1', 'done'], [['csr', 'dn1']]),
    N('ar0', D, W.ar, ['ch0', 'ar'], [['ar_arb', 'i0']]),
    N('ar1', D, W.ar, ['ch1', 'ar'], [['ar_arb', 'i1']]),
    N('m_ar', D, W.ar, ['ar_arb', 'o'], [[null, 'm_ar']]),
    N('m_r', D, W.r, [null, 'm_r'], [['r_dmx', 'r']]),
    N('r0', D, W.r, ['r_dmx', 'o0'], [['ch0', 'r']]),
    N('r1', D, W.r, ['r_dmx', 'o1'], [['ch1', 'r']]),
    N('aw0', D, W.aw, ['ch0', 'aw'], [['aw_arb', 'i0']]),
    N('aw1', D, W.aw, ['ch1', 'aw'], [['aw_arb', 'i1']]),
    N('m_aw', D, W.aw, ['aw_arb', 'o'], [[null, 'm_aw']]),
    N('awgnt', C, 1, ['aw_arb', 'gnt'], [['w_ord', 'push']]),
    N('wsel', C, 1, ['w_ord', 'sel'], [['w_mux', 'sel']]),
    N('wlast', C, 1, ['w_mux', 'wlast'], [['w_ord', 'pop']]),
    N('w0', D, W.w, ['ch0', 'w'], [['w_mux', 'i0']]),
    N('w1', D, W.w, ['ch1', 'w'], [['w_mux', 'i1']]),
    N('m_w', D, W.w, ['w_mux', 'o'], [[null, 'm_w']]),
    N('m_b', D, W.b, [null, 'm_b'], [['b_dmx', 'b']]),
    N('b0', D, W.b, ['b_dmx', 'o0'], [['ch0', 'b']]),
    N('b1', D, W.b, ['b_dmx', 'o1'], [['ch1', 'b']]),
  ],
  groups: [
    { id: 'g_axi', parent_module_id: 'DMA2V2', label: 'AXI master port (shared)', member_ids: ['ar_arb', 'r_dmx', 'aw_arb', 'w_ord', 'w_mux', 'b_dmx'], reason: 'five AXI channels shared by both DMA channels; W follows AW grant order' },
  ],
}

const mods = [top, chan, csr, fetch, issue, rob, wr, ret]
const circuit = {
  schema_version: '0.1',
  revision: 'dma2v2-1',
  source: 'Research-based Claude fixture; see examples/dma2-v2/understanding.md (PULP iDMA, AMD PG021, AXI4)',
  assumptions: [
    'Address 48 b, data 128 b. AXI ID 5 b = {channel, isDesc, slot[2:0]}; 8 read slots per channel (16 outstanding reads total). AW/AR = 66 b, W = 145 b (128 data, 16 strobe, last), B = 7 b, R = 136 b (ID, data, 2 RESP, last).',
    'Descriptor: 256 b = flags 32, length 32, next 64, src 64, dst 64 (PULP iDMA desc64 layout); chain ends at next = all ones. Only low 48 address bits are used. AMD PG021 descriptors differ (NXTDESC, BUFFER_ADDRESS, CONTROL, STATUS); the PULP layout was chosen.',
    'One common burst splitter per channel cuts at the nearer of the source and destination 4 KB boundary and 16 beats. Source and destination are assumed to have equal alignment modulo 16 B (no barrel shifter, unlike iDMA).',
    'Slot = reorder buffer entry = AXI ID. It is released only after the read burst drained and the write B response arrived (retire scoreboard), in issue order.',
    'Status write-back (one write of Cmplt, error and byte count to the descriptor status word) is issued only after all bursts of the descriptor completed, so within a channel it never interleaves with data AW/W and needs no extra W order queue. Across channels, W follows AW grant order (W order Q).',
    'Descriptor fetch is serial along the chain (next is known only after the fetch); prefetch depth is the 4-entry descriptor queue. RRESP/BRESP errors are accumulated and written in the status; no abort/retry logic is modelled.',
    'CSR: write to HEAD starts the channel (doorbell). Clock, reset, VALID/READY and CDC are omitted. No timing is claimed.',
  ],
  top_module_id: 'DMA2V2',
  modules: mods.map((m) => ({ id: m.id, name: m.name, ports: m.ports, instances: m.instances, nets: m.nets, groups: m.groups })),
}
mkdirSync('examples/dma2-v2', { recursive: true })
writeFileSync('examples/dma2-v2/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
writeFileSync('examples/dma2-v2/operations.json', JSON.stringify({
  'Doorbell and descriptor fetch (ch0)': [['csr_req', 'Software writes HEAD0'], ['hd0', 'Descriptor address'], ['k0', 'Doorbell starts fetch'], ['ar0', 'AR for descriptor (ID isDesc)'], ['m_ar', 'AR to memory'], ['m_r', 'Descriptor beats return'], ['r0', 'Demux to channel 0']],
  'Copy one burst (ch0)': [['ar0', 'AR, slot-tagged'], ['m_ar', 'AR to memory'], ['m_r', 'R beats, may reorder across IDs'], ['r0', 'To channel 0 ROB'], ['aw0', 'AW for same burst'], ['awgnt', 'Grant recorded'], ['m_aw', 'AW to memory'], ['w0', 'W beats'], ['wsel', 'W follows AW order'], ['m_w', 'W to memory'], ['m_b', 'B response'], ['b0', 'To channel 0 retire']],
  'Completion and interrupt (ch0)': [['m_b', 'Last B'], ['b0', 'Retire sees both flags'], ['aw0', 'Status write-back AW'], ['w0', 'Status write-back W'], ['m_b', 'B for status'], ['dn0', 'Done event'], ['irq', 'Interrupt'], ['csr_rsp', 'Software reads status']],
}, null, 2) + '\n')
