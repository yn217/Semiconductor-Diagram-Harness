// 5-port VC mesh router r2. Revision of build-noc5-v2.js addressing docs/circuit-review-axi-noc5.md
// NOC-1..NOC-10 under docs/36 CSC-001..008. See examples/noc5-v2-r2/understanding.md and r2-changes.md.
// Claude-authored; widths are parameter choices (64-bit flit, 2 VCs, 4-flit buffers). No timing claimed.
// Polarity (CSC-007): all 1-bit control nets are active high: empty/full = 1 when empty/full,
// vc_free = 1 when the output VC is free, cred_ok = 1 when a credit is available, valid/we = 1 when asserted.
import { writeFileSync, mkdirSync } from 'node:fs'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const I = (id, type, label, detail, ports, extra = {}) => ({ id, type, label, ...(detail ? { detail } : {}), ports, ...extra })
const N = (id, kind, w, src, sinks) => ({
  id, kind, payload_width_bits: w, physical_width_bits: w,
  source: { instance_id: src[0], port_id: src[1] },
  sinks: sinks.map(([i, p]) => ({ instance_id: i, port_id: p })),
})
const D = 'data', C = 'control'
const PORTS = ['N', 'E', 'S', 'W', 'L'], V = [0, 1], FW = 64
const idx = PORTS.map((_, i) => i)
const G = (id, label, reason, members, parent) => ({ id, label, reason, member_ids: members, parent_module_id: parent })
const NV = 10 // input VCs (= output VCs) in the router: 5 ports x 2 VCs

// ---------- InputUnit ----------
const iuI = [
  I('ff', 'register', 'RX flit reg', '[BW] buffer write stage register; the link valid bit is registered with the flit (NOC-1)', [P('rx', 'in', D, FW), P('rx_v', 'in', C, 1), P('flit', 'out', D, FW), P('flit_v', 'out', C, 1)]),
  I('dec', 'compute', 'VC field decode', '[BW] reads VC id from flit header', [P('flit', 'in', D, FW), P('vc', 'out', C, 1)]),
  I('demux', 'switch', 'VC demux', '[BW] write flit into the buffer of its VC; write enable = link valid and VC select (NOC-1)', [P('flit', 'in', D, FW), P('sel', 'in', C, 1), P('v', 'in', C, 1), P('push0', 'out', D, FW), P('push1', 'out', D, FW), P('we0', 'out', C, 1), P('we1', 'out', C, 1)]),
  I('pop', 'compute', 'Grant decode + credit return', '[SA] pop winner VC buffer; send one credit upstream per flit leaving', [P('g', 'in', C, 2), P('pop0', 'out', C, 1), P('pop1', 'out', C, 1), P('credit', 'out', C, 2)]),
  I('xmux', 'switch', 'VC mux (2:1)', '[SA] winner VC flit read from its buffer', [P('h0', 'in', D, FW), P('h1', 'in', D, FW), P('sel', 'in', C, 2), P('o', 'out', D, FW)]),
  I('stamp', 'compute', 'Stamp output VC', '[SA] rewrite VC field with the allocated downstream VC', [P('d', 'in', D, FW), P('sel', 'in', C, 2), P('ovc0', 'in', C, 1), P('ovc1', 'in', C, 1), P('o', 'out', D, FW)]),
  I('str', 'register', 'SA/ST stage register', '[SA->ST] pipeline register: the granted flit crosses the crossbar one cycle after the grant (NOC-5)', [P('d', 'in', D, FW), P('q', 'out', D, FW)]),
  I('ovfc', 'control', 'Overflow guard', 'raises ovf if a buffer is full while a flit is being written; credits must make this unreachable (diagnostic)', [P('f0', 'in', C, 1), P('f1', 'in', C, 1), P('ovf', 'out', C, 2)]),
]
const iuN = [
  N('rx', D, FW, [null, 'rx'], [['ff', 'rx']]),
  N('rxv', C, 1, [null, 'rx_v'], [['ff', 'rx_v']]),
  N('flit', D, FW, ['ff', 'flit'], [['dec', 'flit'], ['demux', 'flit']]),
  N('flitv', C, 1, ['ff', 'flit_v'], [['demux', 'v']]),
  N('vcsel', C, 1, ['dec', 'vc'], [['demux', 'sel']]),
  N('coord', C, 8, [null, 'coord'], [['rc0', 'coord'], ['rc1', 'coord']]),
  N('sa_gnt', C, 2, [null, 'sa_gnt'], [['pop', 'g'], ['xmux', 'sel'], ['stamp', 'sel']]),
  N('xm', D, FW, ['xmux', 'o'], [['stamp', 'd']]),
  N('stp', D, FW, ['stamp', 'o'], [['str', 'd']]),
  N('xin', D, FW, ['str', 'q'], [[null, 'xin']]),
  N('credit', C, 2, ['pop', 'credit'], [[null, 'credit_out']]),
  N('ovf', C, 2, ['ovfc', 'ovf'], [[null, 'ovf']]),
]
for (const v of V) {
  iuI.push(
    I(`q${v}`, 'fifo', `VC${v} buffer`, '[BW] 4 flits x 64 b; write when we=1, read (pop) on SA grant; empty/full active high (NOC-1)', [P('push', 'in', D, FW), P('we', 'in', C, 1), P('pop', 'in', C, 1), P('head', 'out', D, FW), P('empty', 'out', C, 1), P('full', 'out', C, 1)]),
    I(`ft${v}`, 'compute', `VC${v} flit type`, '[RC] decode head/body/tail/head-tail of buffer head', [P('h', 'in', D, FW), P('t', 'out', C, 2)]),
    I(`rc${v}`, 'compute', `VC${v} XY route`, '[RC] compare dest (x,y) with router (x,y): X first, then Y, else local; evaluated only when en=1 (NOC-4)', [P('h', 'in', D, FW), P('coord', 'in', C, 8), P('en', 'in', C, 1), P('port', 'out', C, 5)]),
    I(`st${v}`, 'control', `VC${v} state logic`, '[RC/VA/SA] next-state and request logic; context (state 2 b, held out port 5 b, held out VC 1 b) lives in the cx register (NOC-4)', [P('ft', 'in', C, 2), P('rc', 'in', C, 5), P('va_gnt', 'in', C, 2), P('pop', 'in', C, 1), P('empty', 'in', C, 1), P('ctx_in', 'in', C, 8), P('ctx_out', 'out', C, 8), P('rc_en', 'out', C, 1), P('va_req', 'out', C, 5), P('sa_req', 'out', C, 7), P('ovc', 'out', C, 1)]),
    I(`cx${v}`, 'register', `VC${v} state register`, 'state idle/routing/wait-VC/active + held out port + held out VC', [P('d', 'in', C, 8), P('q', 'out', C, 8)]),
  )
  iuN.push(
    N(`push${v}`, D, FW, ['demux', `push${v}`], [[`q${v}`, 'push']]),
    N(`we${v}`, C, 1, ['demux', `we${v}`], [[`q${v}`, 'we']]),
    N(`h${v}`, D, FW, [`q${v}`, 'head'], [[`ft${v}`, 'h'], [`rc${v}`, 'h'], ['xmux', `h${v}`]]),
    N(`empty${v}`, C, 1, [`q${v}`, 'empty'], [[`st${v}`, 'empty']]),
    N(`full${v}`, C, 1, [`q${v}`, 'full'], [['ovfc', `f${v}`]]),
    N(`ftype${v}`, C, 2, [`ft${v}`, 't'], [[`st${v}`, 'ft']]),
    N(`rcp${v}`, C, 5, [`rc${v}`, 'port'], [[`st${v}`, 'rc']]),
    N(`rcen${v}`, C, 1, [`st${v}`, 'rc_en'], [[`rc${v}`, 'en']]),
    N(`pop${v}`, C, 1, ['pop', `pop${v}`], [[`q${v}`, 'pop'], [`st${v}`, 'pop']]),
    N(`ovc${v}`, C, 1, [`st${v}`, 'ovc'], [['stamp', `ovc${v}`]]),
    N(`nctx${v}`, C, 8, [`st${v}`, 'ctx_out'], [[`cx${v}`, 'd']]),
    N(`ctx${v}`, C, 8, [`cx${v}`, 'q'], [[`st${v}`, 'ctx_in']]),
    N(`va_req${v}`, C, 5, [`st${v}`, 'va_req'], [[null, `va_req${v}`]]),
    N(`va_gnt${v}`, C, 2, [null, `va_gnt${v}`], [[`st${v}`, 'va_gnt']]),
    N(`sa_req${v}`, C, 7, [`st${v}`, 'sa_req'], [[null, `sa_req${v}`]]),
  )
}
const iuPorts = [P('rx', 'in', D, FW), P('rx_v', 'in', C, 1), P('coord', 'in', C, 8), P('va_req0', 'out', C, 5), P('va_req1', 'out', C, 5), P('va_gnt0', 'in', C, 2), P('va_gnt1', 'in', C, 2), P('sa_req0', 'out', C, 7), P('sa_req1', 'out', C, 7), P('sa_gnt', 'in', C, 2), P('xin', 'out', D, FW), P('credit_out', 'out', C, 2), P('ovf', 'out', C, 2)]
const iuMod = {
  id: 'InputUnit', name: 'Input unit (per input port, 2 VCs)', ports: iuPorts, instances: iuI, nets: iuN,
  groups: [
    G('g_bw', 'Stage BW: buffer write', 'RX register with link valid, VC decode, demux with write enable, per-VC buffers, overflow guard', ['ff', 'dec', 'demux', 'q0', 'q1', 'ovfc'], 'InputUnit'),
    G('g_rc', 'Stage RC: route computation (head flits)', 'Flit type decode and XY route per VC', ['ft0', 'rc0', 'ft1', 'rc1'], 'InputUnit'),
    G('g_vcs', 'Per-VC state', 'State logic and state register holding route and output VC from head to tail', ['st0', 'cx0', 'st1', 'cx1'], 'InputUnit'),
    G('g_sa', 'Stage SA: grant side', 'Pop, credit return, VC mux, output-VC stamp', ['pop', 'xmux', 'stamp'], 'InputUnit'),
    G('g_st', 'SA/ST pipeline register', 'Flit register between SA and ST', ['str'], 'InputUnit'),
  ],
}

// ---------- OutputUnit ----------
const ouMod = {
  id: 'OutputUnit', name: 'Output unit (per output port)',
  ports: [P('flit', 'in', D, FW), P('grant', 'in', C, 1), P('dec_vc', 'in', C, 2), P('credit_in', 'in', C, 2), P('alloc', 'in', C, 2), P('vc_free', 'out', C, 2), P('cred_ok', 'out', C, 2), P('tx', 'out', D, FW), P('tx_v', 'out', C, 1)],
  instances: [
    I('dec', 'compute', 'Flit decode', '[ST] VC and tail of the flit leaving; valid only with the registered SA grant', [P('flit', 'in', D, FW), P('grant', 'in', C, 1), P('tail', 'out', C, 2)]),
    I('vst', 'control', 'Output VC state', '[VA] free(1)/busy(0) per downstream VC; set busy by VA alloc, cleared when the tail flit leaves', [P('alloc', 'in', C, 2), P('tail', 'in', C, 2), P('free', 'out', C, 2)]),
    I('cred', 'memory', 'Credit counters', '[SA] free-slot count per downstream VC (init 4); -1 on SA grant (dec_vc), +1 on credit; simultaneous inc and dec cancel (NOC-8); ok=1 when count > 0', [P('dec', 'in', C, 2), P('inc', 'in', C, 2), P('ok', 'out', C, 2)]),
    I('tx', 'register', 'TX flit reg', '[LT] link traversal register', [P('d', 'in', D, FW), P('q', 'out', D, FW)]),
    I('txv', 'register', 'TX valid reg', '[LT] link valid bit, registered with the flit', [P('d', 'in', C, 1), P('q', 'out', C, 1)]),
  ],
  nets: [
    N('flit', D, FW, [null, 'flit'], [['dec', 'flit'], ['tx', 'd']]),
    N('grant', C, 1, [null, 'grant'], [['dec', 'grant'], ['txv', 'd']]),
    N('dec_vc', C, 2, [null, 'dec_vc'], [['cred', 'dec']]),
    N('credit_in', C, 2, [null, 'credit_in'], [['cred', 'inc']]),
    N('alloc', C, 2, [null, 'alloc'], [['vst', 'alloc']]),
    N('tail', C, 2, ['dec', 'tail'], [['vst', 'tail']]),
    N('vc_free', C, 2, ['vst', 'free'], [[null, 'vc_free']]),
    N('cred_ok', C, 2, ['cred', 'ok'], [[null, 'cred_ok']]),
    N('tx', D, FW, ['tx', 'q'], [[null, 'tx']]),
    N('tx_v', C, 1, ['txv', 'q'], [[null, 'tx_v']]),
  ],
  groups: [G('g_ou', 'Output VC bookkeeping', 'Output-VC state and credit counters', ['vst', 'cred', 'dec'], 'OutputUnit'), G('g_oult', 'Stage LT', 'TX flit and valid registers', ['tx', 'txv'], 'OutputUnit')],
}

// ---------- VcAlloc (separable, input-first; per-VC request/candidate/grant) ----------
const vaPorts = [], vaI = [], vaN = []
for (const i of idx) {
  vaPorts.push(P(`rq${i}_0`, 'in', C, 5), P(`rq${i}_1`, 'in', C, 5), P(`gnt${i}_0`, 'out', C, 2), P(`gnt${i}_1`, 'out', C, 2), P(`free${i}`, 'in', C, 2), P(`alloc${i}`, 'out', C, 2))
  vaI.push(
    I(`s1_${i}`, 'control', `Stage 1 input ${PORTS[i]}`, '[VA] input-first: per input VC one arbiter picks a free output VC on its requested port; cand per input VC (10 b = one of 10 output VCs); win{j}_{w} (10 b) = grant of output VC (j,w) over the 10 input VCs (NOC-2)', [
      P('rq0', 'in', C, 5), P('rq1', 'in', C, 5), ...idx.map((o) => P(`f${o}`, 'in', C, 2)),
      ...idx.flatMap((o) => V.map((w) => P(`g${o}_${w}`, 'in', C, NV))), P('ptr', 'in', C, 8),
      P('cand0', 'out', C, NV), P('cand1', 'out', C, NV), P('gnt0', 'out', C, 2), P('gnt1', 'out', C, 2), P('nptr', 'out', C, 8)]),
    I(`s2_${i}`, 'control', `Stage 2 output ${PORTS[i]}`, '[VA] output-side arbiter per output VC (10:1 over input VCs); busy VCs are not offered; one 10-bit one-hot grant per output VC', [
      ...idx.flatMap((x) => V.map((u) => P(`c${x}_${u}`, 'in', C, NV))), P('ptr', 'in', C, 8),
      P('gnt0', 'out', C, NV), P('gnt1', 'out', C, NV), P('alloc', 'out', C, 2), P('nptr', 'out', C, 8)]),
    I(`r1_${i}`, 'register', `Stage 1 RR pointers ${PORTS[i]}`, 'round-robin state of the per-input-VC arbiters (NOC-7)', [P('d', 'in', C, 8), P('q', 'out', C, 8)]),
    I(`r2_${i}`, 'register', `Stage 2 RR pointers ${PORTS[i]}`, 'round-robin state of the per-output-VC arbiters (NOC-7)', [P('d', 'in', C, 8), P('q', 'out', C, 8)]),
  )
  vaN.push(
    N(`rq${i}_0`, C, 5, [null, `rq${i}_0`], [[`s1_${i}`, 'rq0']]),
    N(`rq${i}_1`, C, 5, [null, `rq${i}_1`], [[`s1_${i}`, 'rq1']]),
    N(`gnt${i}_0`, C, 2, [`s1_${i}`, 'gnt0'], [[null, `gnt${i}_0`]]),
    N(`gnt${i}_1`, C, 2, [`s1_${i}`, 'gnt1'], [[null, `gnt${i}_1`]]),
    N(`free${i}`, C, 2, [null, `free${i}`], idx.map((x) => [`s1_${x}`, `f${i}`])),
    N(`alloc${i}`, C, 2, [`s2_${i}`, 'alloc'], [[null, `alloc${i}`]]),
    N(`p1n${i}`, C, 8, [`s1_${i}`, 'nptr'], [[`r1_${i}`, 'd']]),
    N(`p1q${i}`, C, 8, [`r1_${i}`, 'q'], [[`s1_${i}`, 'ptr']]),
    N(`p2n${i}`, C, 8, [`s2_${i}`, 'nptr'], [[`r2_${i}`, 'd']]),
    N(`p2q${i}`, C, 8, [`r2_${i}`, 'q'], [[`s2_${i}`, 'ptr']]),
  )
  for (const v of V) vaN.push(
    N(`cand${i}_${v}`, C, NV, [`s1_${i}`, `cand${v}`], idx.map((o) => [`s2_${o}`, `c${i}_${v}`])),
    N(`win${i}_${v}`, C, NV, [`s2_${i}`, `gnt${v}`], idx.map((x) => [`s1_${x}`, `g${i}_${v}`])),
  )
}
const vaMod = { id: 'VcAlloc', name: 'VC allocator (separable, input-first)', ports: vaPorts, instances: vaI, nets: vaN,
  groups: [G('g_va1', 'VA stage 1: per input VC', 'Input-side arbiters and pointers', idx.flatMap((i) => [`s1_${i}`, `r1_${i}`]), 'VcAlloc'), G('g_va2', 'VA stage 2: per output VC', 'Output-side arbiters and pointers', idx.flatMap((i) => [`s2_${i}`, `r2_${i}`]), 'VcAlloc')] }

// ---------- SwAlloc (separable, input-first) ----------
const saPorts = [], saI = [], saN = []
for (const i of idx) {
  saPorts.push(P(`rq${i}_0`, 'in', C, 7), P(`rq${i}_1`, 'in', C, 7), P(`cr${i}`, 'in', C, 2), P(`gnt${i}`, 'out', C, 2), P(`xsel${i}`, 'out', C, 5), P(`gv${i}`, 'out', C, 1), P(`dec${i}`, 'out', C, 2))
  saI.push(
    I(`ia${i}`, 'control', `Input arbiter ${PORTS[i]}`, '[SA] stage 1: v:1 arbiter picks one VC that is active and has a credit; ovc = output VC of the winner', [P('rq0', 'in', C, 7), P('rq1', 'in', C, 7), ...idx.map((o) => P(`cr${o}`, 'in', C, 2)), ...idx.map((o) => P(`g${o}`, 'in', C, 5)), P('ptr', 'in', C, 1), P('oreq', 'out', C, 5), P('gnt', 'out', C, 2), P('xsel', 'out', C, 5), P('ovc', 'out', C, 1), P('nptr', 'out', C, 1)]),
    I(`oa${i}`, 'control', `Output arbiter ${PORTS[i]}`, '[SA] stage 2: 5:1 round-robin arbiter over input ports for this output; dec = one-hot output VC consumed by the winner (credit decrement at SA)', [...idx.map((x) => P(`r${x}`, 'in', C, 5)), ...idx.map((x) => P(`v${x}`, 'in', C, 1)), P('ptr', 'in', C, 3), P('gnt', 'out', C, 5), P('any', 'out', C, 1), P('dec', 'out', C, 2), P('nptr', 'out', C, 3)]),
    I(`iar${i}`, 'register', `Input RR pointer ${PORTS[i]}`, 'last winning VC (NOC-7)', [P('d', 'in', C, 1), P('q', 'out', C, 1)]),
    I(`oar${i}`, 'register', `Output RR pointer ${PORTS[i]}`, 'last winning input port (NOC-7)', [P('d', 'in', C, 3), P('q', 'out', C, 3)]),
  )
  saN.push(
    N(`rq${i}_0`, C, 7, [null, `rq${i}_0`], [[`ia${i}`, 'rq0']]),
    N(`rq${i}_1`, C, 7, [null, `rq${i}_1`], [[`ia${i}`, 'rq1']]),
    N(`cr${i}`, C, 2, [null, `cr${i}`], idx.map((x) => [`ia${x}`, `cr${i}`])),
    N(`oreq${i}`, C, 5, [`ia${i}`, 'oreq'], idx.map((o) => [`oa${o}`, `r${i}`])),
    N(`iovc${i}`, C, 1, [`ia${i}`, 'ovc'], idx.map((o) => [`oa${o}`, `v${i}`])),
    N(`ogn${i}`, C, 5, [`oa${i}`, 'gnt'], idx.map((x) => [`ia${x}`, `g${i}`])),
    N(`gnt${i}`, C, 2, [`ia${i}`, 'gnt'], [[null, `gnt${i}`]]),
    N(`xsel${i}`, C, 5, [`ia${i}`, 'xsel'], [[null, `xsel${i}`]]),
    N(`gv${i}`, C, 1, [`oa${i}`, 'any'], [[null, `gv${i}`]]),
    N(`dec${i}`, C, 2, [`oa${i}`, 'dec'], [[null, `dec${i}`]]),
    N(`ipn${i}`, C, 1, [`ia${i}`, 'nptr'], [[`iar${i}`, 'd']]),
    N(`ipq${i}`, C, 1, [`iar${i}`, 'q'], [[`ia${i}`, 'ptr']]),
    N(`opn${i}`, C, 3, [`oa${i}`, 'nptr'], [[`oar${i}`, 'd']]),
    N(`opq${i}`, C, 3, [`oar${i}`, 'q'], [[`oa${i}`, 'ptr']]),
  )
}
const saMod = { id: 'SwAlloc', name: 'Switch allocator (separable, input-first)', ports: saPorts, instances: saI, nets: saN,
  groups: [G('g_sa1', 'SA stage 1: per input port', 'Input-side VC arbiters and pointers', idx.flatMap((i) => [`ia${i}`, `iar${i}`]), 'SwAlloc'), G('g_sa2', 'SA stage 2: per output port', 'Output-side port arbiters and pointers', idx.flatMap((i) => [`oa${i}`, `oar${i}`]), 'SwAlloc')] }

// ---------- NOC5 top ----------
const top = { id: 'NOC5', name: '5-port VC mesh router (2 VCs, credit flow control)', ports: [P('coord_in', 'in', C, 8)], instances: [], nets: [], groups: [] }
top.instances.push(I('coord', 'register', 'Router coordinate', 'static (x,y) strap from config; feeds every RC unit', [P('d', 'in', C, 8), P('q', 'out', C, 8)]))
top.nets.push(N('coord_in', C, 8, [null, 'coord_in'], [['coord', 'd']]), N('coord', C, 8, ['coord', 'q'], idx.map((i) => [`iu${PORTS[i]}`, 'coord'])))
const vaInst = I('va', 'module', 'VC allocator', '[VA] separable input-first; allocates an output VC per packet (head flit)', vaPorts, { module_ref: 'VcAlloc' })
const saInst = I('sa', 'module', 'Switch allocator', '[SA] separable input-first; per-flit grants, needs credit', saPorts, { module_ref: 'SwAlloc' })
const xbar = I('xbar', 'switch', 'Crossbar 5x5', '[ST] 5 inputs x 5 outputs, one input per port; select from SA, registered one cycle (stage SA->ST)', [...idx.map((i) => P(`in${i}`, 'in', D, FW)), ...idx.map((i) => P(`s${i}`, 'in', C, 5)), ...idx.map((i) => P(`out${i}`, 'out', D, FW))])
top.instances.push(vaInst, saInst, xbar)
for (const i of idx) {
  const p = PORTS[i]
  top.ports.push(P(`rx${p}`, 'in', D, FW), P(`rxv${p}`, 'in', C, 1), P(`tx${p}`, 'out', D, FW), P(`txv${p}`, 'out', C, 1), P(`cin${p}`, 'in', C, 2), P(`cout${p}`, 'out', C, 2), P(`ovf${p}`, 'out', C, 2))
  top.instances.push(
    I(`iu${p}`, 'module', `${p} input unit`, '2 VC x 4 flits; stages BW, RC (VA/SA requests)', iuPorts, { module_ref: 'InputUnit' }),
    I(`ou${p}`, 'module', `${p} output unit`, 'output VC state, credit counters, LT register', ouMod.ports, { module_ref: 'OutputUnit' }),
    I(`sxr${p}`, 'register', `${p} crossbar select reg`, '[SA->ST] crossbar select registered with the flit', [P('d', 'in', C, 5), P('q', 'out', C, 5)]),
    I(`gvr${p}`, 'register', `${p} grant reg`, '[SA->ST] output grant registered with the flit', [P('d', 'in', C, 1), P('q', 'out', C, 1)]),
  )
  top.nets.push(
    N(`rx${p}`, D, FW, [null, `rx${p}`], [[`iu${p}`, 'rx']]),
    N(`rxv${p}`, C, 1, [null, `rxv${p}`], [[`iu${p}`, 'rx_v']]),
    N(`tx${p}`, D, FW, [`ou${p}`, 'tx'], [[null, `tx${p}`]]),
    N(`txv${p}`, C, 1, [`ou${p}`, 'tx_v'], [[null, `txv${p}`]]),
    N(`cin${p}`, C, 2, [null, `cin${p}`], [[`ou${p}`, 'credit_in']]),
    N(`cout${p}`, C, 2, [`iu${p}`, 'credit_out'], [[null, `cout${p}`]]),
    N(`ovf${p}`, C, 2, [`iu${p}`, 'ovf'], [[null, `ovf${p}`]]),
    ...V.map((v) => N(`vareq${p}_${v}`, C, 5, [`iu${p}`, `va_req${v}`], [['va', `rq${i}_${v}`]])),
    ...V.map((v) => N(`vagnt${p}_${v}`, C, 2, ['va', `gnt${i}_${v}`], [[`iu${p}`, `va_gnt${v}`]])),
    ...V.map((v) => N(`sareq${p}_${v}`, C, 7, [`iu${p}`, `sa_req${v}`], [['sa', `rq${i}_${v}`]])),
    N(`vfree${p}`, C, 2, [`ou${p}`, 'vc_free'], [['va', `free${i}`]]),
    N(`valloc${p}`, C, 2, ['va', `alloc${i}`], [[`ou${p}`, 'alloc']]),
    N(`crok${p}`, C, 2, [`ou${p}`, 'cred_ok'], [['sa', `cr${i}`]]),
    N(`sagnt${p}`, C, 2, ['sa', `gnt${i}`], [[`iu${p}`, 'sa_gnt']]),
    N(`sadec${p}`, C, 2, ['sa', `dec${i}`], [[`ou${p}`, 'dec_vc']]),
    N(`xsel${p}`, C, 5, ['sa', `xsel${i}`], [[`sxr${p}`, 'd']]),
    N(`xselr${p}`, C, 5, [`sxr${p}`, 'q'], [['xbar', `s${i}`]]),
    N(`gv${p}`, C, 1, ['sa', `gv${i}`], [[`gvr${p}`, 'd']]),
    N(`gvr${p}`, C, 1, [`gvr${p}`, 'q'], [[`ou${p}`, 'grant']]),
    N(`xin${p}`, D, FW, [`iu${p}`, 'xin'], [['xbar', `in${i}`]]),
    N(`xo${p}`, D, FW, ['xbar', `out${i}`], [[`ou${p}`, 'flit']]),
  )
}
top.groups.push(
  G('g_in', 'Input units (stages BW, RC)', 'Per-port input buffers, VC state and route computation', PORTS.map((p) => `iu${p}`), 'NOC5'),
  G('g_alloc', 'Allocators (stages VA, SA)', 'VC allocator and switch allocator, each separable', ['va', 'sa', 'coord'], 'NOC5'),
  G('g_out', 'Output units (stage LT, credits)', 'Per-port output VC state and credit counters', PORTS.map((p) => `ou${p}`), 'NOC5'),
  G('g_xbar', 'Crossbar (stage ST)', 'Switch traversal with registered select and grant', ['xbar', ...PORTS.flatMap((p) => [`sxr${p}`, `gvr${p}`])], 'NOC5'),
)
const circuit = {
  schema_version: '0.1', revision: 'noc5v2-2',
  source: 'Research-based Claude fixture r2; see examples/noc5-v2-r2/understanding.md and r2-changes.md (Dally/Towles-style VC router, Peh-Dally speculative router model read by the reviewer, Mullins ISCA 2004)',
  assumptions: [
    '5 ports N/E/S/W/L, 2 VCs per port, 4-flit buffer per VC, 64-bit flits with header fields: type (2 b), VC (1 b), destination x,y (assumed 4 b each).',
    'Deterministic XY routing; router coordinate arrives on port coord_in as an 8-bit strap (x,y). No lookahead routing.',
    'Input-first separable VC allocator and switch allocator, non-speculative. Pipeline BW/RC, VA, SA, ST, LT. SA and ST are separated by a pipeline register (flit register in the input unit, registered crossbar select and registered output grant); VA is head-flit only, SA per flit.',
    'Link carries a valid bit (rx_v, tx_v) alongside the flit; the buffer write enable is link valid AND VC select; buffers expose empty and full (active high); a full buffer on write raises ovf (credits should make that unreachable).',
    'Credit flow control: one credit (2 b, one-hot VC) per flit leaving an input buffer; the output unit counter starts at 4 per VC, is decremented at SA grant (so the next SA sees it) and incremented on credit; a simultaneous inc and dec cancel.',
    'VA is per VC: a candidate per input VC (10 b over the 10 output VCs) and one 10-bit grant vector per output VC. Round-robin pointers are explicit registers for every arbiter.',
    'Packet-level VC hold: VC state keeps output port and output VC until the tail flit leaves; the state register holds them; VA stage 2 offers only free output VCs. RC is evaluated only when the state logic asserts rc_en (state routing).',
    'Control nets are modelled and hidden in drawings. Clock and reset are omitted. Output VC is stamped into the flit VC field at the input unit.',
    'Not shown: speculative switch allocation, bypass, injection/ejection logic beyond the local port, SA lock to keep the crossbar for a whole packet (SA is per flit).',
  ],
  top_module_id: 'NOC5', modules: [top, iuMod, ouMod, vaMod, saMod],
}
mkdirSync('examples/noc5-v2-r2', { recursive: true })
writeFileSync('examples/noc5-v2-r2/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
writeFileSync('examples/noc5-v2-r2/operations.json', JSON.stringify({
  HeadFlitWtoE: [['rxW', 'Head flit enters W input (BW; RC, VA, SA run on hidden control nets)'], ['xinW', 'Flit from the SA/ST register to the crossbar input (ST)'], ['xoE', 'Crossbar output E'], ['txE', 'Link traversal (LT)']],
  ParallelNtoSWtoE: [['rxN rxW', 'Two inputs, different outputs'], ['xinN xinW', 'Both cross at once'], ['xoS xoE', 'Two grants'], ['txS txE', 'Concurrent launch']],
  ContendNWforE: [['rxN rxW', 'Both want output E'], ['xinW', 'SA output arbiter E grants W; N retries'], ['xoE', 'Winner at output E'], ['txE', 'Flit leaves on E']],
}, null, 2) + '\n')
const rb = (q, net, from, to, width) => ({ q, net, from, to, width })
writeFileSync('examples/noc5-v2-r2/readback.json', JSON.stringify({
  circuit: 'noc5-v2-r2',
  note: 'Answers are derived from circuit.json (top module NOC5). A reviewer must answer each question from the picture alone.',
  questions: [
    rb('What carries the flit from the W link into the W input unit?', 'rxW', 'rxW (boundary)', 'iuW.rx', 64),
    rb('What carries the link valid bit into the W input unit?', 'rxvW', 'rxvW (boundary)', 'iuW.rx_v', 1),
    rb('Where does VC0 of the N input unit send its VC allocation request?', 'vareqN_0', 'iuN.va_req0', 'va.rq0_0', 5),
    rb('What feeds the E output unit credit counters from outside the router?', 'cinE', 'cinE (boundary)', 'ouE.credit_in', 2),
    rb('Where does the W input unit credit return go?', 'coutW', 'iuW.credit_out', 'coutW (boundary)', 2),
    rb('Where does the switch allocator get the credit-available signal for output S?', 'crokS', 'ouS.cred_ok', 'sa.cr2', 2),
    rb('What decrements the E output credit counters?', 'sadecE', 'sa.dec1', 'ouE.dec_vc', 2),
    rb('What drives the crossbar select for input L, and through what?', 'xselL', 'sa.xsel4', 'sxrL.d', 5),
    rb('What feeds the crossbar select input s4?', 'xselrL', 'sxrL.q', 'xbar.s4', 5),
    rb('Which wire carries the registered output grant to the E output unit?', 'gvrE', 'gvrE.q', 'ouE.grant', 1),
    rb('Where does the router coordinate come from before reaching the input units?', 'coord_in', 'coord_in (boundary)', 'coord.d', 8),
    rb('Which wire carries crossbar output W to the W output unit?', 'xoW', 'xbar.out3', 'ouW.flit', 64),
    rb('What carries the link valid bit out of the E output unit?', 'txvE', 'ouE.tx_v', 'txvE (boundary)', 1),
  ],
}, null, 2) + '\n')
const cnt = (m) => `${m.id}: ${m.instances.length} inst, ${m.nets.length} nets, ${m.ports.length} ports`
console.log(circuit.modules.map(cnt).join('\n'))
