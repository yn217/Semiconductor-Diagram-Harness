# Understanding (r2): 5-port mesh router with virtual channels and credit flow control

Written per docs/35 section 0.5 before the IR (`circuit.json`, built by `examples/build-noc5-v2-r2.js (r1 kept in examples/noc5-v2)`). Claims tagged [S#]; untagged claims are my inference or textbook knowledge and say so. Replaces the fixture `examples/noc5` (see docs/circuit-audit.md, NOC5 section).

## 1. Purpose and what the designer wants to check

A mesh router moves flits (flow-control units of a packet) between four neighbours (N, E, S, W) and a local port, using virtual channels (VCs) to share each physical link among independent packets and credit-based flow control to avoid buffer overflow [S1, S2, S4]. A designer looking at the picture wants to check:

1. Per input port, buffers per VC and the per-VC state (idle, routing, waiting for VC, active; chosen output port and output VC) [S4, S5].
2. Where route computation (RC) happens, on head flits only, and which coordinate it compares against (XY dimension-order).
3. That VC allocation (VA, once per packet) and switch allocation (SA, once per flit) are separate allocators, each separable: a first stage of arbiters and a second stage of arbiters [S1, S2].
4. That the output VC and the route are held from head to tail flit (packet-level hold), and released by the tail flit [S5; general].
5. The credit loop: a credit leaves an input unit when a flit leaves its buffer; the upstream output unit counts credits per output VC and SA only grants a flit when a credit exists [S3, S4, S5].
6. The pipeline stages BW/RC, VA, SA, ST, LT, and the speculative variant where VA and SA run in parallel [S1, S2].

## 2. Data flow and processing order

Head flit: arrives from the link, written into the buffer of its VC (BW). When it reaches the head of the buffer, RC computes the output port; the input VC moves idle -> routing -> waiting for VC [S5]. VA: the head flit requests a free VC on that output port; allocators are separable [S1, S2]. On success the VC is active and holds output port + output VC. SA: each cycle every active VC with a downstream credit competes; stage 1 selects one VC per input port (v:1 arbiter), stage 2 selects one input per output port (p:1 arbiter) [S1]. The winner passes the crossbar (ST) and the link (LT). Body flits skip RC and VA (they reuse the held route and output VC) and need only SA and ST; the tail flit does the same and then frees the output VC and returns the input VC to idle [S1, S2, S5; tail release is general knowledge, no source named it explicitly, see section 5].
Credits: every time a flit leaves an input buffer a credit is sent upstream to the output unit of the neighbour, which increments its counter for that VC; the output unit decrements the counter when it sends a flit [S3, S4].
Parallel: five input units work independently; the crossbar allows up to five simultaneous input->output connections. Shared resources: each output port (SA stage 2 arbiter), each output VC (VA stage 2 arbiter, busy state), each output credit counter.
Pipeline (non-speculative): BW/RC, VA, SA, ST, LT; the speculative router performs VA and SA in parallel, using a second switch allocator for speculative requests with lower priority than non-speculative ones [S1].

## 3. Components, why they exist, standard implementation

| Component | Why it exists | Standard implementation |
|---|---|---|
| Input buffers per VC | Each VC needs independent storage so a blocked packet does not block others [S1, S4] | FIFO per VC (here 4 flits, my parameter) |
| VC state (per input VC) | Packet-level state: global state idle/routing/waiting/active, output port, output VC [S4, S5] | Small FSM plus registers; the head flit sets it, the tail flit clears it |
| Route computation | Pick the output port for a packet | XY dimension-order: compare destination (x,y) with router (x,y), X first then Y, else local (general; deterministic routing is assumed in [S1]) |
| VC allocator | Give a packet an output VC once | Separable. Input-first: v:1 (or wider) arbiter per input VC, then an arbiter per output VC over all input VCs; first-stage size depends on the routing function [S1] |
| Switch allocator | Time-multiplex the crossbar per flit | Separable: v:1 arbiter per input port, then p:1 arbiter per output port [S1]. Must also check credit availability [S5] |
| Crossbar | Connect granted inputs to outputs | p x p switch, one input per port here (VC mux in front); speedup is a design choice |
| Output unit: output VC state | Remember which downstream VCs are busy and who owns them [S4] | Idle/active/waiting-for-credit per output VC [S4] |
| Output unit: credit counters | Prevent downstream overflow [S3, S4] | Counter per output VC, init = downstream buffer depth, -1 per flit, +1 per credit |
| Credit return | Tell upstream a buffer slot is free | One credit per flit that leaves the buffer; carries the VC id [S4, S5] |
| Router coordinate | RC needs its own position | Static parameter or config strap (my choice: 8-bit strap input; real designs use parameters or CSRs, not sourced) |

## 4. What to emphasise, what may be omitted

Emphasise: five identical input units and output units (repetition); the two allocator modules as separate, two-stage structures; the VC state next to the buffers; the credit loop (output unit counter <-> neighbour input unit); stage tags BW, RC, VA, SA, ST, LT on each element; head/body/tail hold in the VC state; the router coordinate entering RC; the crossbar as the single central switch.
May be omitted from the drawing: control nets (requests, grants, selects, credit wires; they exist in the IR, hidden); clock and reset; the VC field details inside the flit; buffer read/write pointers.

## 5. Unknowns and guesses

- Primary book text (Dally and Towles, Principles and Practices of Interconnection Networks) and RTL (OpenPiton, BookSim) were not reached. The MIT 6.5900 handout URL returned 404 here; details came from the other papers and from search snippets.
- The ISCA 2004 paper PDF could not be extracted as text; its bullet list in the fetch summary was generic knowledge, not citable. Tail-flit release of the output VC is supported by textbook knowledge only; Garnet snippets confirm route computation on head/head-tail flits [S5] but I found no source line stating the release.
- Input-first allocation is my choice; output-first variants exist [S1] and are not modelled.
- Flit format (64 b: type 2 b, VC 1 b, dest x/y 4 b each), VC count 2, depth 4, 5-bit one-hot route, 8-bit coordinate strap, 7-bit SA request (valid, port, output VC) and the stamping of the output VC at the input unit are my parameters, not from a source.
- Switch allocation is per flit here; the crossbar is not locked for a whole packet. Wormhole-style per-packet switch hold exists [S1] and is not modelled.
- Whether the output VC is stamped in the input unit or output unit differs between designs; unknown which is common.
- The base view hides control nets (credit return, VA/SA grants). The current Operation IR renderer can draw specifically referenced hidden control nets as temporary dashed overlay routes without changing the saved base drawing. This is a visualization aid, not an electrical join, and the NoC overlay images still need independent image review.

## Sources

- [S1] Peh and Dally, A delay model and speculative architecture for pipelined routers: https://people.eecs.berkeley.edu/~kubitron/cs258/handouts/papers/dally-specmodel.pdf (fetched, summarised)
- [S2] Mullins, West, Moore, Low-latency virtual-channel routers for on-chip networks (ISCA 2004): https://www.cl.cam.ac.uk/~swm11/research/papers/isca2004.pdf (PDF not extractable; used only as pointer)
- [S3] Credit-based flow control summary, from the Garnet/gem5 and course search results below
- [S4] MIT 6.5900 / 6.823 router architecture handout (state per VC, output VC idle/active/credit, credit per flit leaving): https://csg.csail.mit.edu/6.5900/StudyMaterials/quiz2/handout16-router_architecture.pdf (fetch returned 404; content known from a search snippet only)
- [S5] Garnet / gem5 InputUnit source docs (RC on head/head-tail flits, credits updated at SA): https://pages.cs.wisc.edu/~swilson/gem5-docs/InputUnit_8hh_source.html and https://pages.cs.wisc.edu/%7Eswilson/gem5-docs/InputUnit_8cc_source.html (search snippets only)
- Audit sources reused: https://people.eecs.berkeley.edu/~kubitron/courses/cs258-S08/handouts/papers/express-vcs.pdf (not read)

## IR cross-check

Counts: NOC5 14 instances, 92 nets, 21 ports; InputUnit 14 / 26 / 11; OutputUnit 4 / 9 / 7; VcAlloc 10 / 40 / 30; SwAlloc 10 / 40 / 30. P = N,E,S,W,L; v = 0..1.

| IR resource | Implements |
|---|---|
| NOC5 `iu{P}` (module InputUnit), `ou{P}` (module OutputUnit) | Input and output units (section 3) |
| InputUnit `ff`, `dec`, `demux`, `q{v}` | BW: register, VC decode, per-VC buffers |
| InputUnit `ft{v}`, `rc{v}` | Flit type decode; XY route computation (RC) |
| InputUnit `st{v}` | Per-VC state: out port, out VC, held head to tail; produces VA and SA requests |
| InputUnit `pop`, `xmux`, `stamp` | Pop on SA grant and credit return; VC mux to the single crossbar input; output-VC stamp |
| NOC5 `coord` + net `coord_in` port | Router coordinate source feeding all `rc{v}` |
| NOC5 `va` (VcAlloc): `s1_i`, `s2_o` | VC allocator, stage 1 per input, stage 2 per output |
| NOC5 `sa` (SwAlloc): `ia_i`, `oa_o` | Switch allocator, input arbiters and output arbiters |
| NOC5 `xbar` | 5x5 crossbar (ST); `xsel{P}` select nets |
| OutputUnit `dec`, `vst`, `cred`, `tx` | Tail/VC decode, output VC state, credit counters, LT register |
| Nets `vareq/vagnt/sareq/sagnt/xsel/gv/vfree/valloc/crok/cin/cout/coord` | Control: VA/SA request and grant, credit loop (hidden in drawings) |
| Nets `rx/xin/xo/tx` | Data path of a flit: link in, crossbar in, crossbar out, link out |
| Instance detail tags `[BW] [RC] [VA] [SA] [ST] [LT]`, groups per stage | Pipeline stages |

Researched but omitted from the IR, and why:
- Speculative switch allocation (second allocator, priority to non-speculative) [S1]: the chosen router is non-speculative; noted in assumptions.
- Output-first allocator variants, adaptive routing, lookahead RC: not chosen.
- Per-packet crossbar lock (wormhole style) [S1]: not modelled, SA is per flit.
- Input speedup / several crossbar ports per input: single VC mux per port.
- Clock, reset, link-level handshake, buffer pointers: omitted.
- `rcp`, `ovc`, `ftype` internal nets etc. are IR detail with no source beyond the table above.
- Credit-return and VA/SA overlays: the harness only allows operations on visible nets, so operations.json shows data path, parallel transfer and contention only.

---
# r2 revision (circuit `noc5v2-2`)

Everything above is the r1 text. Where it conflicts with this section, this section wins. IR counts: NOC5 24 instances / 122 nets / 36 ports; InputUnit 18 / 42 / 13; OutputUnit 5 / 10 / 9; VcAlloc 20 / 70 / 30; SwAlloc 20 / 70 / 35. All 1-bit control nets are active high (empty, full, valid, we, vc_free, cred_ok).

## 2a. Scenario traces (net-id sequences)
Module-internal nets are written `iuW/flit`. Top nets have no prefix.

T1. Head flit W -> E (VC0)
1. BW: `rxW`, `rxvW` -> iuW `rx`, `rxv` -> `ff` -> `flit`, `flitv`; `dec` -> `vcsel` -> `demux`; `we0` and `push0` -> `q0`; `empty0` goes 0.
2. RC: `st0` (state idle and not empty) -> `rcen0` -> `rc0`; `h0` -> `ft0` -> `ftype0`; `rcp0` (E) -> `st0` -> `nctx0` -> `cx0` -> `ctx0` (state wait-VC, port E).
3. VA: `vareqW_0` -> va `rq3_0` -> `s1_3`; `vfreeE` -> `free1` -> every `s1_*.f1`; `cand3_0` -> all `s2_*.c3_0`; `win1_0` (output VC (E,0) grant over 10 input VCs) -> all `s1_*.g1_0`; `vagntW_0` -> iuW `va_gnt0` -> `st0` (state active, out VC held in `ctx0`); `valloc`E -> ouE `alloc` -> `vst`. Pointers: `p1n3` -> `r1_3` -> `p1q3`; `p2n1` -> `r2_1` -> `p2q1`.
4. SA: `sareqW_0` (valid = active AND NOT empty) -> sa `rq3_0` -> `ia3`; `crokE` -> `cr1` -> every `ia_i.cr1`; `oreq3` -> `oa1.r3`; `iovc3` -> `oa1.v3`; `ogn1` -> every `ia_i.g1`; `gnt3` = `sagntW` -> iuW `sa_gnt` -> `pop` (`pop0` -> `q0.pop`; `credit` -> `coutW`), `xmux`, `stamp` (`ovc0`) -> `stp` -> `str`. `sadecE` -> ouE `dec_vc` -> `cred.dec` (decrement at SA). `xselW` -> `sxrW`; `gv1` = `gvE` -> `gvrE`.
5. ST (next cycle): `str` -> `xinW` -> `xbar.in3`; `xselrW` -> `xbar.s3`; `xoE` -> ouE `flit`; `gvrE` -> `grant` -> `dec`, `txv`.
6. LT: `tx` -> `txE`; `txv` -> `txvE`.
Result: PASS. The empty, write-enable and link-valid nets missing in r1 are on the path.

T2. Body then tail, hold and release
Body: `ctx0` holds state active, port E and out VC, so `st0` regenerates `sa_req` while `empty0` = 0 (no RC, no VA). Tail: after SA and ST, ouE `dec.tail` (registered grant AND tail type) -> `tail` -> `vst.tail` -> `vc_free` -> `vfreeE` -> `va.free1`. Input side: `ft0` = tail with `pop0` -> `st0` -> `nctx0` state idle. Hand-off (NOC-6): when `pop0` fires, the state logic takes next-state idle and ignores the next head in that cycle; that head is processed from idle one cycle later with `rcen0` asserted. Documented, not structurally enforced. Result: PASS.

T3. Credit return
Departure: iuW `pop.credit` -> `credit` -> `coutW` -> neighbour `cin` -> its ou `credit_in` -> `cred.inc`. Local: `sadecE` -> ouE `dec_vc` -> `cred.dec`; `cred.ok` -> `cred_ok` -> `crokE` -> `sa.cr1`. Simultaneous inc and dec cancel (NOC-8). The loop closes only across routers. Result: PASS locally; no double grant on the last credit because the decrement is at SA.

T4. N and W contend for E
`oreq0` -> `oa1.r0`; `oreq3` -> `oa1.r3`; `ogn1` one-hot -> `ia0.g1`, `ia3.g1`. Winner W: `gnt3`, `xsel3`, pop. Loser N: no grant, no pop. `opn1` -> `oar1` -> `opq1` -> `oa1.ptr` gives the next round-robin order. Result: PASS.

T5. Both VCs of one input port request VA (NOC-2)
`cand3_0` and `cand3_1` are separate 10-bit nets; each output VC has its own 10-bit grant (`win{j}_{w}`). The pairing is carried by which bit of which grant vector is set. Result: PASS (unrepresentable in r1).

T6. Overflow guard
`full0`/`full1` -> `ovfc` -> `ovf` -> `ovfW`. Reachable only if credit accounting breaks. Result: PASS (full has a consumer).

## 2b. Source classification (docs/circuit-review-axi-noc5.md, reviewer table)
(a) read and confirmed:
- Separable allocators with v:1 first stage and p:1 second stage; route computed on head flit only; non-speculative requests have priority; a VC router switch allocator stores no state: Peh and Dally, https://people.eecs.berkeley.edu/~kubitron/cs258/handouts/papers/dally-specmodel.pdf
- Tail release (r1 said no source): same paper, the tail "informs the virtual-channel allocator to release the reserved output VC"; for wormhole, input state returns to idle. Supports T2.
- The VC field of the departing flit is rewritten to the allocated VC (same paper): supports `stamp`.
- VC states routing, VC allocation, switch allocation (same paper).
- Output VC availability per VC; flits request only when buffer space exists: Mullins, West, Moore, ISCA 2004, https://www.cl.cam.ac.uk/~swm11/research/papers/isca2004.pdf. The reviewer extracted this PDF as text, so the r1 note "not extractable" is withdrawn.
(b) cited, not read: credits carrying the VC id and counter behaviour (MIT 6.5900 handout 404, gem5 InputUnit 404, search snippets); output VC state encoded idle/active/waiting-for-credit.
(c) own design decisions: 2 VCs, depth 4, 64 b flit and field widths, 8-bit coordinate strap, 7-bit SA request, credit init 4, input-first allocation, XY routing, link valid bit, overflow guard, SA/ST register placement, credit decrement at SA, state logic/register split, 10-bit per-VC VA encoding, explicit pointer registers.

## 2c. Corrections to section 5 (Unknowns)
- "Tail release by textbook knowledge only" is replaced by (a) Peh and Dally.
- "ISCA 2004 not extractable" is withdrawn.
- Credit-return and VA/SA overlays still cannot be drawn on hidden nets (NOC-9 is a DRAWING item, not changed here).
