// Banked non-blocking L2 cache v2. Written from the research in examples/l2c-v2/understanding.md
// (Kroft MSHR, OpenPiton L2 microarchitecture spec, CVA6 miss handler, RSIM MSHR/write-back-buffer manual).
// Claude-authored fixture. Parameters: PA 40 b, 64 B line, 2 ways, 256 sets/bank, 4 banks (128 KiB),
// bank = PA[7:6], set index = PA[15:8], tag = PA[39:16] (24 b). Pipeline stage tags S0..S4 are in `detail`.
import { writeFileSync, mkdirSync } from 'node:fs'
const D = 'data', C = 'control', A = 'address'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const pi = (id, kind, w) => P(id, 'in', kind, w)
const po = (id, kind, w) => P(id, 'out', kind, w)
const I = (id, type, label, detail, ports, extra = {}) => ({ id, type, label, ...(detail ? { detail } : {}), ports, ...extra })

// Builds one module; nets are given as [id, 'src.port' | '@boundaryPort', ['sink.port' | '@boundaryPort', ...]].
function mod(id, name, ports, instances, netSpecs, groups) {
  const ref = (s) => (s.startsWith('@') ? { instance_id: null, port_id: s.slice(1) } : { instance_id: s.split('.')[0], port_id: s.split('.')[1] })
  const portOf = (r) => {
    if (r.instance_id === null) return ports.find((p) => p.id === r.port_id)
    const ins = instances.find((i) => i.id === r.instance_id)
    if (!ins) throw new Error(`${id}: no instance ${r.instance_id}`)
    return ins.ports.find((p) => p.id === r.port_id)
  }
  const nets = netSpecs.map(([nid, src, sinks]) => {
    const s = ref(src), p = portOf(s)
    if (!p) throw new Error(`${id}: bad source ${src} of ${nid}`)
    for (const k of sinks) { const q = portOf(ref(k)); if (!q) throw new Error(`${id}: bad sink ${k} of ${nid}`); if (q.width_bits !== p.width_bits) throw new Error(`${id}: width ${nid} ${src}=${p.width_bits} ${k}=${q.width_bits}`) }
    return { id: nid, kind: p.kind, payload_width_bits: p.width_bits, physical_width_bits: p.width_bits, source: s, sinks: sinks.map(ref), clock_frequency_mhz: 1000, transfers_per_cycle: 1, parallel_channels: 1 }
  })
  return { id, name, ports, instances, nets, groups: groups.map(([gid, label, members, reason]) => ({ id: gid, parent_module_id: id, label, member_ids: members, reason })) }
}
const mem = (id, label, detail, w) => I(id, 'memory', label, detail, [pi('wd', D, w), pi('wa', A, 8), pi('ra', A, 8), po('rd', D, w)])

// ---------------- Arrays2: tag / data per way, valid-dirty, LRU ----------------
const arrays = mod('Arrays2', 'Arrays   /   tag, data, valid-dirty, LRU (S1)',
  [pi('query', D, 200), pi('write', D, 547), pi('lruw', D, 9), po('ways', D, 1277)],
  [
    I('split', 'compute', 'Set decode', 'index = PA[15:8] (256 sets); PA[5:0] offset, PA[7:6] bank select', [pi('query', D, 200), po('set', A, 8)]),
    I('steer', 'switch', 'Write steer', 'way / set; tag, V/D, LRU fields', [pi('write', D, 547), pi('lruw', D, 9), po('wset', A, 8), po('tw0', D, 24), po('dw0', D, 512), po('tw1', D, 24), po('dw1', D, 512), po('vdw', D, 4), po('lrw', D, 1)]),
    I('delay', 'register', 'Request align', 'S1: matches SRAM read latency', [pi('query', D, 200), po('aligned', D, 200)]),
    I('join', 'compute', 'Read bundle', '2 ways + V/D + LRU + request', [pi('aligned', D, 200), pi('t0', D, 24), pi('t1', D, 24), pi('d0', D, 512), pi('d1', D, 512), pi('vd', D, 4), pi('lru', D, 1), po('ways', D, 1277)]),
    mem('tag0', 'Tag way 0', '256 x 24 (PA[39:16])', 24), mem('tag1', 'Tag way 1', '256 x 24 (PA[39:16])', 24),
    mem('data0', 'Data way 0', '256 x 512 (64 B line)', 512), mem('data1', 'Data way 1', '256 x 512 (64 B line)', 512),
    mem('vd', 'Valid / dirty', '256 x 4 (V,D per way)', 4), mem('lru', 'LRU', '256 x 1 (2-way LRU bit)', 1),
  ],
  [
    ['ar_query', '@query', ['split.query', 'delay.query']],
    ['ar_set', 'split.set', ['tag0.ra', 'tag1.ra', 'data0.ra', 'data1.ra', 'vd.ra', 'lru.ra']],
    ['ar_aligned', 'delay.aligned', ['join.aligned']],
    ['ar_write', '@write', ['steer.write']], ['ar_lruw', '@lruw', ['steer.lruw']],
    ['ar_wset', 'steer.wset', ['tag0.wa', 'tag1.wa', 'data0.wa', 'data1.wa', 'vd.wa', 'lru.wa']],
    ['ar_tw0', 'steer.tw0', ['tag0.wd']], ['ar_tw1', 'steer.tw1', ['tag1.wd']],
    ['ar_dw0', 'steer.dw0', ['data0.wd']], ['ar_dw1', 'steer.dw1', ['data1.wd']],
    ['ar_vdw', 'steer.vdw', ['vd.wd']], ['ar_lrw', 'steer.lrw', ['lru.wd']],
    ['ar_t0', 'tag0.rd', ['join.t0']], ['ar_t1', 'tag1.rd', ['join.t1']],
    ['ar_d0', 'data0.rd', ['join.d0']], ['ar_d1', 'data1.rd', ['join.d1']],
    ['ar_vd', 'vd.rd', ['join.vd']], ['ar_lru', 'lru.rd', ['join.lru']],
    ['ar_ways', 'join.ways', ['@ways']],
  ],
  [['ar_way0', 'Way 0', ['tag0', 'data0'], 'One tag and one data SRAM per way'], ['ar_way1', 'Way 1', ['tag1', 'data1'], 'One tag and one data SRAM per way'], ['ar_state', 'Per-set state', ['vd', 'lru'], 'Valid/dirty and replacement state, one entry per set']])

// ---------------- Lookup: tag compare, way select, hit data, victim ----------------
const lookup = mod('Lookup2', 'Lookup   /   tag compare and way select (S2, S3)',
  [pi('record', D, 1277), po('hit', D, 144), po('store', D, 547), po('miss', D, 208), po('maddr', A, 40), po('victim', D, 552), po('vvalid', C, 1), po('lruupd', D, 9)],
  [
    I('unpack', 'compute', 'Unpack', 'request, 2 x (tag, V/D), 2 lines, LRU', [pi('record', D, 1277), po('req', D, 200), po('tv0', D, 26), po('tv1', D, 26), po('dat0', D, 512), po('dat1', D, 512), po('lru', D, 1)]),
    I('cmp0', 'compute', 'Tag EQ 0', 'S2: valid and tag == PA[39:16]', [pi('tv', D, 26), pi('req', D, 200), po('eq', C, 1)]),
    I('cmp1', 'compute', 'Tag EQ 1', 'S2: valid and tag == PA[39:16]', [pi('tv', D, 26), pi('req', D, 200), po('eq', C, 1)]),
    I('choose', 'control', 'Way select', 'hit way; on miss victim = invalid way else LRU', [pi('eq0', C, 1), pi('eq1', C, 1), pi('lru', D, 1), pi('tv0', D, 26), pi('tv1', D, 26), po('hit', C, 1), po('way', C, 1), po('evict', C, 1)]),
    I('select', 'switch', 'Line select', 'chosen way (hit or victim)', [pi('dat0', D, 512), pi('dat1', D, 512), pi('way', C, 1), po('line', D, 512)]),
    I('vtag', 'switch', 'Victim tag select', 'old tag of chosen way', [pi('tv0', D, 26), pi('tv1', D, 26), pi('way', C, 1), po('otag', D, 24)]),
    I('word', 'compute', 'Word mux', '512 to 128 by PA[5:4]', [pi('req', D, 200), pi('line', D, 512), po('word', D, 144)]),
    I('merge', 'compute', 'Byte merge', 'store hit: 16 byte lanes, sets dirty', [pi('req', D, 200), pi('line', D, 512), pi('way', C, 1), pi('hit', C, 1), po('store', D, 547)]),
    I('vaddr', 'compute', 'Victim line', 'old tag + set + 64 B line', [pi('req', D, 200), pi('otag', D, 24), pi('line', D, 512), po('victim', D, 552)]),
    I('mrec', 'compute', 'Miss record', 'S3: request + victim way, only when not hit', [pi('req', D, 200), pi('way', C, 1), pi('hit', C, 1), pi('evict', C, 1), po('miss', D, 208), po('maddr', A, 40)]),
    I('lrupd', 'compute', 'LRU update', 'touch chosen way, writes LRU array', [pi('req', D, 200), pi('way', C, 1), po('lruupd', D, 9)]),
    I('result', 'register', 'Hit FF', 'S3: response register', [pi('word', D, 144), pi('hit', C, 1), po('hitrsp', D, 144)]),
  ],
  [
    ['lk_record', '@record', ['unpack.record']],
    ['lk_req', 'unpack.req', ['cmp0.req', 'cmp1.req', 'word.req', 'merge.req', 'vaddr.req', 'mrec.req', 'lrupd.req']],
    ['lk_tv0', 'unpack.tv0', ['cmp0.tv', 'choose.tv0', 'vtag.tv0']], ['lk_tv1', 'unpack.tv1', ['cmp1.tv', 'choose.tv1', 'vtag.tv1']],
    ['lk_dat0', 'unpack.dat0', ['select.dat0']], ['lk_dat1', 'unpack.dat1', ['select.dat1']],
    ['lk_lru', 'unpack.lru', ['choose.lru']],
    ['lk_eq0', 'cmp0.eq', ['choose.eq0']], ['lk_eq1', 'cmp1.eq', ['choose.eq1']],
    ['lk_hit', 'choose.hit', ['merge.hit', 'mrec.hit', 'result.hit']],
    ['lk_way', 'choose.way', ['select.way', 'vtag.way', 'merge.way', 'mrec.way', 'lrupd.way']],
    ['lk_evict', 'choose.evict', ['mrec.evict', '@vvalid']],
    ['lk_line', 'select.line', ['word.line', 'merge.line', 'vaddr.line']],
    ['lk_otag', 'vtag.otag', ['vaddr.otag']],
    ['lk_word', 'word.word', ['result.word']],
    ['lk_hitrsp', 'result.hitrsp', ['@hit']],
    ['lk_store', 'merge.store', ['@store']], ['lk_victim', 'vaddr.victim', ['@victim']],
    ['lk_miss', 'mrec.miss', ['@miss']], ['lk_maddr', 'mrec.maddr', ['@maddr']], ['lk_lruupd', 'lrupd.lruupd', ['@lruupd']],
  ],
  [['lk_tags', 'Tag compare and way choice', ['cmp0', 'cmp1', 'choose', 'vtag'], 'S2'], ['lk_hitpath', 'Hit data path', ['select', 'word', 'merge', 'result'], 'S2-S3']])

// ---------------- Mshr2: MSHR file with full/backpressure ----------------
const mshr = mod('Mshr2', 'MSHR   /   8 entries, merge and replay',
  [pi('alloc', D, 208), pi('wbhit', C, 1), pi('slot', D, 3), pi('done', C, 1), pi('gnt', C, 1), po('full', C, 1), po('pending', D, 416), po('read', D, 48)],
  [
    I('cam', 'compute', 'Line CAM', '8 x 34: tag + set of in-flight lines', [pi('alloc', D, 208), po('hit', C, 1), po('idx', D, 3)]),
    I('allocr', 'control', 'Allocator', 'free list of 8; primary miss takes a slot; full when none left', [pi('hit', C, 1), pi('idx', D, 3), pi('rel', C, 1), po('slot', D, 3), po('new', C, 1), po('full', C, 1)]),
    I('table', 'memory', 'Waiters', '8 x 416: primary + 1 merged secondary', [pi('alloc', D, 208), pi('idx', D, 3), pi('slot', D, 3), pi('ra', D, 3), po('rd', D, 416)]),
    I('pack', 'compute', 'Read pack', 'PA[39:6] + slot id', [pi('alloc', D, 208), pi('slot', D, 3), pi('new', C, 1), po('cmd', D, 48)]),
    I('rq', 'fifo', 'Read Q', '4 x 48; held while a WB entry has the same line', [pi('cmd', D, 48), pi('hold', C, 1), pi('gnt', C, 1), po('out', D, 48)]),
  ],
  [
    ['ms_alloc', '@alloc', ['cam.alloc', 'table.alloc', 'pack.alloc']],
    ['ms_hit', 'cam.hit', ['allocr.hit']], ['ms_idx', 'cam.idx', ['allocr.idx', 'table.idx']],
    ['ms_slot', 'allocr.slot', ['table.slot', 'pack.slot']], ['ms_new', 'allocr.new', ['pack.new']],
    ['ms_full', 'allocr.full', ['@full']],
    ['ms_rslot', '@slot', ['table.ra']], ['ms_pending', 'table.rd', ['@pending']],
    ['ms_done', '@done', ['allocr.rel']], ['ms_wbhit', '@wbhit', ['rq.hold']], ['ms_gnt', '@gnt', ['rq.gnt']],
    ['ms_cmd', 'pack.cmd', ['rq.cmd']], ['ms_read', 'rq.out', ['@read']],
  ], [])

// ---------------- WbBuf: writeback buffer with address check ----------------
const wbuf = mod('WbBuf', 'Write-back buffer   /   4 entries, address check',
  [pi('victim', D, 552), pi('push', C, 1), pi('chk', A, 40), pi('ack', D, 8), pi('gnt', C, 1), po('wb', D, 552), po('hit', C, 1), po('full', C, 1)],
  [
    I('fifo', 'fifo', 'WB buffer', '4 x 552; entry stays until memory ack', [pi('in', D, 552), pi('en', C, 1), pi('sent', C, 1), pi('free', C, 1), po('out', D, 552), po('tags', A, 136), po('full', C, 1)]),
    I('wcam', 'compute', 'Address check', '4 x 34 compare of new miss PA[39:6]', [pi('chk', A, 40), pi('tags', A, 136), po('hit', C, 1)]),
    I('ackd', 'control', 'Ack decode', 'memory write ack frees the entry', [pi('ack', D, 8), po('free', C, 1)]),
  ],
  [
    ['wb_victim', '@victim', ['fifo.in']], ['wb_push', '@push', ['fifo.en']], ['wb_chk', '@chk', ['wcam.chk']],
    ['wb_ack', '@ack', ['ackd.ack']], ['wb_free', 'ackd.free', ['fifo.free']], ['wb_gnt', '@gnt', ['fifo.sent']],
    ['wb_tags', 'fifo.tags', ['wcam.tags']], ['wb_hitn', 'wcam.hit', ['@hit']],
    ['wb_out', 'fifo.out', ['@wb']], ['wb_fullp', 'fifo.full', ['@full']],
  ], [])

// ---------------- Refill2: install, replay ----------------
const refill = mod('Refill2', 'Refill   /   install line and replay waiters (S4)',
  [pi('line', D, 520), pi('pending', D, 416), po('slot', D, 3), po('write', D, 547), po('rsp', D, 144), po('done', C, 1)],
  [
    I('fq', 'fifo', 'Fill queue', '2 x 520: slot id + line', [pi('in', D, 520), po('head', D, 520)]),
    I('dec', 'compute', 'Decode slot', 'MSHR slot from fill ID', [pi('head', D, 520), po('slot', D, 3), po('data', D, 512)]),
    I('replay', 'switch', 'Replay waiters', 'primary first, then merged secondary', [pi('pending', D, 416), po('first', D, 208), po('rel', C, 1)]),
    I('merge', 'compute', 'Install merge', 'apply waiting stores; set V, D; write tag, way, set', [pi('data', D, 512), pi('first', D, 208), po('write', D, 547)]),
    I('word', 'compute', 'Word mux', '512 to 128 for the waiting read', [pi('first', D, 208), pi('write', D, 547), po('word', D, 144)]),
    I('fillff', 'register', 'Fill FF', 'S4: response register', [pi('word', D, 144), po('rsp', D, 144)]),
  ],
  [
    ['rf_line', '@line', ['fq.in']], ['rf_head', 'fq.head', ['dec.head']],
    ['rf_slot', 'dec.slot', ['@slot']], ['rf_data', 'dec.data', ['merge.data']],
    ['rf_pending', '@pending', ['replay.pending']], ['rf_first', 'replay.first', ['merge.first', 'word.first']],
    ['rf_rel', 'replay.rel', ['@done']],
    ['rf_upd', 'merge.write', ['word.write', '@write']], ['rf_word', 'word.word', ['fillff.word']], ['rf_rsp', 'fillff.rsp', ['@rsp']],
  ], [])

// ---------------- Bank2 ----------------
const bank = mod('Bank2', 'Bank   /   2-way, non-blocking, 32 KiB',
  [pi('req', D, 200), pi('fill', D, 520), pi('ack', D, 8), pi('rd_gnt', C, 1), pi('wb_gnt', C, 1), po('rsp', D, 144), po('mrq', D, 48), po('mwb', D, 552), po('full', C, 1)],
  [
    I('s0', 'register', 'Request FF', 'S0: holds request while stalled', [pi('input', D, 200), pi('hold', C, 1), po('query', D, 200)]),
    I('array', 'module', 'Arrays', 'tag, data, V/D, LRU (S1)', [pi('query', D, 200), pi('write', D, 547), pi('lruw', D, 9), po('ways', D, 1277)], { module_ref: 'Arrays2' }),
    I('probe', 'module', 'Lookup', 'tag compare, way select (S2, S3)', [pi('record', D, 1277), po('hit', D, 144), po('store', D, 547), po('miss', D, 208), po('maddr', A, 40), po('victim', D, 552), po('vvalid', C, 1), po('lruupd', D, 9)], { module_ref: 'Lookup2' }),
    I('miss', 'module', 'MSHR file', '8 entries, merge, full', [pi('alloc', D, 208), pi('wbhit', C, 1), pi('slot', D, 3), pi('done', C, 1), pi('gnt', C, 1), po('full', C, 1), po('pending', D, 416), po('read', D, 48)], { module_ref: 'Mshr2' }),
    I('wbuf', 'module', 'Write-back buffer', '4 entries, address check', [pi('victim', D, 552), pi('push', C, 1), pi('chk', A, 40), pi('ack', D, 8), pi('gnt', C, 1), po('wb', D, 552), po('hit', C, 1), po('full', C, 1)], { module_ref: 'WbBuf' }),
    I('install', 'module', 'Refill', 'install and replay (S4)', [pi('line', D, 520), pi('pending', D, 416), po('slot', D, 3), po('write', D, 547), po('rsp', D, 144), po('done', C, 1)], { module_ref: 'Refill2' }),
    I('update', 'switch', 'Array write arb', 'refill has priority over store hit', [pi('store', D, 547), pi('refill', D, 547), po('commit', D, 547)]),
    I('reply', 'switch', 'Reply arb', 'hit vs refilled response', [pi('hit', D, 144), pi('refilled', D, 144), po('return', D, 144)]),
    I('stall', 'control', 'Stall / backpressure', 'MSHR full or WB full: hold S0, assert full', [pi('mfull', C, 1), pi('wfull', C, 1), po('full', C, 1), po('hold', C, 1)]),
  ],
  [
    ['bk_req', '@req', ['s0.input']], ['bk_query', 's0.query', ['array.query']], ['bk_ways', 'array.ways', ['probe.record']],
    ['bk_hit', 'probe.hit', ['reply.hit']], ['bk_store', 'probe.store', ['update.store']],
    ['bk_miss', 'probe.miss', ['miss.alloc']], ['bk_maddr', 'probe.maddr', ['wbuf.chk']],
    ['bk_victim', 'probe.victim', ['wbuf.victim']], ['bk_vvalid', 'probe.vvalid', ['wbuf.push']],
    ['bk_lruupd', 'probe.lruupd', ['array.lruw']],
    ['bk_refwr', 'install.write', ['update.refill']], ['bk_commit', 'update.commit', ['array.write']],
    ['bk_refrsp', 'install.rsp', ['reply.refilled']], ['bk_return', 'reply.return', ['@rsp']],
    ['bk_fill', '@fill', ['install.line']], ['bk_slot', 'install.slot', ['miss.slot']],
    ['bk_pending', 'miss.pending', ['install.pending']], ['bk_done', 'install.done', ['miss.done']],
    ['bk_read', 'miss.read', ['@mrq']], ['bk_wb', 'wbuf.wb', ['@mwb']],
    ['bk_wbhit', 'wbuf.hit', ['miss.wbhit']],
    ['bk_ack', '@ack', ['wbuf.ack']], ['bk_rdgnt', '@rd_gnt', ['miss.gnt']], ['bk_wbgnt', '@wb_gnt', ['wbuf.gnt']],
    ['bk_mfull', 'miss.full', ['stall.mfull']], ['bk_wfull', 'wbuf.full', ['stall.wfull']],
    ['bk_full', 'stall.full', ['@full']], ['bk_hold', 'stall.hold', ['s0.hold']],
  ],
  [['bk_lookup', 'Lookup pipeline', ['s0', 'array', 'probe'], 'S0 to S3 hit path'], ['bk_missg', 'Miss and writeback', ['miss', 'wbuf', 'stall'], 'Non-blocking resources and their full signals'], ['bk_fillg', 'Refill', ['install', 'update', 'reply'], 'Refill and array write arbitration']])

// ---------------- Top: L2C2 ----------------
const B = [0, 1, 2, 3], R = [0, 1]
const top = []
const topNets = []
const tports = [pi('req0', D, 200), pi('req1', D, 200), po('req0_rdy', C, 1), po('req1_rdy', C, 1), po('rsp0', D, 144), po('rsp1', D, 144), po('mem_rd', D, 48), po('mem_wr', D, 552), pi('mem_fill', D, 520), pi('mem_ack', D, 8)]
for (const r of R) top.push(
  I(`rq${r}`, 'fifo', `Req FIFO ${r}`, '4 x 200 upstream request queue', [pi('in', D, 200), pi('pop', C, 1), po('out', D, 200), po('full', C, 1)]),
  I(`bs${r}`, 'compute', `Bank select ${r}`, 'bank = PA[7:6] (line interleave)', [pi('req', D, 200), po('sel', C, 2)]),
  I(`rs${r}`, 'fifo', `Rsp FIFO ${r}`, '4 x 144 upstream response queue', [pi('in', D, 144), po('out', D, 144)]),
)
top.push(
  I('issue', 'switch', 'Bank dispatch', '2 x 4 RR; blocks a bank that is full', [pi('in0', D, 200), pi('in1', D, 200), pi('sel0', C, 2), pi('sel1', C, 2), ...B.map((b) => pi(`busy${b}`, C, 1)), ...B.map((b) => po(`req${b}`, D, 200)), po('pop0', C, 1), po('pop1', C, 1)]),
  I('reply', 'switch', 'Response arb', '4 x 2 RR by requester ID', [...B.map((b) => pi(`rsp${b}`, D, 144)), po('out0', D, 144), po('out1', D, 144)]),
  I('mrd', 'switch', 'Mem read arb', '4 to 1 RR', [...B.map((b) => pi(`i${b}`, D, 48)), ...B.map((b) => po(`g${b}`, C, 1)), po('o', D, 48)]),
  I('mwr', 'switch', 'Mem write arb', '4 to 1 RR', [...B.map((b) => pi(`i${b}`, D, 552)), ...B.map((b) => po(`g${b}`, C, 1)), po('o', D, 552)]),
  I('fdemux', 'switch', 'Fill demux', 'by bank bits in fill ID', [pi('in', D, 520), ...B.map((b) => po(`o${b}`, D, 520))]),
  I('akdemux', 'switch', 'Ack demux', 'by bank bits in ack ID', [pi('in', D, 8), ...B.map((b) => po(`o${b}`, D, 8))]),
)
for (const b of B) top.push(I(`b${b}`, 'module', `Bank ${b}`, '32 KiB, 2-way', [pi('req', D, 200), pi('fill', D, 520), pi('ack', D, 8), pi('rd_gnt', C, 1), pi('wb_gnt', C, 1), po('rsp', D, 144), po('mrq', D, 48), po('mwb', D, 552), po('full', C, 1)], { module_ref: 'Bank2', generate_index: b }))
for (const r of R) topNets.push(
  [`t_req${r}`, `@req${r}`, [`rq${r}.in`]], [`t_rdy${r}`, `rq${r}.full`, [`@req${r}_rdy`]],
  [`t_q${r}`, `rq${r}.out`, [`issue.in${r}`, `bs${r}.req`]], [`t_sel${r}`, `bs${r}.sel`, [`issue.sel${r}`]],
  [`t_pop${r}`, `issue.pop${r}`, [`rq${r}.pop`]],
  [`t_o${r}`, `reply.out${r}`, [`rs${r}.in`]], [`t_rsp${r}`, `rs${r}.out`, [`@rsp${r}`]],
)
for (const b of B) topNets.push(
  [`t_b${b}req`, `issue.req${b}`, [`b${b}.req`]], [`t_b${b}rsp`, `b${b}.rsp`, [`reply.rsp${b}`]],
  [`t_b${b}full`, `b${b}.full`, [`issue.busy${b}`]],
  [`t_b${b}mrq`, `b${b}.mrq`, [`mrd.i${b}`]], [`t_b${b}mwb`, `b${b}.mwb`, [`mwr.i${b}`]],
  [`t_b${b}fill`, `fdemux.o${b}`, [`b${b}.fill`]], [`t_b${b}ack`, `akdemux.o${b}`, [`b${b}.ack`]],
  [`t_b${b}rdg`, `mrd.g${b}`, [`b${b}.rd_gnt`]], [`t_b${b}wbg`, `mwr.g${b}`, [`b${b}.wb_gnt`]],
)
topNets.push(['t_memrd', 'mrd.o', ['@mem_rd']], ['t_memwr', 'mwr.o', ['@mem_wr']], ['t_memfill', '@mem_fill', ['fdemux.in']], ['t_memack', '@mem_ack', ['akdemux.in']])
const topMod = mod('L2C2', 'L2 cache   /   4 banks, 2 requesters, 128 KiB, 2-way, non-blocking', tports, top, topNets, [
  ['g_front', 'Admission', ['rq0', 'rq1', 'bs0', 'bs1', 'issue'], 'Upstream request queues, bank select, dispatch'],
  ['g_egress', 'Response egress', ['reply', 'rs0', 'rs1'], 'Response arbitration and upstream response queues'],
  ['g_lower', 'Memory side', ['mrd', 'mwr', 'fdemux', 'akdemux'], 'Memory read and write arbiters, fill and ack demux'],
])

const circuit = {
  schema_version: '0.1', revision: 'l2cv2-1',
  source: 'Research-based Claude fixture; see examples/l2c-v2/understanding.md (Kroft MSHR; OpenPiton microarchitecture spec; CVA6 miss handler; RSIM MSHR manual)',
  assumptions: [
    'PA 40 bits, 64 B lines, 2 ways, 256 sets per bank, 4 banks = 128 KiB. Bank = PA[7:6] (line-interleaved), set index = PA[15:8], offset PA[5:0], tag PA[39:16] (24 b). OpenPiton uses index PA[13:6] for its 256-set 4-way slice; with 4 banks interleaved at line granularity the in-bank index moves up by two bits to PA[15:8].',
    'Tag, data, valid/dirty and LRU arrays are separate SRAMs; valid/dirty (4 b) and LRU (1 b) are per set. Replacement is LRU (2-way), not the original RR; OpenPiton uses pseudo-LRU with round-robin bits and CVA6 uses an LFSR, so the policy is a configuration choice.',
    'Request packet 200 b (PA 40, ID 8, type, size, byte mask 16, data 128, metadata); response 144 b; memory read request 48 b (PA[39:6] + slot); memory write 552 b (PA 40 + line 512); fill 520 b (ID + line). Illustrative widths.',
    'MSHR: 8 entries, each with 1 primary + 1 merged secondary waiter. A third miss to a line, or a ninth line, stalls the bank. Write-back buffer: 4 entries, freed on memory ack, address-checked against every new miss; a matching miss waits in the read queue.',
    'Stage tags S0..S4 in detail text follow the OpenPiton L2 pipeline shape (state/tag access, way select and data access, timing stage, output and state write); exact cycle counts are not claimed.',
    'Private L2 without coherence: no snoop, invalidate or directory (OpenPiton L2 is a directory home; that part is omitted). Control nets (full, hold, grants, wbhit) exist in the IR. Clock and reset omitted.',
  ],
  top_module_id: 'L2C2', modules: [topMod, bank, arrays, lookup, mshr, wbuf, refill],
}
mkdirSync('examples/l2c-v2', { recursive: true })
writeFileSync('examples/l2c-v2/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
const ops = {
  'Read hit': [['t_req0', 'Client 0 request'], ['t_q0', 'Queue head'], ['t_b1req', 'Bank 1 chosen by PA[7:6]'], ['bk_req', 'Bank request'], ['bk_query', 'S0 to arrays'], ['ar_set', 'Set decode PA[15:8]'], ['bk_ways', 'Tags, data, V/D, LRU read'], ['lk_eq0', 'Tag compare'], ['lk_hit', 'Hit'], ['lk_word', 'Word select'], ['lk_hitrsp', 'Hit response'], ['bk_hit', 'To reply arb'], ['bk_return', 'Bank response'], ['t_b1rsp', 'To response arb'], ['t_rsp0', 'Back to client 0']],
  'Read miss with refill': [['t_req1', 'Client 1 request'], ['t_b2req', 'Bank 2'], ['bk_ways', 'Array read'], ['lk_hit', 'No tag match'], ['bk_miss', 'Miss record to MSHR'], ['ms_alloc', 'CAM and allocate slot'], ['ms_cmd', 'Pack read command'], ['ms_read', 'Read Q to bank port'], ['t_b2mrq', 'To memory read arbiter'], ['t_memrd', 'Line read to memory'], ['t_memfill', 'Line returns'], ['t_b2fill', 'Fill demux to bank 2'], ['rf_slot', 'Fill ID gives MSHR slot'], ['bk_pending', 'Waiters read'], ['rf_upd', 'Install line'], ['bk_commit', 'Write arrays'], ['bk_refrsp', 'Replay response'], ['t_b2rsp', 'To response arb'], ['t_rsp1', 'Back to client 1']],
  'Eviction with writeback': [['t_req0', 'Client 0 store miss'], ['t_b0req', 'Bank 0'], ['lk_evict', 'Victim is valid and dirty'], ['lk_victim', 'Victim line'], ['bk_victim', 'Push to WB buffer'], ['bk_maddr', 'Miss PA checked against WB buffer'], ['bk_wbhit', 'Same line pending: hold read'], ['bk_wb', 'Writeback from buffer'], ['t_b0mwb', 'To memory write arbiter'], ['t_memwr', 'Writeback to memory'], ['t_memack', 'Memory ack'], ['t_b0ack', 'Ack to bank 0'], ['bk_ack', 'Frees WB entry']],
  'MSHR full stall': [['t_req0', 'Client 0 request'], ['t_b3req', 'Bank 3'], ['bk_miss', 'Ninth distinct miss'], ['ms_full', 'No free MSHR slot'], ['bk_mfull', 'To stall logic'], ['bk_hold', 'Hold request FF (S0)'], ['bk_full', 'Bank full'], ['t_b3full', 'Dispatch blocks bank 3'], ['t_pop0', 'Queue 0 not popped'], ['t_rdy0', 'Upstream ready drops']],
}
writeFileSync('examples/l2c-v2/operations.json', JSON.stringify(ops, null, 2) + '\n')
// readback: answers derived from the IR
const all = new Map(); for (const m of circuit.modules) for (const n of m.nets) all.set(n.id, n)
const end = (e) => (e.instance_id ? `${e.instance_id}.${e.port_id}` : `${e.port_id} (boundary)`)
const Q = (q, id) => { const n = all.get(id); return { q, net: id, from: end(n.source), to: n.sinks.map(end).join(', '), width: n.payload_width_bits } }
writeFileSync('examples/l2c-v2/readback.json', JSON.stringify({ circuit: 'l2c-v2', note: "Answers are derived from circuit.json. A reviewer must answer each question from the picture alone. 'from'/'to' are instance.port (or the boundary port).", questions: [
  Q('What signal tells the upstream client 0 that it may send, and which block drives it?', 't_rdy0'),
  Q('What does the bank-select compute for client 1 feed, and how many bits is it?', 't_sel1'),
  Q('Which wire tells the dispatch switch that bank 2 is full?', 't_b2full'),
  Q('Where does the fill demux send a line destined to bank 3?', 't_b3fill'),
  Q('What does the write-back buffer address-check output stop?', 'bk_wbhit'),
  Q('What does the MSHR allocator full signal feed inside a bank?', 'bk_mfull'),
  Q('Which wire carries the valid/dirty state read from the arrays into the read bundle?', 'ar_vd'),
  Q('Where does the Lookup victim line go, and how wide is it?', 'bk_victim'),
] }, null, 2) + '\n')
console.log('instances', circuit.modules.reduce((a, m) => a + m.instances.length, 0), 'nets', circuit.modules.reduce((a, m) => a + m.nets.length, 0))
for (const [k, v] of Object.entries(ops)) for (const [id] of v) if (!all.has(id)) throw new Error(`op ${k}: no net ${id}`)
