# Independent circuit review r2: examples/axi-xbar-r2 and examples/noc5-v2-r2

Reviewer: independent (not the author of r2). Base: `origin/harness-v0.12-view` @ a041836. No circuit, example, spec or harness file was edited.
Inputs: docs/36-circuit-semantic-checks.md (CSC-001..008, scenario tracing), docs/circuit-review-axi-noc5.md (r1 findings), each `r2-changes.md`, `understanding.md` (2a traces, 2b sources) and every module of `circuit.json` (axi: `axi_xbar`, `Demux`, `Mux`; noc5: `NOC5`, `InputUnit`, `OutputUnit`, `VcAlloc`, `SwAlloc`).

Method. I dumped every instance (type, ports, detail) and every net (source, sinks, width) of all modules and traced by net id. Structural script (kept outside the repo): no multi-driver nets, no multi-sink ports, no dangling instance or module ports, every net width equals the port width at both ends, and every `module` instance port matches its module definition (id, width, direction), in both circuits. That is the starting point only; the findings below come from tracing. Legend: CIRCUIT = IR wrong or missing; DRAWING = presentation only. Names inside a module are written `module/net`.

---

## 1. axi-xbar-r2 (top 6 inst / 74 nets; Demux 15 / 53; Mux 12 / 34)

### 1.1 r1 finding verification

| Finding | Author status | Verified | Evidence (ids in circuit.json) |
|---|---|---|---|
| AX-1 select/stall misaligned with spill | Fixed | **yes** | Demux: `awdec.sel` -> `awsel` -> `awsp.dsel`; `awsp.qsel` -> `awselq` -> `awdemux.sel`, `idw.sel`, `wfifo.d`. `awsp.q` -> `awq` -> `awdemux.aw`, `idw.aw`. Select, data, ID-table input and FIFO data are all post-spill, one beat. AR same: `arsel`, `arselq`, `arq`. |
| AX-2 ID table lacks target/fire | Fixed | **yes** | `idw` ports `aw`(`awq`), `sel`(`awselq`), `fire`(`awfire`), `done`(`b`), `stall`(`awstall`) -> `awdemux.stall`. `idr` likewise with `arfire`, `r`. Stall is a function of the post-spill beat and the target, as PULP's counter+port-index rule needs. |
| AX-3 W FIFOs lack pop/empty/WLAST; manager push at decode | Fixed | **yes** | Demux `wfifo`: push=`awfire` (AW target handshake, after stall), d=`awselq`, pop=`wdone` (`wdemux.done`), head=`wsel`->`wdemux.sel`, empty=`wempty`->`wdemux.empty`, full=`wfull`->`awdemux.wfull`. Mux `wfifo`: push=`awfire` (`awarb.fire`), d=`awidx`, pop=`wdone` (`wmux.done`), head=`wsel`->`wmux.sel`, empty=`wempty`->`wmux.empty`, full=`wfull`->`awarb.full`. All six ports connected, single writer each. |
| AX-4 W cannot wait for AW | Fixed | **yes** | `wdemux`/`wmux` take `empty`; `wdemux` also takes `g0..g2` (`w_g{s}` from `wmux.rdy{m}` via top nets `w_g_s{s}_m{m}`), so a non-head manager's W is held; both expose `done`. |
| AX-5 no VALID/READY | Not fixed on purpose | n/a (accepted as scope limit) | Replaced by active-high events `fire`, `g`/`rdy`, `done`, `stall`, `full`, `empty` (assumptions). Stated; see new finding AXN-1 for what the abstraction still leaves out. |
| AX-6 join atomicity | Not fixed (unknown) | **yes, honestly documented** | `rjoin` detail says "burst atomicity unspecified (AX-6)"; no source read states it. Acceptable as (b). |
| AX-7 RR pointer state | Fixed | **yes** | Mux: `awarb.idx` -> `awidx` -> `awrr.d`, `awrr.q` -> `awptr` -> `awarb.ptr`; same for `ararb`/`arrr`/`aridx`/`arptr`. Demux: `bjoin.gnt`->`bgnt`->`brr`->`bptr`->`bjoin.ptr`; `rjoin`/`rrr`/`rgnt`/`rptr`. Arbiters give per-requester grants `g0`,`g1` (loser holds). |
| AX-8 flat module | Fixed | **yes** | top instances `dm0`,`dm1` (module_ref `Demux`), `mx0`..`mx2` (`Mux`), `amap`; instance port sets equal the module port sets. |
| AX-9 hidden control nets | DRAWING, not changed | n/a | Still a drawing item. The W-order carrying nets (`w_g_s*_m*`, `Demux/wsel`, `Mux/wsel`) exist. |
| AX-10 spec text | Done | not checked (spec not in scope beyond understanding) | - |

All CIRCUIT findings that the author marks fixed are really fixed in the IR.

### 1.2 Scenario traces (re-traced on r2 from the net lists, not copied from understanding.md)

| Scenario | Result | Path (ids) |
|---|---|---|
| T1 write M0 -> S2, no contention | **PASS** | `m0_aw` -> `dm0/aw` -> `awdec`, `awsp.d`; `awsel` -> `awsp.dsel`; `awq`,`awselq` -> `awdemux`,`idw` (`awstall`=0), `wfull`=0; `awdemux.o2` -> `dm0/aw_o2` -> `m0_aw_s2` -> `mx2/aw_i0` -> `awarb`; `awidx` -> `awid.idx`; `awm`->`awx`->`awsp`->`aw`->`s2_aw`. Grant `awarb.g0` -> `mx2/aw_g0` -> `aw_g_s2_m0` -> `dm0/aw_g2` -> `awdemux.g2` -> `awfire` -> `idw.fire`, `wfifo.push`; `mx2/awfire` -> `wfifo.push`. W: `m0_w` -> `wdemux` (`wsel`=2, `wempty`=0) -> `m0_w_s2` -> `mx2/w_i0` -> `wmux` (`wsel`=0) -> `wm` -> `s2_w`; `wmux.rdy0` -> `w_g_s2_m0` -> `dm0/w_g2`. Pop: `wdone` -> `wfifo.pop` on both sides. B: `s2_b` -> `mx2/bdemux` -> `b_o0` -> `b_s2_m0` -> `dm0/b_i2` -> `bjoin` -> `b` -> `m0_b`, `idw.done`. |
| T2 read M1 <- S0 | **PASS** | `m1_ar` -> `ardec`,`arsp`; `arq`,`arselq` -> `ardemux`,`idr`; `m1_ar_s0` -> `mx0/ar_i1` -> `ararb.g1` -> `ar_g_s0_m1` -> `dm1/ar_g0` -> `arfire` -> `idr.fire`; `aridx`=1 -> `arid` -> `s0_ar`. R: `s0_r` -> `rdemux.o1` -> `r_s0_m1` -> `dm1/r_i0` -> `rjoin` -> `m1_r`, `idr.done`. |
| T3 both managers write S1 | **PASS** | `m0_aw_s1`,`m1_aw_s1` -> `mx1/awarb.i0,i1`; single winner (`g0` or `g1`); the loser has no `aw_g_s1_m*`, so its `awdemux` gets no `awfire` and holds. Winner's index -> `wfifo.d`; `wmux.sel`=winner, `wmux.rdy` high only for it (loser's `w_g_s1_m*`=0, its `wdemux` holds). Pointer `awrr` flips the next winner; `bdemux.o0/o1` -> `b_s1_m0/m1`. |
| T4 ID-table stall | **PASS** | `awselq`, `awq` -> `idw` -> `awstall` -> `awdemux.stall`; `awfire`=0, no push; released by `b` -> `idw.done`. The compare needs target + ID, both present. |
| T5 W FIFO full | **PASS** | `Demux/wfifo.full` -> `wfull` -> `awdemux.wfull`; `Mux/wfifo.full` -> `wfull` -> `awarb.full`. |
| T6 decode error (not in the 3 r1 scenarios; added by me) | **FAIL (trace cannot complete)** | `awdemux.oe` -> `aw_e` -> `err.aw` exists, `wdemux.oe` -> `w_e` -> `err.w`, `err.b/r` -> `bjoin.ie`/`rjoin.ie`. But `awdemux` has grants `g0..g2` only: no grant/ready from `err`, so `awfire` for target 3 is undefined (the detail says "holds AW until the target grants"). Likewise `wdemux` has no `g` for 3. See AXN-2. |

### 1.3 CSC table

| CSC | Result | Evidence |
|---|---|---|
| 001 FIFO push+pop, full/empty with consumers | PASS | both W FIFO types: push, d, pop, head, empty, full all connected, `full`->`awdemux.wfull`/`awarb.full`, `empty`->`wdemux`/`wmux`. |
| 002 Arbiter per-requester grant, loser holds | PASS | `awarb.g0/g1`, `ararb.g0/g1` -> top `aw_g_*`/`ar_g_*` -> `awdemux.g*`/`ardemux.g*`. `bjoin`/`rjoin` give one `gnt` index (RR pointer), no per-input grant back to the subordinate: acceptable abstraction, see AXN-1. |
| 003 Multi-writer storage has a select | PASS (note) | every register/FIFO has a single writer. `idw`/`idr` combine `fire` (+1) and `done` (-1); they are counters indexed by `sel` / the ID inside `b`/`r`, same pattern as the NoC credit counter (see 2.3). |
| 004 State bit set and clear | PASS | ID count +1 `fire`, -1 `done`; W FIFO push/pop; RR pointers `d`/`q`. |
| 005 Stall reaches every stage before resource allocation | PARTIAL | `awstall`, `wfull`, `aw_g` act at `awdemux`; W held at `wdemux` via `w_g`/`empty`. But `awsp`/`arsp` (spill registers) have no hold input and no stall reaches the manager boundary or `awsp`; see AXN-1. |
| 006 Select and data in the same stage | PASS | `awselq` with `awq`; Mux `awidx` with `awm`/`awid`; FIFO `d` = `awidx`/`awselq` at the fire. |
| 007 Polarity explicit | PASS | assumptions: all 1-bit control nets active high; `stall` "1 = stall", `full`, `empty` stated in instance details. |
| 008 Claim has a net | PASS with doc drift | every r2 claim traced above has nets. Stale r1 text remains in understanding.md sections 1-5 and the "IR cross-check" (57 instances, "decoder before spill", "no WLAST tap"); the file says the r2 section wins, so this is a documentation note (AXN-4). |

### 1.4 Source spot-checks (fetched by me)

1. https://raw.githubusercontent.com/pulp-platform/axi/master/doc/axi_demux.md: confirms "W bursts must be sent in the same order as AW beats" (line 14), the counter stall rule "stalls the AW or AR" and "decremented upon a handshake a B respectively last R beat" (line 73), and the W FIFO "pushed upon a handshake on the AW slave channel and popped upon a handshake of the last W beat" (line 75). Class (a) is correct.
2. https://raw.githubusercontent.com/pulp-platform/axi/master/src/axi_demux.sv: `i_aw_select_spill_reg` (line 105) carries `slv_aw_select_i` (line 111), so the select is registered with AW. Class (a) correct; r2 follows the code. One nuance: PULP pushes the W FIFO at the AW handshake on the slave side of the demux; r2 pushes at the target handshake (`awfire`). Equivalent for order, a design choice (c), harmless.

### 1.5 New findings introduced or left by r2

| ID | Type | Sev | Nets / instances | Why | Fix |
|---|---|---|---|---|---|
| AXN-1 | CIRCUIT | minor | `Demux/awsp`, `arsp`; boundary `m{m}_aw/w/ar`; `Demux/bjoin`, `rjoin`; `b_s*_m*`, `r_s*_m*` | The VALID/READY abstraction stops at the demux: stall/full/g nets hold `awdemux`, but nothing holds the spill register `awsp` (no enable), and no ready/stall net leaves the module toward the manager. Response channels have no per-input ready from `bjoin`/`rjoin` back to `Mux/bdemux`, so a lost B/R arbitration cannot hold the response. CSC-005 is met only inside the demux. | State this as the benchmark scope limit, or add a `hold` input to `awsp`/`arsp` driven by `awstall OR NOT g`, and a `ready` boundary output per request channel. |
| AXN-2 | CIRCUIT | minor (major if the decode-error path is used as a scenario) | `Demux/awdemux` (`g0..g2` only), `wdemux`, `ardemux`, `err` | The error slave path has no grant/ready return, so `fire`, FIFO push and W consumption for select 3 cannot be traced. r1 had the same gap; r2 did not address it. | Add `ge` to `awdemux`/`ardemux`/`wdemux` from `err` (always-ready is fine, but make the net). |
| AXN-3 | CIRCUIT | minor | `Mux/awrr.d` <- `awidx`, `arrr.d` <- `aridx`; `Demux/brr`,`rrr` | The pointer registers load the arbiter index every cycle; there is no `fire`/`valid` enable, so the pointer follows a meaningless `idx` in idle cycles. The pointer update rule is declared a design decision (c), but the IR has no enable. | Gate with `awfire`/`arfire`, or document that `idx` is held when idle. |
| AXN-4 | DRAWING/doc | minor | `understanding.md` sections 1-5 and "IR cross-check" | r1 text still states counts, "decoder taps before spill" and "no WLAST tap"; r2 section overrides it by a note. A reader of the top half gets wrong facts. | Rewrite the top half in r3 or strike the stale lines. |
| AXN-5 | CIRCUIT | minor | `Mux/bdemux`, `rdemux`, `Demux/idw.done` | The response routing by ID MSB has no net for the MSB (inside the 7-bit payload); `idw.done` carries the whole `b` (6 b) and the ID-table index is the ID inside it. Acceptable, but not traceable by net; noted as in r1 AX-6. | Document only. |

### 1.6 Verdict (axi-xbar-r2)

**Accept r2 as a benchmark.** All r1 CIRCUIT findings marked fixed are fixed in the IR by net id; the three stateful mechanisms (ID-table stall, W route FIFO, W order FIFO) and the arbiter pointer are now executable; scenarios T1-T5 trace. Remaining items (AXN-1..3) are minor and are consequences of the declared VALID/READY abstraction; the benchmark must state that back-pressure to the manager boundary and the decode-error path are not modelled. If the decode-error slave is meant to be exercised, do r3 for AXN-2.

---

## 2. noc5-v2-r2 (top 24 inst / 122 nets; InputUnit 18 / 42; OutputUnit 5 / 10; VcAlloc 20 / 70; SwAlloc 20 / 70)

### 2.1 r1 finding verification

| Finding | Author status | Verified | Evidence |
|---|---|---|---|
| NOC-1 buffer valid/empty/full, push enable, link valid | Fixed | **yes** | InputUnit: link `rxv` -> `ff.rx_v` -> `flitv` -> `demux.v`; `demux.we0/we1` -> `we0/we1` -> `q{v}.we`; `q{v}.empty` -> `empty{v}` -> `st{v}.empty`; `q{v}.full` -> `full{v}` -> `ovfc` -> `ovf`. OutputUnit: `grant` -> `txv.d` -> `tx_v`; top `txv{P}`, `rxv{P}`. `sareq` valid derives from `empty`. |
| NOC-2 VA cand/gnt cannot pair in-VC and out-VC | Fixed | **yes** | VcAlloc nets `cand{i}_{v}` (10 b, one per input VC) -> `s2_*/c{i}_{v}`; `win{j}_{w}` (10 b, one per output VC) -> `s1_*/g{j}_{w}`; `s1_i.gnt0/1` -> `vagnt{P}_{v}` (2 b). Matches Peh/Dally Fig. 8(b): v:1 arbiter per input VC, then p·v:1 per output VC (10:1). |
| NOC-3 cred_ok/SA select | Documented | **yes** | `ia{i}.cr0..cr4` (2 b each) and `ia.ovc` -> `iovc{i}` -> `oa{j}.v{i}`; `cred` detail "ok = 1 when count > 0". |
| NOC-4 VC state hidden in `detail` | Fixed | **yes** | `st{v}` (logic) + `cx{v}` register: `st.ctx_out` -> `nctx{v}` (8 b) -> `cx.d`, `cx.q` -> `ctx{v}` -> `st.ctx_in`; `st.rc_en` -> `rcen{v}` -> `rc{v}.en`. |
| NOC-5 pipeline tags only | Fixed | **yes** | `str` (SA/ST data), top `sxr{P}` (xsel), `gvr{P}` (grant): `xsel{P}` -> `sxr` -> `xselr{P}` -> `xbar.s*`; `gv{P}` -> `gvr` -> `gvr{P}` -> `ou.grant`; `stp` -> `str` -> `xin{P}` -> `xbar.in*`. Decrement at SA: `oa.dec` -> `dec{j}` -> `sadec{P}` -> `ou.dec_vc` -> `cred.dec`, so the next SA sees the count. |
| NOC-6 tail to next head hand-off | Documented | **yes (documented only)** | T2 text; no structure. Acceptable (c). |
| NOC-7 arbiter pointer state | Fixed | **yes** | VcAlloc `r1_i`,`r2_i` (`p1n/p1q/p2n/p2q`), SwAlloc `iar{i}`,`oar{i}` (`ipn/ipq/opn/opq`), fed back to `ptr`. |
| NOC-8 inc/dec same cycle | Documented | **yes** | `cred` detail and assumptions; see CSC-003 below. |
| NOC-9 hidden credit/arb nets | DRAWING, not changed | n/a | still a drawing item. |
| NOC-10 spec text | Done | not checked | - |

### 2.2 Scenario traces

| Scenario | Result | Path (ids) |
|---|---|---|
| T1 head flit W -> E | **PASS** | BW: `rxW`,`rxvW` -> `iuW/rx`,`rx_v` -> `ff` -> `flit`,`flitv`; `dec` -> `vcsel` -> `demux.sel`; `we0`,`push0` -> `q0`; `empty0`. RC: `st0.rc_en` -> `rcen0` -> `rc0`; `h0` -> `ft0` -> `ftype0`; `rcp0`(E) -> `st0` -> `nctx0` -> `cx0`. VA: `vareqW_0` -> `va/rq3_0` -> `s1_3`; `vfreeE` -> `free1` -> all `s1_*.f1`; `cand3_0` -> all `s2_*.c3_0`; `win1_0` -> all `s1_*.g1_0`; `vagntW_0` -> `iuW/va_gnt0`; `vallocE` -> `ouE/alloc` -> `vst`. SA: `sareqW_0` -> `sa/rq3_0` -> `ia3`; `crokE` -> `cr1`; `oreq3` -> `oa1.r3`; `ogn1` -> `ia*.g1`; `sagntW` -> `iuW/sa_gnt` -> `pop`,`xmux`,`stamp` -> `stp` -> `str`; `sadecE` -> `ouE/dec_vc` -> `cred.dec`; `xselW` -> `sxrW`; `gvE` -> `gvrE`. ST: `xinW` -> `xbar.in3`; `xselrW` -> `xbar.s3`; `xoE` -> `ouE/flit`; `gvrE` -> `grant`. LT: `tx` -> `txE`, `tx_v` -> `txvE`. |
| T2 body/tail hold and release | **PASS** | `ctx0` holds state, port, out VC; `sa_req0` rebuilt from it while `empty0`=0. Tail: `ouE/dec.tail` (registered grant AND tail type) -> `tail` -> `vst.tail` -> `vc_free` -> `vfreeE` -> `va.free1`. Input side: `ftype0` + `pop0` -> `st0` -> idle. Hand-off cycle documented. |
| T3 credit return | **PASS (local)** | `pop.credit` -> `credit` -> `coutW`; neighbour `cinE` -> `ouE/credit_in` -> `cred.inc`; `sadecE` -> `cred.dec`; `cred.ok` -> `cred_ok` -> `crokE` -> `sa.cr1`. Loop closes only across routers (single-router IR). Decrement at SA fixes the r1 double-grant timing risk. |
| T4 N and W contend for E | **PASS** | `oreq0`,`oreq3` -> `oa1.r0,r3`; `ogn1` one-hot -> `ia0.g1`,`ia3.g1`; loser: no `sagnt`, no `pop`, `xsel` ignored (no `gv` for the loser because `gv1` is the output's `any`). `opn1` -> `oar1` -> `opq1` -> `oa1.ptr`. |
| T5 both VCs of one input request VA | **PASS** | separate `cand3_0`,`cand3_1`; separate `win{j}_{w}`; pairing by bit position. |
| T6 buffer full guard | **PASS** | `full0/1` -> `ovfc` -> `ovf` -> `ovfW`. |
| T7 last credit, two inputs want the same output VC | **PASS** | one grant per output per cycle (`oa.gnt` one-hot); `dec` registered at SA, so next cycle `cred.ok` sees count-1. |

### 2.3 CSC table

| CSC | Result | Evidence |
|---|---|---|
| 001 FIFO | PASS | `q0`,`q1`: `push`,`we`,`pop`,`head`,`empty`,`full` all connected; `full` consumer is `ovfc`; `empty` consumer `st{v}`. |
| 002 Arbiter grants, loser holds | PASS | `oa.gnt` (`ogn`), `s2.gnt0/1` (`win`), `s1.gnt` (`vagnt`), `ia.gnt` (`sagnt`); losers get no grant and re-request from held `ctx`. |
| 003 Multi-writer storage has a select | **PASS by interpretation; fails a literal reading** | `OutputUnit/cred` has two writers, `inc` (`credit_in`, 2 b one-hot VC) and `dec` (`dec_vc`, 2 b one-hot VC). Each writer carries its own per-VC one-hot enable, which is the select of which counter entry changes. There is no select between the two writers. Simultaneous inc+dec on the same VC is defined as net zero (an up/down counter, not a conflicting store), documented in `cred` detail and assumptions. I accept this: both strobes combine arithmetically, and no data is selected. But CSC-003 as written ("2 or more writers need a select") would flag it, and AXI's `idw`/`idr` (`fire` +1, `done` -1) have the same shape. Recommendation for docs/36: add an explicit exemption for up/down counters with one-hot per-entry strobes and a stated simultaneous-update rule, so that the rule does not demand an invented mux. Other storage (`cx{v}`, `q{v}`, `vst`, pointers, `str`, `sxr`, `gvr`, `tx`, `txv`) has one writer; `vst` has set (`alloc`) and clear (`tail`) on different bits. |
| 004 State bit set and clear | PASS | `vst`: set `alloc`, clear `tail`; `cx`: state transitions in `st`; `cred`: inc/dec; `q`: push/pop. |
| 005 Stall before resource allocation | PASS | SA checks `cr` (credit) and `empty` before grant; VA checks `free`; decrement at the grant, before the flit crosses. Upstream back-pressure is the credit itself. |
| 006 Select and data in the same stage | PASS | `sxr` (select), `gvr` (grant), `str` (flit) are all registered from the same SA cycle; `stamp.ovc` and `xmux.sel` use the same grant. |
| 007 Polarity | PASS | assumptions: control nets active high (`empty`,`full`,`valid`,`we`,`vc_free`,`cred_ok`). `vst.free` 1 = free stated. |
| 008 Claim has a net | PASS with doc drift | all r2 claims traced above. Stale r1 text remains in understanding.md sections 2-5 and "IR cross-check" (counts 14/92; "decrements when it sends a flit"; "ISCA not extractable" still in the S2 line); the r2 section overrides it (NOC5N-4). |

### 2.4 Source spot-checks (fetched by me)

1. Peh and Dally, https://people.eecs.berkeley.edu/~kubitron/cs258/handouts/papers/dally-specmodel.pdf (downloaded, text extracted): the tail flit, once granted crossbar passage, "informs the virtual-channel allocator to release the reserved output VC"; the head leaves "with its vcid field updated to VC 1"; the VC router switch allocator has "a v:1 arbiter in the first stage" and a p:1 arbiter per output; Fig. 8(b) VC allocator has "the first stage of v:1 arbiters for each input virtual channel, followed by a second stage of piv:1 arbiters for each output virtual channel". All class (a) claims in 2b are supported, and r2's VA structure matches 8(b).
2. Release timing nuance: the paper releases at crossbar grant; r2 clears `vst` when the tail reaches ST (one cycle after SA, via `gvr`+`dec.tail`). One cycle later than the paper, a design choice (c), safe.
(The ISCA 2004 availability claim I did not re-fetch in this round; it was read in r1 review.)

### 2.5 New findings introduced or left by r2

| ID | Type | Sev | Nets / instances | Why | Fix |
|---|---|---|---|---|---|
| NOC5N-1 | CIRCUIT | minor | `OutputUnit/cred`, `NOC5/sadec{P}`, `cin{P}` | Credit counter has no overflow/underflow limit net (init 4, max 4); `ok` is count > 0 only. An extra credit with a faulty neighbour would exceed depth. Only the input-side `ovf` exists. | document the invariant, or add a `max` guard. |
| NOC5N-2 | CIRCUIT | minor | `InputUnit/pop`, `credit`, `stamp`, `str` | The credit leaves at the SA grant (same cycle as the pop). The slot is truly free at SA only if the buffer read is combinational at `head`; r2 states pop at SA. The credit therefore returns one cycle before the flit crosses the link. This is a legitimate design choice but not stated as such. | state "credit at SA" in assumptions. |
| NOC5N-3 | CIRCUIT | minor | `ia{i}.ptr`/`iar{i}` 1 b, `oar{i}` 3 b, `p1q/p2q` 8 b | Pointer registers load `nptr` every cycle with no enable; as in AXN-3, idle cycles can disturb the pointer unless `nptr` holds. | document, or gate with `gv`/`alloc`. |
| NOC5N-4 | DRAWING/doc | minor | `understanding.md` | Stale r1 text (see CSC-008). | rewrite top half in a later revision. |
| NOC5N-5 | CIRCUIT | minor | `NOC5/xbar` `s0..s4` per input (5 b) | Crossbar select is per input; exclusivity per output depends on SA (one grant per output), not on a net. Unchanged from r1, accepted there. | none. |

### 2.6 Verdict (noc5-v2-r2)

**Accept r2 as a benchmark.** All r1 CIRCUIT findings are fixed or documented as claimed, verified by net ids; traces T1-T7 pass; the main r1 risk (no valid/empty, unpairable VA) is resolved and the VA structure matches the cited paper. The credit counter's inc/dec without a select is a spec-interpretation point (CSC-003), not a circuit error; accept with the exemption note. The remaining items are minor and need no r3.

---

## 3. Summary

| Circuit | Verdict | r1 CIRCUIT findings really fixed | Top issues left |
|---|---|---|---|
| axi-xbar-r2 | accept as benchmark (state the VALID/READY scope limit) | AX-1,2,3,4,7,8 verified; AX-6 honestly unknown | AXN-1 stall stops at `awdemux` (no hold on `awsp`, no ready to manager); AXN-2 decode-error path has no grant net; AXN-3 RR pointer has no enable |
| noc5-v2-r2 | accept as benchmark | NOC-1,2,4,5,7 verified; NOC-3,6,8 documented | CSC-003 reading for the credit counter (inc/dec without a select; accepted as an up/down counter, but docs/36 should say so); NOC5N-2 credit at SA stated nowhere; stale r1 text in understanding.md |

Unverified (b) sources still: AMD PG059, Wikipedia WID statement, MIT 6.5900 handout, gem5 InputUnit, credit-carries-VC-id statement. None of them carries a structural claim that the IR depends on beyond what Peh/Dally and PULP support.

Not implemented: no automatic CSC validator exists in `harness/`; CSC-001..008 above were checked by hand plus a structural script. The author's "script check" for CSC-001 was not available to me; I re-checked port connectivity myself.
