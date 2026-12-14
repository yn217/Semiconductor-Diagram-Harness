// AXI4 crossbar, 2 managers x 3 subordinates. Written from the research recorded in
// examples/axi-xbar/understanding.md (PULP axi_xbar/axi_demux/axi_mux, AMD PG059, AXI summaries).
// Claude-authored fixture; widths are the standard AXI4 signal widths for the chosen parameters
// (data 64, addr 32, manager ID 4, USER/ATOP omitted). No timing is claimed.
import { writeFileSync, mkdirSync } from 'node:fs'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const I = (id, type, label, detail, ports) => ({ id, type, label, ...(detail ? { detail } : {}), ports })
const N = (id, kind, w, src, sinks) => ({
  id, kind, payload_width_bits: w, physical_width_bits: w,
  source: { instance_id: src[0], port_id: src[1] },
  sinks: sinks.map(([i, p]) => ({ instance_id: i, port_id: p })),
})
const IDW = 4, SIDW = IDW + 1 // manager ID width; subordinate-side ID width (+1 bit manager index)
const W = { aw: IDW + 61, ar: IDW + 61, w: 73, b: IDW + 2, r: IDW + 64 + 3 }
const SW = { aw: SIDW + 61, ar: SIDW + 61, w: 73, b: SIDW + 2, r: SIDW + 64 + 3 }
const M = [0, 1], S = [0, 1, 2]
const inst = [], nets = [], mports = [], groups = []
const D = 'data', C = 'control'
inst.push(I('amap', 'memory', 'Address map', '3 rules: start/end -> subordinate', [P('rules', 'out', C, 198)]))
const amapSinks = []
for (const m of M) {
  const a = `m${m}`
  mports.push(P(`${a}_aw`, 'in', D, W.aw), P(`${a}_w`, 'in', D, W.w), P(`${a}_ar`, 'in', D, W.ar), P(`${a}_b`, 'out', D, W.b), P(`${a}_r`, 'out', D, W.r))
  const outs = (w) => [...S.map((s) => P(`o${s}`, 'out', D, w)), P('oe', 'out', D, w)]
  const ins = (w) => [...S.map((s) => P(`i${s}`, 'in', D, w)), P('ie', 'in', D, w)]
  inst.push(
    I(`${a}_awsp`, 'register', 'AW spill reg', 'cuts AW path', [P('d', 'in', D, W.aw), P('q', 'out', D, W.aw)]),
    I(`${a}_arsp`, 'register', 'AR spill reg', 'cuts AR path', [P('d', 'in', D, W.ar), P('q', 'out', D, W.ar)]),
    I(`${a}_awdec`, 'compute', 'AW addr decode', 'AWADDR vs map', [P('aw', 'in', D, W.aw), P('rules', 'in', C, 198), P('sel', 'out', C, 2)]),
    I(`${a}_ardec`, 'compute', 'AR addr decode', 'ARADDR vs map', [P('ar', 'in', D, W.ar), P('rules', 'in', C, 198), P('sel', 'out', C, 2)]),
    I(`${a}_idw`, 'memory', 'Write ID table', 'count + target per ID', [P('aw', 'in', D, W.aw), P('done', 'in', D, W.b), P('stall', 'out', C, 1)]),
    I(`${a}_idr`, 'memory', 'Read ID table', 'count + target per ID', [P('ar', 'in', D, W.ar), P('done', 'in', D, W.r), P('stall', 'out', C, 1)]),
    I(`${a}_awdemux`, 'switch', 'AW demux', '1 to 3 + error', [P('aw', 'in', D, W.aw), P('sel', 'in', C, 2), P('stall', 'in', C, 1), ...outs(W.aw)]),
    I(`${a}_ardemux`, 'switch', 'AR demux', '1 to 3 + error', [P('ar', 'in', D, W.ar), P('sel', 'in', C, 2), P('stall', 'in', C, 1), ...outs(W.ar)]),
    I(`${a}_wfifo`, 'fifo', 'W route FIFO', 'AW target, in order', [P('sel', 'in', C, 2), P('wsel', 'out', C, 2)]),
    I(`${a}_wdemux`, 'switch', 'W demux', 'steered by FIFO head', [P('w', 'in', D, W.w), P('sel', 'in', C, 2), ...outs(W.w)]),
    I(`${a}_bjoin`, 'switch', 'B join (RR)', 'merge to one B', [...ins(W.b), P('b', 'out', D, W.b)]),
    I(`${a}_rjoin`, 'switch', 'R join (RR)', 'merge to one R', [...ins(W.r), P('r', 'out', D, W.r)]),
    I(`${a}_err`, 'control', 'Decode error slave', 'DECERR for unmapped', [P('aw', 'in', D, W.aw), P('w', 'in', D, W.w), P('ar', 'in', D, W.ar), P('b', 'out', D, W.b), P('r', 'out', D, W.r)]),
  )
  amapSinks.push([`${a}_awdec`, 'rules'], [`${a}_ardec`, 'rules'])
  nets.push(
    N(`${a}_aw`, D, W.aw, [null, `${a}_aw`], [[`${a}_awsp`, 'd'], [`${a}_awdec`, 'aw'], [`${a}_idw`, 'aw']]),
    N(`${a}_ar`, D, W.ar, [null, `${a}_ar`], [[`${a}_arsp`, 'd'], [`${a}_ardec`, 'ar'], [`${a}_idr`, 'ar']]),
    N(`${a}_awq`, D, W.aw, [`${a}_awsp`, 'q'], [[`${a}_awdemux`, 'aw']]),
    N(`${a}_arq`, D, W.ar, [`${a}_arsp`, 'q'], [[`${a}_ardemux`, 'ar']]),
    N(`${a}_awsel`, C, 2, [`${a}_awdec`, 'sel'], [[`${a}_awdemux`, 'sel'], [`${a}_wfifo`, 'sel']]),
    N(`${a}_arsel`, C, 2, [`${a}_ardec`, 'sel'], [[`${a}_ardemux`, 'sel']]),
    N(`${a}_awstall`, C, 1, [`${a}_idw`, 'stall'], [[`${a}_awdemux`, 'stall']]),
    N(`${a}_arstall`, C, 1, [`${a}_idr`, 'stall'], [[`${a}_ardemux`, 'stall']]),
    N(`${a}_wsel`, C, 2, [`${a}_wfifo`, 'wsel'], [[`${a}_wdemux`, 'sel']]),
    N(`${a}_w`, D, W.w, [null, `${a}_w`], [[`${a}_wdemux`, 'w']]),
    N(`${a}_aw_e`, D, W.aw, [`${a}_awdemux`, 'oe'], [[`${a}_err`, 'aw']]),
    N(`${a}_w_e`, D, W.w, [`${a}_wdemux`, 'oe'], [[`${a}_err`, 'w']]),
    N(`${a}_ar_e`, D, W.ar, [`${a}_ardemux`, 'oe'], [[`${a}_err`, 'ar']]),
    N(`${a}_b_e`, D, W.b, [`${a}_err`, 'b'], [[`${a}_bjoin`, 'ie']]),
    N(`${a}_r_e`, D, W.r, [`${a}_err`, 'r'], [[`${a}_rjoin`, 'ie']]),
    N(`${a}_b`, D, W.b, [`${a}_bjoin`, 'b'], [[null, `${a}_b`], [`${a}_idw`, 'done']]),
    N(`${a}_r`, D, W.r, [`${a}_rjoin`, 'r'], [[null, `${a}_r`], [`${a}_idr`, 'done']]),
  )
  for (const s of S) nets.push(
    N(`${a}_aw_s${s}`, D, W.aw, [`${a}_awdemux`, `o${s}`], [[`s${s}_awarb`, `i${m}`]]),
    N(`${a}_ar_s${s}`, D, W.ar, [`${a}_ardemux`, `o${s}`], [[`s${s}_ararb`, `i${m}`]]),
    N(`${a}_w_s${s}`, D, W.w, [`${a}_wdemux`, `o${s}`], [[`s${s}_wmux`, `i${m}`]]),
    N(`b_s${s}_${a}`, D, W.b, [`s${s}_bdemux`, `o${m}`], [[`${a}_bjoin`, `i${s}`]]),
    N(`r_s${s}_${a}`, D, W.r, [`s${s}_rdemux`, `o${m}`], [[`${a}_rjoin`, `i${s}`]]),
  )
  groups.push({ id: `g_m${m}`, label: `Manager port M${m} (demux side)`, reason: 'Per-manager demux, address decode, ID table, W route FIFO, response join and error slave (axi_demux + decode error slave)', member_ids: inst.filter((i) => i.id.startsWith(a + '_')).map((i) => i.id), parent_module_id: 'axi_xbar' })
}
nets.push(N('amap', C, 198, ['amap', 'rules'], amapSinks))
for (const s of S) {
  const a = `s${s}`
  mports.push(P(`${a}_aw`, 'out', D, SW.aw), P(`${a}_w`, 'out', D, SW.w), P(`${a}_ar`, 'out', D, SW.ar), P(`${a}_b`, 'in', D, SW.b), P(`${a}_r`, 'in', D, SW.r))
  const sp = (n) => I(`${a}_${n}sp`, 'register', `${n.toUpperCase()} spill reg`, 'cuts path', [P('d', 'in', D, SW[n]), P('q', 'out', D, SW[n])])
  inst.push(
    I(`${a}_awarb`, 'switch', 'AW RR mux', 'round-robin arbiter', [P('i0', 'in', D, W.aw), P('i1', 'in', D, W.aw), P('gnt', 'out', C, 1), P('o', 'out', D, W.aw)]),
    I(`${a}_ararb`, 'switch', 'AR RR mux', 'round-robin arbiter', [P('i0', 'in', D, W.ar), P('i1', 'in', D, W.ar), P('gnt', 'out', C, 1), P('o', 'out', D, W.ar)]),
    I(`${a}_awid`, 'compute', 'AW ID prepend', '+1 bit manager index', [P('aw', 'in', D, W.aw), P('idx', 'in', C, 1), P('o', 'out', D, SW.aw)]),
    I(`${a}_arid`, 'compute', 'AR ID prepend', '+1 bit manager index', [P('ar', 'in', D, W.ar), P('idx', 'in', C, 1), P('o', 'out', D, SW.ar)]),
    sp('aw'), sp('ar'),
    I(`${a}_wfifo`, 'fifo', 'W order FIFO', 'AW grant order', [P('push', 'in', C, 1), P('sel', 'out', C, 1)]),
    I(`${a}_wmux`, 'switch', 'W mux', 'steered by FIFO head', [P('i0', 'in', D, W.w), P('i1', 'in', D, W.w), P('sel', 'in', C, 1), P('o', 'out', D, SW.w)]),
    I(`${a}_bdemux`, 'switch', 'B demux (ID MSB)', 'strip index, route', [P('b', 'in', D, SW.b), P('o0', 'out', D, W.b), P('o1', 'out', D, W.b)]),
    I(`${a}_rdemux`, 'switch', 'R demux (ID MSB)', 'strip index, route', [P('r', 'in', D, SW.r), P('o0', 'out', D, W.r), P('o1', 'out', D, W.r)]),
  )
  nets.push(
    N(`${a}_awm`, D, W.aw, [`${a}_awarb`, 'o'], [[`${a}_awid`, 'aw']]),
    N(`${a}_arm`, D, W.ar, [`${a}_ararb`, 'o'], [[`${a}_arid`, 'ar']]),
    N(`${a}_awgnt`, C, 1, [`${a}_awarb`, 'gnt'], [[`${a}_awid`, 'idx'], [`${a}_wfifo`, 'push']]),
    N(`${a}_argnt`, C, 1, [`${a}_ararb`, 'gnt'], [[`${a}_arid`, 'idx']]),
    N(`${a}_awx`, D, SW.aw, [`${a}_awid`, 'o'], [[`${a}_awsp`, 'd']]),
    N(`${a}_arx`, D, SW.ar, [`${a}_arid`, 'o'], [[`${a}_arsp`, 'd']]),
    N(`${a}_aw`, D, SW.aw, [`${a}_awsp`, 'q'], [[null, `${a}_aw`]]),
    N(`${a}_ar`, D, SW.ar, [`${a}_arsp`, 'q'], [[null, `${a}_ar`]]),
    N(`${a}_wsel`, C, 1, [`${a}_wfifo`, 'sel'], [[`${a}_wmux`, 'sel']]),
    N(`${a}_wm`, D, SW.w, [`${a}_wmux`, 'o'], [[null, `${a}_w`]]),
    N(`${a}_b`, D, SW.b, [null, `${a}_b`], [[`${a}_bdemux`, 'b']]),
    N(`${a}_r`, D, SW.r, [null, `${a}_r`], [[`${a}_rdemux`, 'r']]),
  )
  groups.push({ id: `g_s${s}`, label: `Subordinate port S${s} (mux side)`, reason: 'Per-subordinate AW/AR round-robin muxes, ID prepend, W order FIFO and W mux, B/R demux by ID (axi_mux)', member_ids: inst.filter((i) => i.id.startsWith(a + '_')).map((i) => i.id), parent_module_id: 'axi_xbar' })
}
const circuit = {
  schema_version: '0.1',
  revision: 'axixbar1',
  source: 'Research-based Claude fixture; see examples/axi-xbar/understanding.md (PULP axi_xbar/demux/mux, AMD PG059, fabrics axi4_crossbar, AXI summaries)',
  assumptions: [
    'Standard AXI4 signal widths, USER and ATOP omitted: AW/AR = ID + 61 bits, W = 73 bits (64 data, 8 strobe, 1 last), B = ID + 2, R = ID + 67.',
    'Manager ID width 4; each subordinate port sees 5 bits because the crossbar prepends 1 manager-index bit (PULP rule: width + clog2(managers)).',
    'Spill registers on AW and AR only (PULP CUT_ALL_AX style). Other latency modes and the FallThrough option exist and are not modelled.',
    'Address map: 3 non-overlapping ranges, one per subordinate; unmatched addresses go to a per-manager decode error slave (PULP style).',
    'Each manager has its own decoder, ID table and W route FIFO; arbitration is round-robin per subordinate. FIFO depths and ID-table sizes are configuration values and are not fixed here.',
    'Control nets (select, stall, grant, address-map rules) are modelled but hidden in drawings. Clock and reset are omitted. W route FIFO pops on WLAST (not drawn).',
  ],
  top_module_id: 'axi_xbar',
  modules: [{ id: 'axi_xbar', name: 'AXI4 crossbar   /   2 managers x 3 subordinates', instances: inst, ports: mports, nets, groups }],
}
mkdirSync('examples/axi-xbar', { recursive: true })
writeFileSync('examples/axi-xbar/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
writeFileSync('examples/axi-xbar/operations.json', JSON.stringify({
  'Write M0 to S2': [['m0_aw', 'M0 issues AW'], ['m0_awq', 'Spill register'], ['m0_aw_s2', 'Demux selects S2'], ['s2_awm', 'S2 arbiter grants M0'], ['s2_awx', 'Prepend manager index'], ['s2_aw', 'AW to S2'], ['m0_w', 'M0 write data'], ['m0_w_s2', 'W follows AW target'], ['s2_wm', 'W to S2'], ['s2_b', 'S2 responds'], ['b_s2_m0', 'Route by ID MSB to M0'], ['m0_b', 'B to M0']],
  'Read M1 from S0': [['m1_ar', 'M1 issues AR'], ['m1_arq', 'Spill register'], ['m1_ar_s0', 'Demux selects S0'], ['s0_arm', 'S0 arbiter grants M1'], ['s0_arx', 'Prepend manager index'], ['s0_ar', 'AR to S0'], ['s0_r', 'S0 returns data'], ['r_s0_m1', 'Route by ID MSB to M1'], ['m1_r', 'R to M1']],
  'Both managers write S1': [['m0_aw_s1', 'M0 AW to S1'], ['m1_aw_s1', 'M1 AW to S1'], ['s1_awm', 'S1 arbiter picks one'], ['s1_awx', 'Prepend manager index'], ['s1_aw', 'AW to S1'], ['m0_w_s1', 'M0 W (if granted first)'], ['m1_w_s1', 'M1 W (waits its turn)'], ['s1_wm', 'W in AW grant order'], ['s1_b', 'S1 responds'], ['b_s1_m0', 'B routed to M0'], ['b_s1_m1', 'B routed to M1']],
}, null, 2) + '\n')
