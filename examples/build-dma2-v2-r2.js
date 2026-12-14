// DMA2 v2 revision r2. Fixes circuit findings D-1..D-9 of docs/circuit-review-dma2-l2c.md (see examples/dma2-v2-r2/r2-changes.md).
// r1 (examples/build-dma2-v2.js, examples/dma2-v2) is unchanged. Claude-authored fixture; no timing claimed.
// Conventions: strobes active-high; full=1 means no space; empty=1 means no data; gnt=1 means granted; v=1 means valid.
import { writeFileSync, mkdirSync } from 'node:fs'
const OUT = 'examples/dma2-v2-r2'
const D = 'data', C = 'control', A = 'address'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const di = (id, w) => P(id, 'in', D, w), dO = (id, w) => P(id, 'out', D, w)
const ci = (id, w = 1) => P(id, 'in', C, w), cO = (id, w = 1) => P(id, 'out', C, w)
const ai = (id, w) => P(id, 'in', A, w), aO = (id, w) => P(id, 'out', A, w)
const I = (id, type, label, detail, ports, extra = {}) => ({ id, type, label, ...(detail ? { detail } : {}), ports, ...extra })
const fifo = (id, label, detail, win, wout) => I(id, 'fifo', label, detail, [di('in', win), ci('push'), ci('pop'), dO('out', wout), cO('full'), cO('empty')], { timing: 'variable' })
const reg = (id, label, detail, ports) => I(id, 'register', label, detail, ports, { clock_domain: 'core' })
const W = { ar: 66, aw: 66, w: 145, b: 7, r: 136, desc: 256 }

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
    return { id: nid, kind: p.kind, payload_width_bits: p.width_bits, physical_width_bits: p.width_bits, source: s, sinks: sinks.map(ref) }
  })
  return { id, name, ports, instances, nets, groups: groups.map(([gid, label, members, reason]) => ({ id: gid, parent_module_id: id, label, member_ids: members, reason })) }
}
const modOf = (m, id, label, detail, extra = {}) => I(id, 'module', label, detail, m.ports.map((p) => ({ ...p })), { module_ref: m.id, ...extra })

// ---------- Fetch ----------
const fetch = mod('Fetch', 'Descriptor fetch engine',
  [ai('head', 48), ci('kick'), di('r', W.r), ci('full'), ci('gnt'), ci('cid'), dO('ar', W.ar), cO('arv'), dO('desc', 304), cO('dv'), cO('busy')],
  [
    I('run', 'control', 'Fetch FSM', 'start on kick; issue AR only when queue not full; wait for descriptor received (got) before reloading ptr from next; stop at end marker', [ci('kick'), ci('endf'), ci('full'), ci('got'), cO('selh'), cO('go'), cO('busy')]),
    I('pmux', 'switch', 'Head / next', 'sel=1 first (head), 0 chained pointer', [ai('head', 48), ai('next', 48), ci('sel'), aO('o', 48)]),
    reg('ptr', 'Descriptor ptr', '48 bits', [ai('d', 48), ci('en'), aO('q', 48)]),
    I('argen', 'compute', 'AR generator', '2 beats x 128 b, ID {cid,1,0}', [ai('ptr', 48), ci('cid'), dO('ar', W.ar)]),
    reg('arff', 'AR FF', 'holds AR until granted; v=1 while pending; set by go, cleared by gnt', [di('d', W.ar), ci('en'), ci('clr'), dO('q', W.ar), cO('v')]),
    reg('asm', 'Desc assembler', '2 R beats -> 256 b; dv pulses when complete', [di('r', W.r), dO('desc', W.desc), cO('dv')]),
    I('nx', 'compute', 'Next pointer', 'field next; all-ones = end', [di('desc', W.desc), aO('next', 48), cO('endf')]),
    I('pack', 'compute', 'Pack', 'desc + own address', [di('desc', W.desc), ai('addr', 48), dO('o', 304)]),
  ],
  [
    ['head', '@head', ['pmux.head']], ['kick', '@kick', ['run.kick']], ['full', '@full', ['run.full']],
    ['gnt', '@gnt', ['arff.clr']], ['cid', '@cid', ['argen.cid']],
    ['selh', 'run.selh', ['pmux.sel']], ['go', 'run.go', ['ptr.en', 'arff.en']],
    ['pnext', 'pmux.o', ['ptr.d']], ['cur', 'ptr.q', ['argen.ptr', 'pack.addr']],
    ['arq', 'argen.ar', ['arff.d']], ['ar', 'arff.q', ['@ar']], ['arv', 'arff.v', ['@arv']],
    ['r', '@r', ['asm.r']], ['dsc', 'asm.desc', ['nx.desc', 'pack.desc']], ['dvn', 'asm.dv', ['run.got', '@dv']],
    ['nxt', 'nx.next', ['pmux.next']], ['endf', 'nx.endf', ['run.endf']], ['desc', 'pack.o', ['@desc']], ['busy', 'run.busy', ['@busy']],
  ], [['g_chain', 'Chain-following loop', ['pmux', 'ptr', 'nx', 'run'], 'next pointer feeds the next fetch (descriptor chain)']])

// ---------- Issue ----------
const issue = mod('Issue', 'Burst splitter and slot allocator',
  [di('cmd', 128), ci('ce'), ci('release', 3), ci('rv'), ci('gnt'), ci('dne'), ci('hold'), ci('cid'),
   dO('ar', W.ar), cO('arv'), dO('rtick', 16), dO('wtick', 96), dO('ord', 4), cO('tkv'), cO('pop')],
  [
    I('ictl', 'control', 'Issue control', 'load descriptor (ld) when idle and queue not empty; issue one burst (go) unless no free slot, ticket queues full or AR FF busy; after the last burst wait for status done (dne)', [ci('ce'), ci('lastb'), ci('stall'), ci('hold'), ci('dne'), ci('abusy'), cO('ld'), cO('go'), cO('en')]),
    reg('ctx', 'Transfer ctx', 'src 48, dst 48, len 32; two writers: cmd (sel=1) and next (sel=0)', [di('cmd', 128), di('next', 128), ci('sel'), ci('en'), dO('cur', 128)]),
    I('split', 'compute', 'Burst splitter', 'min(rest, to 4 KB src, to 4 KB dst, 16 beats); first/last byte strobes from dst offset and tail', [di('cur', 128), dO('burst', 104), dO('nbytes', 16), dO('strb', 32)]),
    I('adv', 'compute', 'Advance', 'src+n, dst+n, len-n; lastb when rest <= burst', [di('cur', 128), di('nbytes', 16), dO('next', 128), cO('lastb')]),
    I('free', 'memory', 'Free slots', '8 x 1; set by alloc (av,slot), cleared by release (rv,release)', [ci('release', 3), ci('rv'), ci('slot', 3), ci('av'), dO('map', 8)]),
    I('pick', 'control', 'Priority', 'lowest free slot; stall=1 if none', [di('map', 8), cO('slot', 3), cO('stall')]),
    I('pack', 'compute', 'Pack', 'AR ID {cid,0,slot} + tickets (strobes in wtick); tkv=go', [di('burst', 104), di('strb', 32), ci('slot', 3), ci('lastb'), ci('cid'), ci('go'), dO('ar', W.ar), dO('rtick', 16), dO('wtick', 96), dO('ord', 4), cO('tkv')]),
    reg('arff', 'AR FF', 'holds AR until granted; v=1 while pending', [di('d', W.ar), ci('en'), ci('clr'), dO('q', W.ar), cO('v')]),
  ],
  [
    ['cmd', '@cmd', ['ctx.cmd']], ['ce', '@ce', ['ictl.ce']], ['release', '@release', ['free.release']], ['rv', '@rv', ['free.rv']],
    ['gnt', '@gnt', ['arff.clr']], ['dne', '@dne', ['ictl.dne']], ['hold', '@hold', ['ictl.hold']], ['cid', '@cid', ['pack.cid']],
    ['cur', 'ctx.cur', ['split.cur', 'adv.cur']], ['burst', 'split.burst', ['pack.burst']], ['nbytes', 'split.nbytes', ['adv.nbytes']], ['strb', 'split.strb', ['pack.strb']],
    ['next', 'adv.next', ['ctx.next']], ['lastb', 'adv.lastb', ['pack.lastb', 'ictl.lastb']],
    ['map', 'free.map', ['pick.map']], ['slot', 'pick.slot', ['pack.slot', 'free.slot']], ['stall', 'pick.stall', ['ictl.stall']],
    ['ld', 'ictl.ld', ['ctx.sel', '@pop']], ['go', 'ictl.go', ['pack.go', 'free.av', 'arff.en']], ['en', 'ictl.en', ['ctx.en']],
    ['arq', 'pack.ar', ['arff.d']], ['ar', 'arff.q', ['@ar']], ['arv', 'arff.v', ['@arv', 'ictl.abusy']],
    ['rtick', 'pack.rtick', ['@rtick']], ['wtick', 'pack.wtick', ['@wtick']], ['ord', 'pack.ord', ['@ord']], ['tkv', 'pack.tkv', ['@tkv']],
  ], [['g_split', 'Address loop', ['ctx', 'split', 'adv'], 'one transfer becomes legal bursts, rest returns to ctx'], ['g_slot', 'Slot allocation', ['free', 'pick'], 'ID/slot lifecycle, max 8 reads in flight per channel']])

// ---------- Rob ----------
const rob = mod('Rob', 'Reorder buffer',
  [di('r', W.r), di('rtick', 16), ci('tkv'), ci('stall'), dO('beat', 129), cO('bv'), dO('rdone', 5), cO('tfull')],
  [
    I('rdec', 'compute', 'R decode', 'ID -> slot, strip; we = R beat valid; rlast = RLAST beat', [di('r', W.r), dO('entry', 131), cO('slot', 3), cO('we'), cO('rlast')]),
    I('rob', 'memory', 'Reorder buffer', '8 slots x 16 beats x 128 b', [di('wr', 131), ci('wslot', 3), ci('we'), ci('rslot', 3), ci('re'), dO('beat', 131)]),
    I('valid', 'memory', 'Burst complete', '8 x 1; set by RLAST (slot,last); cleared when drained (clr,clv)', [ci('slot', 3), ci('last'), ci('clr', 3), ci('clv'), dO('ready', 8)]),
    fifo('order', 'Issue order Q', '8 x 16', 16, 16),
    I('drain', 'control', 'In-order drain', 'head slot complete and skid not full; re per beat; pop at last beat of burst; done = {valid,err,slot}', [di('head', 16), di('ready', 8), ci('oe'), ci('sfull'), cO('rslot', 3), cO('re'), cO('pop'), dO('done', 5)]),
    I('pack', 'compute', 'Pack', 'data + burst-last', [di('beat', 131), dO('o', 129)]),
    fifo('skid', 'Skid buffer', '2 x 129', 129, 129),
    I('xfer', 'control', 'Skid to buffer', 'move skid output to data buffer when it is not full', [ci('se'), ci('dfull'), cO('pop'), cO('bv')]),
  ],
  [
    ['r', '@r', ['rdec.r']], ['rtick', '@rtick', ['order.in']], ['tkv', '@tkv', ['order.push']], ['stall', '@stall', ['xfer.dfull']],
    ['entry', 'rdec.entry', ['rob.wr']], ['slot', 'rdec.slot', ['rob.wslot', 'valid.slot']], ['we', 'rdec.we', ['rob.we']], ['rlast', 'rdec.rlast', ['valid.last']],
    ['ready', 'valid.ready', ['drain.ready']], ['head', 'order.out', ['drain.head']], ['oe', 'order.empty', ['drain.oe']],
    ['pop', 'drain.pop', ['order.pop', 'valid.clv']], ['rslot', 'drain.rslot', ['rob.rslot', 'valid.clr']], ['re', 'drain.re', ['rob.re', 'skid.push']],
    ['rbeat', 'rob.beat', ['pack.beat']], ['pk', 'pack.o', ['skid.in']], ['sfull', 'skid.full', ['drain.sfull']], ['se', 'skid.empty', ['xfer.se']],
    ['spop', 'xfer.pop', ['skid.pop']], ['beat', 'skid.out', ['@beat']], ['bv', 'xfer.bv', ['@bv']], ['rdone', 'drain.done', ['@rdone']], ['tfull', 'order.full', ['@tfull']],
  ], [['g_order', 'In-order release', ['valid', 'order', 'drain'], 'R beats arrive out of order across IDs; drain follows issue order']])

// ---------- WrGen ----------
const wr = mod('WrGen', 'Write burst generator',
  [di('wtick', 96), ci('tkv'), di('beat', 129), ci('bv'), ci('agn'), ci('wadv'), ci('cid'), cO('dfull'), dO('aw', W.aw), cO('awv'), dO('w', W.w), cO('wv'), cO('tfull')],
  [
    fifo('tq', 'AW ticket Q', '8 x 96; popped on AW grant (agn)', 96, 96),
    fifo('wq', 'W ticket Q', '8 x 96 (count, first/last strobe); popped when burst W done', 96, 96),
    I('awg', 'compute', 'AW generator', 'addr, len-1, ID {cid,0,slot}; v = ticket queue not empty', [di('t', 96), ci('e'), ci('cid'), dO('aw', W.aw), cO('v')]),
    fifo('dbuf', 'Data buffer', '16 x 129', 129, 129),
    I('wgen', 'compute', 'W generator', 'beat counter, WLAST, strobe: first/last-beat strobes from ticket, others all ones; adv = beat accepted', [di('cnt', 96), ci('qe'), di('beat', 129), ci('de'), ci('adv'), dO('w', W.w), cO('wv'), cO('pop'), cO('bdone')]),
    I('fo', 'control', 'Ticket full OR', 'tq full or wq full', [ci('a'), ci('b'), cO('y')]),
  ],
  [
    ['wtick', '@wtick', ['tq.in', 'wq.in']], ['tkv', '@tkv', ['tq.push', 'wq.push']], ['beat', '@beat', ['dbuf.in']], ['bv', '@bv', ['dbuf.push']],
    ['agn', '@agn', ['tq.pop']], ['wadv', '@wadv', ['wgen.adv']], ['cid', '@cid', ['awg.cid']],
    ['tick', 'tq.out', ['awg.t']], ['tqe', 'tq.empty', ['awg.e']], ['cnt', 'wq.out', ['wgen.cnt']], ['wqe', 'wq.empty', ['wgen.qe']],
    ['dout', 'dbuf.out', ['wgen.beat']], ['de', 'dbuf.empty', ['wgen.de']], ['dpop', 'wgen.pop', ['dbuf.pop']], ['bdone', 'wgen.bdone', ['wq.pop']],
    ['aw', 'awg.aw', ['@aw']], ['awv', 'awg.v', ['@awv']], ['w', 'wgen.w', ['@w']], ['wv', 'wgen.wv', ['@wv']], ['dfull', 'dbuf.full', ['@dfull']],
    ['tf1', 'tq.full', ['fo.a']], ['tf2', 'wq.full', ['fo.b']], ['tfull', 'fo.y', ['@tfull']],
  ])

// ---------- Retire ----------
const ret = mod('Retire', 'Retire scoreboard and write-back',
  [di('rdone', 5), di('b', W.b), di('ord', 4), ci('tkv'), di('dmeta', 96), ci('mv'), ci('sgnt'), ci('swadv'), ci('cid'),
   cO('release', 3), cO('rv'), dO('wbaw', W.aw), cO('wbawv'), dO('wbw', W.w), cO('wbwv'), cO('wbsel'), cO('done', 4), cO('dne'), cO('tfull'), cO('busy')],
  [
    I('bdec', 'compute', 'B decode', 'isDesc=1: status B -> wback {err,v}; else bd = {valid,err,slot}', [di('b', W.b), dO('bd', 5), cO('wback', 2)]),
    I('seen', 'memory', 'Seen flags', '8 x 2: drained, B received; set by rd/bd, cleared by commit (clr,clv)', [di('rd', 5), di('bd', 5), ci('clr', 3), ci('clv'), dO('flags', 16)]),
    fifo('order', 'Issue order Q', '8 x 4 {last,slot}', 4, 4),
    I('both', 'control', 'Both seen', 'head slot drained and B received, queue not empty: commit in issue order; lastc = last burst of descriptor', [di('flags', 16), di('head', 4), ci('oe'), cO('rel', 3), cO('rv'), cO('lastc'), cO('pop')]),
    reg('acc', 'Status accum', 'RRESP/BRESP error, burst count of the current descriptor (Issue stops at descriptor end, so no mixing)', [di('rd', 5), di('bd', 5), ci('clr'), dO('stat', 16)]),
    fifo('mq', 'Desc meta Q', '4 x 96 {addr 48, flags 32, chain-end 1, rsv}', 96, 96),
    I('wbfsm', 'control', 'Write-back FSM', 'lastc: request status AW (awreq) until sgnt, then W (wreq) until swadv, wait B (wback), pop meta, pulse done; wbsel=1 while active; done = {status-write err, chain end, error, pulse}', [ci('lastc'), ci('wback', 2), di('stat', 16), di('meta', 96), ci('me'), ci('sgnt'), ci('swadv'), dO('wb', 64), cO('awreq'), cO('wreq'), cO('wbsel'), cO('mpop'), cO('done', 4), cO('dne'), cO('aclr'), cO('busy')]),
    I('wbgen', 'compute', 'Status AW/W', 'AW ID {cid,1,0}; Cmplt, error, bytes -> descriptor status', [di('wb', 64), ci('cid'), dO('aw', W.aw), dO('w', W.w)]),
    I('fo', 'control', 'Ticket full OR', 'order full or meta full', [ci('a'), ci('b'), cO('y')]),
  ],
  [
    ['rdone', '@rdone', ['seen.rd', 'acc.rd']], ['b', '@b', ['bdec.b']], ['ordin', '@ord', ['order.in']], ['tkv', '@tkv', ['order.push']],
    ['dmeta', '@dmeta', ['mq.in']], ['mv', '@mv', ['mq.push']], ['sgnt', '@sgnt', ['wbfsm.sgnt']], ['swadv', '@swadv', ['wbfsm.swadv']], ['cid', '@cid', ['wbgen.cid']],
    ['bd', 'bdec.bd', ['seen.bd', 'acc.bd']], ['wback', 'bdec.wback', ['wbfsm.wback']], ['flags', 'seen.flags', ['both.flags']],
    ['ohead', 'order.out', ['both.head']], ['oe', 'order.empty', ['both.oe']],
    ['rel', 'both.rel', ['@release', 'seen.clr']], ['rv', 'both.rv', ['@rv', 'seen.clv']], ['lastc', 'both.lastc', ['wbfsm.lastc']], ['opop', 'both.pop', ['order.pop']],
    ['stat', 'acc.stat', ['wbfsm.stat']], ['aclr', 'wbfsm.aclr', ['acc.clr']], ['mhead', 'mq.out', ['wbfsm.meta']], ['me', 'mq.empty', ['wbfsm.me']], ['mpop', 'wbfsm.mpop', ['mq.pop']],
    ['wb', 'wbfsm.wb', ['wbgen.wb']], ['wbsel', 'wbfsm.wbsel', ['@wbsel']], ['awreq', 'wbfsm.awreq', ['@wbawv']], ['wreq', 'wbfsm.wreq', ['@wbwv']],
    ['wbaw', 'wbgen.aw', ['@wbaw']], ['wbw', 'wbgen.w', ['@wbw']], ['done', 'wbfsm.done', ['@done']], ['dne', 'wbfsm.dne', ['@dne']], ['busy', 'wbfsm.busy', ['@busy']],
    ['tf1', 'order.full', ['fo.a']], ['tf2', 'mq.full', ['fo.b']], ['tfull', 'fo.y', ['@tfull']],
  ], [['g_sb', 'Retire scoreboard', ['seen', 'order', 'both'], 'slot is released only after the read drained and the write B arrived; commits in issue order']])

// ---------- Chan ----------
const chan = mod('Chan', 'DMA channel',
  [ai('head', 48), ci('kick'), di('r', W.r), di('b', W.b), ci('argnt'), ci('awgnt'), ci('wacc'),
   dO('ar', W.ar), cO('arv'), dO('aw', W.aw), cO('awv'), dO('w', W.w), cO('wv'), cO('done', 4), cO('busy')],
  [
    I('cid', 'control', 'Channel ID', 'constant = instance parameter chan_id (0 or 1)', [cO('q')]),
    modOf(fetch, 'fetch', 'Descriptor fetch', 'chain, prefetch to queue'),
    fifo('dq', 'Descriptor Q', '4 x 304 (prefetch depth)', 304, 304),
    I('fork', 'compute', 'Descriptor fork', 'cmd to Issue, meta to Retire', [di('desc', 304), dO('cmd', 128), dO('meta', 96)]),
    modOf(issue, 'issue', 'Issue', '8 slots; stops at descriptor end until status done'),
    modOf(rob, 'rob', 'Reorder buffer', 'in-order drain'),
    modOf(wr, 'wr', 'Write generator', 'AW + W'),
    modOf(ret, 'ret', 'Retire', 'scoreboard + write-back'),
    I('armux', 'switch', 'AR mux', 'sel=1: descriptor fetch AR (i0), sel=0: data read AR (i1); sel from arpri', [di('i0', W.ar), di('i1', W.ar), ci('sel'), dO('o', W.ar)]),
    I('arpri', 'control', 'AR priority', 'descriptor fetch over data read: sel = dv; v = dv or rv', [ci('dv'), ci('rv'), cO('sel'), cO('v')]),
    I('ardec', 'control', 'AR grant decode', 'top grant goes to the selected source (fetch or issue arff clear)', [ci('gnt'), ci('sel'), cO('advd'), cO('advr')]),
    I('rsplit', 'switch', 'R split', 'ID isDesc bit', [di('r', W.r), dO('od', W.r), dO('or', W.r)]),
    I('awmux', 'switch', 'AW mux', 'sel=1 status write-back (i1), 0 data (i0); sel from awpri', [di('i0', W.aw), di('i1', W.aw), ci('sel'), dO('o', W.aw)]),
    I('awpri', 'control', 'AW priority', 'status over data: sel = vs; v = vd or vs', [ci('vd'), ci('vs'), cO('sel'), cO('v')]),
    I('awdec', 'control', 'AW grant decode', 'top grant advances the selected source (ticket Q pop or status FSM)', [ci('gnt'), ci('sel'), cO('advd'), cO('advs')]),
    I('wmux', 'switch', 'W mux', 'sel=wbsel: status (i1) else data (i0); selects valid too', [di('i0', W.w), di('i1', W.w), ci('v0'), ci('v1'), ci('sel'), dO('o', W.w), cO('vo')]),
    I('wdec', 'control', 'W accept decode', 'accepted W beat advances the selected source', [ci('acc'), ci('vo'), ci('sel'), cO('advd'), cO('advs')]),
    I('bz', 'control', 'Channel busy', 'fetch busy or descriptor queue not empty or retire busy', [ci('fb'), ci('de'), ci('rb'), cO('busy')]),
    I('hor', 'control', 'Ticket full OR', 'any ticket queue full stops Issue', [ci('rf'), ci('wf'), ci('tf'), cO('hold')]),
  ],
  [
    ['head', '@head', ['fetch.head']], ['kick', '@kick', ['fetch.kick']], ['r', '@r', ['rsplit.r']], ['b', '@b', ['ret.b']],
    ['argnt', '@argnt', ['ardec.gnt']], ['awgnt', '@awgnt', ['awdec.gnt']], ['wacc', '@wacc', ['wdec.acc']],
    ['cidn', 'cid.q', ['fetch.cid', 'issue.cid', 'wr.cid', 'ret.cid']],
    ['rd', 'rsplit.od', ['fetch.r']], ['rr', 'rsplit.or', ['rob.r']],
    ['dar', 'fetch.ar', ['armux.i0']], ['rar', 'issue.ar', ['armux.i1']], ['ar', 'armux.o', ['@ar']],
    ['dvf', 'fetch.arv', ['arpri.dv']], ['rvf', 'issue.arv', ['arpri.rv']], ['arsel', 'arpri.sel', ['armux.sel', 'ardec.sel']], ['arvo', 'arpri.v', ['@arv']],
    ['dgnt', 'ardec.advd', ['fetch.gnt']], ['rgnt', 'ardec.advr', ['issue.gnt']],
    ['dv', 'fetch.dv', ['dq.push']], ['desc', 'fetch.desc', ['dq.in']], ['dfull', 'dq.full', ['fetch.full']], ['dout', 'dq.out', ['fork.desc']],
    ['dqe', 'dq.empty', ['issue.ce', 'bz.de']], ['ldp', 'issue.pop', ['dq.pop', 'ret.mv']],
    ['cmd', 'fork.cmd', ['issue.cmd']], ['meta', 'fork.meta', ['ret.dmeta']],
    ['rtick', 'issue.rtick', ['rob.rtick']], ['wtick', 'issue.wtick', ['wr.wtick']], ['ord', 'issue.ord', ['ret.ord']], ['tkv', 'issue.tkv', ['rob.tkv', 'wr.tkv', 'ret.tkv']],
    ['release', 'ret.release', ['issue.release']], ['rvr', 'ret.rv', ['issue.rv']], ['dne', 'ret.dne', ['issue.dne']],
    ['beat', 'rob.beat', ['wr.beat']], ['bvn', 'rob.bv', ['wr.bv']], ['rdone', 'rob.rdone', ['ret.rdone']], ['stall', 'wr.dfull', ['rob.stall']],
    ['tfr', 'rob.tfull', ['hor.rf']], ['tfw', 'wr.tfull', ['hor.wf']], ['tft', 'ret.tfull', ['hor.tf']], ['hold', 'hor.hold', ['issue.hold']],
    ['daw', 'wr.aw', ['awmux.i0']], ['sa', 'ret.wbaw', ['awmux.i1']], ['awvd', 'wr.awv', ['awpri.vd']], ['awvs', 'ret.wbawv', ['awpri.vs']],
    ['awsel', 'awpri.sel', ['awmux.sel', 'awdec.sel']], ['awvo', 'awpri.v', ['@awv']], ['aw', 'awmux.o', ['@aw']],
    ['agd', 'awdec.advd', ['wr.agn']], ['ags', 'awdec.advs', ['ret.sgnt']],
    ['dw', 'wr.w', ['wmux.i0']], ['sw', 'ret.wbw', ['wmux.i1']], ['wvd', 'wr.wv', ['wmux.v0']], ['wvs', 'ret.wbwv', ['wmux.v1']],
    ['wbsel', 'ret.wbsel', ['wmux.sel', 'wdec.sel']], ['w', 'wmux.o', ['@w']], ['wvo', 'wmux.vo', ['@wv', 'wdec.vo']],
    ['wad', 'wdec.advd', ['wr.wadv']], ['was', 'wdec.advs', ['ret.swadv']],
    ['done', 'ret.done', ['@done']], ['fb', 'fetch.busy', ['bz.fb']], ['rb', 'ret.busy', ['bz.rb']], ['busy', 'bz.busy', ['@busy']],
  ], [
    ['g_front', 'Descriptor path', ['fetch', 'dq', 'fork'], 'scatter/gather: descriptors are fetched from memory by the DMA'],
    ['g_rd', 'Read path', ['issue', 'rob'], 'burst splitter, reads with slot IDs, reorder buffer'],
    ['g_wr', 'Write path', ['wr', 'ret', 'awmux', 'wmux'], 'write bursts, retire, status write-back'],
  ])

// ---------- Csr ----------
const csr = mod('Csr', 'CSR block',
  [di('req', 64), ci('dn0', 4), ci('dn1', 4), ci('busy0'), ci('busy1'), dO('rsp', 32), cO('irq'), aO('hd0', 48), cO('k0'), aO('hd1', 48), cO('k1')],
  [
    I('dec', 'compute', 'Register decode', 'write/read strobes by offset; HEAD write on a busy channel is ignored (ign) and recorded', [di('req', 64), ci('busy0'), ci('busy1'), aO('d0', 48), cO('w0'), aO('d1', 48), cO('w1'), cO('cfg', 4), cO('ack', 4), cO('rsel', 4), cO('ign', 2)]),
    reg('head0', 'HEAD0', 'first descriptor address', [ai('d', 48), ci('en'), aO('q', 48), cO('kick')]),
    reg('head1', 'HEAD1', 'first descriptor address', [ai('d', 48), ci('en'), aO('q', 48), cO('kick')]),
    reg('ie', 'IRQ enable', '2 channels + error', [ci('d', 4), cO('q', 4)]),
    I('sts', 'memory', 'Status', 'done count, error, pending (W1C by ack); doorbell-ignored flags', [ci('dn0', 4), ci('dn1', 4), ci('clr', 4), ci('ign', 2), cO('pend', 4), dO('sv', 32)]),
    I('irqg', 'compute', 'IRQ combine', 'pending AND enable, OR', [ci('pend', 4), ci('ie', 4), cO('irq')]),
    I('rmux', 'switch', 'Read mux', 'status or enable', [di('sv', 32), ci('ie', 4), ci('rsel', 4), dO('o', 32)]),
  ],
  [
    ['req', '@req', ['dec.req']], ['dn0', '@dn0', ['sts.dn0']], ['dn1', '@dn1', ['sts.dn1']], ['busy0', '@busy0', ['dec.busy0']], ['busy1', '@busy1', ['dec.busy1']],
    ['d0', 'dec.d0', ['head0.d']], ['w0', 'dec.w0', ['head0.en']], ['d1', 'dec.d1', ['head1.d']], ['w1', 'dec.w1', ['head1.en']],
    ['cfg', 'dec.cfg', ['ie.d']], ['ack', 'dec.ack', ['sts.clr']], ['rsel', 'dec.rsel', ['rmux.rsel']], ['ign', 'dec.ign', ['sts.ign']],
    ['hd0', 'head0.q', ['@hd0']], ['k0', 'head0.kick', ['@k0']], ['hd1', 'head1.q', ['@hd1']], ['k1', 'head1.kick', ['@k1']],
    ['iev', 'ie.q', ['irqg.ie', 'rmux.ie']], ['pend', 'sts.pend', ['irqg.pend']], ['sv', 'sts.sv', ['rmux.sv']], ['irq', 'irqg.irq', ['@irq']], ['rsp', 'rmux.o', ['@rsp']],
  ])

// ---------- Top ----------
const top = mod('DMA2V2', '2-channel scatter/gather DMA  /  AXI master',
  [di('csr_req', 64), dO('csr_rsp', 32), cO('irq'), dO('m_ar', W.ar), di('m_r', W.r), dO('m_aw', W.aw), dO('m_w', W.w), di('m_b', W.b)],
  [
    modOf(csr, 'csr', 'CSR', 'doorbell, status, IRQ'),
    modOf(chan, 'ch0', 'Channel 0', 'fetch, split, ROB, retire', { parameters: { chan_id: 0 } }),
    modOf(chan, 'ch1', 'Channel 1', 'fetch, split, ROB, retire', { parameters: { chan_id: 1 } }),
    I('ar_arb', 'switch', 'AR arbiter', 'round-robin; g0/g1 return the grant, loser keeps its AR FF', [di('i0', W.ar), di('i1', W.ar), ci('v0'), ci('v1'), dO('o', W.ar), cO('g0'), cO('g1')]),
    I('r_dmx', 'switch', 'R demux', 'by ID[4] = channel', [di('r', W.r), dO('o0', W.r), dO('o1', W.r)]),
    I('aw_arb', 'switch', 'AW arbiter', 'round-robin; hold=1 (W order Q full) grants nothing; push/gch record the winner', [di('i0', W.aw), di('i1', W.aw), ci('v0'), ci('v1'), ci('hold'), dO('o', W.aw), cO('g0'), cO('g1'), cO('push'), dO('gch', 1)]),
    fifo('w_ord', 'W order Q', 'channel of each granted AW, 16 x 1 (max outstanding AW: 8 per channel)', 1, 1),
    I('w_mux', 'switch', 'W mux', 'channel at W order Q head; emp=1 passes nothing (W follows AW); a0/a1 = beat accepted', [di('i0', W.w), di('i1', W.w), ci('v0'), ci('v1'), di('sel', 1), ci('emp'), dO('o', W.w), cO('a0'), cO('a1'), cO('wlast')]),
    I('b_dmx', 'switch', 'B demux', 'by ID[4] = channel', [di('b', W.b), dO('o0', W.b), dO('o1', W.b)]),
  ],
  [
    ['csr_req', '@csr_req', ['csr.req']], ['csr_rsp', 'csr.rsp', ['@csr_rsp']], ['irq', 'csr.irq', ['@irq']],
    ['hd0', 'csr.hd0', ['ch0.head']], ['k0', 'csr.k0', ['ch0.kick']], ['hd1', 'csr.hd1', ['ch1.head']], ['k1', 'csr.k1', ['ch1.kick']],
    ['dn0', 'ch0.done', ['csr.dn0']], ['dn1', 'ch1.done', ['csr.dn1']], ['bz0', 'ch0.busy', ['csr.busy0']], ['bz1', 'ch1.busy', ['csr.busy1']],
    ['ar0', 'ch0.ar', ['ar_arb.i0']], ['ar1', 'ch1.ar', ['ar_arb.i1']], ['arv0', 'ch0.arv', ['ar_arb.v0']], ['arv1', 'ch1.arv', ['ar_arb.v1']],
    ['arg0', 'ar_arb.g0', ['ch0.argnt']], ['arg1', 'ar_arb.g1', ['ch1.argnt']], ['m_ar', 'ar_arb.o', ['@m_ar']],
    ['m_r', '@m_r', ['r_dmx.r']], ['r0', 'r_dmx.o0', ['ch0.r']], ['r1', 'r_dmx.o1', ['ch1.r']],
    ['aw0', 'ch0.aw', ['aw_arb.i0']], ['aw1', 'ch1.aw', ['aw_arb.i1']], ['awv0', 'ch0.awv', ['aw_arb.v0']], ['awv1', 'ch1.awv', ['aw_arb.v1']],
    ['awg0', 'aw_arb.g0', ['ch0.awgnt']], ['awg1', 'aw_arb.g1', ['ch1.awgnt']], ['m_aw', 'aw_arb.o', ['@m_aw']],
    ['awpush', 'aw_arb.push', ['w_ord.push']], ['gch', 'aw_arb.gch', ['w_ord.in']], ['awhold', 'w_ord.full', ['aw_arb.hold']],
    ['wsel', 'w_ord.out', ['w_mux.sel']], ['wemp', 'w_ord.empty', ['w_mux.emp']], ['wlast', 'w_mux.wlast', ['w_ord.pop']],
    ['w0', 'ch0.w', ['w_mux.i0']], ['w1', 'ch1.w', ['w_mux.i1']], ['wv0', 'ch0.wv', ['w_mux.v0']], ['wv1', 'ch1.wv', ['w_mux.v1']],
    ['wa0', 'w_mux.a0', ['ch0.wacc']], ['wa1', 'w_mux.a1', ['ch1.wacc']], ['m_w', 'w_mux.o', ['@m_w']],
    ['m_b', '@m_b', ['b_dmx.b']], ['b0', 'b_dmx.o0', ['ch0.b']], ['b1', 'b_dmx.o1', ['ch1.b']],
  ], [['g_axi', 'AXI master port (shared)', ['ar_arb', 'r_dmx', 'aw_arb', 'w_ord', 'w_mux', 'b_dmx'], 'five AXI channels shared by both DMA channels; W follows AW grant order']])

const mods = [top, chan, csr, fetch, issue, rob, wr, ret]
const circuit = {
  schema_version: '0.1', revision: 'dma2v2-r2',
  source: 'Revision r2 of examples/dma2-v2 after the independent review docs/circuit-review-dma2-l2c.md; see examples/dma2-v2-r2/understanding.md and r2-changes.md',
  assumptions: [
    'Address 48 b, data 128 b. AXI ID 5 b = {channel, isDesc, slot[2:0]}; the channel bit comes from instance parameter chan_id (Chan instance cid). 8 read slots per channel. AW/AR = 66 b, W = 145 b (128 data, 16 strobe, last), B = 7 b, R = 136 b.',
    'Descriptor: 256 b = flags 32, length 32, next 64, src 64, dst 64 (PULP iDMA desc64 layout); chain ends at next = all ones. Only low 48 address bits are used. Meta (96 b) = {descriptor address 48, flags 32, chain-end 1, reserved 15}.',
    'One burst splitter per channel cuts at the nearer of the source and destination 4 KB boundary and 16 beats. Source and destination are assumed equal in alignment modulo 16 B (no barrel shifter). Unaligned destination start and a tail not multiple of 16 B are handled by first/last byte strobes (split.strb -> wtick -> wgen).',
    'Slot = reorder buffer entry = AXI ID. Slot is released only after the read burst drained and its B arrived, in issue order.',
    'Status write-back ordering (r2): Issue stops after the last burst of a descriptor and resumes only when the status B has returned (dne). Therefore no data AW/W of this channel is outstanding while the status AW/W is sent, and W-follows-AW holds through the top W order Q. Cost: no overlap between consecutive descriptors in one channel (descriptor prefetch still overlaps).',
    'Outstanding AW bound: at most 8 data AWs per channel (one per slot) and the status AW only when no data AW is outstanding, so at most 16 in total; W order Q depth is 16 and its full also holds aw_arb.',
    'Polarity: strobes, v, gnt, push, pop are active-high; full=1 means no space; empty=1 means no data; stall/hold=1 stops; busy=1 means busy. R and B are always accepted (space is reserved when the AR is issued); external AXI READY of m_* is not modelled (the memory accepts what is granted).',
    'done (4 b) = {status-write BRESP error, chain end, RRESP/BRESP error of the descriptor, done pulse}. rdone/bd (5 b) = {valid, err, slot[2:0]}; slot buses carry a separate strobe (rv, clv, av, clr strobe) where used.',
    'Descriptor fetch is serial along the chain (run waits for the assembled descriptor before reloading ptr); prefetch depth is the 4-entry descriptor queue and an AR is issued only when the queue is not full. Errors are accumulated and written in the status; no abort/retry. Zero-length descriptors are not modelled.',
    'CSR: write to HEAD starts the channel unless the channel is busy (then ignored and flagged). Clock, reset and CDC omitted. No timing is claimed.',
  ],
  top_module_id: 'DMA2V2',
  modules: mods.map((m) => ({ id: m.id, name: m.name, ports: m.ports, instances: m.instances, nets: m.nets, groups: m.groups })),
}
mkdirSync(OUT, { recursive: true })
writeFileSync(`${OUT}/circuit.json`, JSON.stringify(circuit, null, 2) + '\n')
const ops = {
  'Doorbell and descriptor fetch (ch0)': [['csr_req', 'Software writes HEAD0'], ['hd0', 'Descriptor address'], ['k0', 'Doorbell starts fetch'], ['arv0', 'AR valid'], ['ar0', 'AR for descriptor (ID isDesc)'], ['arg0', 'AR grant returns to channel'], ['m_ar', 'AR to memory'], ['m_r', 'Descriptor beats return'], ['r0', 'Demux to channel 0']],
  'Copy one burst (ch0)': [['ar0', 'AR, slot-tagged'], ['m_ar', 'AR to memory'], ['m_r', 'R beats, may reorder across IDs'], ['r0', 'To channel 0 ROB'], ['aw0', 'AW for same burst'], ['awg0', 'AW grant returns to channel'], ['awpush', 'Grant recorded'], ['m_aw', 'AW to memory'], ['w0', 'W beats'], ['wsel', 'W follows AW order'], ['wa0', 'W beat accepted'], ['m_w', 'W to memory'], ['m_b', 'B response'], ['b0', 'To channel 0 retire']],
  'Completion and interrupt (ch0)': [['m_b', 'Last B'], ['b0', 'Retire sees both flags'], ['aw0', 'Status write-back AW'], ['awg0', 'Status AW grant'], ['w0', 'Status write-back W'], ['m_b', 'B for status'], ['dn0', 'Done event'], ['irq', 'Interrupt'], ['csr_rsp', 'Software reads status']],
}
writeFileSync(`${OUT}/operations.json`, JSON.stringify(ops, null, 2) + '\n')
const all = new Map()
for (const m of circuit.modules) for (const n of m.nets) all.set(`${m.id}:${n.id}`, n)
const end = (e) => (e.instance_id ? `${e.instance_id}.${e.port_id}` : `${e.port_id} (boundary)`)
const Q = (q, module, id) => { const n = all.get(`${module}:${id}`); if (!n) throw new Error('readback net ' + module + ':' + id); return { q, module, net: id, from: end(n.source), to: n.sinks.map(end).join(', '), width: n.payload_width_bits } }
writeFileSync(`${OUT}/readback.json`, JSON.stringify({ circuit: 'dma2-v2-r2', note: "Answers are derived from circuit.json. A reviewer must answer each question from the picture alone. 'from'/'to' are instance.port (or the boundary port).", questions: [
  Q('Which wire carries the doorbell for channel 0 and where does it end?', 'DMA2V2', 'k0'),
  Q('Which wire returns the AR grant to channel 1?', 'DMA2V2', 'arg1'),
  Q('What drives the W order queue push and what data does it store?', 'DMA2V2', 'awpush'),
  Q('What stops the AW arbiter when the W order queue is full?', 'DMA2V2', 'awhold'),
  Q('Inside a channel, which block selects descriptor fetch over data read on the AR bus?', 'Chan', 'arsel'),
  Q('Which block releases a slot back to the splitter, and what strobes it?', 'Chan', 'rvr'),
  Q('Which wire stops Issue when any ticket queue is full?', 'Chan', 'hold'),
  Q('Which wire tells Issue that the descriptor status write completed?', 'Chan', 'dne'),
  Q('What clears the burst-complete bit of a slot in the reorder buffer?', 'Rob', 'rslot'),
  Q('Where does the done pulse of channel 0 go?', 'DMA2V2', 'dn0'),
] }, null, 2) + '\n')
for (const [k, v] of Object.entries(ops)) for (const [id] of v) if (!all.has(`DMA2V2:${id}`)) throw new Error(`op ${k}: no top net ${id}`)
console.log('modules', circuit.modules.length, 'instances', circuit.modules.reduce((a, m) => a + m.instances.length, 0), 'nets', circuit.modules.reduce((a, m) => a + m.nets.length, 0))
