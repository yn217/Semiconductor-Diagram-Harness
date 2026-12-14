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
    bk_refrsp: { 'reply.refilled': [[850, 660]] }, bk_rreqX: {}, bk_rg: { 'install.rg': [[904, 714]] },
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
