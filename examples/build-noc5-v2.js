// 5-port VC mesh router rebuilt from research: see examples/noc5-v2/understanding.md.
// Claude-authored; widths are parameter choices (64-bit flit, 2 VCs, 4-flit buffers). No timing claimed.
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

// ---------- InputUnit ----------
const iuI = [
  I('ff', 'register', 'RX flit reg', '[BW] buffer write stage register', [P('rx', 'in', D, FW), P('flit', 'out', D, FW)]),
  I('dec', 'compute', 'VC field decode', '[BW] reads VC id from flit header', [P('flit', 'in', D, FW), P('vc', 'out', C, 1)]),
  I('demux', 'switch', 'VC demux', '[BW] write flit into the buffer of its VC', [P('flit', 'in', D, FW), P('sel', 'in', C, 1), P('push0', 'out', D, FW), P('push1', 'out', D, FW)]),
  I('pop', 'compute', 'Grant decode + credit return', '[SA] pop winner VC buffer; send one credit upstream per flit leaving', [P('g', 'in', C, 2), P('pop0', 'out', C, 1), P('pop1', 'out', C, 1), P('credit', 'out', C, 2)]),
  I('xmux', 'switch', 'VC mux (2:1)', '[SA/ST] winner VC flit to the single crossbar input', [P('h0', 'in', D, FW), P('h1', 'in', D, FW), P('sel', 'in', C, 2), P('o', 'out', D, FW)]),
  I('stamp', 'compute', 'Stamp output VC', '[ST] rewrite VC field with the allocated downstream VC', [P('d', 'in', D, FW), P('sel', 'in', C, 2), P('ovc0', 'in', C, 1), P('ovc1', 'in', C, 1), P('o', 'out', D, FW)]),
]
const iuN = [
  N('rx', D, FW, [null, 'rx'], [['ff', 'rx']]),
  N('flit', D, FW, ['ff', 'flit'], [['dec', 'flit'], ['demux', 'flit']]),
  N('vcsel', C, 1, ['dec', 'vc'], [['demux', 'sel']]),
  N('coord', C, 8, [null, 'coord'], [['rc0', 'coord'], ['rc1', 'coord']]),
  N('sa_gnt', C, 2, [null, 'sa_gnt'], [['pop', 'g'], ['xmux', 'sel'], ['stamp', 'sel']]),
  N('xm', D, FW, ['xmux', 'o'], [['stamp', 'd']]),
  N('xin', D, FW, ['stamp', 'o'], [[null, 'xin']]),
  N('credit', C, 2, ['pop', 'credit'], [[null, 'credit_out']]),
]
for (const v of V) {
  iuI.push(
    I(`q${v}`, 'fifo', `VC${v} buffer`, '[BW] 4 flits x 64 b', [P('push', 'in', D, FW), P('pop', 'in', C, 1), P('head', 'out', D, FW)]),
    I(`ft${v}`, 'compute', `VC${v} flit type`, '[RC] decode head/body/tail/head-tail of buffer head', [P('h', 'in', D, FW), P('t', 'out', C, 2)]),
    I(`rc${v}`, 'compute', `VC${v} XY route`, '[RC] compare dest (x,y) with router (x,y): X first, then Y, else local', [P('h', 'in', D, FW), P('coord', 'in', C, 8), P('port', 'out', C, 5)]),
    I(`st${v}`, 'control', `VC${v} state`, '[RC/VA/SA] idle > routing > wait-VC > active; holds out port + out VC from head to tail', [P('ft', 'in', C, 2), P('rc', 'in', C, 5), P('va_gnt', 'in', C, 2), P('pop', 'in', C, 1), P('va_req', 'out', C, 5), P('sa_req', 'out', C, 7), P('ovc', 'out', C, 1)]),
  )
  iuN.push(
    N(`push${v}`, D, FW, ['demux', `push${v}`], [[`q${v}`, 'push']]),
    N(`h${v}`, D, FW, [`q${v}`, 'head'], [[`ft${v}`, 'h'], [`rc${v}`, 'h'], ['xmux', `h${v}`]]),
    N(`ftype${v}`, C, 2, [`ft${v}`, 't'], [[`st${v}`, 'ft']]),
    N(`rcp${v}`, C, 5, [`rc${v}`, 'port'], [[`st${v}`, 'rc']]),
    N(`pop${v}`, C, 1, ['pop', `pop${v}`], [[`q${v}`, 'pop'], [`st${v}`, 'pop']]),
    N(`ovc${v}`, C, 1, [`st${v}`, 'ovc'], [['stamp', `ovc${v}`]]),
    N(`va_req${v}`, C, 5, [`st${v}`, 'va_req'], [[null, `va_req${v}`]]),
    N(`va_gnt${v}`, C, 2, [null, `va_gnt${v}`], [[`st${v}`, 'va_gnt']]),
    N(`sa_req${v}`, C, 7, [`st${v}`, 'sa_req'], [[null, `sa_req${v}`]]),
  )
}
const iuPorts = [P('rx', 'in', D, FW), P('coord', 'in', C, 8), P('va_req0', 'out', C, 5), P('va_req1', 'out', C, 5), P('va_gnt0', 'in', C, 2), P('va_gnt1', 'in', C, 2), P('sa_req0', 'out', C, 7), P('sa_req1', 'out', C, 7), P('sa_gnt', 'in', C, 2), P('xin', 'out', D, FW), P('credit_out', 'out', C, 2)]
const iuMod = {
  id: 'InputUnit', name: 'Input unit (per input port, 2 VCs)', ports: iuPorts, instances: iuI, nets: iuN,
  groups: [
    G('g_bw', 'Stage BW: buffer write', 'RX register, VC decode, demux and per-VC buffers', ['ff', 'dec', 'demux', 'q0', 'q1'], 'InputUnit'),
    G('g_rc', 'Stage RC: route computation (head flits)', 'Flit type decode and XY route per VC', ['ft0', 'rc0', 'ft1', 'rc1'], 'InputUnit'),
    G('g_vcs', 'Per-VC state', 'Packet-level VC state machines holding route and output VC from head to tail', ['st0', 'st1'], 'InputUnit'),
    G('g_sa', 'Stage SA/ST: grant side', 'Pop, credit return, VC mux, output-VC stamp', ['pop', 'xmux', 'stamp'], 'InputUnit'),
  ],
}

// ---------- OutputUnit ----------
const ouMod = {
  id: 'OutputUnit', name: 'Output unit (per output port)',
  ports: [P('flit', 'in', D, FW), P('grant', 'in', C, 1), P('credit_in', 'in', C, 2), P('alloc', 'in', C, 2), P('vc_free', 'out', C, 2), P('cred_ok', 'out', C, 2), P('tx', 'out', D, FW)],
  instances: [
    I('dec', 'compute', 'Flit decode', '[ST] VC and head/tail of the flit leaving; valid only with SA grant', [P('flit', 'in', D, FW), P('grant', 'in', C, 1), P('sent', 'out', C, 2), P('tail', 'out', C, 2)]),
    I('vst', 'control', 'Output VC state', '[VA] free/busy per downstream VC; set by VA, cleared when the tail flit leaves', [P('alloc', 'in', C, 2), P('tail', 'in', C, 2), P('free', 'out', C, 2)]),
    I('cred', 'memory', 'Credit counters', '[SA] free-slot count per downstream VC (init 4); -1 on send, +1 on credit', [P('dec', 'in', C, 2), P('inc', 'in', C, 2), P('ok', 'out', C, 2)]),
    I('tx', 'register', 'TX flit reg', '[LT] link traversal register', [P('d', 'in', D, FW), P('q', 'out', D, FW)]),
  ],
  nets: [
    N('flit', D, FW, [null, 'flit'], [['dec', 'flit'], ['tx', 'd']]),
    N('grant', C, 1, [null, 'grant'], [['dec', 'grant']]),
    N('credit_in', C, 2, [null, 'credit_in'], [['cred', 'inc']]),
    N('alloc', C, 2, [null, 'alloc'], [['vst', 'alloc']]),
    N('sent', C, 2, ['dec', 'sent'], [['cred', 'dec']]),
    N('tail', C, 2, ['dec', 'tail'], [['vst', 'tail']]),
    N('vc_free', C, 2, ['vst', 'free'], [[null, 'vc_free']]),
    N('cred_ok', C, 2, ['cred', 'ok'], [[null, 'cred_ok']]),
    N('tx', D, FW, ['tx', 'q'], [[null, 'tx']]),
  ],
  groups: [G('g_ou', 'Output VC bookkeeping', 'Output-VC state and credit counters', ['vst', 'cred', 'dec'], 'OutputUnit')],
}

// ---------- VcAlloc (separable, input-first) ----------
const vaPorts = [], vaI = [], vaN = []
for (const i of idx) {
  vaPorts.push(P(`rq${i}_0`, 'in', C, 5), P(`rq${i}_1`, 'in', C, 5), P(`gnt${i}_0`, 'out', C, 2), P(`gnt${i}_1`, 'out', C, 2), P(`free${i}`, 'in', C, 2), P(`alloc${i}`, 'out', C, 2))
  vaI.push(
    I(`s1_${i}`, 'control', `Stage 1 input ${PORTS[i]}`, '[VA] input-first: one arbiter per input VC picks a free VC on its requested output port', [P('rq0', 'in', C, 5), P('rq1', 'in', C, 5), ...idx.map((o) => P(`f${o}`, 'in', C, 2)), ...idx.map((o) => P(`g${o}`, 'in', C, 10)), P('cand', 'out', C, 10), P('gnt0', 'out', C, 2), P('gnt1', 'out', C, 2)]),
    I(`s2_${i}`, 'control', `Stage 2 output ${PORTS[i]}`, '[VA] output-side arbiter per output VC (10:1 over input VCs); busy VCs are not offered', [...idx.map((x) => P(`c${x}`, 'in', C, 10)), P('gnt', 'out', C, 10), P('alloc', 'out', C, 2)]),
  )
  vaN.push(
    N(`rq${i}_0`, C, 5, [null, `rq${i}_0`], [[`s1_${i}`, 'rq0']]),
    N(`rq${i}_1`, C, 5, [null, `rq${i}_1`], [[`s1_${i}`, 'rq1']]),
    N(`gnt${i}_0`, C, 2, [`s1_${i}`, 'gnt0'], [[null, `gnt${i}_0`]]),
    N(`gnt${i}_1`, C, 2, [`s1_${i}`, 'gnt1'], [[null, `gnt${i}_1`]]),
    N(`free${i}`, C, 2, [null, `free${i}`], idx.map((x) => [`s1_${x}`, `f${i}`])),
    N(`cand${i}`, C, 10, [`s1_${i}`, 'cand'], idx.map((o) => [`s2_${o}`, `c${i}`])),
    N(`win${i}`, C, 10, [`s2_${i}`, 'gnt'], idx.map((x) => [`s1_${x}`, `g${i}`])),
    N(`alloc${i}`, C, 2, [`s2_${i}`, 'alloc'], [[null, `alloc${i}`]]),
  )
}
const vaMod = { id: 'VcAlloc', name: 'VC allocator (separable, input-first)', ports: vaPorts, instances: vaI, nets: vaN,
  groups: [G('g_va1', 'VA stage 1: per input VC', 'Input-side arbiters', idx.map((i) => `s1_${i}`), 'VcAlloc'), G('g_va2', 'VA stage 2: per output VC', 'Output-side arbiters', idx.map((i) => `s2_${i}`), 'VcAlloc')] }

// ---------- SwAlloc (separable, input-first) ----------
const saPorts = [], saI = [], saN = []
for (const i of idx) {
  saPorts.push(P(`rq${i}_0`, 'in', C, 7), P(`rq${i}_1`, 'in', C, 7), P(`cr${i}`, 'in', C, 2), P(`gnt${i}`, 'out', C, 2), P(`xsel${i}`, 'out', C, 5), P(`gv${i}`, 'out', C, 1))
  saI.push(
    I(`ia${i}`, 'control', `Input arbiter ${PORTS[i]}`, '[SA] stage 1: v:1 arbiter picks one VC that is active and has a credit', [P('rq0', 'in', C, 7), P('rq1', 'in', C, 7), ...idx.map((o) => P(`cr${o}`, 'in', C, 2)), ...idx.map((o) => P(`g${o}`, 'in', C, 5)), P('oreq', 'out', C, 5), P('gnt', 'out', C, 2), P('xsel', 'out', C, 5)]),
    I(`oa${i}`, 'control', `Output arbiter ${PORTS[i]}`, '[SA] stage 2: 5:1 round-robin arbiter over input ports for this output', [...idx.map((x) => P(`r${x}`, 'in', C, 5)), P('gnt', 'out', C, 5), P('any', 'out', C, 1)]),
  )
  saN.push(
    N(`rq${i}_0`, C, 7, [null, `rq${i}_0`], [[`ia${i}`, 'rq0']]),
    N(`rq${i}_1`, C, 7, [null, `rq${i}_1`], [[`ia${i}`, 'rq1']]),
    N(`cr${i}`, C, 2, [null, `cr${i}`], idx.map((x) => [`ia${x}`, `cr${i}`])),
    N(`oreq${i}`, C, 5, [`ia${i}`, 'oreq'], idx.map((o) => [`oa${o}`, `r${i}`])),
    N(`ogn${i}`, C, 5, [`oa${i}`, 'gnt'], idx.map((x) => [`ia${x}`, `g${i}`])),
    N(`gnt${i}`, C, 2, [`ia${i}`, 'gnt'], [[null, `gnt${i}`]]),
    N(`xsel${i}`, C, 5, [`ia${i}`, 'xsel'], [[null, `xsel${i}`]]),
    N(`gv${i}`, C, 1, [`oa${i}`, 'any'], [[null, `gv${i}`]]),
  )
}
const saMod = { id: 'SwAlloc', name: 'Switch allocator (separable, input-first)', ports: saPorts, instances: saI, nets: saN,
  groups: [G('g_sa1', 'SA stage 1: per input port', 'Input-side VC arbiters', idx.map((i) => `ia${i}`), 'SwAlloc'), G('g_sa2', 'SA stage 2: per output port', 'Output-side port arbiters', idx.map((i) => `oa${i}`), 'SwAlloc')] }

// ---------- NOC5 top ----------
const top = { id: 'NOC5', name: '5-port VC mesh router (2 VCs, credit flow control)', ports: [P('coord_in', 'in', C, 8)], instances: [], nets: [], groups: [] }
top.instances.push(I('coord', 'register', 'Router coordinate', 'static (x,y) strap from config; feeds every RC unit', [P('d', 'in', C, 8), P('q', 'out', C, 8)]))
top.nets.push(N('coord_in', C, 8, [null, 'coord_in'], [['coord', 'd']]), N('coord', C, 8, ['coord', 'q'], idx.map((i) => [`iu${PORTS[i]}`, 'coord'])))
const vaInst = I('va', 'module', 'VC allocator', '[VA] separable input-first; allocates an output VC per packet (head flit)', vaPorts, { module_ref: 'VcAlloc' })
const saInst = I('sa', 'module', 'Switch allocator', '[SA] separable input-first; per-flit grants, needs credit', saPorts, { module_ref: 'SwAlloc' })
const xbar = I('xbar', 'switch', 'Crossbar 5x5', '[ST] 5 inputs x 5 outputs, one input per port; select from SA', [...idx.map((i) => P(`in${i}`, 'in', D, FW)), ...idx.map((i) => P(`s${i}`, 'in', C, 5)), ...idx.map((i) => P(`out${i}`, 'out', D, FW))])
top.instances.push(vaInst, saInst, xbar)
for (const i of idx) {
  const p = PORTS[i]
  top.ports.push(P(`rx${p}`, 'in', D, FW), P(`tx${p}`, 'out', D, FW), P(`cin${p}`, 'in', C, 2), P(`cout${p}`, 'out', C, 2))
  top.instances.push(
    I(`iu${p}`, 'module', `${p} input unit`, '2 VC x 4 flits; stages BW, RC (VA/SA requests)', iuPorts, { module_ref: 'InputUnit' }),
    I(`ou${p}`, 'module', `${p} output unit`, 'output VC state, credit counters, LT register', ouMod.ports, { module_ref: 'OutputUnit' }),
  )
  top.nets.push(
    N(`rx${p}`, D, FW, [null, `rx${p}`], [[`iu${p}`, 'rx']]),
    N(`tx${p}`, D, FW, [`ou${p}`, 'tx'], [[null, `tx${p}`]]),
    N(`cin${p}`, C, 2, [null, `cin${p}`], [[`ou${p}`, 'credit_in']]),
    N(`cout${p}`, C, 2, [`iu${p}`, 'credit_out'], [[null, `cout${p}`]]),
    ...V.map((v) => N(`vareq${p}_${v}`, C, 5, [`iu${p}`, `va_req${v}`], [['va', `rq${i}_${v}`]])),
    ...V.map((v) => N(`vagnt${p}_${v}`, C, 2, ['va', `gnt${i}_${v}`], [[`iu${p}`, `va_gnt${v}`]])),
    ...V.map((v) => N(`sareq${p}_${v}`, C, 7, [`iu${p}`, `sa_req${v}`], [['sa', `rq${i}_${v}`]])),
    N(`vfree${p}`, C, 2, [`ou${p}`, 'vc_free'], [['va', `free${i}`]]),
    N(`valloc${p}`, C, 2, ['va', `alloc${i}`], [[`ou${p}`, 'alloc']]),
    N(`crok${p}`, C, 2, [`ou${p}`, 'cred_ok'], [['sa', `cr${i}`]]),
    N(`sagnt${p}`, C, 2, ['sa', `gnt${i}`], [[`iu${p}`, 'sa_gnt']]),
    N(`xsel${p}`, C, 5, ['sa', `xsel${i}`], [['xbar', `s${i}`]]),
    N(`gv${p}`, C, 1, ['sa', `gv${i}`], [[`ou${p}`, 'grant']]),
    N(`xin${p}`, D, FW, [`iu${p}`, 'xin'], [['xbar', `in${i}`]]),
    N(`xo${p}`, D, FW, ['xbar', `out${i}`], [[`ou${p}`, 'flit']]),
  )
}
top.groups.push(
  G('g_in', 'Input units (stages BW, RC)', 'Per-port input buffers, VC state and route computation', PORTS.map((p) => `iu${p}`), 'NOC5'),
  G('g_alloc', 'Allocators (stages VA, SA)', 'VC allocator and switch allocator, each separable', ['va', 'sa', 'coord'], 'NOC5'),
  G('g_out', 'Output units (stage LT, credits)', 'Per-port output VC state and credit counters', PORTS.map((p) => `ou${p}`), 'NOC5'),
  G('g_xbar', 'Crossbar (stage ST)', 'Switch traversal', ['xbar'], 'NOC5'),
)
const circuit = {
  schema_version: '0.1', revision: 'noc5v2-1',
  source: 'Research-based Claude fixture; see examples/noc5-v2/understanding.md (Dally/Towles-style VC router, Peh-Dally speculative router model, Garnet/gem5 doc)',
  assumptions: [
    '5 ports N/E/S/W/L, 2 VCs per port, 4-flit buffer per VC, 64-bit flits with header fields: type (2 b), VC (1 b), destination x,y (assumed 4 b each).',
    'Deterministic XY routing; router coordinate arrives on port coord_in as an 8-bit strap (x,y). No lookahead routing.',
    'Input-first separable VC allocator and switch allocator, non-speculative. Pipeline BW/RC, VA, SA, ST, LT (stage tags are in instance detail and groups); VA is head-flit only, SA per flit.',
    'Credit flow control: one credit (2 b, one-hot VC) per flit leaving an input buffer; output unit counters start at 4 per VC.',
    'Packet-level VC hold: VC state keeps output port and output VC until the tail flit leaves; VA stage 2 offers only free output VCs.',
    'Control nets (requests, grants, selects, credits, state) exist with widths and are hidden in drawings. Clock and reset are omitted. Output VC is stamped into the flit VC field at the input unit.',
    'Not shown: speculative switch allocation, bypass, injection/ejection logic beyond the local port, SA lock to keep the crossbar for a whole packet (SA is per-flit).',
  ],
  top_module_id: 'NOC5', modules: [top, iuMod, ouMod, vaMod, saMod],
}
mkdirSync('examples/noc5-v2', { recursive: true })
writeFileSync('examples/noc5-v2/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
writeFileSync('examples/noc5-v2/operations.json', JSON.stringify({
HeadFlitWtoE: [['rxW', 'Head flit enters W input (BW; RC, VA, SA run on hidden control nets)'], ['xinW', 'Flit to crossbar input (ST)'], ['xoE', 'Crossbar output E'], ['txE', 'Link traversal (LT)']],  ParallelNtoSWtoE: [['rxN rxW', 'Two inputs, different outputs'], ['xinN xinW', 'Both cross at once'], ['xoS xoE', 'Two grants'], ['txS txE', 'Concurrent launch']],  ContendNWforE: [['rxN rxW', 'Both want output E'], ['xinW', 'SA output arbiter E grants W; N retries'], ['xoE', 'Winner at output E'], ['txE', 'Flit leaves on E']],
}, null, 2) + '\n')
const rb = (q, net, from, to, width) => ({ q, net, from, to, width })
writeFileSync('examples/noc5-v2/readback.json', JSON.stringify({
  circuit: 'noc5-v2',
  note: 'Answers are derived from circuit.json (top module NOC5). A reviewer must answer each question from the picture alone.',
  questions: [
    rb('What carries the flit from the W link into the W input unit?', 'rxW', 'rxW (boundary)', 'iuW.rx', 64),
    rb('Where does VC0 of the N input unit send its VC allocation request?', 'vareqN_0', 'iuN.va_req0', 'va.rq0_0', 5),
    rb('What feeds the E output unit credit counters from outside the router?', 'cinE', 'cinE (boundary)', 'ouE.credit_in', 2),
    rb('Where does the W input unit credit return go?', 'coutW', 'iuW.credit_out', 'coutW (boundary)', 2),
    rb('Where does the switch allocator get the credit-available signal for output S?', 'crokS', 'ouS.cred_ok', 'sa.cr2', 2),
    rb('What drives the crossbar select for input L?', 'xselL', 'sa.xsel4', 'xbar.s4', 5),
    rb('Where does the router coordinate come from before reaching the input units?', 'coord_in', 'coord_in (boundary)', 'coord.d', 8),
    rb('Which wire carries crossbar output W to the W output unit?', 'xoW', 'xbar.out3', 'ouW.flit', 64),
  ],
}, null, 2) + '\n')
const cnt = (m) => `${m.id}: ${m.instances.length} inst, ${m.nets.length} nets, ${m.ports.length} ports`
console.log(circuit.modules.map(cnt).join('\n'))
