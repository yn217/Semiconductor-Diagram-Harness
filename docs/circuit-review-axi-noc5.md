# Independent circuit review: examples/axi-xbar and examples/noc5-v2

Reviewer: independent (not the author). Scope: the circuit (IR + spec + understanding), not any drawing. Nothing under `examples/`, `specs/` or the harness was edited.
Base: `origin/harness-v0.12-view` @ 6f36438.

Method. I read `understanding.md`, `specs/<name>.md` and every module of `circuit.json`. I ran a structural check (script kept outside the repo): no multi-driver nets, no dangling ports, all net widths equal the port widths at both ends, in both circuits. That result is only the starting point. Below, scenarios are traced net by net, and each protocol rule is checked against what the nets can carry. Sources were fetched and read by me (PULP docs and `axi_demux.sv`, fabrics page, Wikipedia AXI page, Peh and Dally PDF, Mullins ISCA 2004 PDF). Both PDFs are extractable as text (the author's note that ISCA 2004 was "not extractable" is wrong for this environment).

Legend: **CIRCUIT** = IR or spec wrong or missing, needs a new IR revision. **DRAWING** = presentation concern only. Severity: major = the circuit cannot carry or contradicts the protocol behaviour the spec claims; minor = loss of fidelity or documentation gap.

---

## 1. axi-xbar (2 managers x 3 subordinates)

Structure checked: 57 instances (1 `amap`, 13 per manager, 10 per subordinate), 101 nets, 5 groups, one flat module `axi_xbar`. Counts match the understanding. Channel widths are right for AXI4 without USER/ATOP: AW/AR = ID + 61 (32 addr + 8 len + 3 size + 2 burst + 1 lock + 4 cache + 3 prot + 4 qos + 4 region), W = 73, B = ID + 2, R = ID + 67; 4 -> 5 ID bits at the subordinate side; `rules` = 3 x 66 = 198.

### 1.1 Scenario traces

**T1. Write M0 -> S2 (AW, W following AW order, B returning by ID).**
- AW path: `m0_aw` -> {`m0_awsp.d`, `m0_awdec.aw`, `m0_idw.aw`}; `m0_awsp.q` -> `m0_awq` -> `m0_awdemux.aw`; select `m0_awsel` (2 b, from decoder, `amap` -> `m0_awdec.rules`) -> `m0_awdemux.sel` and `m0_wfifo.sel`; `m0_awdemux.o2` -> `m0_aw_s2` -> `s2_awarb.i0` -> `s2_awm` -> `s2_awid.aw` (+ index from `s2_awgnt`) -> `s2_awx` (66 b) -> `s2_awsp` -> boundary `s2_aw`. **Data path passes.**
- W path: `m0_w` -> `m0_wdemux.w`; select `m0_wsel` from `m0_wfifo.wsel`; `m0_wdemux.o2` -> `m0_w_s2` -> `s2_wmux.i0`; `s2_wsel` from `s2_wfifo.sel` (pushed by `s2_awgnt`) -> `s2_wmux.sel` -> `s2_wm` -> boundary `s2_w`. **Data path passes; order control FAILS** (see AX-3, AX-4): the FIFOs have only a push input; nothing pops them (no WLAST net), nothing indicates empty, and the manager-side push comes from the decoder output, not from the AW handshake.
- B path: boundary `s2_b` (7 b = 5 + 2) -> `s2_bdemux.b` -> `o0` (6 b, ID stripped) -> `b_s2_m0` -> `m0_bjoin.i2` -> `m0_b` -> boundary `m0_b` and `m0_idw.done`. **Passes** (routing by ID MSB is internal to the `bdemux` instance; no net carries it, which is acceptable because the MSB is part of the 7-bit payload). ID-table decrement on B: passes.
- Verdict: data path pass; ordering/state control fail.

**T2. Read M1 -> S0.**
- `m1_ar` -> {`m1_arsp.d`, `m1_ardec.ar`, `m1_idr.ar`}; `m1_arsel` -> `m1_ardemux.sel`; `m1_ardemux.o0` -> `m1_ar_s0` -> `s0_ararb.i1` -> `s0_arm` -> `s0_arid` (idx = `s0_argnt`) -> `s0_arx` -> `s0_arsp` -> boundary `s0_ar`.
- R: boundary `s0_r` (72) -> `s0_rdemux.r` -> `o1` (71) -> `r_s0_m1` -> `m1_rjoin.i0` -> `m1_r` + `m1_idr.done` (carries RLAST inside the 71 b, so the table can release on last beat). **Pass at net level.** Caveat AX-1/AX-2 apply to the decoder and ID table timing.

**T3. Both managers write S1 (arbitration, W order, B per manager).**
- `m0_aw_s1` -> `s1_awarb.i0`, `m1_aw_s1` -> `s1_awarb.i1`; one winner, `s1_awgnt` (1 b) -> `s1_awid.idx` and `s1_wfifo.push`. **Pass for the grant and the index.**
- W: `m0_w_s1` -> `s1_wmux.i0`, `m1_w_s1` -> `s1_wmux.i1`, `s1_wsel` selects the burst of the earlier grant. The mux selection follows grant order only if the FIFO is popped at WLAST, which has no net. **FAIL (AX-3).** There is also no per-manager hold: a manager whose W burst targets S1 but is not at the head of `s1_wfifo` is back-pressured only through unmodelled READY.
- B: `s1_bdemux.o0/o1` -> `b_s1_m0` / `b_s1_m1`. **Pass.** Each manager sees its own ID after the strip.
- Round-robin state (the pointer that makes the second AW win next) is not represented: `s1_awarb` is a `switch` with no state port. Fairness cannot be checked (AX-7).

### 1.2 Source classification

(a) = confirmed by a source I read; (b) = cited, not read or not verifiable; (c) = the author's own design decision. Quotes are at most 15 words.

| Claim in understanding/spec | Class | Evidence |
|---|---|---|
| AW and AR decoded per manager port; unmapped address goes to a per-slave-port decode error slave returning DECERR | (a) | PULP xbar: "Each slave port has its own internal *decode error slave* module." https://raw.githubusercontent.com/pulp-platform/axi/master/doc/axi_xbar.md |
| `start <= addr < end`; earlier-in-list priority detail "higher position prevails" | (a) | same page: "the rule at the higher (more significant) position in the address map prevails" |
| Manager-side ID counters stall a request whose ID is in flight to a different port; decrement on B / last R | (a) | https://raw.githubusercontent.com/pulp-platform/axi/master/doc/axi_demux.md : "A counter is decremented upon a handshake a B respectively last R beat" |
| W route FIFO pushed on AW handshake, popped on last W beat | (a) | axi_demux.md: "pushed upon a handshake on the AW slave channel and popped upon a handshake of the last W beat" |
| W follows AW order, no interleaving (the author flagged this as unverified) | (a) | axi_demux.md: "W bursts must be sent in the same order as AW beats" |
| B and R merged with a round-robin tree at the demux | (a) | axi_demux.md: "multiplexed from the master ports to the slave port with a round-robin arbitration tree" |
| Subordinate side: manager index prepended to ID, ID width + clog2(managers) | (a) | axi_xbar.md: "`AxiIdWidthSlvPorts + $clog_2(NoSlvPorts)`" ; axi_mux.md: "extend each AXI ID by the required amount of bits" |
| W order FIFO holds the high ID bits, head selects the W source, popped on last beat; responses routed back by the ID | (a) | https://raw.githubusercontent.com/pulp-platform/axi/master/doc/axi_mux.md ("highest bits of the `aw_id` get pushed into a FIFO") |
| Spill registers CUT_ALL_AX on AW/AR, latency 2; no spill between demux and mux (deadlock) | (a) | axi_xbar.md: "recommended configuration (`CUT_ALL_AX`) is to have a latency of 2 on the AW and AR" |
| Select is registered together with AW inside the demux | (a), contradicts the IR | https://raw.githubusercontent.com/pulp-platform/axi/master/src/axi_demux.sv lines 102-114: `i_aw_select_spill_reg` carries `slv_aw_select_i` (not in the author's source list; I read the code) |
| "Decoder taps AW before the spill register" | (c) | the author says so; the code shows the select is spilled with AW, so the IR is not equivalent (AX-1) |
| Error slave count one per manager, 3 ranges, widths 64/32/4, FIFO depths unspecified | (c) | author parameters, stated as such |
| fabrics variant: no ID append, 8-entry route-info FIFOs, error slave designated | (a) | https://fabrics.readthedocs.io/en/latest/axi4_crossbar.html : "does not internally generate the DECERR" ; "8-entry route-info FIFO" |
| Round-robin arbiter with equal priority in AMD PG059 | (b) | S7 pages I did not fetch; author cites a search snippet |
| "WID removed in AXI4"; ID ordering rules | (b) | Wikipedia lists a WID row with a footnote only; I found no readable statement. S6 are search snippets by the author's own admission |
| RR arbitration behaviour when responses compete, R burst interleaving at the join | (b) | not read by author or me (demux doc says only "round-robin arbitration tree") |
| Spill registers also on W/B/R | (c) | not modelled; documented as omitted |

### 1.3 Findings

| ID | Type | Sev | Nets / instances | Why | Proposed fix |
|---|---|---|---|---|---|
| AX-1 | CIRCUIT | major | `m{m}_awsel`, `m{m}_arsel`, `m{m}_awstall`, `m{m}_arstall`; `m{m}_awdec/ardec/idw/idr` read `m{m}_aw/ar` (pre-spill) while `awdemux/ardemux` read `m{m}_awq/arq` (post-spill) | The select and stall belong to the AW beat one cycle earlier than the data the demux sees. PULP registers the select together with AW (`axi_demux.sv` 102-114). Stall is computed for a beat that is still in the spill register. The IR and the understanding choose "decoder before spill" without noticing the misalignment. | Either decode/stall on `m{m}_awq` (after spill), or add the select to the spill payload (widen `awsp` by 2 b and expose `sel` on `q`). |
| AX-2 | CIRCUIT | major | `m{m}_idw`, `m{m}_idr` (ports `aw/ar`, `done`, `stall`) | The table is described as "count + target per ID" and the stall is "same ID in flight to a different port", but the instance has no input for the target index (`awsel`), so the compare cannot be expressed. Counters should also change on the AW handshake after the stall, not on the raw AW. | Add `sel` input (2 b) to `idw/idr`; take `aw` from the post-spill net. |
| AX-3 | CIRCUIT | major | `m{m}_wfifo` (ports `sel`, `wsel`), `s{s}_wfifo` (`push`, `sel`) | The W order FIFOs have no pop, no empty and no WLAST tap, so the head can never advance: the second burst can never be selected. `understanding.md` and assumptions admit "no WLAST tap" but that is exactly what the FIFO needs, and the spec claims "W follows AW order". Also the manager-side push is the decoder output (`m{m}_awsel`), i.e. at decode time, not at the AW handshake after a possible stall; if AW is stalled by the ID table, the FIFO would already hold the target and W could be sent early. | Add `pop` (from a WLAST tap of the W net after the demux/mux) and `empty` to both FIFOs; push `m{m}_wfifo` from the handshake-qualified net (post stall); expose WLAST bit as a control net from `m{m}_w` / `s{s}_wm`. |
| AX-4 | CIRCUIT | major | `m{m}_wdemux`, `s{s}_wmux` | W beat can pass only when the FIFO head exists; with no `empty` the instance cannot express "W waits for AW". | same as AX-3 (empty gates demux and mux). |
| AX-5 | CIRCUIT | minor | whole module | No VALID/READY anywhere, so back-pressure, the demux "stable while pending" rule, and the PULP deadlock note cannot be traced. Declared in the understanding. | Acceptable as an explicit scope limit; state it in the spec's header as a benchmark limitation. |
| AX-6 | CIRCUIT | minor | `m{m}_bjoin`, `m{m}_rjoin`, `s{s}_bdemux/rdemux` | Response routing by ID MSB and the strip are inside instances with no select/state net. R burst atomicity at the join (does a burst hold the grant until RLAST?) is not stated by any source read. | Document it as unknown; optionally add a `last` control net into the joins. |
| AX-7 | CIRCUIT | minor | `s{s}_awarb`, `s{s}_ararb`, joins | Round-robin pointer state is not represented (`switch` type with no state). Fairness and the "second AW wins next" part of T3 cannot be traced. | Add a state/`rr` output or a `register` instance beside each arbiter (or mark them type `arbiter` if the schema has it). |
| AX-8 | CIRCUIT | minor | module `axi_xbar` | Flat module of 57 instances. The structure is two repeated templates (axi_demux, axi_mux) and the spec says "mirrored sets (repetition)", but the IR does not use sub-modules (NoC does). | Revision r2 should use sub-modules `Demux` (x2) and `Mux` (x3). |
| AX-9 | DRAWING | minor | hidden control nets (`*sel`, `*gnt`, `*wsel`, `*stall`) | Operation 3 ("W follows AW grant order") is carried only by hidden control nets; with controls hidden the drawn paths cannot show the serialisation. | Show the W FIFO to mux `sel` nets, or annotate the mux; do not hide the nets that carry the claim. |
| AX-10 | CIRCUIT | minor | spec text | Spec says "A W order FIFO records which manager won each AW", matches the IR; spec says the crossbar "prepends one manager-index bit" and B/R are demultiplexed "by the top ID bit": fine. No contradictions between spec and IR other than those above. | none |

### 1.4 Verdict (axi-xbar)

**Needs revision r2.** Data paths for all three scenarios are present, widths are right, and the structure follows PULP. But the three stateful mechanisms that the spec names as the point of the circuit (ID-table stall, W route FIFO, W order FIFO) are not executable from the nets: the ID table has no target input, the FIFOs have no pop/empty, and the select/stall are one beat out of step with the data. As a benchmark for "complex hardware diagrams" it is usable only if the grader is told that ordering control is not modelled; as a circuit it is not fit as-is.

---

## 2. noc5-v2 (5-port, 2-VC mesh router)

Structure checked: top `NOC5` 14 instances / 92 nets / 21 ports, modules `InputUnit` (14/26/11), `OutputUnit` (4/9/7), `VcAlloc` (10/40/30), `SwAlloc` (10/40/30). Port index order N,E,S,W,L = 0..4. Hierarchy is sound (five identical input/output units, separate allocators). Widths: flit 64, route one-hot 5, SA request 7 (valid + 5 + 1), credit 2 (one-hot VC), credit counters init 4 = buffer depth 4.

### 2.1 Scenario traces

**T1. Head flit W -> E through BW, RC, VA, SA, ST, LT.**
- BW: `rxW` -> `iuW.rx` -> `ff` -> `flit`; `dec.vc` -> `vcsel` -> `demux.sel`; `push{v}` -> `q{v}.push`. **Pass at net level**, but the push has no write-enable/valid (NOC-1).
- RC: `h{v}` = `q{v}.head` -> `ft{v}` (`ftype{v}`, 2 b) and `rc{v}` with `coord` (from `coord_in` -> `coord` register -> `iuW.coord`); XY compare yields `rcp{v}` (5 b one-hot, E) -> `st{v}.rc`. Pass (the RC runs on every head, relevant only for head flits; the state machine must mask it, which the IR cannot show).
- VA: `st{v}.va_req` -> `vareqW_v` (5 b = output port) -> `va.rq3_v` -> `s1_3`; output free mask `vfreeE` (`ouE.vc_free`) -> `va.free1` -> all `s1_*.f1`; `s1_3.cand` (`cand3`, 10 b) -> all `s2_*.c3`; `s2_1.gnt` (`win1`) -> all `s1_*.g1`; `s1_3.gnt{v}` -> `vagntW_v` -> `iuW.va_gnt{v}` -> `st{v}.va_gnt`; `s2_1.alloc` (`alloc1`) -> `vallocE` -> `ouE.alloc` -> `vst.alloc` (sets busy). Net path **passes**; encoding fails (NOC-2).
- SA: `st{v}.sa_req` (7 b: valid, port, out VC) -> `sareqW_v` -> `sa.rq3_v` -> `ia3`; `crokE` (`ouE.cred_ok`) -> `sa.cr1` -> every `ia_i.cr1`; `ia3.oreq` (`oreq3`) -> `oa1.r3`; `oa1.gnt` (`ogn1`) -> all `ia_i.g1`; `ia3.gnt` -> `gnt3` -> `iuW.sa_gnt`; `ia3.xsel` -> `xselW` -> `xbar.s3`; `oa1.any` -> `gvE` -> `ouE.grant`. **Pass.**
- ST: `iuW.sa_gnt` -> `pop.g`, `xmux.sel`, `stamp.sel`; `xmux.o` -> `stamp.d` (VC field rewritten with `ovc{v}`) -> `xinW` -> `xbar.in3` -> `out1` -> `xoE` -> `ouE.flit` -> `dec`, `tx.d`. **Pass.**
- LT: `tx.q` -> `txE`. **Pass.**
- Missing: no stage register between VA, SA, ST: the path SA -> ST -> `ouE.flit` is combinational in one cycle; BW/RC/VA/SA/ST/LT are tags, not pipeline structure (NOC-5). Valid/empty of the buffer head is absent (NOC-1).

**T2. Body and tail with VC hold and release.**
- Hold: `st{v}` holds port (from `rc`) and out VC (`ovc{v}`, 1 b) from head to tail; `sa_req` is rebuilt from the held values; body flit needs only SA/ST. Net level **pass**.
- Release at the output: `ouE.dec.tail` -> `tail` -> `vst.tail` clears busy -> `vfreeE` -> `va.free1`. Source agrees with release when the tail gets crossbar passage (Dally: "informs the virtual-channel allocator to release the reserved output VC"). **Pass.**
- Release at the input: `pop{v}` -> `st{v}.pop` plus `st{v}.ft` of the departing flit returns the VC to idle. The `ft` input is computed from the current head (`h{v}`), i.e. the flit leaving, so tail detection is possible. **Pass**, but the next head's type is visible in the same cycle the tail leaves; the state machine's handling is unspecified (NOC-6).
- Problem: SA request validity for body/tail needs "buffer not empty"; no net carries it (NOC-1).

**T3. Credit return.**
- Departure: `pop.credit` (2 b one-hot VC) -> `iuW.credit_out` -> boundary `coutW`. This is the credit the upstream neighbour needs. At E: boundary `cinE` -> `ouE.credit_in` -> `cred.inc`. Local decrement: `dec.sent` -> `cred.dec`. `cred.ok` -> `crokE` -> `sa.cr1`. **Pass locally.** The loop closes only across routers, so the single-router IR cannot show the loop; `cinE`/`coutE` are separate boundary ports (DRAWING note NOC-9).
- Timing: the decrement happens at ST (through `grant`/`flit` decode), not at SA grant; with SA and ST in the same cycle this is consistent, if stage registers were inserted (NOC-5) it would allow double grant on the last credit.

**T4. N and W contend for E.**
- `ia0.oreq` (`oreq0`) -> `oa1.r0`; `ia3.oreq` (`oreq3`) -> `oa1.r3`; `oa1.gnt` one-hot -> `ogn1` -> `ia0.g1`, `ia3.g1`; loser: no `gnt`, no `xsel`, no pop. **Pass.** Round-robin pointer in `oa1` is not represented (NOC-7).
- Crossbar: `xselN` -> `s0`, `xselW` -> `s3`; the crossbar has per-input selects only (`s_i`), so exclusivity of an output is guaranteed by SA, not by a net. Acceptable.

### 2.2 Source classification

| Claim | Class | Evidence |
|---|---|---|
| Separable allocators: first stage per input port (v:1), second stage per output (p:1) | (a) | Peh/Dally (S1), https://people.eecs.berkeley.edu/~kubitron/cs258/handouts/papers/dally-specmodel.pdf : "with a v:1 arbiter in the first stage" |
| Route computed on the head flit only; body/tail go straight to the reserved path | (a) | S1: "it need not go through routing or switch arbitration" |
| Tail departure resets input state to idle; output VC released when tail gets crossbar passage (author wrote "no source named it") | (a) | S1: "informs the virtual-channel allocator to release the reserved output VC" (VC router); "setting the input state to idle" (wormhole) |
| VC field of the departing flit is rewritten to the allocated output VC (stamp at input unit; author says unknown which designs do this) | (a) | S1: "with its vcid field updated to VC 1" |
| VC states: routing, VC allocation, then switch allocation | (a) | S1: "VC 0 state is set to virtual channel allocation" |
| Output VC availability state kept per output VC; flits request only when buffer space exists | (a) | Mullins ISCA 2004 (S2) https://www.cl.cam.ac.uk/~swm11/research/papers/isca2004.pdf : "availability of buffer space at their assigned output VC" |
| Speculative variant: second allocator, non-speculative has priority | (a) | S1: "non-speculative requests have higher priority than speculative ones" |
| Switch is allocated per flit in a VC router (crossbar not held) | (a) | S1: "no state needs to be stored" for a VC router switch allocator |
| Credits "carry the VC id", counter -1 on send, +1 per credit | (b) | S1 figures show "credits in / credit out"; S3 are search snippets (author's); S4 MIT handout still returns 404 (I re-checked); S5 gem5 `InputUnit_8cc` returns 404 (not available to me). Behaviour is textbook, not verified from text. |
| "S2 PDF not extractable" | wrong | I extracted it with a standard PDF text tool |
| 2 VCs, 4-flit depth, 64 b flit, type 2 b, VC 1 b, dest 4+4 b, 8-bit coord strap, 7-bit SA request, credit init 4 | (c) | author's parameters |
| Input-first allocation, non-speculative, XY dimension order | (c) | author's choice; XY plus mesh described in ISCA ("dimension-ordered (XY) routing") |
| Output VC state encoded idle/active/waiting-for-credit | (b) | only from the MIT snippet (404) |

### 2.3 Findings

| ID | Type | Sev | Nets / instances | Why | Proposed fix |
|---|---|---|---|---|---|
| NOC-1 | CIRCUIT | major | `InputUnit.q0/q1` (`push`, `pop`, `head`), `ff`/`demux`, link nets `rx{P}`, `tx{P}` | The buffer has no `valid`/`empty`/`full` output and `push` has no enable; the link carries no `valid`. The state machine cannot know whether `head` is a real flit, so `sa_req.valid`, RC start and the body/tail path cannot be derived. | Add `empty` (and `full` if wanted) to `fifo` and feed it to `st{v}`; add a link valid bit (1 b control net into `ff`, out of `tx`). |
| NOC-2 | CIRCUIT | major | `VcAlloc.s1_i.cand` (10 b), `s2_j.gnt` (10 b), nets `cand{i}`, `win{j}` | The description is "one arbiter per input VC picks a free VC on its requested port" and "arbiter per output VC over 10 input VCs", but `cand` is one 10-bit vector per input port (two VCs share it) and `gnt` is one 10-bit vector per output port (two output VCs share it). With both input VCs of a port requesting, or both output VCs of a port free, the winner pairing (which input VC got which output VC) cannot be encoded. | Make `cand` per input VC (20 b) and `gnt` per output VC (2 x 10 b) or encode (in-VC, out-VC) pairs; or state that only one input VC per port participates per cycle. |
| NOC-3 | CIRCUIT | minor | `ou.dec/cred` | `cred.ok` is a per-VC credit-available flag but the SA request carries the out VC (1 b) and `cr{j}` is a vector of both VCs; the comparison is implied. Fine, but the SA doc says the stage-1 arbiter "picks a VC that is active and has a credit" with credits for all five ports connected (`cr0..cr4` to every `ia`): correct, document the select. | document |
| NOC-4 | CIRCUIT | minor | `st{v}` | The state machine is one `control` instance; the 4 states (idle/routing/wait-VC/active) and transitions are only in `detail` text. The hold of port/out-VC is not a visible state net (no registered `port`, `ovc` outputs distinct from `sa_req`). | Split into state register + request generator, or add a `state` output net. |
| NOC-5 | CIRCUIT | minor | between `xin{P}`/`xbar` and RC/VA/SA | Pipeline stages are tags only; no registers between VA, SA and ST (only `ff` and `tx`). The same-cycle SA to ST path also makes the "credit decrement at ST" timing mean "same cycle as grant". | Declare the intent: single-cycle SA+ST, or add a stage register at `xbar.in`. |
| NOC-6 | CIRCUIT | minor | `st{v}.ft`, `pop{v}` | `ft` is computed from the head of the buffer and the tail pops at the same cycle that the next head becomes visible; the hand-off from tail to the next packet's head is unspecified (what the state machine does in that cycle). | document in spec |
| NOC-7 | CIRCUIT | minor | `oa{j}`, `ia{i}`, VA `s2_j` | Arbiter priority state is not represented. | Add a `rr` state or flag type. |
| NOC-8 | CIRCUIT | minor | `ou.cred` | `cred.dec`/`inc` can occur in the same cycle; semantics unspecified. Initial value 4 only in `detail`. | document |
| NOC-9 | DRAWING | minor | `cin{P}`/`cout{P}`, `vfree`, `valloc`, `crok`, `sareq`, `sagnt`, `xsel`, `gv` | The credit loop, VA/SA grants and contention are on hidden control nets; the harness cannot overlay operations on hidden nets (as the author notes), so operation 2 (credit return) and the arbitration of operation 3 cannot be drawn. | Make the credit nets and the `oreq/ogn` nets visible, or allow overlays on hidden nets. |
| NOC-10 | CIRCUIT | minor | spec text | Spec says the VC state "holds the route and output VC from head to tail" (consistent) and the VC allocator is "input-first, per-input arbiters then per-output arbiters" (consistent with NOC-2 caveat). No spec/IR contradiction beyond the above. | none |

### 2.4 Verdict (noc5-v2)

**Fit as a benchmark with a minor revision.** The data path, the VC hold/release, the credit loop, and the allocator contention are all traceable through the nets, the hierarchy is a good one (reused modules, two allocator modules, stage tags), and the main sources actually agree (Peh/Dally, which I could read, supports separable v:1 / p:1 allocation, head-only routing, tail release, VC-field rewrite). The two major gaps are NOC-1 (buffer valid/empty) and NOC-2 (VA encoding cannot pair input VC with output VC). Both are small IR edits, not a redesign: recommend r2 before using it to test fine-grained behaviour; as a structure-diagram benchmark it can be used as-is if the NOC-1/NOC-2 limitations are noted.

---

## 3. Summary

| Circuit | Verdict | Top findings |
|---|---|---|
| axi-xbar | needs revision r2 | AX-1 select/stall misaligned with spill; AX-2 ID table lacks the target input; AX-3/AX-4 W FIFOs lack pop/empty, manager-side push at decode not handshake |
| noc5-v2 | fit as benchmark as-is for structure; r2 recommended for NOC-1/NOC-2 | NOC-1 buffer has no valid/empty; NOC-2 VA grant/candidate widths cannot pair in-VC with out-VC |

Unverified sources (b): AMD PG059 (S7), Wikipedia WID statement, MIT 6.5900 handout (404), gem5 InputUnit (404), search snippets S3/S6.
