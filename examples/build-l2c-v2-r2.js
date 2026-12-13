// Banked non-blocking L2 cache v2, revision r2. Fixes circuit findings L-1..L-12 of docs/circuit-review-dma2-l2c.md
// (see examples/l2c-v2-r2/r2-changes.md). r1 (examples/build-l2c-v2.js, examples/l2c-v2) is unchanged. Claude-authored fixture.
// Parameters: PA 40 b, 64 B line, 2 ways, 256 sets/bank, 4 banks (128 KiB), bank = PA[7:6], set = PA[15:8], tag = PA[39:16].
// Conventions: request/response buses carry their valid in bit [199]/[143]; strobes active-high; full=1 no space; e/empty=1 no data; stall/hold=1 stops.
import { writeFileSync, mkdirSync } from 'node:fs'
const OUT = 'examples/l2c-v2-r2'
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
  [di('query', 200), di('write', 547), di('lruw', 9), ci('pset', 10), dO('ways', 1279), cO('pq', 2)],
  [
    I('split', 'compute', 'Set decode', 'index = PA[15:8] (256 sets); PA[5:0] offset, PA[7:6] bank select', [di('query', 200), aO('set', 8)]),
    I('steer', 'switch', 'Write steer', 'one write port: way / set; tag, V/D, LRU fields; a refill write also clears the pending bit (pclr)', [di('write', 547), di('lruw', 9), aO('wset', 8), dO('tw0', 24), dO('dw0', 512), dO('tw1', 24), dO('dw1', 512), dO('vdw', 4), dO('lrw', 1), cO('pclr', 10)]),
    I('delay', 'register', 'Request align', 'inside S1: request and S0 pending bits follow the SRAM read latency', [di('query', 200), ci('pnd', 2), dO('aligned', 200), cO('apnd', 2)], { clock_domain: 'core' }),
    I('join', 'compute', 'Read bundle', '2 ways + V/D + LRU + pending + request', [di('aligned', 200), di('t0', 24), di('t1', 24), di('d0', 512), di('d1', 512), di('vd', 4), di('lru', 1), ci('apnd', 2), dO('ways', 1279)]),
    mem('tag0', 'Tag way 0', '256 x 24 (PA[39:16])', 24), mem('tag1', 'Tag way 1', '256 x 24 (PA[39:16])', 24),
    mem('data0', 'Data way 0', '256 x 512 (64 B line)', 512), mem('data1', 'Data way 1', '256 x 512 (64 B line)', 512),
    mem('vd', 'Valid / dirty', '256 x 4 (V,D per way)', 4), mem('lru', 'LRU', '256 x 1 (2-way LRU bit)', 1),
    I('pnd', 'memory', 'Pending (reserved) way', '256 x 2 flop array, read at S0; set port: miss reserves victim way (en,way,set); clear port: refill write', [ci('sset', 10), ci('sclr', 10), ai('ra', 8), cO('rd', 2)]),
  ],
  [
    ['ar_query', '@query', ['split.query', 'delay.query']],
    ['ar_set', 'split.set', ['tag0.ra', 'tag1.ra', 'data0.ra', 'data1.ra', 'vd.ra', 'lru.ra', 'pnd.ra']],
    ['ar_aligned', 'delay.aligned', ['join.aligned']], ['ar_apnd', 'delay.apnd', ['join.apnd']],
    ['ar_write', '@write', ['steer.write']], ['ar_lruw', '@lruw', ['steer.lruw']], ['ar_pset', '@pset', ['pnd.sset']],
    ['ar_wset', 'steer.wset', ['tag0.wa', 'tag1.wa', 'data0.wa', 'data1.wa', 'vd.wa', 'lru.wa']],
    ['ar_pclr', 'steer.pclr', ['pnd.sclr']],
    ['ar_tw0', 'steer.tw0', ['tag0.wd']], ['ar_tw1', 'steer.tw1', ['tag1.wd']],
    ['ar_dw0', 'steer.dw0', ['data0.wd']], ['ar_dw1', 'steer.dw1', ['data1.wd']],
    ['ar_vdw', 'steer.vdw', ['vd.wd']], ['ar_lrw', 'steer.lrw', ['lru.wd']],
    ['ar_t0', 'tag0.rd', ['join.t0']], ['ar_t1', 'tag1.rd', ['join.t1']],
    ['ar_d0', 'data0.rd', ['join.d0']], ['ar_d1', 'data1.rd', ['join.d1']],
    ['ar_vd', 'vd.rd', ['join.vd']], ['ar_lru', 'lru.rd', ['join.lru']],
    ['ar_pnd', 'pnd.rd', ['delay.pnd', '@pq']],
    ['ar_ways', 'join.ways', ['@ways']],
  ],
  [['ar_way0', 'Way 0', ['tag0', 'data0'], 'One tag and one data SRAM per way'], ['ar_way1', 'Way 1', ['tag1', 'data1'], 'One tag and one data SRAM per way'], ['ar_state', 'Per-set state', ['vd', 'lru', 'pnd'], 'Valid/dirty, replacement and pending state, one entry per set']])

// ---------------- Lookup2 (S2, S3) ----------------
const lookup = mod('Lookup2', 'Lookup   /   tag compare and way select (S2, S3)',
  [di('record', 1279), dO('hit', 144), cO('hv'), dO('store', 547), cO('sv'), dO('miss', 208), cO('mv'), aO('maddr', 40), dO('victim', 552), cO('vvalid'), dO('lruupd', 9), cO('rsv', 10), cO('fin')],
  [
    I('unpack', 'compute', 'Unpack', 'request, 2 x (tag, V/D), 2 lines, LRU, pending bits', [di('record', 1279), dO('req', 200), dO('tv0', 26), dO('tv1', 26), dO('dat0', 512), dO('dat1', 512), dO('lru', 1), cO('pn0'), cO('pn1')]),
    I('cmp0', 'compute', 'Tag EQ 0', 'S2: valid and not pending and tag == PA[39:16]', [di('tv', 26), di('req', 200), ci('pn'), cO('eq')]),
    I('cmp1', 'compute', 'Tag EQ 1', 'S2: valid and not pending and tag == PA[39:16]', [di('tv', 26), di('req', 200), ci('pn'), cO('eq')]),
    I('choose', 'control', 'Way select', 'hit way; on miss victim = invalid non-pending way else LRU among non-pending (admission guarantees one exists); evict = miss with valid dirty victim', [ci('eq0'), ci('eq1'), di('lru', 1), di('tv0', 26), di('tv1', 26), ci('pn0'), ci('pn1'), cO('hit'), cO('way'), cO('evict'), cO('ms')]),
    I('select', 'switch', 'Line select', 'chosen way (hit or victim)', [di('dat0', 512), di('dat1', 512), ci('way'), dO('line', 512)]),
    I('vtag', 'switch', 'Victim tag select', 'old tag of chosen way', [di('tv0', 26), di('tv1', 26), ci('way'), dO('otag', 24)]),
    I('word', 'compute', 'Word mux', '512 to 128 by PA[5:4]', [di('req', 200), di('line', 512), dO('word', 144)]),
    I('merge', 'compute', 'Byte merge', 'store hit: 16 byte lanes, sets dirty; sv = array write by the pipeline', [di('req', 200), di('line', 512), ci('way'), ci('hit'), dO('store', 547), cO('sv')]),
    I('vaddr', 'compute', 'Victim line', 'old tag + set + 64 B line', [di('req', 200), di('otag', 24), di('line', 512), dO('victim', 552)]),
    I('mrec', 'compute', 'Miss record', 'S3: request + victim way, only on miss (ms)', [di('req', 200), ci('way'), ci('ms'), dO('miss', 208), cO('mv'), aO('maddr', 40)]),
    I('rsvg', 'compute', 'Reserve victim way', 'on miss: (en, way, set) sets the pending bit of the victim way', [di('req', 200), ci('way'), ci('ms'), cO('rsv', 10)]),
    I('lrupd', 'compute', 'LRU update', 'touch chosen way, writes LRU array', [di('req', 200), ci('way'), dO('lruupd', 9)]),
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
    ['lk_hit', 'choose.hit', ['merge.hit', 'result.hit']], ['lk_ms', 'choose.ms', ['mrec.ms', 'rsvg.ms']],
    ['lk_way', 'choose.way', ['select.way', 'vtag.way', 'merge.way', 'mrec.way', 'rsvg.way', 'lrupd.way']],
    ['lk_evict', 'choose.evict', ['@vvalid']],
    ['lk_line', 'select.line', ['word.line', 'merge.line', 'vaddr.line']], ['lk_otag', 'vtag.otag', ['vaddr.otag']],
    ['lk_word', 'word.word', ['result.word']], ['lk_hitrsp', 'result.hitrsp', ['@hit']], ['lk_hv', 'result.hv', ['@hv']],
    ['lk_store', 'merge.store', ['@store']], ['lk_sv', 'merge.sv', ['@sv']], ['lk_victim', 'vaddr.victim', ['@victim']],
    ['lk_miss', 'mrec.miss', ['@miss']], ['lk_mv', 'mrec.mv', ['@mv']], ['lk_maddr', 'mrec.maddr', ['@maddr']],
    ['lk_rsv', 'rsvg.rsv', ['@rsv']], ['lk_lruupd', 'lrupd.lruupd', ['@lruupd']], ['lk_fin', 'fing.fin', ['@fin']],
  ],
  [['lk_tags', 'Tag compare and way choice', ['cmp0', 'cmp1', 'choose', 'vtag'], 'S2'], ['lk_hitpath', 'Hit data path', ['select', 'word', 'merge', 'result'], 'S2-S3']])

// ---------------- Mshr2 ----------------
const mshr = mod('Mshr2', 'MSHR   /   8 entries, merge and replay',
  [di('alloc', 208), ci('mv'), ci('wbw', 3), ci('wfr', 3), di('rslot', 3), ci('done'), ci('gnt'), di('chk', 200),
   cO('nfree', 4), cO('full'), cO('wfull'), dO('pending', 416), cO('rcnt', 2), dO('read', 48), cO('rqe')],
  [
    I('cam', 'compute', 'Line CAM', '8 x 34: tag + set of in-flight lines; port 1 for the S3 miss (alloc), port 2 for the S0 admission check (chk)', [di('alloc', 208), di('chk', 200), cO('hit'), dO('idx', 3), cO('qhit'), dO('qidx', 3)]),
    I('allocr', 'control', 'Allocator', 'free list of 8; primary miss (mv, no hit) takes a slot, secondary merges; slot freed by done (rel, rslot); nfree = free entries', [ci('hit'), di('idx', 3), ci('mv'), ci('rel'), di('rslot', 3), dO('slot', 3), cO('new'), cO('merge'), cO('full'), cO('nfree', 4)]),
    I('wc', 'memory', 'Waiter count', '8 x 2: set to 1 by new, +1 by merge (inc), cleared by done; query port for S0, read port for replay', [ci('new'), di('slot', 3), ci('inc'), di('idx', 3), ci('clr'), di('cslot', 3), di('qi', 3), di('ri', 3), cO('qfull'), cO('rcnt', 2)]),
    I('wfc', 'compute', 'Waiters full', 'chk line in flight and its entry already has 2 waiters', [ci('qhit'), ci('qfull'), cO('wfull')]),
    I('table', 'memory', 'Waiters', '8 x 416: primary + 1 merged secondary; new=1 writes primary at slot, new=0 writes secondary at idx (select = new)', [di('alloc', 208), di('idx', 3), di('slot', 3), ci('new'), di('ra', 3), dO('rd', 416)]),
    I('pack', 'compute', 'Read pack', 'PA[39:6] + slot id (ID = {bank, slot})', [di('alloc', 208), di('slot', 3), ci('new'), dO('cmd', 48)]),
    fifo('rq', 'Read Q', '8 x 48 (depth = MSHR entries); per-entry wait tag set at enqueue (wset = WB hit + entry), cleared by WB free (wclr); oldest non-waiting entry is sent on pop (gnt)', 48, 48, [ci('wset', 3), ci('wclr', 3)]),
    I('fo', 'control', 'Full OR', 'MSHR full or Read Q full', [ci('a'), ci('b'), cO('y')]),
  ],
  [
    ['ms_alloc', '@alloc', ['cam.alloc', 'table.alloc', 'pack.alloc']], ['ms_chk', '@chk', ['cam.chk']], ['ms_mv', '@mv', ['allocr.mv']],
    ['ms_hit', 'cam.hit', ['allocr.hit']], ['ms_idx', 'cam.idx', ['allocr.idx', 'table.idx', 'wc.idx']],
    ['ms_qhit', 'cam.qhit', ['wfc.qhit']], ['ms_qidx', 'cam.qidx', ['wc.qi']],
    ['ms_slot', 'allocr.slot', ['table.slot', 'pack.slot', 'wc.slot']], ['ms_new', 'allocr.new', ['pack.new', 'table.new', 'wc.new', 'rq.push']],
    ['ms_merge', 'allocr.merge', ['wc.inc']], ['ms_afull', 'allocr.full', ['fo.a']], ['ms_rqf', 'rq.full', ['fo.b']], ['ms_full', 'fo.y', ['@full']],
    ['ms_nfree', 'allocr.nfree', ['@nfree']], ['ms_qfull', 'wc.qfull', ['wfc.qfull']], ['ms_wfull', 'wfc.wfull', ['@wfull']], ['ms_rcnt', 'wc.rcnt', ['@rcnt']],
    ['ms_rslot', '@rslot', ['table.ra', 'wc.ri', 'wc.cslot', 'allocr.rslot']], ['ms_pending', 'table.rd', ['@pending']],
    ['ms_done', '@done', ['allocr.rel', 'wc.clr']], ['ms_wbw', '@wbw', ['rq.wset']], ['ms_wfr', '@wfr', ['rq.wclr']], ['ms_gnt', '@gnt', ['rq.pop']],
    ['ms_cmd', 'pack.cmd', ['rq.in']], ['ms_read', 'rq.out', ['@read']], ['ms_rqe', 'rq.empty', ['@rqe']],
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
   dO('slot', 3), dO('write', 547), cO('wreq'), dO('rsp', 144), cO('rreq'), cO('fire'), cO('done'), cO('fqfull')],
  [
    fifo('fq', 'Fill queue', '8 x 520 {ID, line}: depth = MSHR entries (max outstanding fills); popped after the last waiter', 520, 520),
    I('dec', 'compute', 'Decode slot', 'MSHR slot from fill ID', [di('head', 520), dO('slot', 3), dO('data', 512)]),
    I('rctl', 'control', 'Refill sequencer', 'beat 0 (fire) needs fill present, set not in flight (blk=0), array write grant (wg) and reply grant (rg); then one beat per waiter (n = rcnt) each needing rg; done and fq pop at the last waiter; sel = waiter index', [ci('fe'), ci('wg'), ci('rg'), ci('blk'), ci('n', 2), cO('fire'), cO('pop'), cO('wreq'), cO('rreq'), cO('sel'), cO('last')]),
    I('replay', 'switch', 'Replay waiters', 'primary (w0) and merged secondary (w1) of the entry', [di('pending', 416), dO('w0', 208), dO('w1', 208)]),
    I('merge', 'compute', 'Install merge', 'apply waiting stores of both waiters in order; set V, D; write tag, way, set', [di('data', 512), di('w0', 208), di('w1', 208), dO('write', 547)]),
    I('word', 'compute', 'Word mux', '512 to 128 for the waiter selected by sel', [di('w0', 208), di('w1', 208), ci('sel'), di('write', 547), dO('word', 144)]),
    I('fillff', 'register', 'Fill FF', 'S4: response register, held until reply grant', [di('word', 144), dO('rsp', 144)], { clock_domain: 'core' }),
  ],
  [
    ['rf_line', '@line', ['fq.in']], ['rf_fillv', '@fillv', ['fq.push']], ['rf_head', 'fq.out', ['dec.head']], ['rf_fe', 'fq.empty', ['rctl.fe']],
    ['rf_slot', 'dec.slot', ['@slot']], ['rf_data', 'dec.data', ['merge.data']],
    ['rf_pending', '@pending', ['replay.pending']], ['rf_rcnt', '@rcnt', ['rctl.n']],
    ['rf_w0', 'replay.w0', ['merge.w0', 'word.w0']], ['rf_w1', 'replay.w1', ['merge.w1', 'word.w1']],
    ['rf_wg', '@wg', ['rctl.wg']], ['rf_rg', '@rg', ['rctl.rg']], ['rf_blk', '@blk', ['rctl.blk']],
    ['rf_fire', 'rctl.fire', ['@fire']], ['rf_pop', 'rctl.pop', ['fq.pop']], ['rf_wreq', 'rctl.wreq', ['@wreq']], ['rf_rreq', 'rctl.rreq', ['@rreq']],
    ['rf_sel', 'rctl.sel', ['word.sel']], ['rf_rel', 'rctl.last', ['@done']],
    ['rf_upd', 'merge.write', ['word.write', '@write']], ['rf_word', 'word.word', ['fillff.word']], ['rf_rsp', 'fillff.rsp', ['@rsp']], ['rf_full', 'fq.full', ['@fqfull']],
  ], [])

// ---------------- Bank2 ----------------
const bank = mod('Bank2', 'Bank   /   2-way, non-blocking, 32 KiB',
  [di('req', 200), di('fill', 520), ci('fillv'), di('ack', 8), ci('rd_gnt'), ci('wb_gnt'), ci('rsp_gnt'),
   dO('rsp', 144), cO('rspe'), dO('mrq', 48), cO('mrqe'), dO('mwb', 560), cO('mwbv'), cO('full'), cO('fqfull')],
  [
    I('s0', 'register', 'Request FF', 'S0: holds request while admission stalls', [di('input', 200), ci('hold'), dO('query', 200)], { clock_domain: 'core' }),
    I('adm', 'control', 'Admission / reservation', 'S0: admit (go) only if every resource has more free entries than requests already in S1..S3 (infl): MSHR, WB entry, response Q; and no same-set request in flight (sset), not both ways pending (npend), waiters of the line not full. Else stall=1 (holds S0, bank full). Hits are also stalled at saturation (design decision)', [ci('mfree', 4), ci('mfull'), ci('wfree', 3), ci('wfull'), ci('infl', 3), ci('npend', 2), ci('sset'), ci('wcf'), ci('rfull'), cO('go'), cO('stall')]),
    I('ifs', 'memory', 'In-flight sets', '4 x 9: set + valid of requests in S0..S3; insert on admit (ins), remove on S3 finish (fin); sset = S0 set equals a set in S1..S3; rblk = refill set equals a set in S0..S3; cnt = requests in S1..S3', [di('q0', 200), ci('ins'), ci('fin'), di('rw', 547), cO('sset'), cO('rblk'), cO('cnt', 3)]),
    modOf(arrays, 'array', 'Arrays', 'tag, data, V/D, LRU, pending (S1)'),
    modOf(lookup, 'probe', 'Lookup', 'tag compare, way select (S2, S3)'),
    modOf(mshr, 'miss', 'MSHR file', '8 entries, merge, waiter count, full'),
    modOf(wbuf, 'wbuf', 'Write-back buffer', '4 entries, address check, ack index'),
    modOf(refill, 'install', 'Refill', 'install and replay (S4)'),
    I('update', 'switch', 'Array write arb', 'pipeline store hit (sv) has priority over refill; the refill loses with wg=0 and waits (queue holds)', [di('store', 547), ci('sv'), di('refill', 547), ci('wreq'), ci('fire'), dO('commit', 547), cO('wg')]),
    I('reply', 'switch', 'Reply arb', 'hit response has priority; refilled response granted (rg) when no hit and response Q not full; loser waits in Fill FF', [di('hit', 144), ci('hv'), di('refilled', 144), ci('rreq'), ci('fire'), ci('rfull'), dO('return', 144), cO('rvld'), cO('rg')]),
    fifo('rsq', 'Response Q', '8 x 144; full=1 at 5 entries (3 slots kept for requests in S1..S3); popped by top response grant', 144, 144),
  ],
  [
    ['bk_req', '@req', ['s0.input']], ['bk_query', 's0.query', ['array.query', 'ifs.q0', 'miss.chk']],
    ['bk_ways', 'array.ways', ['probe.record']], ['bk_pq', 'array.pq', ['adm.npend']],
    ['bk_hit', 'probe.hit', ['reply.hit']], ['bk_hv', 'probe.hv', ['reply.hv']], ['bk_store', 'probe.store', ['update.store']], ['bk_sv', 'probe.sv', ['update.sv']],
    ['bk_miss', 'probe.miss', ['miss.alloc']], ['bk_mv', 'probe.mv', ['miss.mv']], ['bk_maddr', 'probe.maddr', ['wbuf.chk']],
    ['bk_victim', 'probe.victim', ['wbuf.victim']], ['bk_vvalid', 'probe.vvalid', ['wbuf.push']],
    ['bk_lruupd', 'probe.lruupd', ['array.lruw']], ['bk_rsv', 'probe.rsv', ['array.pset']], ['bk_fin', 'probe.fin', ['ifs.fin']],
    ['bk_refwr', 'install.write', ['update.refill', 'ifs.rw']], ['bk_commit', 'update.commit', ['array.write']], ['bk_wg', 'update.wg', ['install.wg']],
    ['bk_rfire', 'install.fire', ['update.fire', 'reply.fire']], ['bk_wreq', 'install.wreq', ['update.wreq']], ['bk_rreq', 'install.rreq', ['reply.rreq']],
    ['bk_rg', 'reply.rg', ['install.rg']], ['bk_blk', 'ifs.rblk', ['install.blk']],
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
    ['bk_infl', 'ifs.cnt', ['adm.infl']], ['bk_sset', 'ifs.sset', ['adm.sset']],
    ['bk_go', 'adm.go', ['ifs.ins']], ['bk_stall', 'adm.stall', ['s0.hold', '@full']],
  ],
  [['bk_lookup', 'Lookup pipeline', ['s0', 'adm', 'ifs', 'array', 'probe'], 'S0 to S3 hit path with admission'], ['bk_missg', 'Miss and writeback', ['miss', 'wbuf'], 'Non-blocking resources'], ['bk_fillg', 'Refill', ['install', 'update', 'reply', 'rsq'], 'Refill and array write / reply arbitration']])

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
  fifo(`rs${r}`, `Rsp FIFO ${r}`, '4 x 144 upstream response queue; full stops the response arbiter', 144, 144),
  I(`rsv${r}`, 'compute', `Rsp valid ${r} = NOT empty`, 'rsp_v is active-high valid', [ci('a'), cO('y')]),
)
top.push(
  I('issue', 'switch', 'Bank dispatch', '2 x 4 RR; a requester is popped (granted) only if its queue is not empty and its bank is not full; a requester that loses stays queued', [di('in0', 200), di('in1', 200), ci('e0'), ci('e1'), ci('sel0', 2), ci('sel1', 2), ...B.map((b) => ci(`busy${b}`)), ...B.map((b) => dO(`req${b}`, 200)), cO('pop0'), cO('pop1')]),
  I('reply', 'switch', 'Response arb', '4 x 2 RR by requester ID; grants g_b only if the destination Rsp FIFO is not full; losers keep their bank Response Q entry', [...B.map((b) => di(`rsp${b}`, 144)), ...B.map((b) => ci(`e${b}`)), ci('f0'), ci('f1'), dO('out0', 144), dO('out1', 144), cO('push0'), cO('push1'), ...B.map((b) => cO(`g${b}`))]),
  I('mrd', 'switch', 'Mem read arb', '4 to 1 RR; grant returns to the bank (pops its Read Q)', [...B.map((b) => di(`i${b}`, 48)), ...B.map((b) => ci(`e${b}`)), dO('o', 48), cO('ov'), ...B.map((b) => cO(`g${b}`))]),
  I('mwr', 'switch', 'Mem write arb', '4 to 1 RR; grant returns to the bank', [...B.map((b) => di(`i${b}`, 560)), ...B.map((b) => ci(`v${b}`)), dO('o', 560), cO('ov'), ...B.map((b) => cO(`g${b}`))]),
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
topNets.push(['t_memrd', 'mrd.o', ['@mem_rd']], ['t_memrdv', 'mrd.ov', ['@mem_rd_v']], ['t_memwr', 'mwr.o', ['@mem_wr']], ['t_memwrv', 'mwr.ov', ['@mem_wr_v']],
  ['t_memfill', '@mem_fill', ['fdemux.in']], ['t_memfillv', '@mem_fill_v', ['fdemux.v']], ['t_memfillrdy', 'fdemux.rdy', ['@mem_fill_rdy']], ['t_memack', '@mem_ack', ['akdemux.in']])
const topMod = mod('L2C2', 'L2 cache   /   4 banks, 2 requesters, 128 KiB, 2-way, non-blocking', tports, top, topNets, [
  ['g_front', 'Admission', ['rq0', 'rq1', 'rdy0', 'rdy1', 'bs0', 'bs1', 'issue'], 'Upstream request queues, bank select, dispatch'],
  ['g_egress', 'Response egress', ['reply', 'rs0', 'rs1', 'rsv0', 'rsv1'], 'Response arbitration and upstream response queues'],
  ['g_lower', 'Memory side', ['mrd', 'mwr', 'fdemux', 'akdemux'], 'Memory read and write arbiters, fill and ack demux'],
])

const circuit = {
  schema_version: '0.1', revision: 'l2cv2-r2',
  source: 'Revision r2 of examples/l2c-v2 after the independent review docs/circuit-review-dma2-l2c.md; see examples/l2c-v2-r2/understanding.md and r2-changes.md',
  assumptions: [
    'PA 40 bits, 64 B lines, 2 ways, 256 sets per bank, 4 banks = 128 KiB. Bank = PA[7:6], set index = PA[15:8], offset PA[5:0], tag PA[39:16] (24 b).',
    'Tag, data, valid/dirty and LRU arrays are separate SRAMs; pending bits (256 x 2) are a flop array read at S0. Replacement is LRU among non-pending ways.',
    'Widths: request 200 b (PA 40, ID 8, type, size, byte mask 16, data 128, valid at bit 199), response 144 b, memory read 48 b = {PA[39:6], bank, slot}, memory write 560 b = {ID 8 = {bank, WB entry index}, PA 40, line 512}, fill 520 b = {ID 8 = {bank, MSHR slot}, line 512}, ack 8 b = ID of the write.',
    'Admission (L-1): a request enters S1 only if each of MSHR entries, WB entries and response-queue space exceeds the number of requests already in S1..S3, so no later stage can find a resource full. Consequence (L-12, design decision): hits are also stalled when the bank is saturated; hit-under-miss continues while credits remain.',
    'Same-set serialisation (L-2, L-8): at most one request per set is in S1..S3; a refill write waits while a request of its set is in S0..S3; the S0 request reads the pending bits, so a miss never finds both ways reserved.',
    'Victim reservation (L-2): a miss sets the pending bit of its victim way at S3 (way stays valid but cannot match or be chosen); the refill write clears it. The victim line is moved to the WB buffer at the same time.',
    'MSHR: 8 entries, each with 1 primary + 1 merged secondary waiter; the S0 check refuses a third request to an in-flight line (wfull). Refill installs the line, applies both waiters stores and answers the waiters one per beat; the entry is freed after the last waiter.',
    'WB buffer: 4 entries, freed by the ack carrying the entry index (acks may come in any order). A miss whose line matches a pending entry gets a wait tag in its Read Q entry (cleared by that entry free); other reads are not blocked. Policy (c): hold, no forwarding.',
    'Arbiters: store hit beats refill at the array write port and hit beats refilled response at the reply port; the refill engine is the only loser and it waits (fill queue not popped). Refill starvation is not analysed.',
    'Polarity: req_rdy, rsp_v, rsp_rdy, mem_fill_rdy active-high; full=1 means no space; e/empty=1 means no data; stall/busy=1 stops. Memory side READY is not modelled: the memory accepts every granted mem_rd/mem_wr and the fill rate is bounded by fq depth = MSHR entries.',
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
  'MSHR full stall': [['t_req0', 'Client 0 request'], ['t_b3req', 'Bank 3'], ['bk_mfull', 'No free MSHR credit'], ['bk_stall', 'Stall at S0, bank full'], ['t_b3full', 'Dispatch blocks bank 3'], ['t_pop0', 'Queue 0 not popped'], ['t_full0', 'Queue full'], ['t_rdy0', 'Upstream ready drops']],
}
writeFileSync(`${OUT}/operations.json`, JSON.stringify(ops, null, 2) + '\n')
const all = new Map(); for (const m of circuit.modules) for (const n of m.nets) all.set(n.id, n)
const end = (e) => (e.instance_id ? `${e.instance_id}.${e.port_id}` : `${e.port_id} (boundary)`)
const Q = (q, id) => { const n = all.get(id); if (!n) throw new Error('readback net ' + id); return { q, net: id, from: end(n.source), to: n.sinks.map(end).join(', '), width: n.payload_width_bits } }
writeFileSync(`${OUT}/readback.json`, JSON.stringify({ circuit: 'l2c-v2-r2', note: "Answers are derived from circuit.json. A reviewer must answer each question from the picture alone. 'from'/'to' are instance.port (or the boundary port).", questions: [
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
] }, null, 2) + '\n')
console.log('instances', circuit.modules.reduce((a, m) => a + m.instances.length, 0), 'nets', circuit.modules.reduce((a, m) => a + m.nets.length, 0))
for (const [k, v] of Object.entries(ops)) for (const [id] of v) if (!all.has(id)) throw new Error(`op ${k}: no net ${id}`)
