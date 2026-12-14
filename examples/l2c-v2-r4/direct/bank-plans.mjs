// Floorplans for gen-bank.mjs. Page budget: A4 landscape 277 x 190 mm printable, labels >= 7 pt
// => viewBox <= 1340 x 920 px with 12 px labels (12 px * 277/1340 = 2.5 mm = 7.1 pt).
const pins = (id, side, fixed, names, start, pitch = 18) => Object.fromEntries(names.map((n, i) => n == null ? [] : [`${id}.${n}`, side === 'L' || side === 'R' ? [side, fixed, start + i * pitch] : [side, start + i * pitch, fixed]]).filter(a => a.length))
const at = (id, side, fixed, o) => Object.fromEntries(Object.entries(o).map(([n, v]) => [`${id}.${n}`, side === 'L' || side === 'R' ? [side, fixed, v] : [side, v, fixed]]))
const A = (() => {
  const boxes = {
    s0: ['register', 40, 250, 90, 60, ['Request FF', 'S0'], { ty: 288 }],
    array: ['box', 190, 230, 150, 110, ['Arrays', 'tag, data, V/D', 'LRU, pending'], { fill: '#eaf1fb', ty: 284 }],
    probe: ['box', 430, 230, 310, 120, ['Lookup', 'tag compare, way select', 'S2-S3'], { fill: '#eaf1fb', ty: 284 }],
    reply: ['arb', 830, 230, 130, 120, ['Reply arb', 'hit first'], { ty: 284 }],
    rsq: ['fifo', 1020, 230, 130, 120, ['Response Q', '8 x 144'], { ty: 284 }],
    update: ['arb', 215, 410, 270, 90, ['Array write arb', 'store hit first'], { ty: 452 }],
    miss: ['box', 500, 410, 100, 130, ['MSHR', '8 entries'], { fill: '#eaf1fb', ty: 480 }],
    wbuf: ['box', 660, 410, 110, 130, ['WB buffer', '4 entries'], { fill: '#eaf1fb', ty: 480 }],
    install: ['box', 215, 640, 385, 120, ['Refill', 'fill queue, replay, S4'], { fill: '#eaf1fb', ty: 700 }],
    sscmp: ['cmp', 160, 100, 110, 50, ['Same-set'], { size: 13 }],
    ifs: ['ram', 300, 50, 150, 100, ['In-flight sets', '4 x 9'], { ty: 100 }],
    adm: ['box', 520, 50, 170, 100, ['Admission', 'stall at S0 only', 'admission.svg'], { ty: 98 }],
    rcmp: ['cmp', 30, 590, 140, 60, ['Refill vs S0'], { size: 13 }],
    rbcmp: ['cmp', 30, 670, 140, 70, ['Refill block'], { size: 13 }],
    rage: ['box', 30, 760, 140, 70, ['Refill age', '4-bit counter'], { ty: 796 }],
  }
  const P = {
    ...at('s0', 'L', 40, { input: 280 }), ...at('s0', 'R', 130, { query: 280 }), ...at('s0', 'T', 250, { hold: 85 }),
    ...at('array', 'L', 190, { query: 280 }), ...at('array', 'R', 340, { ways: 262, pset: 280, lruw: 298, lruv: 316 }), ...at('array', 'B', 340, { write: 230, wv: 270 }),
    ...at('probe', 'L', 430, { record: 262, rsv: 280, lruupd: 298, tchv: 316 }), ...at('probe', 'R', 740, { hit: 262, hv: 280 }), ...at('probe', 'T', 230, { fin: 440 }),
    ...at('probe', 'B', 350, { store: 450, sv: 468, miss: 520, mv: 538, sec: 556, maddr: 680, victim: 698, vvalid: 716 }),
    ...at('reply', 'L', 830, { hit: 262, hv: 280 }), ...at('reply', 'R', 960, { return: 262, rvld: 280, rfull: 298 }), ...at('reply', 'B', 350, { refilled: 850, rreq: 868, beat: 886, rg: 904 }),
    ...at('rsq', 'L', 1020, { in: 262, push: 280, full: 298 }), ...at('rsq', 'R', 1150, { out: 262, empty: 280 }), ...at('rsq', 'T', 230, { pop: 1085 }),
    ...at('update', 'T', 410, { commit: 230, cv: 270, store: 450, sv: 468 }), ...at('update', 'B', 500, { refill: 235, wreq: 253, f0: 271, wg: 289 }),
    ...at('miss', 'T', 410, { alloc: 520, mv: 538, sec: 556, chk: 580 }), ...at('miss', 'R', 600, { wbw: 440, wfr: 458, read: 490, rqe: 508, gnt: 526 }), ...at('miss', 'B', 540, { rslot: 520, done: 538, pending: 556, rcnt: 574 }),
    ...at('wbuf', 'T', 410, { chk: 680, victim: 698, push: 716 }), ...at('wbuf', 'L', 660, { hit: 440, fidx: 458 }), ...at('wbuf', 'R', 770, { wb: 440, ov: 458, gnt: 476, ack: 494 }),
    ...at('install', 'T', 640, { write: 235, wreq: 253, f0: 271, wg: 289, slot: 520, done: 538, pending: 556, rcnt: 574 }),
    ...at('install', 'R', 600, { rsp: 660, rreq: 678, beat: 696, rg: 714 }), ...at('install', 'B', 760, { line: 300, fillv: 318, fqfull: 336 }), ...at('install', 'L', 215, { blk: 720 }),
    ...at('sscmp', 'B', 150, { q0: 200 }), ...at('sscmp', 'R', 270, { ents: 130 }),
    ...at('ifs', 'L', 300, { q0: 70, ents: 130 }), ...at('ifs', 'R', 450, { ins: 70 }), ...at('ifs', 'B', 150, { fin: 440 }),
    ...at('adm', 'L', 520, { go: 70, stall: 110 }),
    ...at('rcmp', 'R', 170, { q0: 604, rw: 620, f0: 636 }), ...at('rbcmp', 'R', 170, { rw: 684, ents: 702, rblk: 720 }), ...at('rage', 'R', 170, { wreq: 776, rreq: 794, beat: 812 }),
  }
  return { W: 1340, H: 920, boxes, pins: P, top: {
    req: ['L', 12, 280, 'req', false, 'in'], full: ['L', 12, 110, 'full', true, 'out'],
    rsp: ['R', 1190, 262, 'rsp', false, 'out'], rspe: ['R', 1190, 280, 'rspe', true, 'out'], rsp_gnt: ['T', 1085, 196, 'rsp_gnt', true, 'in'],
    mrq: ['B', 648, 560, 'mrq', false, 'out'], mrqe: ['B', 630, 590, 'mrqe', true, 'out'], rd_gnt: ['B', 612, 620, 'rd_gnt', true, 'in'],
    mwb: ['R', 790, 440, 'mwb', false, 'out'], mwbv: ['R', 790, 458, 'mwbv', true, 'out'], wb_gnt: ['R', 790, 476, 'wb_gnt', true, 'in'], ack: ['R', 790, 494, 'ack', false, 'in'],
    fill: ['B', 300, 800, 'fill', false, 'in'], fillv: ['B', 318, 800, 'fillv', true, 'in'], fqfull: ['B', 336, 800, 'fqfull', true, 'out'],
  },
  wires: {
    bk_read: { 'top.mrq': [[648, 490]] }, bk_rqe: { 'top.mrqe': [[630, 508]] }, bk_rdgnt: { 'miss.gnt': [[612, 620], [612, 526]] },
    bk_refrsp: { 'reply.refilled': [[850, 660]] }, bk_rreqX: {}, bk_rreq: { 'reply.rreq': [[1002, 762]] }, bk_rbeat: { 'reply.beat': [[1032, 780]] },
    bk_rg: { 'install.rg': [[904, 714]] },
  }, groups: [], texts: [] }
})()
export const PLANS = { A }

// ---- Plan B1: hit path turns down (reply and response queue in the second row), install spans below, probe is wide
const B = (() => {
  const b = JSON.parse(JSON.stringify(A)); b.out = 'bank-planB'
  b.boxes.probe = ['box', 430, 230, 480, 120, ['Lookup', 'tag compare, way select', 'S2-S3'], { fill: '#eaf1fb', ty: 284 }]
  b.boxes.reply = ['arb', 830, 410, 130, 110, ['Reply arb', 'hit first'], { ty: 460 }]
  b.boxes.rsq = ['fifo', 1030, 410, 130, 110, ['Response Q', '8 x 144'], { ty: 460 }]
  b.boxes.install = ['box', 215, 640, 680, 120, ['Refill', 'fill queue, replay, S4'], { fill: '#eaf1fb', ty: 700 }]
  for (const k of ['probe.hit', 'probe.hv']) delete b.pins[k]
  Object.assign(b.pins, at('probe', 'B', 350, { hit: 850, hv: 868 }), at('probe', 'T', 230, { fin: 440 }))
  Object.assign(b.pins, at('reply', 'T', 410, { hit: 850, hv: 868 }), at('reply', 'R', 960, { return: 440, rvld: 458, rfull: 476 }), at('reply', 'B', 520, { refilled: 850, rreq: 868, beat: 886, rg: 904 }))
  Object.assign(b.pins, at('rsq', 'L', 1030, { in: 440, push: 458, full: 476 }), at('rsq', 'R', 1160, { out: 440, empty: 458 }), at('rsq', 'T', 410, { pop: 1095 }))
  Object.assign(b.pins, at('install', 'T', 640, { rsp: 850, rreq: 868, beat: 886, rg: 904 }))
  for (const k of ['install.R']) delete b.pins[k]
  delete b.pins['install.rsp']; delete b.pins['install.rreq']; delete b.pins['install.beat']; delete b.pins['install.rg']
  Object.assign(b.pins, at('install', 'T', 640, { rsp: 850, rreq: 868, beat: 886, rg: 904 }))
  b.top = { ...b.top, rsp: ['R', 1200, 440, 'rsp', false, 'out'], rspe: ['R', 1200, 458, 'rspe', true, 'out'], rsp_gnt: ['T', 1095, 380, 'rsp_gnt', true, 'in'] }
  b.wires = { bk_read: { 'top.mrq': [[648, 490]] }, bk_rqe: { 'top.mrqe': [[630, 508]] }, bk_rdgnt: { 'miss.gnt': [[612, 620], [612, 526]] } }
  return b
})()
PLANS.B = B

// ---- Plan B2 (chosen): B1 floorplan with every wire hand-routed; Admission and Refill age on sheet 2.
// T/B pin labels are horizontal, staggered in 2 rows (pitch 30 px) so that the label checker (no rotation) and the eye agree.
const B2 = (() => {
  const SP = 172 // query spine x
  const boxes = {
    s0: ['register', 30, 250, 120, 100, ['Request FF', 'S0'], { ty: 306, size: 14 }],
    array: ['box', 205, 230, 180, 130, ['Arrays', 'tag/data, LRU'], { fill: '#eaf1fb', ty: 295 }],
    probe: ['box', 460, 230, 550, 140, ['Lookup', 'tag compare, way select, S2-S3'], { fill: '#eaf1fb', ty: 280 }],
    update: ['arb', 235, 440, 290, 110, ['Array write arb', 'store hit first'], { ty: 492 }],
    miss: ['box', 545, 440, 145, 230, ['MSHR', '8 entries'], { fill: '#eaf1fb', ty: 530 }],
    wbuf: ['box', 735, 440, 190, 140, ['WB buffer', '4 entries'], { fill: '#eaf1fb', ty: 524 }],
    reply: ['arb', 940, 450, 150, 140, ['Reply arb', 'hit first'], { ty: 538 }],
    rsq: ['fifo', 1130, 450, 130, 140, ['Response Q', '8 x 144'], { ty: 538 }],
    install: ['box', 235, 710, 490, 120, ['Refill', 'fill queue, replay, S4'], { fill: '#eaf1fb', ty: 778 }],
    sscmp: ['cmp', 200, 70, 150, 50, ['Same-set'], { size: 13 }],
    ifs: ['ram', 410, 60, 190, 120, ['In-flight sets', '4 x 9'], { ty: 128 }],
    rcmp: ['cmp', 20, 640, 180, 60, ['Refill vs S0'], { size: 13 }],
    rbcmp: ['cmp', 20, 720, 180, 70, ['Refill block'], { size: 13 }],
  }
  const P = {
    ...at('s0', 'T', 250, { input: 60, hold: 120 }), ...at('s0', 'R', 150, { query: 322 }),
    ...at('array', 'L', 205, { query: 322 }), ...at('array', 'R', 385, { ways: 262, pset: 280, lruw: 298, lruv: 316 }), ...at('array', 'B', 360, { write: 262, wv: 292 }),
    ...at('probe', 'L', 460, { record: 262, rsv: 280, lruupd: 298, tchv: 316 }), ...at('probe', 'T', 230, { fin: 530 }),
    ...at('probe', 'B', 370, { store: 480, sv: 510, miss: 572, mv: 602, sec: 632, maddr: 760, victim: 790, vvalid: 820, hit: 960, hv: 990 }),
    ...at('update', 'T', 440, { commit: 262, cv: 292, store: 480, sv: 510 }), ...at('update', 'B', 550, { refill: 266, f0: 296, wreq: 326, wg: 356 }),
    ...at('miss', 'T', 440, { alloc: 572, mv: 602, sec: 632 }), ...at('miss', 'L', 545, { chk: 570 }),
    ...at('miss', 'R', 690, { wbw: 470, wfr: 488, read: 590, rqe: 608, gnt: 626 }), ...at('miss', 'B', 670, { pending: 574, rslot: 604, done: 634, rcnt: 664 }),
    ...at('wbuf', 'T', 440, { chk: 760, victim: 790, push: 820 }), ...at('wbuf', 'L', 735, { hit: 470, fidx: 488 }), ...at('wbuf', 'B', 580, { wb: 792, ov: 828, gnt: 864, ack: 900 }),
    ...at('reply', 'T', 450, { hit: 960, hv: 990 }), ...at('reply', 'R', 1090, { return: 470, rvld: 488, rfull: 506 }), ...at('reply', 'B', 590, { refilled: 972, rreq: 1002, beat: 1032, rg: 1062 }),
    ...at('rsq', 'L', 1130, { in: 470, push: 488, full: 506 }), ...at('rsq', 'R', 1260, { out: 470, empty: 488 }), ...at('rsq', 'T', 450, { pop: 1195 }),
    ...at('install', 'T', 710, { write: 266, f0: 296, wreq: 326, wg: 356, pending: 574, slot: 604, done: 634, rcnt: 664 }), ...at('install', 'R', 725, { rsp: 744, rreq: 762, beat: 780, rg: 798 }),
    ...at('install', 'B', 830, { line: 330, fillv: 400, fqfull: 470 }), ...at('install', 'L', 235, { blk: 780 }),
    ...at('sscmp', 'L', 200, { q0: 95 }), ...at('sscmp', 'R', 350, { ents: 95 }),
    ...at('ifs', 'T', 60, { q0: 440 }), ...at('ifs', 'L', 410, { ents: 95, ins: 130 }), ...at('ifs', 'B', 180, { fin: 530 }),
    ...at('rcmp', 'T', 640, { q0: SP }), ...at('rcmp', 'R', 200, { f0: 656, rw: 684 }),
    ...at('rbcmp', 'R', 200, { rw: 736, rblk: 780 }), ...at('rbcmp', 'L', 20, { ents: 754 }),
  }
  const top = {
    req: ['T', 60, 205, 'req', false, 'in'],
    rsp: ['R', 1295, 470, 'rsp', false, 'out'], rspe: ['R', 1295, 488, 'rspe', true, 'out'], rsp_gnt: ['T', 1195, 410, 'rsp_gnt', true, 'in'],
    mrq: ['R', 730, 590, 'mrq', false, 'out'], mrqe: ['R', 730, 608, 'mrqe', true, 'out'], rd_gnt: ['R', 730, 626, 'rd_gnt', true, 'in'],
    mwb: ['B', 792, 640, 'mwb', false, 'out'], mwbv: ['B', 828, 664, 'mwbv', true, 'out'], wb_gnt: ['B', 864, 640, 'wb_gnt', true, 'in'], ack: ['B', 900, 664, 'ack', false, 'in'],
    fill: ['B', 330, 870, 'fill', false, 'in'], fillv: ['B', 400, 870, 'fillv', true, 'in'], fqfull: ['B', 470, 870, 'fqfull', true, 'out'],
  }
  const Y = 322
  const wires = {
    bk_query: { 'sscmp.q0': [[SP, Y], [SP, 95]], 'ifs.q0': [[SP, Y], [SP, 40], [440, 40]], 'rcmp.q0': [[SP, Y]], 'miss.chk': [[SP, Y], [SP, 570]] },
    bk_ents: { 'sscmp.ents': [], 'rbcmp.ents': [[380, 95], [380, 24], [6, 24], [6, 754]] },
    bk_ways: { label: [393, 256, 'start'] }, bk_blk: { label: [224, 775, 'start'] },
    bk_refrsp: { 'reply.refilled': [[972, 744]] }, bk_rreqX: {},
    bk_rreq: { 'reply.rreq': [[1002, 762]] }, bk_rbeat: { 'reply.beat': [[1032, 780]] },
    bk_rg: { 'install.rg': [[1062, 798]] },
    bk_refwr: { 'update.refill': [], 'rcmp.rw': [[266, 684], [220, 684]], 'rbcmp.rw': [[266, 684], [220, 684], [220, 736]] },
    bk_rfire: { 'update.f0': [], 'rcmp.f0': [[296, 656]] },
  }
  return { W: 1340, H: 920, boxes, pins: P, top, wires, router: false, out: 'bank', rows: 2,
    omitNets: ['bk_go', 'bk_stall'], omitItems: ['inst:adm', 'inst:rage', 'bk_wreq:rage.wreq', 'bk_rreq:rage.rreq', 'bk_rbeat:rage.beat'],
    dash: ['hv', 'sv', 'mv', 'vvalid', 'cv', 'rvld', 'fillv', 'rqe', 'ov'],
    labL: ['store', 'miss', 'maddr', 'hit', 'refwr', 'commit', 'refrsp', 'ways', 'pending'],
    stubs: [[120, 250, 'D', 'stall'], [410, 130, 'R', 'go']],
    bands: [['Same-set check', 190, 46, 420, 140, ['sscmp', 'ifs']], ['Refill checks', 8, 628, 208, 200, ['rcmp', 'rbcmp']]],
    extra(S) {
      const x0 = 1050, y0 = 70
      S.text(x0, y0, 'Legend', { size: 14, weight: 'bold', anchor: 'start' })
      const row = (i, draw, txt) => { const y = y0 + 22 + i * 22; draw(y); S.text(x0 + 56, y + 4, txt, { size: 12, anchor: 'start' }) }
      row(0, y => S.body.push(`<line x1="${x0}" y1="${y}" x2="${x0 + 46}" y2="${y}" stroke="#444" stroke-width="2.8"/>`), 'payload, width on the wire')
      row(1, y => S.body.push(`<line x1="${x0}" y1="${y}" x2="${x0 + 46}" y2="${y}" stroke="#444" stroke-width="1.3"/>`), '1-bit or short control signal')
      row(2, y => S.body.push(`<line x1="${x0}" y1="${y}" x2="${x0 + 46}" y2="${y}" stroke="#444" stroke-width="1.3" stroke-dasharray="9 5"/>`), 'valid / companion of a payload')
      row(3, y => S.body.push(`<line x1="${x0}" y1="${y}" x2="${x0 + 46}" y2="${y}" stroke="#555" stroke-width="1.3" stroke-dasharray="4 3"/>`), 'stub: other end on sheet 2')
      row(4, y => S.body.push(`<circle cx="${x0 + 23}" cy="${y}" r="3.4" fill="#444"/>`), 'fan-out of one net')
      const cols = [['#1f5fa8', 'lookup, array'], ['#2a8a4a', 'hit and response'], ['#8e44ad', 'miss'], ['#c0392b', 'write-back'], ['#0e8a8a', 'refill, array write'], ['#8a6d3b', 'LRU, pending'], ['#666666', 'hazard checks']]
      cols.forEach(([c, t], i) => { const y = y0 + 22 + (5 + i) * 22; S.body.push(`<rect x="${x0 + 12}" y="${y - 6}" width="22" height="12" fill="${c}"/>`); S.text(x0 + 56, y + 4, t, { size: 12, anchor: 'start' }) })
      const ny = 700, nx = 1110
      ;['Stalls are decided only in Admission', 'at S0; nothing after S0 stalls.', 'Store hit wins the array write port,', 'hit wins the reply port; the refill', 'waits (bounded by Refill age).', 'Not modelled: ECC, byte lanes,', 'coherence, memory-side READY.'].forEach((t, i) => S.text(nx, ny + i * 18, t, { size: 12, anchor: 'start', fill: '#333' }))
    },
    groups: [], texts: [[1330, 906, 'Sheet 1 of 2 (bank.svg): data paths. Sheet 2 (admission.svg): Admission, Refill age and the stall conditions.', { size: 12, anchor: 'end', cls: 'sheetref' }], [670, 26, 'Bank2 internal view (one of 4 identical banks)', { size: 20, weight: 'bold' }]] }
})()
PLANS.B2 = B2

// ---- Plan B3 (round 8): B2 floorplan, hazard checks gathered at the left, third row = Refill | Reply arb | Response Q (all straight),
// shared notation (colour per interface, role by weight/dash), single-row pin labels (no guide lines), off-sheet flags instead of dashed stubs.
// Horizontal pin groups use a 26-28 px pitch so that a width label sits clearly nearer its own wire than the neighbour.
const B3 = (() => {
  const SP = 180 // query spine x
  const Y = 317
  const boxes = {
    s0: ['register', 44, 245, 106, 110, ['Request FF', 'S0'], { ty: 288, size: 14 }],
    array: ['box', 205, 225, 180, 150, ['Arrays', 'tag/data, LRU'], { fill: '#eaf1fb', ty: 282 }],
    probe: ['box', 440, 225, 510, 135, ['Lookup', 'tag compare, way select, S2-S3'], { fill: '#eaf1fb', ty: 290 }],
    update: ['arb', 310, 420, 230, 100, ['Array write arb', 'store hit first'], { ty: 472 }],
    miss: ['box', 560, 420, 185, 210, ['MSHR', '8 entries'], { fill: '#eaf1fb', ty: 505 }],
    wbuf: ['box', 790, 420, 170, 110, ['WB buffer', '4 entries'], { fill: '#eaf1fb', ty: 485 }],
    install: ['box', 235, 700, 565, 140, ['Refill', 'fill queue, replay, S4'], { fill: '#eaf1fb', ty: 775 }],
    reply: ['arb', 905, 700, 165, 140, ['Reply arb', 'hit first'], { ty: 805 }],
    rsq: ['fifo', 1125, 700, 125, 140, ['Response Q', '8 x 144'], { ty: 800 }],
    ifs: ['ram', 30, 400, 130, 85, ['In-flight sets', '4 x 9'], { ty: 440, size: 13 }],
    sscmp: ['box', 30, 505, 130, 55, ['Same-set'], { size: 13, rx: 14, ty: 548 }],
    rcmp: ['box', 30, 572, 130, 108, ['Refill vs S0'], { size: 13, rx: 14, ty: 590 }],
    rbcmp: ['box', 30, 700, 130, 110, ['Refill block'], { size: 13, rx: 14, ty: 745 }],
  }
  const P = {
    ...at('s0', 'T', 245, { input: 70, hold: 130 }), ...at('s0', 'R', 150, { query: Y }),
    ...at('array', 'L', 205, { query: Y }), ...at('array', 'R', 385, { ways: 257, pset: 283, lruw: 309, lruv: 335 }), ...at('array', 'B', 375, { write: 340, wv: 372 }),
    ...at('probe', 'L', 440, { record: 257, rsv: 283, lruupd: 309, tchv: 335 }), ...at('probe', 'T', 225, { fin: 470 }), ...at('probe', 'R', 950, { hit: 255, hv: 283 }),
    ...at('probe', 'B', 360, { store: 470, sv: 510, miss: 590, mv: 630, sec: 666, maddr: 820, victim: 862, vvalid: 907 }),
    ...at('update', 'T', 420, { commit: 340, cv: 372, store: 470, sv: 510 }), ...at('update', 'B', 520, { f0: 340, refill: 385, wreq: 430, wg: 475 }),
    ...at('miss', 'T', 420, { alloc: 590, mv: 630, sec: 666 }), ...at('miss', 'L', 560, { chk: 565 }),
    ...at('miss', 'R', 745, { wbw: 450, wfr: 478, read: 540, rqe: 568, gnt: 596 }), ...at('miss', 'B', 630, { pending: 600, rslot: 650, done: 692, rcnt: 728 }),
    ...at('wbuf', 'T', 420, { chk: 820, victim: 862, push: 907 }), ...at('wbuf', 'L', 790, { hit: 450, fidx: 478 }), ...at('wbuf', 'B', 530, { wb: 845, ov: 877, gnt: 909, ack: 941 }),
    ...at('install', 'T', 700, { f0: 340, write: 385, wreq: 430, wg: 475, pending: 600, slot: 650, done: 692, rcnt: 728 }),
    ...at('install', 'R', 800, { rsp: 722, rreq: 750, beat: 778, rg: 806 }), ...at('install', 'B', 840, { line: 330, fillv: 400, fqfull: 470 }), ...at('install', 'L', 235, { blk: 790 }),
    ...at('reply', 'T', 700, { hit: 1005, hv: 975 }), ...at('reply', 'L', 905, { refilled: 722, rreq: 750, beat: 778, rg: 806 }), ...at('reply', 'R', 1070, { return: 722, rvld: 750, rfull: 778 }),
    ...at('rsq', 'L', 1125, { in: 722, push: 750, full: 778 }), ...at('rsq', 'R', 1250, { out: 722, empty: 750 }), ...at('rsq', 'T', 700, { pop: 1190 }),
    ...at('ifs', 'T', 400, { fin: 60, ins: 120 }), ...at('ifs', 'L', 30, { ents: 450 }), ...at('ifs', 'R', 160, { q0: 450 }),
    ...at('sscmp', 'L', 30, { ents: 528 }), ...at('sscmp', 'R', 160, { q0: 528 }),
    ...at('rcmp', 'R', 160, { q0: 605, f0: 627, rw: 663 }),
    ...at('rbcmp', 'L', 30, { ents: 760 }), ...at('rbcmp', 'R', 160, { rw: 722, rblk: 790 }),
  }
  const top = {
    req: ['T', 70, 205, 'req', false, 'in'],
    rsp: ['R', 1275, 722, 'rsp', false, 'out'], rspe: ['R', 1275, 750, 'rspe', true, 'out'], rsp_gnt: ['T', 1190, 650, 'rsp_gnt', true, 'in'],
    mrq: ['R', 775, 540, 'mrq', false, 'out'], mrqe: ['R', 775, 568, 'mrqe', true, 'out'], rd_gnt: ['R', 775, 596, 'rd_gnt', true, 'in'],
    mwb: ['B', 845, 600, 'mwb', false, 'out'], mwbv: ['B', 877, 625, 'mwbv', true, 'out'], wb_gnt: ['B', 909, 600, 'wb_gnt', true, 'in'], ack: ['B', 941, 625, 'ack', false, 'in'],
    fill: ['B', 330, 880, 'fill', false, 'in'], fillv: ['B', 400, 880, 'fillv', true, 'in'], fqfull: ['B', 470, 880, 'fqfull', true, 'out'],
  }
  const wires = {
    bk_query: { 'ifs.q0': [[SP, Y], [SP, 450]], 'sscmp.q0': [[SP, Y], [SP, 528]], 'rcmp.q0': [[SP, Y], [SP, 605]], 'miss.chk': [[SP, Y], [SP, 565]], 'array.query': [[SP, Y]] },
    bk_ents: { 'sscmp.ents': [[12, 450], [12, 528]], 'rbcmp.ents': [[12, 450], [12, 528], [12, 760]] },
    bk_fin: { 'ifs.fin': [[470, 152], [26, 152], [26, 385], [60, 385]], label: [476, 212, 'start'] },
    bk_hit: { 'reply.hit': [[1005, 255]] }, bk_hv: { 'reply.hv': [[975, 283]] },
    bk_refwr: { 'update.refill': [], 'rcmp.rw': [[385, 663]], 'rbcmp.rw': [[385, 663], [205, 663], [205, 722]], label: [380, 686, 'end'] },
    bk_rfire: { 'update.f0': [], 'rcmp.f0': [[340, 627]] },
    bk_ways: { label: [393, 252, 'start'] },
  }
  return { W: 1320, H: 915, boxes, pins: P, top, wires, router: false, out: 'bank', rows: 1, inset: { sscmp: 15, rcmp: 15, rbcmp: 15 },
    omitNets: ['bk_go', 'bk_stall'], omitItems: ['inst:adm', 'inst:rage', 'bk_wreq:rage.wreq', 'bk_rreq:rage.rreq', 'bk_rbeat:rage.beat'],
    labL: ['store', 'miss', 'maddr', 'hit', 'refwr', 'commit', 'refrsp', 'ways', 'pending', 'wb'],
    flags: [[130, 245, 'D', 'stall', 'bk_stall', 's0.hold'], [120, 400, 'D', 'go', 'bk_go', 'ifs.ins']],
    frames: [['Hazard checks', 6, 372, 160, 478, ['sscmp', 'ifs', 'rcmp', 'rbcmp']]],
    texts: [[1312, 908, 'Sheet 4 of 5 (bank.svg): data paths. Sheet 5 (admission.svg): Admission, Refill age and the stall conditions.', { size: 12, anchor: 'end', cls: 'sheetref' }]],
    notes: [40, 64, ['Stalls only in Admission, S0 (sheet 5). Store hit wins the array write port; hit wins the reply port.', 'Refill waits (bounded by Refill age). Not modelled: ECC, byte lanes, coherence, mem READY.', 'Dot = fan-out. Pentagon flag = wire drawn on sheet 5. Dotted = empty (1 = no data).', 'Thin solid, 1 = true: valid (hv sv mv cv), event (f0 beat done fin), wait (wreq rreq).', 'sec = secondary miss; slot, rcnt = 3-, 2-bit indices; rblk (dashed): 1 = refill blocked.']],
    legendAt: [700, 58, 610] }
})()
PLANS.B3 = B3
