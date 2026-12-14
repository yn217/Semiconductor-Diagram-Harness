// Banked non-blocking L2 cache v2, revision r4. Fixes R3-1..R3-5 of the independent r3 review (see examples/l2c-v2-r4/r4-changes.md).
// r1, r2 and r3 (examples/build-l2c-v2*.js, examples/l2c-v2*) are unchanged. Claude-authored fixture.
// Parameters: PA 40 b, 64 B line, 2 ways, 256 sets/bank, 4 banks (128 KiB), bank = PA[7:6], set = PA[15:8], tag = PA[39:16].
// Conventions: request/response buses carry their valid in bit [199]/[143]; strobes active-high; full=1 no space; e/empty=1 no data; stall/hold=1 stops.
import { writeFileSync, mkdirSync } from 'node:fs'
const OUT = 'examples/l2c-v2-r4'
const D = 'data', C = 'control', A = 'address'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const di = (id, w) => P(id, 'in', D, w), dO = (id, w) => P(id, 'out', D, w)
const ci = (id, w = 1) => P(id, 'in', C, w), cO = (id, w = 1) => P(id, 'out', C, w)
const ai = (id, w) => P(id, 'in', A, w), aO = (id, w) => P(id, 'out', A, w)
const I = (id, type, label, detail, ports, extra = {}) => ({ id, type, label, ...(detail ? { detail } : {}), ports, ...extra })
const fifo = (id, label, detail, win, wout, extraPorts = []) => I(id, 'fifo', label, detail, [di('in', win), ci('push'), ci('pop'), dO('out', wout), cO('full'), cO('empty'), ...extraPorts], { timing: 'variable' })

function mod(id, name, ports, instances, netSpecs, groups = []) {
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
const modOf = (m, id, label, detail, extra = {}) => I(id, 'module', label, detail, m.ports.map((p) => ({ ...p })), { module_ref: m.id, ...extra })
const mem = (id, label, detail, w) => I(id, 'memory', label, detail, [di('wd', w), ai('wa', 8), ai('ra', 8), dO('rd', w)])

// ---------------- Arrays2 (S1) ----------------
const arrays = mod('Arrays2', 'Arrays   /   tag, data, valid-dirty, LRU, pending (S0-S1)',
  [di('query', 200), di('write', 547), ci('wv'), di('lruw', 9), ci('lruv'), ci('pset', 10), dO('ways', 1279), cO('pq', 2), cO('lqf')],
  [
    I('split', 'compute', 'Set decode', 'index = PA[15:8] (256 sets); PA[5:0] offset, PA[7:6] bank select', [di('query', 200), aO('set', 8)]),
    I('steer', 'switch', 'Write steer', 'one array write (single source: the update arbiter output): way / set; tag, data, V/D fields; a refill write also clears the pending bit (pclr). The LRU fields go to the LRU write arbiter (lwr)', [di('write', 547), aO('wset', 8), dO('tw0', 24), dO('dw0', 512), dO('tw1', 24), dO('dw1', 512), dO('vdw', 4), dO('lwr', 547), cO('pclr', 10)]),
    fifo('lq', 'LRU touch Q', '6 x 9 {way, set}: touch of every admitted request that has a valid way, i.e. all but secondary misses (pushed when it leaves S3, push = tchv); holds the loser of the LRU write port; full=1 at 3 entries (3 slots kept for requests in S1..S3)', 9, 9),
    I('lrua', 'switch', 'LRU write arbiter', 'LRU array has one write port and two writers: the array write (refill or store, wv=1) and the queued touch. Select: the array write wins; the touch loses and stays in the LRU touch Q (loser hold) and is popped (tp) only when wv=0. we = wv or tp (fire). Polarity: te = touch Q empty (te=1 means no queued touch, so tp is never raised); wv = array write valid (1 = write this cycle); tp = pop strobe (1 = pop); we = write enable (1 = write). LRU is a replacement hint: a late touch can cost at most one suboptimal victim choice', [di('wr', 547), ci('wv'), di('tq', 9), ci('te'), aO('wa', 8), dO('wd', 1), cO('tp'), cO('we')]),
    I('delay', 'register', 'Request align', 'inside S1: request and S0 pending bits follow the SRAM read latency', [di('query', 200), ci('pnd', 2), dO('aligned', 200), cO('apnd', 2)], { clock_domain: 'core' }),
    I('join', 'compute', 'Read bundle', '2 ways + V/D + LRU + pending + request', [di('aligned', 200), di('t0', 24), di('t1', 24), di('d0', 512), di('d1', 512), di('vd', 4), di('lru', 1), ci('apnd', 2), dO('ways', 1279)]),
    mem('tag0', 'Tag way 0', '256 x 24 (PA[39:16])', 24), mem('tag1', 'Tag way 1', '256 x 24 (PA[39:16])', 24),
    mem('data0', 'Data way 0', '256 x 512 (64 B line)', 512), mem('data1', 'Data way 1', '256 x 512 (64 B line)', 512),
    mem('vd', 'Valid / dirty', '256 x 4 (V,D per way)', 4), I('lru', 'memory', 'LRU', '256 x 1 (2-way LRU bit); write enable we comes from the LRU write arbiter', [di('wd', 1), ai('wa', 8), ci('we'), ai('ra', 8), dO('rd', 1)]),
    I('pnd', 'memory', 'Pending (reserved) way', '256 x 2 flop array, read at S0; set port: a primary miss reserves its victim way (en,way,set), a secondary miss never does; clear port: refill write clears the way of the entry', [ci('sset', 10), ci('sclr', 10), ai('ra', 8), cO('rd', 2)]),
  ],
  [
    ['ar_query', '@query', ['split.query', 'delay.query']],
    ['ar_set', 'split.set', ['tag0.ra', 'tag1.ra', 'data0.ra', 'data1.ra', 'vd.ra', 'lru.ra', 'pnd.ra']],
    ['ar_aligned', 'delay.aligned', ['join.aligned']], ['ar_apnd', 'delay.apnd', ['join.apnd']],
    ['ar_write', '@write', ['steer.write']], ['ar_wv', '@wv', ['lrua.wv']], ['ar_lruw', '@lruw', ['lq.in']], ['ar_lruv', '@lruv', ['lq.push']], ['ar_pset', '@pset', ['pnd.sset']],
    ['ar_lwr', 'steer.lwr', ['lrua.wr']], ['ar_lqo', 'lq.out', ['lrua.tq']], ['ar_lqe', 'lq.empty', ['lrua.te']], ['ar_lqp', 'lrua.tp', ['lq.pop']], ['ar_lqf', 'lq.full', ['@lqf']],
    ['ar_lwa', 'lrua.wa', ['lru.wa']], ['ar_lwe', 'lrua.we', ['lru.we']],
    ['ar_wset', 'steer.wset', ['tag0.wa', 'tag1.wa', 'data0.wa', 'data1.wa', 'vd.wa']],
    ['ar_pclr', 'steer.pclr', ['pnd.sclr']],
    ['ar_tw0', 'steer.tw0', ['tag0.wd']], ['ar_tw1', 'steer.tw1', ['tag1.wd']],
    ['ar_dw0', 'steer.dw0', ['data0.wd']], ['ar_dw1', 'steer.dw1', ['data1.wd']],
    ['ar_vdw', 'steer.vdw', ['vd.wd']], ['ar_lrw', 'lrua.wd', ['lru.wd']],
    ['ar_t0', 'tag0.rd', ['join.t0']], ['ar_t1', 'tag1.rd', ['join.t1']],
    ['ar_d0', 'data0.rd', ['join.d0']], ['ar_d1', 'data1.rd', ['join.d1']],
    ['ar_vd', 'vd.rd', ['join.vd']], ['ar_lru', 'lru.rd', ['join.lru']],
    ['ar_pnd', 'pnd.rd', ['delay.pnd', '@pq']],
    ['ar_ways', 'join.ways', ['@ways']],
  ],
  [['ar_way0', 'Way 0', ['tag0', 'data0'], 'One tag and one data SRAM per way'], ['ar_way1', 'Way 1', ['tag1', 'data1'], 'One tag and one data SRAM per way'], ['ar_state', 'Per-set state', ['vd', 'lru', 'pnd'], 'Valid/dirty, replacement and pending state, one entry per set'], ['ar_lrug', 'LRU write path', ['lq', 'lrua'], 'Touch queue and LRU write arbiter']])

// ---------------- Lookup2 (S2, S3) ----------------
const lookup = mod('Lookup2', 'Lookup   /   tag compare and way select (S2, S3)',
  [di('record', 1279), ci('sec'), dO('hit', 144), cO('hv'), dO('store', 547), cO('sv'), dO('miss', 208), cO('mv'), aO('maddr', 40), dO('victim', 552), cO('vvalid'), dO('lruupd', 9), cO('tchv'), cO('rsv', 10), cO('fin')],
  [
    I('unpack', 'compute', 'Unpack', 'request, 2 x (tag, V/D), 2 lines, LRU, pending bits', [di('record', 1279), dO('req', 200), dO('tv0', 26), dO('tv1', 26), dO('dat0', 512), dO('dat1', 512), dO('lru', 1), cO('pn0'), cO('pn1')]),
    I('cmp0', 'compute', 'Tag EQ 0', 'S2: valid and not pending and tag == PA[39:16]', [di('tv', 26), di('req', 200), ci('pn'), cO('eq')]),
    I('cmp1', 'compute', 'Tag EQ 1', 'S2: valid and not pending and tag == PA[39:16]', [di('tv', 26), di('req', 200), ci('pn'), cO('eq')]),
    I('choose', 'control', 'Way select', 'hit way; ms = tag miss (any miss). sec = secondary miss from the MSHR merge signal (1 only together with mv: the line is already in flight and its victim way is already reserved by the primary). pm = ms and not sec = primary miss. Victim choice (invalid non-pending way, else LRU among non-pending; admission guarantees one exists) and evict = pm with valid dirty victim are used for a primary miss only; way does not depend on sec (the miss record carries way to the MSHR CAM, so a dependency would make a combinational loop through merge); for a secondary miss way is ignored downstream, and evict=0 and pm=0 so no second way is reserved and no victim is pushed to the write-back buffer', [ci('eq0'), ci('eq1'), ci('sec'), di('lru', 1), di('tv0', 26), di('tv1', 26), ci('pn0'), ci('pn1'), cO('hit'), cO('way'), cO('evict'), cO('ms'), cO('pm')]),
    I('select', 'switch', 'Line select', 'chosen way (hit or victim)', [di('dat0', 512), di('dat1', 512), ci('way'), dO('line', 512)]),
    I('vtag', 'switch', 'Victim tag select', 'old tag of chosen way', [di('tv0', 26), di('tv1', 26), ci('way'), dO('otag', 24)]),
    I('word', 'compute', 'Word mux', '512 to 128 by PA[5:4]', [di('req', 200), di('line', 512), dO('word', 144)]),
    I('merge', 'compute', 'Byte merge', 'store hit: 16 byte lanes, sets dirty; sv = array write by the pipeline', [di('req', 200), di('line', 512), ci('way'), ci('hit'), dO('store', 547), cO('sv')]),
    I('vaddr', 'compute', 'Victim line', 'old tag + set + 64 B line', [di('req', 200), di('otag', 24), di('line', 512), dO('victim', 552)]),
    I('mrec', 'compute', 'Miss record', 'S3: request + victim way, on any miss (ms); a secondary miss is merged by the MSHR and its way field is ignored', [di('req', 200), ci('way'), ci('ms'), dO('miss', 208), cO('mv'), aO('maddr', 40)]),
    I('rsvg', 'compute', 'Reserve victim way', 'on a primary miss only (pm=1): (en, way, set) sets the pending bit of the victim way. A secondary miss (pm=0) reserves nothing, so the one pending bit set by the primary is the one the refill clears (CSC-004)', [di('req', 200), ci('way'), ci('pm'), cO('rsv', 10)]),
    I('lrupd', 'compute', 'LRU update', 'touch the chosen way (hit way or primary-miss victim way); a secondary miss has no valid way and makes no touch: tchv = request valid and not sec', [di('req', 200), ci('way'), ci('sec'), dO('lruupd', 9), cO('tchv')]),
    I('fing', 'compute', 'Finish', 'every admitted request leaves S3: fin = request valid', [di('req', 200), cO('fin')]),
    I('result', 'register', 'Hit FF', 'S3: response register', [di('word', 144), ci('hit'), dO('hitrsp', 144), cO('hv')], { clock_domain: 'core' }),
  ],
  [
    ['lk_record', '@record', ['unpack.record']],
    ['lk_req', 'unpack.req', ['cmp0.req', 'cmp1.req', 'word.req', 'merge.req', 'vaddr.req', 'mrec.req', 'rsvg.req', 'lrupd.req', 'fing.req']],
    ['lk_tv0', 'unpack.tv0', ['cmp0.tv', 'choose.tv0', 'vtag.tv0']], ['lk_tv1', 'unpack.tv1', ['cmp1.tv', 'choose.tv1', 'vtag.tv1']],
    ['lk_dat0', 'unpack.dat0', ['select.dat0']], ['lk_dat1', 'unpack.dat1', ['select.dat1']],
    ['lk_lru', 'unpack.lru', ['choose.lru']], ['lk_pn0', 'unpack.pn0', ['cmp0.pn', 'choose.pn0']], ['lk_pn1', 'unpack.pn1', ['cmp1.pn', 'choose.pn1']],
    ['lk_eq0', 'cmp0.eq', ['choose.eq0']], ['lk_eq1', 'cmp1.eq', ['choose.eq1']],
    ['lk_hit', 'choose.hit', ['merge.hit', 'result.hit']], ['lk_ms', 'choose.ms', ['mrec.ms']], ['lk_pm', 'choose.pm', ['rsvg.pm']], ['lk_sec', '@sec', ['choose.sec', 'lrupd.sec']],
    ['lk_way', 'choose.way', ['select.way', 'vtag.way', 'merge.way', 'mrec.way', 'rsvg.way', 'lrupd.way']],
    ['lk_evict', 'choose.evict', ['@vvalid']],
    ['lk_line', 'select.line', ['word.line', 'merge.line', 'vaddr.line']], ['lk_otag', 'vtag.otag', ['vaddr.otag']],
    ['lk_word', 'word.word', ['result.word']], ['lk_hitrsp', 'result.hitrsp', ['@hit']], ['lk_hv', 'result.hv', ['@hv']],
    ['lk_store', 'merge.store', ['@store']], ['lk_sv', 'merge.sv', ['@sv']], ['lk_victim', 'vaddr.victim', ['@victim']],
    ['lk_miss', 'mrec.miss', ['@miss']], ['lk_mv', 'mrec.mv', ['@mv']], ['lk_maddr', 'mrec.maddr', ['@maddr']],
    ['lk_rsv', 'rsvg.rsv', ['@rsv']], ['lk_lruupd', 'lrupd.lruupd', ['@lruupd']], ['lk_tchv', 'lrupd.tchv', ['@tchv']], ['lk_fin', 'fing.fin', ['@fin']],
  ],
  [['lk_tags', 'Tag compare and way choice', ['cmp0', 'cmp1', 'choose', 'vtag'], 'S2'], ['lk_hitpath', 'Hit data path', ['select', 'word', 'merge', 'result'], 'S2-S3']])

// ---------------- Mshr2 ----------------
const mshr = mod('Mshr2', 'MSHR   /   8 entries, merge and replay',
  [di('alloc', 208), ci('mv'), ci('wbw', 3), ci('wfr', 3), di('rslot', 3), ci('done'), ci('gnt'), di('chk', 200),
   cO('nfree', 4), cO('full'), cO('wfull'), cO('sec'), dO('pending', 416), cO('rcnt', 2), dO('read', 48), cO('rqe')],
  [
    I('cam', 'compute', 'Line CAM', '8 x 34: tag + set of in-flight lines; port 1 for the S3 miss (alloc), port 2 for the S0 admission check (chk)', [di('alloc', 208), di('chk', 200), cO('hit'), dO('idx', 3), cO('qhit'), dO('qidx', 3)]),
    I('allocr', 'control', 'Allocator', 'free list of 8; primary miss (mv, no hit) takes a slot, secondary (mv and hit) merges; merge is exported as sec (1 = secondary miss, only with mv) to Lookup so it can gate the victim reservation, eviction and LRU touch; slot freed by done (rel, rslot); nfree = free entries', [ci('hit'), di('idx', 3), ci('mv'), ci('rel'), di('rslot', 3), dO('slot', 3), cO('new'), cO('merge'), cO('full'), cO('nfree', 4)]),
    I('wc', 'memory', 'Waiter count', '8 x 2: set to 1 by new, +1 by merge (inc), cleared by done; query port for S0, read port for replay. Same-cycle rule (CSC-003, three writers): (1) new and inc are mutually exclusive, one S3 request per cycle and new = primary, inc = secondary (select = new); (2) clr and new never address the same entry, a slot freed by done is allocatable from the next cycle; (3) clr and inc never address the same entry, a merge happens before the refill beat 0 of that line (the refill is blocked by rblk while a request of its set is in S1..S3) and done comes at the last beat, after beat 0; after beat 0 the line hits in the array and cannot merge. If (3) were violated the priority would be clr over inc', [ci('new'), di('slot', 3), ci('inc'), di('idx', 3), ci('clr'), di('cslot', 3), di('qi', 3), di('ri', 3), cO('qfull'), cO('rcnt', 2)]),
    I('wfc', 'compute', 'Waiters full', 'chk line in flight and its entry already has 2 waiters', [ci('qhit'), ci('qfull'), cO('wfull')]),
    I('table', 'memory', 'Waiters', '8 x 416: primary + 1 merged secondary; new=1 writes primary at slot, new=0 writes secondary at idx (select = new)', [di('alloc', 208), di('idx', 3), di('slot', 3), ci('new'), di('ra', 3), dO('rd', 416)]),
    I('pack', 'compute', 'Read pack', 'PA[39:6] + slot id (ID = {bank, slot})', [di('alloc', 208), di('slot', 3), ci('new'), dO('cmd', 48)]),
    fifo('rq', 'Read Q', '8 x 48 (depth = MSHR entries); per-entry wait tag set at enqueue (wset = WB hit + entry, effective only together with the enqueue push = new, so a secondary miss sets none), cleared by WB free (wclr); oldest non-waiting entry is sent on pop (gnt); wt = per-entry wait tag', 48, 48, [ci('wset', 3), ci('wclr', 3), cO('wt', 8)]),
    I('snd', 'control', 'Sendable check', 'nse = no sendable entry: Read Q empty, or every queued entry waits for the WB buffer (wait tags). Drives the bank read-request empty (mrqe) so the memory arbiter never sees a request that cannot be sent', [ci('e'), ci('wt', 8), cO('nse')]),
    I('fo', 'control', 'Full OR', 'MSHR full or Read Q full', [ci('a'), ci('b'), cO('y')]),
  ],
  [
    ['ms_alloc', '@alloc', ['cam.alloc', 'table.alloc', 'pack.alloc']], ['ms_chk', '@chk', ['cam.chk']], ['ms_mv', '@mv', ['allocr.mv']],
    ['ms_hit', 'cam.hit', ['allocr.hit']], ['ms_idx', 'cam.idx', ['allocr.idx', 'table.idx', 'wc.idx']],
    ['ms_qhit', 'cam.qhit', ['wfc.qhit']], ['ms_qidx', 'cam.qidx', ['wc.qi']],
    ['ms_slot', 'allocr.slot', ['table.slot', 'pack.slot', 'wc.slot']], ['ms_new', 'allocr.new', ['pack.new', 'table.new', 'wc.new', 'rq.push']],
    ['ms_merge', 'allocr.merge', ['wc.inc', '@sec']], ['ms_afull', 'allocr.full', ['fo.a']], ['ms_rqf', 'rq.full', ['fo.b']], ['ms_full', 'fo.y', ['@full']],
    ['ms_nfree', 'allocr.nfree', ['@nfree']], ['ms_qfull', 'wc.qfull', ['wfc.qfull']], ['ms_wfull', 'wfc.wfull', ['@wfull']], ['ms_rcnt', 'wc.rcnt', ['@rcnt']],
    ['ms_rslot', '@rslot', ['table.ra', 'wc.ri', 'wc.cslot', 'allocr.rslot']], ['ms_pending', 'table.rd', ['@pending']],
    ['ms_done', '@done', ['allocr.rel', 'wc.clr']], ['ms_wbw', '@wbw', ['rq.wset']], ['ms_wfr', '@wfr', ['rq.wclr']], ['ms_gnt', '@gnt', ['rq.pop']],
    ['ms_cmd', 'pack.cmd', ['rq.in']], ['ms_read', 'rq.out', ['@read']], ['ms_rqe0', 'rq.empty', ['snd.e']], ['ms_wt', 'rq.wt', ['snd.wt']], ['ms_rqe', 'snd.nse', ['@rqe']],
  ], [])

// ---------------- WbBuf ----------------
const wbuf = mod('WbBuf', 'Write-back buffer   /   4 entries, address check, ack index',
  [di('victim', 552), ci('push'), ai('chk', 40), di('ack', 8), ci('gnt'), dO('wb', 560), cO('ov'), cO('hit', 3), cO('nfree', 3), cO('full'), cO('fidx', 3)],
  [
    I('ent', 'memory', 'WB entries', '4 x 552; entry valid set by push, cleared by free (fx = {valid, index}); send pointer advances on gnt; output = {entry index, line} 560 b', [di('in', 552), ci('push'), ci('sgnt'), ci('fx', 3), dO('out', 560), cO('ov'), aO('tags', 136), cO('nfree', 3), cO('full')]),
    I('wcam', 'compute', 'Address check', '4 x 34 compare of new miss PA[39:6]; hit = {match, entry index}; an entry freed this cycle (fx) does not match', [ai('chk', 40), ai('tags', 136), ci('fx', 3), cO('hit', 3)]),
    I('ackd', 'control', 'Ack decode', 'memory write ack carries the entry index: fx = {valid, index}', [di('ack', 8), cO('fx', 3)]),
  ],
  [
    ['wb_victim', '@victim', ['ent.in']], ['wb_push', '@push', ['ent.push']], ['wb_chk', '@chk', ['wcam.chk']],
    ['wb_ack', '@ack', ['ackd.ack']], ['wb_fx', 'ackd.fx', ['ent.fx', 'wcam.fx', '@fidx']], ['wb_gnt', '@gnt', ['ent.sgnt']],
    ['wb_tags', 'ent.tags', ['wcam.tags']], ['wb_hitn', 'wcam.hit', ['@hit']],
    ['wb_out', 'ent.out', ['@wb']], ['wb_ov', 'ent.ov', ['@ov']], ['wb_nfree', 'ent.nfree', ['@nfree']], ['wb_fullp', 'ent.full', ['@full']],
  ], [])

// ---------------- Refill2 (S4) ----------------
const refill = mod('Refill2', 'Refill   /   install line and replay waiters (S4)',
  [di('line', 520), ci('fillv'), di('pending', 416), ci('rcnt', 2), ci('wg'), ci('rg'), ci('blk'),
   dO('slot', 3), dO('write', 547), cO('wreq'), dO('rsp', 144), cO('rreq'), cO('f0'), cO('beat'), cO('done'), cO('fqfull')],
  [
    fifo('fq', 'Fill queue', '8 x 520 {ID, line}: depth = MSHR entries (max outstanding fills); popped after the last waiter', 520, 520),
    I('dec', 'compute', 'Decode slot', 'MSHR slot from fill ID', [di('head', 520), dO('slot', 3), dO('data', 512)]),
    I('rctl', 'control', 'Refill sequencer', 'Polarity: fe = fill queue empty (fe=1 means no fill, so a fill is present when fe=0); wg=1 array write granted, rg=1 reply granted, blk=1 refill blocked by a request of its set. Beat 0 needs fe=0, blk=0, wg=1 and rg=1. Outputs: f0 = beat 0 fires (once per refill: the array write commits, the pending bit clears); beat = a response beat is accepted by the reply arbiter (every beat, beat 0 included: f0 implies beat); wreq = array write wanted (beat 0 only, until f0); rreq = response beat wanted (every beat, until its rg). n = rcnt waiters, one beat per waiter; last and fq pop at the last beat; sel = waiter index', [ci('fe'), ci('wg'), ci('rg'), ci('blk'), ci('n', 2), cO('f0'), cO('beat'), cO('pop'), cO('wreq'), cO('rreq'), cO('sel'), cO('last')]),
    I('replay', 'switch', 'Replay waiters', 'primary (w0) and merged secondary (w1) of the entry', [di('pending', 416), dO('w0', 208), dO('w1', 208)]),
    I('m0', 'compute', 'Install merge 0', 'apply the store of waiter 0 (if it is a store) to the filled line: l0 = line after store 0, the snapshot answered to waiter 0', [di('data', 512), di('w0', 208), dO('l0', 512)]),
    I('m1', 'compute', 'Install merge 1', 'apply the store of waiter 1 (if any) on top of l0, in program order; set V, D; write tag, way, set. write = line after stores 0 and 1 (installed)', [di('l0', 512), di('w0', 208), di('w1', 208), dO('write', 547)]),
    I('word', 'compute', 'Word mux', '512 to 128 for the waiter selected by sel: sel=0 takes the word of l0 (line after store 0 only), sel=1 takes the word of write (line after stores 0 and 1), at the waiter PA[5:4]', [di('w0', 208), di('w1', 208), ci('sel'), di('l0', 512), di('write', 547), dO('word', 144)]),
    I('fillff', 'register', 'Fill FF', 'S4: response register, held until reply grant', [di('word', 144), dO('rsp', 144)], { clock_domain: 'core' }),
  ],
  [
    ['rf_line', '@line', ['fq.in']], ['rf_fillv', '@fillv', ['fq.push']], ['rf_head', 'fq.out', ['dec.head']], ['rf_fe', 'fq.empty', ['rctl.fe']],
    ['rf_slot', 'dec.slot', ['@slot']], ['rf_data', 'dec.data', ['m0.data']], ['rf_l0', 'm0.l0', ['m1.l0', 'word.l0']],
    ['rf_pending', '@pending', ['replay.pending']], ['rf_rcnt', '@rcnt', ['rctl.n']],
    ['rf_w0', 'replay.w0', ['m0.w0', 'm1.w0', 'word.w0']], ['rf_w1', 'replay.w1', ['m1.w1', 'word.w1']],
    ['rf_wg', '@wg', ['rctl.wg']], ['rf_rg', '@rg', ['rctl.rg']], ['rf_blk', '@blk', ['rctl.blk']],
    ['rf_f0', 'rctl.f0', ['@f0']], ['rf_beat', 'rctl.beat', ['@beat']], ['rf_pop', 'rctl.pop', ['fq.pop']], ['rf_wreq', 'rctl.wreq', ['@wreq']], ['rf_rreq', 'rctl.rreq', ['@rreq']],
    ['rf_sel', 'rctl.sel', ['word.sel']], ['rf_rel', 'rctl.last', ['@done']],
    ['rf_upd', 'm1.write', ['word.write', '@write']], ['rf_word', 'word.word', ['fillff.word']], ['rf_rsp', 'fillff.rsp', ['@rsp']], ['rf_full', 'fq.full', ['@fqfull']],
  ], [])

// ---------------- Bank2 ----------------
const bank = mod('Bank2', 'Bank   /   2-way, non-blocking, 32 KiB',
  [di('req', 200), di('fill', 520), ci('fillv'), di('ack', 8), ci('rd_gnt'), ci('wb_gnt'), ci('rsp_gnt'),
   dO('rsp', 144), cO('rspe'), dO('mrq', 48), cO('mrqe'), dO('mwb', 560), cO('mwbv'), cO('full'), cO('fqfull')],
  [
    I('s0', 'register', 'Request FF', 'S0: holds request while admission stalls', [di('input', 200), ci('hold'), dO('query', 200)], { clock_domain: 'core' }),
    I('adm', 'control', 'Admission / reservation', 'S0: admit (go) only if every resource has more free entries than requests already in S1..S3 (infl): MSHR, WB entry, response Q, LRU touch Q (lqf); and no same-set request in S1..S3 (sset), not both ways pending (npend), waiters of the line not full (wcf), no refill write to this set in this cycle (rcf, the refill wins, S0 waits one cycle), and no refill starved (rstv). Else stall=1 (holds S0, bank full). Admission control only: nothing past S0 is ever stalled. Hits are also stalled at saturation (design decision)', [ci('mfree', 4), ci('mfull'), ci('wfree', 3), ci('wfull'), ci('infl', 3), ci('npend', 2), ci('sset'), ci('wcf'), ci('rfull'), ci('lqf'), ci('rcf'), ci('rstv'), cO('go'), cO('stall')]),
    I('ifs', 'memory', 'In-flight sets', '4 x 9: set + valid of ADMITTED requests only (S1..S3); the request held in S0 is NOT an entry. Insert the S0 set on go (ins), remove on S3 finish (fin); cnt = requests in S1..S3; ents = all entries', [di('q0', 200), ci('ins'), ci('fin'), dO('ents', 36), cO('cnt', 3)]),
    I('sscmp', 'compute', 'Same-set check (S0 request)', 'sset = set of the S0 request equals a set of an entry (S1..S3). Used only to hold a new request', [di('q0', 200), di('ents', 36), cO('sset')]),
    I('rbcmp', 'compute', 'Refill block check', 'rblk = set of the refill write equals a set of an entry (S1..S3). Takes ents only, never the S0 request (q0 is not an input), so a request held at S0 by npend or wcf cannot block the refill that releases it (N-L1)', [di('rw', 547), di('ents', 36), cO('rblk')]),
    I('rcmp', 'compute', 'Refill vs S0 check', 'rcf = refill beat 0 fires (f0, beat 0 only) in the set of the S0 request: the refill write commits this cycle, so S0 is not admitted this cycle (it would read stale pending bits). Depends on f0 only, never on adm', [di('q0', 200), di('rw', 547), ci('f0'), cO('rcf')]),
    I('rage', 'control', 'Refill age counter', '4-bit saturating up counter. Counts each cycle a refill request (wreq or rreq) is raised and no beat is accepted (beat=0); cleared by beat (every accepted beat, beat 0 and the following beats: any progress restarts the wait; clear wins over increment, the CSC-003 counter exception). Saturates at 8 (holds, never wraps) while the wait continues. rstv = (count >= 8) stops admission so S1..S3 drain, the store/hit loses nothing and the refill wins both arbiters (N-L4)', [ci('wreq'), ci('rreq'), ci('beat'), cO('rstv')]),
    modOf(arrays, 'array', 'Arrays', 'tag, data, V/D, LRU, pending (S1)'),
    modOf(lookup, 'probe', 'Lookup', 'tag compare, way select (S2, S3)'),
    modOf(mshr, 'miss', 'MSHR file', '8 entries, merge, waiter count, full'),
    modOf(wbuf, 'wbuf', 'Write-back buffer', '4 entries, address check, ack index'),
    modOf(refill, 'install', 'Refill', 'install and replay (S4)'),
    I('update', 'switch', 'Array write arb', 'pipeline store hit (sv) has priority over refill; the refill loses with wg=0 and waits (queue holds; rage bounds the wait). cv = commit valid (sv or f0, the array write of beat 0)', [di('store', 547), ci('sv'), di('refill', 547), ci('wreq'), ci('f0'), dO('commit', 547), cO('wg'), cO('cv')]),
    I('reply', 'switch', 'Reply arb', 'hit response has priority; refilled response granted (rg) when no hit and response Q not full; loser waits in Fill FF; beat = a refilled response beat is accepted (every beat)', [di('hit', 144), ci('hv'), di('refilled', 144), ci('rreq'), ci('beat'), ci('rfull'), dO('return', 144), cO('rvld'), cO('rg')]),
    fifo('rsq', 'Response Q', '8 x 144; full=1 at 5 entries (3 slots kept for requests in S1..S3); at most one push per cycle (reply arbiter output), so 5 + 3 in flight <= 8; popped by top response grant', 144, 144),
  ],
  [
    ['bk_req', '@req', ['s0.input']], ['bk_query', 's0.query', ['array.query', 'ifs.q0', 'sscmp.q0', 'rcmp.q0', 'miss.chk']],
    ['bk_ways', 'array.ways', ['probe.record']], ['bk_pq', 'array.pq', ['adm.npend']],
    ['bk_hit', 'probe.hit', ['reply.hit']], ['bk_hv', 'probe.hv', ['reply.hv']], ['bk_store', 'probe.store', ['update.store']], ['bk_sv', 'probe.sv', ['update.sv']],
    ['bk_miss', 'probe.miss', ['miss.alloc']], ['bk_mv', 'probe.mv', ['miss.mv']], ['bk_maddr', 'probe.maddr', ['wbuf.chk']],
    ['bk_victim', 'probe.victim', ['wbuf.victim']], ['bk_vvalid', 'probe.vvalid', ['wbuf.push']],
    ['bk_lruupd', 'probe.lruupd', ['array.lruw']], ['bk_rsv', 'probe.rsv', ['array.pset']], ['bk_fin', 'probe.fin', ['ifs.fin']], ['bk_tchv', 'probe.tchv', ['array.lruv']], ['bk_cv', 'update.cv', ['array.wv']], ['bk_lqf', 'array.lqf', ['adm.lqf']],
    ['bk_refwr', 'install.write', ['update.refill', 'rbcmp.rw', 'rcmp.rw']], ['bk_commit', 'update.commit', ['array.write']], ['bk_wg', 'update.wg', ['install.wg']],
    ['bk_rfire', 'install.f0', ['update.f0', 'rcmp.f0']], ['bk_rbeat', 'install.beat', ['reply.beat', 'rage.beat']], ['bk_wreq', 'install.wreq', ['update.wreq', 'rage.wreq']], ['bk_rreq', 'install.rreq', ['reply.rreq', 'rage.rreq']],
    ['bk_rg', 'reply.rg', ['install.rg']], ['bk_blk', 'rbcmp.rblk', ['install.blk']], ['bk_rcf', 'rcmp.rcf', ['adm.rcf']], ['bk_sec', 'miss.sec', ['probe.sec']], ['bk_rstv', 'rage.rstv', ['adm.rstv']],
    ['bk_refrsp', 'install.rsp', ['reply.refilled']], ['bk_ret', 'reply.return', ['rsq.in']], ['bk_rvld', 'reply.rvld', ['rsq.push']],
    ['bk_rsp', 'rsq.out', ['@rsp']], ['bk_rspe', 'rsq.empty', ['@rspe']], ['bk_rsqf', 'rsq.full', ['adm.rfull', 'reply.rfull']], ['bk_rsgnt', '@rsp_gnt', ['rsq.pop']],
    ['bk_fill', '@fill', ['install.line']], ['bk_fillv', '@fillv', ['install.fillv']],
    ['bk_slot', 'install.slot', ['miss.rslot']], ['bk_pending', 'miss.pending', ['install.pending']], ['bk_rcnt', 'miss.rcnt', ['install.rcnt']],
    ['bk_done', 'install.done', ['miss.done']], ['bk_fqfull', 'install.fqfull', ['@fqfull']],
    ['bk_read', 'miss.read', ['@mrq']], ['bk_rqe', 'miss.rqe', ['@mrqe']], ['bk_wb', 'wbuf.wb', ['@mwb']], ['bk_ov', 'wbuf.ov', ['@mwbv']],
    ['bk_wbhit', 'wbuf.hit', ['miss.wbw']], ['bk_fidx', 'wbuf.fidx', ['miss.wfr']],
    ['bk_ack', '@ack', ['wbuf.ack']], ['bk_rdgnt', '@rd_gnt', ['miss.gnt']], ['bk_wbgnt', '@wb_gnt', ['wbuf.gnt']],
    ['bk_mfree', 'miss.nfree', ['adm.mfree']], ['bk_mfull', 'miss.full', ['adm.mfull']], ['bk_wcf', 'miss.wfull', ['adm.wcf']],
    ['bk_wfree', 'wbuf.nfree', ['adm.wfree']], ['bk_wfull', 'wbuf.full', ['adm.wfull']],
    ['bk_infl', 'ifs.cnt', ['adm.infl']], ['bk_ents', 'ifs.ents', ['sscmp.ents', 'rbcmp.ents']], ['bk_sset', 'sscmp.sset', ['adm.sset']],
    ['bk_go', 'adm.go', ['ifs.ins']], ['bk_stall', 'adm.stall', ['s0.hold', '@full']],
  ],
  [['bk_lookup', 'Lookup pipeline', ['s0', 'adm', 'array', 'probe'], 'S0 to S3 hit path with admission'], ['bk_hazard', 'Same-set hazard control', ['ifs', 'sscmp', 'rbcmp', 'rcmp', 'rage'], 'In-flight sets, request/refill exclusion, refill age'], ['bk_missg', 'Miss and writeback', ['miss', 'wbuf'], 'Non-blocking resources'], ['bk_fillg', 'Refill', ['install', 'update', 'reply', 'rsq'], 'Refill and array write / reply arbitration']])

// ---------------- Top: L2C2 ----------------
const B = [0, 1, 2, 3], R = [0, 1]
const top = []
const topNets = []
const tports = [di('req0', 200), di('req1', 200), ci('req0_v'), ci('req1_v'), cO('req0_rdy'), cO('req1_rdy'), dO('rsp0', 144), dO('rsp1', 144), cO('rsp0_v'), cO('rsp1_v'), ci('rsp0_rdy'), ci('rsp1_rdy'),
  dO('mem_rd', 48), cO('mem_rd_v'), dO('mem_wr', 560), cO('mem_wr_v'), di('mem_fill', 520), ci('mem_fill_v'), cO('mem_fill_rdy'), di('mem_ack', 8)]
for (const r of R) top.push(
  fifo(`rq${r}`, `Req FIFO ${r}`, '4 x 200 upstream request queue', 200, 200),
  I(`rdy${r}`, 'compute', `Ready ${r} = NOT full`, 'req_rdy is active-high ready (inverse of queue full)', [ci('a'), cO('y')]),
  I(`bs${r}`, 'compute', `Bank select ${r}`, 'bank = PA[7:6] (line interleave)', [di('req', 200), cO('sel', 2)]),
  fifo(`rs${r}`, `Rsp FIFO ${r}`, '4 x 144 upstream response queue; full stops the response arbiter. The requester drains it with rsp_rdy independently of req_rdy (see the requester contract in the circuit assumptions)', 144, 144),
  I(`rsv${r}`, 'compute', `Rsp valid ${r} = NOT empty`, 'rsp_v is active-high valid', [ci('a'), cO('y')]),
)
top.push(
  I('issue', 'switch', 'Bank dispatch', '2 x 4 RR; a requester is popped (granted) only if its queue is not empty and its bank is not full; a requester that loses stays queued. Head-of-line blocking: each requester queue is popped in order, so a head request to a full bank blocks the younger requests behind it even for non-full banks; the dispatch is shared (the two requesters compete per bank, round robin)', [di('in0', 200), di('in1', 200), ci('e0'), ci('e1'), ci('sel0', 2), ci('sel1', 2), ...B.map((b) => ci(`busy${b}`)), ...B.map((b) => dO(`req${b}`, 200)), cO('pop0'), cO('pop1'), di('ptr', 4), dO('nptr', 4), cO('fire')]),
  I('reply', 'switch', 'Response arb', '4 x 2 RR by requester ID; grants g_b only if the destination Rsp FIFO is not full; losers keep their bank Response Q entry', [...B.map((b) => di(`rsp${b}`, 144)), ...B.map((b) => ci(`e${b}`)), ci('f0'), ci('f1'), dO('out0', 144), dO('out1', 144), cO('push0'), cO('push1'), ...B.map((b) => cO(`g${b}`)), di('ptr', 4), dO('nptr', 4), cO('fire')]),
  I('mrd', 'switch', 'Mem read arb', '4 to 1 RR; grant returns to the bank (pops its Read Q)', [...B.map((b) => di(`i${b}`, 48)), ...B.map((b) => ci(`e${b}`)), dO('o', 48), cO('ov'), ...B.map((b) => cO(`g${b}`)), di('ptr', 2), dO('nptr', 2), cO('fire')]),
  I('mwr', 'switch', 'Mem write arb', '4 to 1 RR; grant returns to the bank', [...B.map((b) => di(`i${b}`, 560)), ...B.map((b) => ci(`v${b}`)), dO('o', 560), cO('ov'), ...B.map((b) => cO(`g${b}`)), di('ptr', 2), dO('nptr', 2), cO('fire')]),
  I('rp_issue', 'register', 'RR pointer (dispatch)', '1 bit per bank x 2 requesters; loaded only when en=1 (fire = a request was popped); never every cycle (CSC-009)', [di('d', 4), ci('en'), dO('q', 4)], { clock_domain: 'core' }),
  I('rp_reply', 'register', 'RR pointer (response)', '2 bits per requester; loaded only when en=1 (fire = a response was granted and pushed)', [di('d', 4), ci('en'), dO('q', 4)], { clock_domain: 'core' }),
  I('rp_mrd', 'register', 'RR pointer (mem read)', '2 bits; loaded only when en=1 (fire = a read was granted)', [di('d', 2), ci('en'), dO('q', 2)], { clock_domain: 'core' }),
  I('rp_mwr', 'register', 'RR pointer (mem write)', '2 bits; loaded only when en=1 (fire = a write was granted)', [di('d', 2), ci('en'), dO('q', 2)], { clock_domain: 'core' }),
  I('fdemux', 'switch', 'Fill demux', 'by bank bits in fill ID; rdy = fill queue of the addressed bank not full', [di('in', 520), ci('v'), ...B.map((b) => ci(`f${b}`)), ...B.map((b) => dO(`o${b}`, 520)), ...B.map((b) => cO(`fv${b}`)), cO('rdy')]),
  I('akdemux', 'switch', 'Ack demux', 'by bank bits in ack ID', [di('in', 8), ...B.map((b) => dO(`o${b}`, 8))]),
)
for (const b of B) top.push(modOf(bank, `b${b}`, `Bank ${b}`, '32 KiB, 2-way', { generate_index: b }))
for (const r of R) topNets.push(
  [`t_req${r}`, `@req${r}`, [`rq${r}.in`]], [`t_reqv${r}`, `@req${r}_v`, [`rq${r}.push`]], [`t_full${r}`, `rq${r}.full`, [`rdy${r}.a`]], [`t_rdy${r}`, `rdy${r}.y`, [`@req${r}_rdy`]],
  [`t_q${r}`, `rq${r}.out`, [`issue.in${r}`, `bs${r}.req`]], [`t_qe${r}`, `rq${r}.empty`, [`issue.e${r}`]], [`t_sel${r}`, `bs${r}.sel`, [`issue.sel${r}`]],
  [`t_pop${r}`, `issue.pop${r}`, [`rq${r}.pop`]],
  [`t_o${r}`, `reply.out${r}`, [`rs${r}.in`]], [`t_push${r}`, `reply.push${r}`, [`rs${r}.push`]], [`t_rsf${r}`, `rs${r}.full`, [`reply.f${r}`]],
  [`t_rsp${r}`, `rs${r}.out`, [`@rsp${r}`]], [`t_rse${r}`, `rs${r}.empty`, [`rsv${r}.a`]], [`t_rspv${r}`, `rsv${r}.y`, [`@rsp${r}_v`]], [`t_rrdy${r}`, `@rsp${r}_rdy`, [`rs${r}.pop`]],
)
for (const b of B) topNets.push(
  [`t_b${b}req`, `issue.req${b}`, [`b${b}.req`]], [`t_b${b}full`, `b${b}.full`, [`issue.busy${b}`]],
  [`t_b${b}rsp`, `b${b}.rsp`, [`reply.rsp${b}`]], [`t_b${b}rse`, `b${b}.rspe`, [`reply.e${b}`]], [`t_b${b}rsg`, `reply.g${b}`, [`b${b}.rsp_gnt`]],
  [`t_b${b}mrq`, `b${b}.mrq`, [`mrd.i${b}`]], [`t_b${b}mre`, `b${b}.mrqe`, [`mrd.e${b}`]], [`t_b${b}rdg`, `mrd.g${b}`, [`b${b}.rd_gnt`]],
  [`t_b${b}mwb`, `b${b}.mwb`, [`mwr.i${b}`]], [`t_b${b}mwv`, `b${b}.mwbv`, [`mwr.v${b}`]], [`t_b${b}wbg`, `mwr.g${b}`, [`b${b}.wb_gnt`]],
  [`t_b${b}fill`, `fdemux.o${b}`, [`b${b}.fill`]], [`t_b${b}fv`, `fdemux.fv${b}`, [`b${b}.fillv`]], [`t_b${b}fqf`, `b${b}.fqfull`, [`fdemux.f${b}`]],
  [`t_b${b}ack`, `akdemux.o${b}`, [`b${b}.ack`]],
)
for (const [x, a] of [['is', 'issue'], ['rp', 'reply'], ['mr', 'mrd'], ['mw', 'mwr']]) topNets.push([`t_${x}n`, `${a}.nptr`, [`rp_${a === 'issue' ? 'issue' : a}.d`]], [`t_${x}e`, `${a}.fire`, [`rp_${a}.en`]], [`t_${x}p`, `rp_${a}.q`, [`${a}.ptr`]])
topNets.push(['t_memrd', 'mrd.o', ['@mem_rd']], ['t_memrdv', 'mrd.ov', ['@mem_rd_v']], ['t_memwr', 'mwr.o', ['@mem_wr']], ['t_memwrv', 'mwr.ov', ['@mem_wr_v']],
  ['t_memfill', '@mem_fill', ['fdemux.in']], ['t_memfillv', '@mem_fill_v', ['fdemux.v']], ['t_memfillrdy', 'fdemux.rdy', ['@mem_fill_rdy']], ['t_memack', '@mem_ack', ['akdemux.in']])
const topMod = mod('L2C2', 'L2 cache   /   4 banks, 2 requesters, 128 KiB, 2-way, non-blocking', tports, top, topNets, [
  ['g_front', 'Admission', ['rq0', 'rq1', 'rdy0', 'rdy1', 'bs0', 'bs1', 'issue', 'rp_issue'], 'Upstream request queues, bank select, dispatch'],
  ['g_egress', 'Response egress', ['reply', 'rp_reply', 'rs0', 'rs1', 'rsv0', 'rsv1'], 'Response arbitration and upstream response queues'],
  ['g_lower', 'Memory side', ['mrd', 'mwr', 'rp_mrd', 'rp_mwr', 'fdemux', 'akdemux'], 'Memory read and write arbiters, fill and ack demux'],
])

const circuit = {
  schema_version: '0.1', revision: 'l2cv2-r4',
  source: 'Revision r4 of examples/l2c-v2-r3 after the independent r3 review (findings R3-1..R3-5); see examples/l2c-v2-r4/understanding.md and r4-changes.md',
  assumptions: [
    'PA 40 bits, 64 B lines, 2 ways, 256 sets per bank, 4 banks = 128 KiB. Bank = PA[7:6], set index = PA[15:8], offset PA[5:0], tag PA[39:16] (24 b).',
    'Tag, data, valid/dirty and LRU arrays are separate SRAMs; pending bits (256 x 2) are a flop array read at S0. Replacement is LRU among non-pending ways.',
    'Widths: request 200 b (PA 40, ID 8, type, size, byte mask 16, data 128, valid at bit 199), response 144 b, memory read 48 b = {PA[39:6], bank, slot}, memory write 560 b = {ID 8 = {bank, WB entry index}, PA 40, line 512}, fill 520 b = {ID 8 = {bank, MSHR slot}, line 512}, ack 8 b = ID of the write.',
    'Admission (L-1): a request enters S1 only if each of MSHR entries, WB entries and response-queue space exceeds the number of requests already in S1..S3, so no later stage can find a resource full. Consequence (L-12, design decision): hits are also stalled when the bank is saturated; hit-under-miss continues while credits remain (a hit stalls once free MSHR entries are not greater than the requests in S1..S3, i.e. from 5 to 8 busy entries). The Response Q credit relies on at most one push per cycle (N-L5). Credits also cover the LRU touch Q.',
    'Same-set serialisation (L-2, L-8, N-L1): at most one request per set is in S1..S3; a refill write waits while a request of its set is in S1..S3 (the S0 request is NOT counted: ifs holds admitted requests only, rblk never sees S0, so a request stalled at S0 by npend or wcf cannot block the refill that releases it); a refill write that fires in the set of the S0 request delays S0 by one cycle (rcf). The S0 request reads the pending bits, so a miss never finds both ways reserved.',
    'Victim reservation (L-2, R3-1): a primary miss (no MSHR hit) sets the pending bit of its victim way at S3 (way stays valid but cannot match or be chosen); the refill write clears it. The victim line is moved to the WB buffer at the same time.',
    'MSHR: 8 entries, each with 1 primary + 1 merged secondary waiter; the S0 check refuses a third request to an in-flight line (wfull). Refill installs the line, applies both waiters stores and answers the waiters one per beat; the entry is freed after the last waiter.',
    'WB buffer: 4 entries, freed by the ack carrying the entry index (acks may come in any order). A miss whose line matches a pending entry gets a wait tag in its Read Q entry (cleared by that entry free); other reads are not blocked. Policy (c): hold, no forwarding.',
    'Arbiters: store hit beats refill at the array write port and hit beats refilled response at the reply port; the refill engine is the only loser and it waits (fill queue not popped). Refill starvation bound (N-L4): after 8 cycles of a waiting refill without fire the age counter stops admission, S1..S3 drain in 3 cycles and the refill wins. Refill response data per waiter reflects program order (N-L2): waiter k is answered from the line after stores 0..k. The LRU array has one write port: the array write wins, queued touches wait (N-L3).',
    'Polarity: req_rdy, rsp_v, rsp_rdy, mem_fill_rdy active-high; full=1 means no space; e/empty=1 means no data; stall/busy=1 stops. Round-robin pointers (dispatch, response, memory read, memory write) are updated only on fire (CSC-009). Memory side READY is not modelled: the memory accepts every granted mem_rd/mem_wr and the fill rate is bounded by fq depth = MSHR entries.',
    'Requester contract (R3-5): the upstream requesters drain responses (rsp_rdy) independently of request acceptance (req_rdy). Without it a full response path (Rsp FIFO full -> response arbiter holds -> bank Response Q full -> admission stall -> dispatch busy -> request queue full) could wait for a requester that is itself waiting for req_rdy. Head-of-line blocking is accepted: each requester queue is in order, so a head request to a full bank delays younger requests to other banks, and the dispatch of a bank is shared by both requesters.',
    'Secondary miss (R3-1): a request to a line already in the MSHR is a secondary miss. The MSHR merge signal (Mshr2 sec) gates the victim reservation, the eviction (WB push) and the LRU touch to primary misses, so a line has exactly one reserved way and one pending bit, set by the primary miss and cleared by its refill.',
    'Private L2 without coherence. Stage tags S0..S4 follow the OpenPiton shape; no cycle counts claimed. Clock and reset omitted.',
  ],
  top_module_id: 'L2C2', modules: [topMod, bank, arrays, lookup, mshr, wbuf, refill],
}
mkdirSync(OUT, { recursive: true })
writeFileSync(`${OUT}/circuit.json`, JSON.stringify(circuit, null, 2) + '\n')
const ops = {
  'Read hit': [['t_req0', 'Client 0 request'], ['t_q0', 'Queue head'], ['t_b1req', 'Bank 1 chosen by PA[7:6]'], ['bk_req', 'Bank request'], ['bk_query', 'S0 to arrays'], ['ar_set', 'Set decode PA[15:8]'], ['bk_ways', 'Tags, data, V/D, LRU, pending read'], ['lk_eq0', 'Tag compare'], ['lk_hit', 'Hit'], ['lk_word', 'Word select'], ['lk_hitrsp', 'Hit response'], ['bk_hit', 'To reply arb'], ['bk_ret', 'Response Q'], ['t_b1rsp', 'To response arb'], ['t_rsp0', 'Back to client 0']],
  'Read miss with refill': [['t_req1', 'Client 1 request'], ['t_b2req', 'Bank 2'], ['bk_ways', 'Array read'], ['lk_ms', 'No tag match'], ['lk_rsv', 'Victim way reserved'], ['bk_miss', 'Miss record to MSHR'], ['ms_alloc', 'CAM and allocate slot'], ['ms_cmd', 'Pack read command'], ['ms_read', 'Read Q to bank port'], ['t_b2mrq', 'To memory read arbiter'], ['t_b2rdg', 'Grant pops Read Q'], ['t_memrd', 'Line read to memory'], ['t_memfill', 'Line returns'], ['t_b2fill', 'Fill demux to bank 2'], ['rf_slot', 'Fill ID gives MSHR slot'], ['bk_pending', 'Waiters read'], ['rf_upd', 'Install line'], ['bk_commit', 'Write arrays'], ['bk_refrsp', 'Replay response'], ['t_b2rsp', 'To response arb'], ['t_rsp1', 'Back to client 1']],
  'Eviction with writeback': [['t_req0', 'Client 0 store miss'], ['t_b0req', 'Bank 0'], ['lk_evict', 'Victim is valid and dirty'], ['lk_victim', 'Victim line'], ['bk_victim', 'Push to WB buffer'], ['bk_maddr', 'Miss PA checked against WB buffer'], ['bk_wbhit', 'Same line pending: wait tag in Read Q entry'], ['bk_wb', 'Writeback from buffer'], ['t_b0mwb', 'To memory write arbiter'], ['t_memwr', 'Writeback to memory'], ['t_memack', 'Memory ack with entry index'], ['t_b0ack', 'Ack to bank 0'], ['wb_fx', 'Frees WB entry and clears wait tags']],
  'Refill with two waiters, program order': [['t_b2fill', 'Fill to bank 2'], ['rf_slot', 'Slot from fill ID'], ['rf_w0', 'Waiter 0 (load)'], ['rf_w1', 'Waiter 1 (store to same word)'], ['rf_l0', 'Line after store 0 only: snapshot for waiter 0'], ['rf_upd', 'Line after stores 0 and 1: installed, answers waiter 1'], ['rf_sel', 'Waiter select'], ['rf_word', 'Waiter word'], ['bk_refrsp', 'Response to reply arb']],
  'Stalled request released by refill': [['bk_query', 'Request held at S0'], ['bk_pq', 'Both ways pending (npend)'], ['bk_stall', 'Admission stalled'], ['bk_ents', 'In-flight entries (S1..S3 only)'], ['bk_blk', 'Refill block compares entries only, not S0'], ['bk_rfire', 'Refill beat 0 fires'], ['ar_pclr', 'Pending bit cleared'], ['bk_rcf', 'S0 waits one cycle for the refill write'], ['bk_go', 'S0 admitted']],
  'LRU write with two writers': [['bk_lruupd', 'Touch of the finished request'], ['ar_lruw', 'Into LRU touch Q'], ['ar_lqo', 'Queued touch to LRU arbiter'], ['bk_commit', 'Array write (refill or store) wins the port'], ['ar_lwr', 'LRU field of the write'], ['ar_lqp', 'Touch popped only when no array write'], ['ar_lwe', 'LRU write enable']],
  'Secondary miss, merge, no second reservation': [['t_req0', 'Second request to a line in flight'], ['bk_pq', 'One way pending: admitted'], ['lk_eq0', 'Pending way cannot match'], ['lk_ms', 'Tag miss'], ['bk_miss', 'Miss record to MSHR CAM'], ['ms_hit', 'CAM hit: secondary'], ['ms_merge', 'Merge: waiter count +1, sec'], ['bk_sec', 'sec to Lookup'], ['lk_sec', 'Gates the victim logic'], ['lk_pm', 'Primary miss = 0'], ['lk_rsv', 'No second way reserved'], ['lk_evict', 'No dirty victim pushed'], ['bk_vvalid', 'WB push suppressed'], ['lk_tchv', 'No LRU touch'], ['ar_pclr', 'Refill later clears the one pending bit']],
  'MSHR full stall': [['t_req0', 'Client 0 request'], ['t_b3req', 'Bank 3'], ['bk_mfull', 'No free MSHR credit'], ['bk_stall', 'Stall at S0, bank full'], ['t_b3full', 'Dispatch blocks bank 3'], ['t_pop0', 'Queue 0 not popped'], ['t_full0', 'Queue full'], ['t_rdy0', 'Upstream ready drops']],
}
writeFileSync(`${OUT}/operations.json`, JSON.stringify(ops, null, 2) + '\n')
const all = new Map(); for (const m of circuit.modules) for (const n of m.nets) all.set(n.id, n)
const end = (e) => (e.instance_id ? `${e.instance_id}.${e.port_id}` : `${e.port_id} (boundary)`)
const Q = (q, id) => { const n = all.get(id); if (!n) throw new Error('readback net ' + id); return { q, net: id, from: end(n.source), to: n.sinks.map(end).join(', '), width: n.payload_width_bits } }
writeFileSync(`${OUT}/readback.json`, JSON.stringify({ circuit: 'l2c-v2-r4', note: "Answers are derived from circuit.json. A reviewer must answer each question from the picture alone. 'from'/'to' are instance.port (or the boundary port).", questions: [
  Q('What signal tells upstream client 0 that it may send, and which block drives it?', 't_rdy0'),
  Q('Which wire tells the dispatch switch that bank 2 is full?', 't_b2full'),
  Q('Where does the fill demux send a line destined to bank 3, and what signal does bank 3 return to the demux?', 't_b3fill'),
  Q('What does the write-back buffer address-check output set?', 'bk_wbhit'),
  Q('Which wire stops request admission at S0, and what does it also drive?', 'bk_stall'),
  Q('What blocks a refill write while a request of the same set is in flight?', 'bk_blk'),
  Q('Which wire marks the victim way as pending, and where does it go?', 'bk_rsv'),
  Q('Which wire returns the write ack entry index to the write-back buffer and the Read Q?', 'bk_fidx'),
  Q('What tells the refill sequencer how many waiters to answer?', 'bk_rcnt'),
  Q('Which wire gives the refill engine permission to write the arrays?', 'bk_wg'),
  Q('Which wire tells admission that a refill write is happening in the S0 request set this cycle?', 'bk_rcf'),
  Q('What does the refill block check compare against, and which wire carries it?', 'bk_ents'),
  Q('Which wire carries the line after the first waiter store to the word mux?', 'rf_l0'),
  Q('Which wire tells the lookup that a miss is a secondary miss, and which block drives it?', 'bk_sec'),
  Q('Which wire carries every accepted refill response beat, and where does it go?', 'bk_rbeat'),
  Q('Which wire enables a write of the LRU array, and which block drives it?', 'ar_lwe'),
  Q('What enables the round-robin pointer register of the memory read arbiter?', 't_mre'),
] }, null, 2) + '\n')
console.log('instances', circuit.modules.reduce((a, m) => a + m.instances.length, 0), 'nets', circuit.modules.reduce((a, m) => a + m.nets.length, 0))
for (const [k, v] of Object.entries(ops)) for (const [id] of v) if (!all.has(id)) throw new Error(`op ${k}: no net ${id}`)
