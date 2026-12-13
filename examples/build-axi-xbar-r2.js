// AXI4 crossbar r2, 2 managers x 3 subordinates. Revision of build-axi-xbar.js addressing
// docs/circuit-review-axi-noc5.md AX-1..AX-10 under docs/36 CSC-001..008.
// Structure: top axi_xbar = amap + 2 x Demux (module) + 3 x Mux (module). Claude-authored fixture;
// widths as r1 (data 64, addr 32, manager ID 4, USER/ATOP omitted). No timing claimed.
// Polarity (CSC-007): every 1-bit control net is active high: stall=1 blocks, full=1 means full,
// empty=1 means empty, fire/gnt/rdy=1 means the event/grant is present this cycle.
import { writeFileSync, mkdirSync } from 'node:fs'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const I = (id, type, label, detail, ports, extra = {}) => ({ id, type, label, ...(detail ? { detail } : {}), ports, ...extra })
const N = (id, kind, w, src, sinks) => ({
  id, kind, payload_width_bits: w, physical_width_bits: w,
  source: { instance_id: src[0], port_id: src[1] },
  sinks: sinks.map(([i, p]) => ({ instance_id: i, port_id: p })),
})
const G = (id, label, reason, members, parent) => ({ id, label, reason, member_ids: members, parent_module_id: parent })
const IDW = 4, SIDW = IDW + 1
const W = { aw: IDW + 61, ar: IDW + 61, w: 73, b: IDW + 2, r: IDW + 64 + 3 }
const SW = { aw: SIDW + 61, ar: SIDW + 61, w: 73, b: SIDW + 2, r: SIDW + 64 + 3 }
const M = [0, 1], S = [0, 1, 2]
const D = 'data', C = 'control'
const pi = (pre, w, k = D) => S.map((s) => P(`${pre}${s}`, 'in', k, w))
const po = (pre, w, k = D) => S.map((s) => P(`${pre}${s}`, 'out', k, w))

// ---------------- Demux (one per manager; axi_demux + decode error slave) ----------------
const dmPorts = [P('aw', 'in', D, W.aw), P('w', 'in', D, W.w), P('ar', 'in', D, W.ar), P('rules', 'in', C, 198), P('b', 'out', D, W.b), P('r', 'out', D, W.r),
  ...po('aw_o', W.aw), ...po('w_o', W.w), ...po('ar_o', W.ar), ...pi('aw_g', 1, C), ...pi('ar_g', 1, C), ...pi('w_g', 1, C), ...pi('b_i', W.b), ...pi('r_i', W.r)]
const dmI = [
  I('awdec', 'compute', 'AW addr decode', 'AWADDR vs map; sel 0..2 = subordinate, 3 = error slave', [P('aw', 'in', D, W.aw), P('rules', 'in', C, 198), P('sel', 'out', C, 2)]),
  I('awsp', 'register', 'AW spill reg (+sel)', 'cuts AW path; the decoded select travels with AW (AX-1)', [P('d', 'in', D, W.aw), P('dsel', 'in', C, 2), P('q', 'out', D, W.aw), P('qsel', 'out', C, 2)]),
  I('idw', 'memory', 'Write ID table', 'per ID: in-flight count + target; +1 on AW fire, -1 on B; stall (1 = stall) if ID in flight to a different target (AX-2)', [P('aw', 'in', D, W.aw), P('sel', 'in', C, 2), P('fire', 'in', C, 1), P('done', 'in', D, W.b), P('stall', 'out', C, 1)]),
  I('awdemux', 'switch', 'AW demux', '1 to 3 + error; holds AW until the target grants; fire = AW handshake; blocked by ID stall or W FIFO full', [P('aw', 'in', D, W.aw), P('sel', 'in', C, 2), P('stall', 'in', C, 1), P('wfull', 'in', C, 1), ...pi('g', 1, C), ...po('o', W.aw), P('oe', 'out', D, W.aw), P('fire', 'out', C, 1)]),
  I('wfifo', 'fifo', 'W route FIFO', 'push target on AW handshake, pop on WLAST handshake; empty/full active high (AX-3)', [P('push', 'in', C, 1), P('d', 'in', C, 2), P('pop', 'in', C, 1), P('head', 'out', C, 2), P('empty', 'out', C, 1), P('full', 'out', C, 1)]),
  I('wdemux', 'switch', 'W demux', 'steered by FIFO head; passes W only when FIFO not empty and target ready; done = WLAST handshake (AX-4)', [P('w', 'in', D, W.w), P('sel', 'in', C, 2), P('empty', 'in', C, 1), ...pi('g', 1, C), ...po('o', W.w), P('oe', 'out', D, W.w), P('done', 'out', C, 1)]),
  I('ardec', 'compute', 'AR addr decode', 'ARADDR vs map; sel 3 = error slave', [P('ar', 'in', D, W.ar), P('rules', 'in', C, 198), P('sel', 'out', C, 2)]),
  I('arsp', 'register', 'AR spill reg (+sel)', 'cuts AR path; the decoded select travels with AR (AX-1)', [P('d', 'in', D, W.ar), P('dsel', 'in', C, 2), P('q', 'out', D, W.ar), P('qsel', 'out', C, 2)]),
  I('idr', 'memory', 'Read ID table', 'per ID: in-flight count + target; +1 on AR fire, -1 on last R; stall (1 = stall) (AX-2)', [P('ar', 'in', D, W.ar), P('sel', 'in', C, 2), P('fire', 'in', C, 1), P('done', 'in', D, W.r), P('stall', 'out', C, 1)]),
  I('ardemux', 'switch', 'AR demux', '1 to 3 + error; holds AR until the target grants; fire = AR handshake', [P('ar', 'in', D, W.ar), P('sel', 'in', C, 2), P('stall', 'in', C, 1), ...pi('g', 1, C), ...po('o', W.ar), P('oe', 'out', D, W.ar), P('fire', 'out', C, 1)]),
  I('bjoin', 'switch', 'B join (RR)', 'round-robin merge of 3 subordinates + error slave into one B', [...pi('i', W.b), P('ie', 'in', D, W.b), P('ptr', 'in', C, 2), P('b', 'out', D, W.b), P('gnt', 'out', C, 2)]),
  I('brr', 'register', 'B RR pointer', 'last granted input of the B join', [P('d', 'in', C, 2), P('q', 'out', C, 2)]),
  I('rjoin', 'switch', 'R join (RR)', 'round-robin merge into one R; burst atomicity unspecified (AX-6)', [...pi('i', W.r), P('ie', 'in', D, W.r), P('ptr', 'in', C, 2), P('r', 'out', D, W.r), P('gnt', 'out', C, 2)]),
  I('rrr', 'register', 'R RR pointer', 'last granted input of the R join', [P('d', 'in', C, 2), P('q', 'out', C, 2)]),
  I('err', 'control', 'Decode error slave', 'DECERR for unmapped; consumes the W burst', [P('aw', 'in', D, W.aw), P('w', 'in', D, W.w), P('ar', 'in', D, W.ar), P('b', 'out', D, W.b), P('r', 'out', D, W.r)]),
]
const dmN = [
  N('aw', D, W.aw, [null, 'aw'], [['awsp', 'd'], ['awdec', 'aw']]),
  N('awsel', C, 2, ['awdec', 'sel'], [['awsp', 'dsel']]),
  N('awq', D, W.aw, ['awsp', 'q'], [['awdemux', 'aw'], ['idw', 'aw']]),
  N('awselq', C, 2, ['awsp', 'qsel'], [['awdemux', 'sel'], ['idw', 'sel'], ['wfifo', 'd']]),
  N('awstall', C, 1, ['idw', 'stall'], [['awdemux', 'stall']]),
  N('awfire', C, 1, ['awdemux', 'fire'], [['idw', 'fire'], ['wfifo', 'push']]),
  N('wfull', C, 1, ['wfifo', 'full'], [['awdemux', 'wfull']]),
  N('wsel', C, 2, ['wfifo', 'head'], [['wdemux', 'sel']]),
  N('wempty', C, 1, ['wfifo', 'empty'], [['wdemux', 'empty']]),
  N('wdone', C, 1, ['wdemux', 'done'], [['wfifo', 'pop']]),
  N('w', D, W.w, [null, 'w'], [['wdemux', 'w']]),
  N('ar', D, W.ar, [null, 'ar'], [['arsp', 'd'], ['ardec', 'ar']]),
  N('arsel', C, 2, ['ardec', 'sel'], [['arsp', 'dsel']]),
  N('arq', D, W.ar, ['arsp', 'q'], [['ardemux', 'ar'], ['idr', 'ar']]),
  N('arselq', C, 2, ['arsp', 'qsel'], [['ardemux', 'sel'], ['idr', 'sel']]),
  N('arstall', C, 1, ['idr', 'stall'], [['ardemux', 'stall']]),
  N('arfire', C, 1, ['ardemux', 'fire'], [['idr', 'fire']]),
  N('rules', C, 198, [null, 'rules'], [['awdec', 'rules'], ['ardec', 'rules']]),
  N('aw_e', D, W.aw, ['awdemux', 'oe'], [['err', 'aw']]),
  N('w_e', D, W.w, ['wdemux', 'oe'], [['err', 'w']]),
  N('ar_e', D, W.ar, ['ardemux', 'oe'], [['err', 'ar']]),
  N('b_e', D, W.b, ['err', 'b'], [['bjoin', 'ie']]),
  N('r_e', D, W.r, ['err', 'r'], [['rjoin', 'ie']]),
  N('b', D, W.b, ['bjoin', 'b'], [[null, 'b'], ['idw', 'done']]),
  N('r', D, W.r, ['rjoin', 'r'], [[null, 'r'], ['idr', 'done']]),
  N('bgnt', C, 2, ['bjoin', 'gnt'], [['brr', 'd']]),
  N('bptr', C, 2, ['brr', 'q'], [['bjoin', 'ptr']]),
  N('rgnt', C, 2, ['rjoin', 'gnt'], [['rrr', 'd']]),
  N('rptr', C, 2, ['rrr', 'q'], [['rjoin', 'ptr']]),
]
for (const s of S) dmN.push(
  N(`aw_o${s}`, D, W.aw, ['awdemux', `o${s}`], [[null, `aw_o${s}`]]),
  N(`w_o${s}`, D, W.w, ['wdemux', `o${s}`], [[null, `w_o${s}`]]),
  N(`ar_o${s}`, D, W.ar, ['ardemux', `o${s}`], [[null, `ar_o${s}`]]),
  N(`aw_g${s}`, C, 1, [null, `aw_g${s}`], [['awdemux', `g${s}`]]),
  N(`ar_g${s}`, C, 1, [null, `ar_g${s}`], [['ardemux', `g${s}`]]),
  N(`w_g${s}`, C, 1, [null, `w_g${s}`], [['wdemux', `g${s}`]]),
  N(`b_i${s}`, D, W.b, [null, `b_i${s}`], [['bjoin', `i${s}`]]),
  N(`r_i${s}`, D, W.r, [null, `r_i${s}`], [['rjoin', `i${s}`]]),
)
const dmMod = { id: 'Demux', name: 'Manager-side demux (axi_demux + error slave)', ports: dmPorts, instances: dmI, nets: dmN, groups: [
  G('g_dm_aw', 'Write address path', 'AW decode, spill with select, ID table, demux, W route FIFO', ['awdec', 'awsp', 'idw', 'awdemux', 'wfifo'], 'Demux'),
  G('g_dm_w', 'Write data path', 'W demux steered by the route FIFO', ['wdemux'], 'Demux'),
  G('g_dm_ar', 'Read address path', 'AR decode, spill with select, ID table, demux', ['ardec', 'arsp', 'idr', 'ardemux'], 'Demux'),
  G('g_dm_resp', 'Response joins', 'B and R round-robin joins with pointer state, error slave', ['bjoin', 'brr', 'rjoin', 'rrr', 'err'], 'Demux'),
] }

// ---------------- Mux (one per subordinate; axi_mux) ----------------
const mxPorts = [...M.map((m) => P(`aw_i${m}`, 'in', D, W.aw)), ...M.map((m) => P(`w_i${m}`, 'in', D, W.w)), ...M.map((m) => P(`ar_i${m}`, 'in', D, W.ar)),
  ...M.map((m) => P(`aw_g${m}`, 'out', C, 1)), ...M.map((m) => P(`ar_g${m}`, 'out', C, 1)), ...M.map((m) => P(`w_g${m}`, 'out', C, 1)),
  P('aw', 'out', D, SW.aw), P('w', 'out', D, SW.w), P('ar', 'out', D, SW.ar), P('b', 'in', D, SW.b), P('r', 'in', D, SW.r),
  ...M.map((m) => P(`b_o${m}`, 'out', D, W.b)), ...M.map((m) => P(`r_o${m}`, 'out', D, W.r))]
const arbP = (w, extra = [], fire = true) => [P('i0', 'in', D, w), P('i1', 'in', D, w), ...extra, P('ptr', 'in', C, 1), P('g0', 'out', C, 1), P('g1', 'out', C, 1), P('idx', 'out', C, 1), ...(fire ? [P('fire', 'out', C, 1)] : []), P('o', 'out', D, w)]
const mxI = [
  I('awarb', 'switch', 'AW RR arbiter', 'round-robin; per-requester grant g0/g1 (loser holds); idx = winner; fire = grant event; blocked when W order FIFO full', arbP(W.aw, [P('full', 'in', C, 1)])),
  I('awrr', 'register', 'AW RR pointer', 'last winner', [P('d', 'in', C, 1), P('q', 'out', C, 1)]),
  I('awid', 'compute', 'AW ID prepend', '+1 bit manager index', [P('aw', 'in', D, W.aw), P('idx', 'in', C, 1), P('o', 'out', D, SW.aw)]),
  I('awsp', 'register', 'AW spill reg', 'cuts path', [P('d', 'in', D, SW.aw), P('q', 'out', D, SW.aw)]),
  I('wfifo', 'fifo', 'W order FIFO', 'push winner index on AW grant, pop on WLAST handshake; empty/full active high (AX-3)', [P('push', 'in', C, 1), P('d', 'in', C, 1), P('pop', 'in', C, 1), P('head', 'out', C, 1), P('empty', 'out', C, 1), P('full', 'out', C, 1)]),
  I('wmux', 'switch', 'W mux', 'steered by FIFO head; passes W only when FIFO not empty; rdy per manager; done = WLAST handshake (AX-4)', [P('i0', 'in', D, W.w), P('i1', 'in', D, W.w), P('sel', 'in', C, 1), P('empty', 'in', C, 1), P('o', 'out', D, SW.w), P('rdy0', 'out', C, 1), P('rdy1', 'out', C, 1), P('done', 'out', C, 1)]),
  I('ararb', 'switch', 'AR RR arbiter', 'round-robin; per-requester grant (loser holds)', arbP(W.ar, [], false)),
  I('arrr', 'register', 'AR RR pointer', 'last winner', [P('d', 'in', C, 1), P('q', 'out', C, 1)]),
  I('arid', 'compute', 'AR ID prepend', '+1 bit manager index', [P('ar', 'in', D, W.ar), P('idx', 'in', C, 1), P('o', 'out', D, SW.ar)]),
  I('arsp', 'register', 'AR spill reg', 'cuts path', [P('d', 'in', D, SW.ar), P('q', 'out', D, SW.ar)]),
  I('bdemux', 'switch', 'B demux (ID MSB)', 'strip index, route to the manager named by the ID MSB', [P('b', 'in', D, SW.b), P('o0', 'out', D, W.b), P('o1', 'out', D, W.b)]),
  I('rdemux', 'switch', 'R demux (ID MSB)', 'strip index, route by the ID MSB', [P('r', 'in', D, SW.r), P('o0', 'out', D, W.r), P('o1', 'out', D, W.r)]),
]
const mxN = [
  N('awm', D, W.aw, ['awarb', 'o'], [['awid', 'aw']]),
  N('awidx', C, 1, ['awarb', 'idx'], [['awid', 'idx'], ['awrr', 'd'], ['wfifo', 'd']]),
  N('awptr', C, 1, ['awrr', 'q'], [['awarb', 'ptr']]),
  N('awfire', C, 1, ['awarb', 'fire'], [['wfifo', 'push']]),
  N('wfull', C, 1, ['wfifo', 'full'], [['awarb', 'full']]),
  N('awx', D, SW.aw, ['awid', 'o'], [['awsp', 'd']]),
  N('aw', D, SW.aw, ['awsp', 'q'], [[null, 'aw']]),
  N('wsel', C, 1, ['wfifo', 'head'], [['wmux', 'sel']]),
  N('wempty', C, 1, ['wfifo', 'empty'], [['wmux', 'empty']]),
  N('wdone', C, 1, ['wmux', 'done'], [['wfifo', 'pop']]),
  N('wm', D, SW.w, ['wmux', 'o'], [[null, 'w']]),
  N('arm', D, W.ar, ['ararb', 'o'], [['arid', 'ar']]),
  N('aridx', C, 1, ['ararb', 'idx'], [['arid', 'idx'], ['arrr', 'd']]),
  N('arptr', C, 1, ['arrr', 'q'], [['ararb', 'ptr']]),
  N('arx', D, SW.ar, ['arid', 'o'], [['arsp', 'd']]),
  N('ar', D, SW.ar, ['arsp', 'q'], [[null, 'ar']]),
  N('b', D, SW.b, [null, 'b'], [['bdemux', 'b']]),
  N('r', D, SW.r, [null, 'r'], [['rdemux', 'r']]),
]
for (const m of M) mxN.push(
  N(`aw_i${m}`, D, W.aw, [null, `aw_i${m}`], [['awarb', `i${m}`]]),
  N(`w_i${m}`, D, W.w, [null, `w_i${m}`], [['wmux', `i${m}`]]),
  N(`ar_i${m}`, D, W.ar, [null, `ar_i${m}`], [['ararb', `i${m}`]]),
  N(`aw_g${m}`, C, 1, ['awarb', `g${m}`], [[null, `aw_g${m}`]]),
  N(`ar_g${m}`, C, 1, ['ararb', `g${m}`], [[null, `ar_g${m}`]]),
  N(`w_g${m}`, C, 1, ['wmux', `rdy${m}`], [[null, `w_g${m}`]]),
  N(`b_o${m}`, D, W.b, ['bdemux', `o${m}`], [[null, `b_o${m}`]]),
  N(`r_o${m}`, D, W.r, ['rdemux', `o${m}`], [[null, `r_o${m}`]]),
)
const mxMod = { id: 'Mux', name: 'Subordinate-side mux (axi_mux)', ports: mxPorts, instances: mxI, nets: mxN, groups: [
  G('g_mx_aw', 'Write address path', 'AW arbiter with RR pointer, ID prepend, spill, W order FIFO', ['awarb', 'awrr', 'awid', 'awsp', 'wfifo'], 'Mux'),
  G('g_mx_w', 'Write data path', 'W mux steered by the order FIFO', ['wmux'], 'Mux'),
  G('g_mx_ar', 'Read address path', 'AR arbiter with RR pointer, ID prepend, spill', ['ararb', 'arrr', 'arid', 'arsp'], 'Mux'),
  G('g_mx_resp', 'Response demux', 'B and R routed by ID MSB', ['bdemux', 'rdemux'], 'Mux'),
] }

// ---------------- top ----------------
const top = { id: 'axi_xbar', name: 'AXI4 crossbar   /   2 managers x 3 subordinates (r2)', ports: [], instances: [], nets: [], groups: [] }
top.instances.push(I('amap', 'memory', 'Address map', '3 rules: start/end -> subordinate', [P('rules', 'out', C, 198)]))
const amapSinks = []
for (const m of M) {
  const a = `m${m}`
  top.ports.push(P(`${a}_aw`, 'in', D, W.aw), P(`${a}_w`, 'in', D, W.w), P(`${a}_ar`, 'in', D, W.ar), P(`${a}_b`, 'out', D, W.b), P(`${a}_r`, 'out', D, W.r))
  top.instances.push(I(`dm${m}`, 'module', `M${m} demux`, 'decode, ID tables, W route FIFO, response joins, error slave', dmPorts, { module_ref: 'Demux' }))
  amapSinks.push([`dm${m}`, 'rules'])
  top.nets.push(
    N(`${a}_aw`, D, W.aw, [null, `${a}_aw`], [[`dm${m}`, 'aw']]),
    N(`${a}_w`, D, W.w, [null, `${a}_w`], [[`dm${m}`, 'w']]),
    N(`${a}_ar`, D, W.ar, [null, `${a}_ar`], [[`dm${m}`, 'ar']]),
    N(`${a}_b`, D, W.b, [`dm${m}`, 'b'], [[null, `${a}_b`]]),
    N(`${a}_r`, D, W.r, [`dm${m}`, 'r'], [[null, `${a}_r`]]),
  )
  for (const s of S) top.nets.push(
    N(`${a}_aw_s${s}`, D, W.aw, [`dm${m}`, `aw_o${s}`], [[`mx${s}`, `aw_i${m}`]]),
    N(`${a}_ar_s${s}`, D, W.ar, [`dm${m}`, `ar_o${s}`], [[`mx${s}`, `ar_i${m}`]]),
    N(`${a}_w_s${s}`, D, W.w, [`dm${m}`, `w_o${s}`], [[`mx${s}`, `w_i${m}`]]),
    N(`aw_g_s${s}_${a}`, C, 1, [`mx${s}`, `aw_g${m}`], [[`dm${m}`, `aw_g${s}`]]),
    N(`ar_g_s${s}_${a}`, C, 1, [`mx${s}`, `ar_g${m}`], [[`dm${m}`, `ar_g${s}`]]),
    N(`w_g_s${s}_${a}`, C, 1, [`mx${s}`, `w_g${m}`], [[`dm${m}`, `w_g${s}`]]),
    N(`b_s${s}_${a}`, D, W.b, [`mx${s}`, `b_o${m}`], [[`dm${m}`, `b_i${s}`]]),
    N(`r_s${s}_${a}`, D, W.r, [`mx${s}`, `r_o${m}`], [[`dm${m}`, `r_i${s}`]]),
  )
}
for (const s of S) {
  const a = `s${s}`
  top.ports.push(P(`${a}_aw`, 'out', D, SW.aw), P(`${a}_w`, 'out', D, SW.w), P(`${a}_ar`, 'out', D, SW.ar), P(`${a}_b`, 'in', D, SW.b), P(`${a}_r`, 'in', D, SW.r))
  top.instances.push(I(`mx${s}`, 'module', `S${s} mux`, 'AW/AR arbiters, ID prepend, W order FIFO, response demux', mxPorts, { module_ref: 'Mux' }))
  top.nets.push(
    N(`${a}_aw`, D, SW.aw, [`mx${s}`, 'aw'], [[null, `${a}_aw`]]),
    N(`${a}_w`, D, SW.w, [`mx${s}`, 'w'], [[null, `${a}_w`]]),
    N(`${a}_ar`, D, SW.ar, [`mx${s}`, 'ar'], [[null, `${a}_ar`]]),
    N(`${a}_b`, D, SW.b, [null, `${a}_b`], [[`mx${s}`, 'b']]),
    N(`${a}_r`, D, SW.r, [null, `${a}_r`], [[`mx${s}`, 'r']]),
  )
}
top.nets.push(N('amap', C, 198, ['amap', 'rules'], amapSinks))
top.groups.push(G('g_dm', 'Manager side (axi_demux)', 'One Demux per manager port', M.map((m) => `dm${m}`), 'axi_xbar'), G('g_mx', 'Subordinate side (axi_mux)', 'One Mux per subordinate port', S.map((s) => `mx${s}`), 'axi_xbar'))
const circuit = {
  schema_version: '0.1',
  revision: 'axixbar2',
  source: 'Research-based Claude fixture r2; see examples/axi-xbar-r2/understanding.md and r2-changes.md (PULP axi_xbar/demux/mux, fabrics)',
  assumptions: [
    'Standard AXI4 signal widths, USER and ATOP omitted: AW/AR = ID + 61 bits, W = 73 bits (64 data, 8 strobe, 1 last), B = ID + 2, R = ID + 67.',
    'Manager ID width 4; each subordinate port sees 5 bits because the crossbar prepends 1 manager-index bit (PULP rule).',
    'Spill registers on AW and AR only (CUT_ALL_AX style). On the manager side the decoded select is registered together with AW (axi_demux.sv i_aw_select_spill_reg).',
    'Select 0..2 = subordinate, 3 = decode error slave. Each manager has its own decoder, ID tables, W route FIFO and error slave; arbitration is round-robin per subordinate with an explicit pointer register.',
    'Handshake abstraction: VALID/READY pairs are not modelled per channel. The events that matter for state are explicit control nets: fire (AW/AR handshake), g/rdy (target accepts), done (WLAST handshake, B, last R), stall/full/empty. All 1-bit control nets are active high.',
    'AW handshake pushes both W FIFOs; WLAST handshake pops them; W passes only when the FIFO is not empty; AW is held while the ID table stalls or the W route FIFO is full.',
    'FIFO depths and ID-table sizes are configuration values and are not fixed. Clock and reset omitted. W/B/R spill registers not modelled.',
    'Not modelled: R burst atomicity at the join (AX-6), per-channel VALID/READY, ATOP, QoS/REGION/USER semantics.',
  ],
  top_module_id: 'axi_xbar', modules: [top, dmMod, mxMod],
}
mkdirSync('examples/axi-xbar-r2', { recursive: true })
writeFileSync('examples/axi-xbar-r2/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
writeFileSync('examples/axi-xbar-r2/operations.json', JSON.stringify({
  'Write M0 to S2': [['m0_aw', 'M0 issues AW'], ['m0_aw_s2', 'Demux selects S2 (select registered with AW)'], ['aw_g_s2_m0', 'S2 arbiter grants M0'], ['s2_aw', 'AW to S2 with manager index'], ['m0_w', 'M0 write data (after AW push)'], ['m0_w_s2', 'W follows AW target'], ['s2_w', 'W to S2'], ['s2_b', 'S2 responds'], ['b_s2_m0', 'Route by ID MSB to M0'], ['m0_b', 'B to M0']],
  'Read M1 from S0': [['m1_ar', 'M1 issues AR'], ['m1_ar_s0', 'Demux selects S0'], ['ar_g_s0_m1', 'S0 arbiter grants M1'], ['s0_ar', 'AR to S0 with manager index'], ['s0_r', 'S0 returns data'], ['r_s0_m1', 'Route by ID MSB to M1'], ['m1_r', 'R to M1']],
  'Both managers write S1': [['m0_aw_s1', 'M0 AW to S1'], ['m1_aw_s1', 'M1 AW to S1'], ['aw_g_s1_m0', 'S1 arbiter grants one (M0 here)'], ['s1_aw', 'AW to S1'], ['m0_w_s1', 'M0 W (head of order FIFO)'], ['w_g_s1_m1', 'M1 W held until its turn'], ['s1_w', 'W in AW grant order'], ['s1_b', 'S1 responds'], ['b_s1_m0', 'B routed to M0'], ['b_s1_m1', 'B routed to M1']],
}, null, 2) + '\n')
const rb = (q, net, from, to, width) => ({ q, net, from, to, width })
writeFileSync('examples/axi-xbar-r2/readback.json', JSON.stringify({
  circuit: 'axi-xbar-r2',
  note: 'Answers are derived from circuit.json (top module axi_xbar; sub-modules Demux and Mux). A reviewer must answer each question from the picture alone.',
  questions: [
    rb('Which wire carries AW from M1 to S0 and where does it end?', 'm1_aw_s0', 'dm1.aw_o0', 'mx0.aw_i1', 65),
    rb('Which wire tells M1 that S0 accepted its AW?', 'aw_g_s0_m1', 'mx0.aw_g1', 'dm1.aw_g0', 1),
    rb('Which wire carries M0 write data toward S2?', 'm0_w_s2', 'dm0.w_o2', 'mx2.w_i0', 73),
    rb('Which wire carries S2 AW out of the crossbar and how wide is it?', 's2_aw', 'mx2.aw', 's2_aw (boundary)', 66),
    rb('Where does the B channel enter the crossbar at S1, and how wide is it?', 's1_b', 's1_b (boundary)', 'mx1.b', 7),
    rb('Which wire carries S1 write response to M1 after the manager-index bit is stripped?', 'b_s1_m1', 'mx1.b_o1', 'dm1.b_i1', 6),
    rb('Where does S0 read data enter the crossbar?', 's0_r', 's0_r (boundary)', 'mx0.r', 72),
    rb('Where does the address map go?', 'amap', 'amap.rules', 'dm0.rules, dm1.rules', 198),
    rb('Inside Demux, what pushes the W route FIFO?', 'awfire', 'awdemux.fire', 'idw.fire, wfifo.push', 1),
    rb('Inside Demux, what pops the W route FIFO?', 'wdone', 'wdemux.done', 'wfifo.pop', 1),
    rb('Inside Mux, which net selects the W source?', 'wsel', 'wfifo.head', 'wmux.sel', 1),
    rb('Inside Demux, what carries the decoded select after the AW spill register?', 'awselq', 'awsp.qsel', 'awdemux.sel, idw.sel, wfifo.d', 2),
  ],
}, null, 2) + '\n')
const cnt = (m) => `${m.id}: ${m.instances.length} inst, ${m.nets.length} nets, ${m.ports.length} ports`
console.log(circuit.modules.map(cnt).join('\n'))
