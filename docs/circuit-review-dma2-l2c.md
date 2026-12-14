# Independent circuit review: dma2-v2 and l2c-v2

Reviewer is not the author. Inputs: `examples/<name>/understanding.md`, `specs/<name>.md`, `circuit.json` (every module). Drawings were not consulted. Files under examples/specs were not edited.

Mechanical check (own script over all modules of both circuits): every net endpoint exists, widths equal the port widths, directions are legal, no unconnected instance or module port, module_ref port lists match instance ports. Result: zero violations. So "all ports connected" holds. It says nothing about whether the circuit works; the traces below do.

Convention note: both IR files omit VALID/READY. Where a FIFO or arbiter has no pop/grant/hold net, a trace cannot show what happens on contention. The IR is also inconsistent: some FIFOs have `pop`/`full` (DMA `w_ord`, Rob `order`, Retire `mq`; L2 `rq0.pop`, `rq0.full`), others do not (DMA `dq`, `tq`, `wq`, `dbuf`, `skid`; L2 `rs0/1`, Refill `fq`).

Source classes: (a) confirmed by a source I read in this review, (b) cited but not read / not verifiable by me, (c) author's own design decision.

---

## 1. DMA2 v2

### 1.1 Scenario traces

| # | Scenario | Result | Net trace / reason |
|---|---|---|---|
| D1 | CSR doorbell | PASS | `csr_req`(64) -> Csr.`req` -> `dec`.d0/w0 -> `head0`.d/en -> `hd0`(48) and `k0` -> ch0 `head`,`kick` -> Chan `head`,`kick` -> Fetch `head` -> `pmux`; `kick` -> `run`. Doorbell while the channel is busy is not handled (no busy input to `dec`/`head0`): D-8. |
| D2 | Descriptor fetch AR/R | PASS with gaps | Fetch: `run`.go -> `ptr`.en; `cur` -> `argen` -> `arq` -> `arff` -> `ar`(66) -> Chan `dar` -> `armux`.i0 -> `ar` -> `ar0` -> `ar_arb`.i0 -> `m_ar`. R: `m_r` -> `r_dmx` (ID[4]) -> `r0` -> Chan `r` -> `rsplit` -> `rd` -> Fetch `r` -> `asm` -> `dsc`(256) -> `nx`,`pack`. 2 x 128-bit beats = 256-bit descriptor; widths consistent. Gaps: `run` has no "descriptor received" input (only `endf`), so "wait for R before reloading ptr" is not carried; `armux` has no select/grant net, so "descriptor has priority over data read" (understanding.md sec. 2) is not in the IR (D-4, D-5). |
| D3 | Next-pointer chain | PASS | `nxt`(48) -> `pmux`.next; `selh` picks head vs next; `ptr` reloaded; `endf` -> `run`. End marker confirmed (1.2). |
| D4 | Descriptor queue to splitter | FAIL (flow control) | `desc`(304) -> `dq`.in -> `dout` -> `fork` -> `cmd` -> `issue`.cmd. `dq` has no `pop`; Issue has no ready toward `fork`/`dq`. `ctx` has two writers (`cmd` and the `next` loop) and no load/advance select. Nothing stops `dq.out` presenting the next descriptor while `ctx` is busy (D-4). |
| D5 | Burst split at 4 KB | PASS (function) / gap | `ctx`.cur -> `split` (min of rest, 4 KB src, 4 KB dst, 16 beats) -> `burst`(104), `nbytes` -> `adv` -> `next` -> `ctx`; `lastb` -> `pack`. 16 beats x 16 B = 256 B, so only the 4 KB crossing needs checking. Gap: `pick` has no stall output to `ctx`/`adv`/`pack`, so "stall if none" (no free slot) cannot propagate. `free`.release and `free`.slot are 3-bit slot ids with no valid strobe (D-4, D-9). |
| D6 | AR out, R back into buffer | PASS with defect | `pack`.ar -> `arff` -> `rar` -> `armux`.i1. Tickets: `rtick`(16) -> Rob `order`.in; `wtick`(64) -> WrGen `tq`,`wq`; `ord`(4) -> Retire `order`. R: `rr` -> Rob `rdec` -> `rob`.wr (slot), `valid`.slot/last. Drain: `drain`.rslot -> `rob`.rslot -> `rbeat` -> `pack` -> `skid` -> `beat` -> WrGen `dbuf`. Defect D-1: `valid` has no clear. |
| D7 | AW then W in order | PASS for data bursts; FAIL across status write | Data: `tq` -> `awg` -> `awff` -> `daw` -> `awmux`.i0; `dbuf` -> `wgen` (count from `wq`, WLAST) -> `wff` -> `dw` -> `wmux`.i0. Top: `aw0` -> `aw_arb` -> `m_aw`; `awgnt` -> `w_ord`.push; `wsel` -> `w_mux`.sel; `wlast` -> `w_ord`.pop. W follows AW grant order for data bursts. See D-2 for the status write. |
| D8 | B -> slot release | PASS with gap | `m_b` -> `b_dmx` -> `b0` -> Chan `b` -> Retire `bdec` -> `bd`(5) -> `seen`.bd,`acc`.bd; `rdone`(5) -> `seen`.rd; `both` (head of `order` + flags) -> `rel`(3) -> `seen`.clr and TOP.`release` -> Issue `free`.release. In-order commit is correct. Gap: Rob complete bit not cleared (D-1). |
| D9 | Status write-back, done, irq | FAIL (ordering) | `lastc` -> `wbfsm` (`meta` from `mq`, `stat` from `acc`) -> `wb`(64) -> `wbgen` -> `wbaw`/`wbw` -> `sa`/`sw` -> `awmux`.i1/`wmux`.i1, `wbsel` -> both sel. Status B: `bdec`.`wback` -> `wbfsm` -> `done`(4) -> `dn0` -> Csr `sts` -> `pend` -> `irqg` (with `ie`) -> `irq`. The net chain is complete; behaviour is wrong when the next descriptor is already in flight (D-2). |
| D10 | Both channels contend for the AXI master | PARTIAL | AR: `ar0`,`ar1` -> `ar_arb` -> `m_ar`; AW: `aw0`,`aw1` -> `aw_arb`. The arbiters have no grant/ready nets back to the channels (only `aw_arb`.gnt -> `w_ord`). Loser hold, `arff`/`awff` retention and the `awmux` select cannot be traced. `w_ord` has no `full`; each channel can have up to 8 AWs in `tq` (16 total > 8) (D-3, D-5). R and B return: demux by ID[4], no contention, correct. |

### 1.2 Source classification

| Claim | Class | Evidence |
|---|---|---|
| Descriptor is 256 b: flags 32, length 32, next, src, dst 64 each | (a) | "Each descriptor is a 256-bit packed struct" - https://danielkellerm.github.io/iDMA/architecture/frontend/descriptor/ |
| End of chain = next all ones | (a) | "Use `0xFFFFFFFF_FFFFFFFF` to mark the end" - same URL |
| Prefetch depth 4 (`NSpeculation`), input/pending FIFO depth 8 | (a) | "Number of descriptors to prefetch speculatively." default 4 - same URL |
| Writing nonzero `desc_addr` starts fetch | (a) | "Writing a non-zero address to it triggers the fetch engine" - same URL |
| iDMA has no status write-back (poll status or irq flag) | (a) | same page describes only status-register polling and the irq flag |
| Split at 4 KiB, max 256 beats (AXI) | (a) | "ensures bursts do not cross 4 KiB page boundaries" - https://danielkellerm.github.io/iDMA/architecture/backend/ |
| Dataflow FIFO per byte lane | (a) | "an array of independent FIFOs, one per byte lane" - same URL |
| iDMA backend does not describe ID allocation | (a) | page lists only `AxiIdWidth`; matches the author's note |
| Channel coupler holds AW until first R beat | (a) | "holds back AW requests until the first corresponding R beat arrives" - same URL |
| W follows AW via FIFO of ID bits; manager index prepended to ID; round-robin | (a) | "highest bits of the `aw_id`" into a FIFO - https://github.com/pulp-platform/axi/blob/master/doc/axi_mux.md |
| PG021: SG descriptors, completed status, interrupt on complete | (a, partial) | "Completed status and Interrupt on Complete are also included" - https://docs.amd.com/r/en-US/pg021_axi_dma/Scatter-Gather-Descriptor. That page does not say a status word with byte count is written back, and says nothing on TAILDESC starting a fetch. |
| PG021: TAILDESC starts fetch; CURDESC/DMACR/DMASR; dedicated SG master; bytes-transferred write-back | (b) | `Core-Overview`, `Scatter/Gather-Mode` pages not fetched by me |
| iDMA paper arXiv 2305.05240 | (b) | author used abstract only |
| AXI4: W in AW order, reorder across IDs, same-ID order | (b) | author states general knowledge; no spec read |
| 128-bit data, 16 beats, 48-bit address, 5-bit ID, 8 slots, queue depths, one common splitter | (c) | author's parameters |
| Slot = ROB entry = AXI ID, released after read drained and B received | (c) | author's scheme |
| Status write-back after all bursts, no in-channel W order queue | (c) | author's simplification; falsified by D-2 |
| Descriptor and data share one AR/AW/W per channel; one status word format | (c) | author's design |

### 1.3 Findings

| ID | Type | Sev | Ids | Why | Proposed fix |
|---|---|---|---|---|---|
| D-1 | CIRCUIT | major | Rob `valid` (ports `slot`,`last`,`ready`); nets `slot`,`rslot`,`ready` | Burst-complete bit is set from `rdec`.slot/`rlast` but has no clear input; `drain`.rslot goes only to `rob`.rslot. After release and reallocation, the stale complete flag lets `drain` read a burst whose data has not arrived. | Add `valid.clr` driven by `drain.pop` (or release) with slot. |
| D-2 | CIRCUIT | major | Chan `wbsel`,`awmux`,`wmux`; Retire `wbfsm`,`acc`,`lastc`; assumption 5 | Assumption says the status write never interleaves because it is issued after all bursts completed. But Issue/`tq`/`awg` keep producing the next descriptor's bursts (dq prefetch, 8 slots). When the status AW is issued, data AWs of the next descriptor may already be granted on `m_aw` with W still pending. Flipping `wmux` (shared sel with `awmux`) sends the status W before that data W, and `w_ord` maps W beats to the wrong AW. `acc` (error/byte count) may also already include next-descriptor bursts when `aclr` fires. | Stop Issue at descriptor end until status B, or give the channel a W order queue across `awmux`/`wmux`; tag `acc` per descriptor. |
| D-3 | CIRCUIT | major | `w_ord`,`aw_arb`,`awgnt` | `w_ord` is 8 deep with no `full`; `aw_arb` cannot be throttled. Up to 16 AWs outstanding. | Add `w_ord.full` -> `aw_arb` hold, or size 16. |
| D-4 | CIRCUIT | major | Fetch `run`; Issue `ctx`,`pick`,`pack`; Chan `dq` | No back-pressure path: `dq` has no pop; `pick` stall does not reach `ctx`/`adv`/`pack`; `ctx` has two writers without select; `run` lacks a "descriptor received" input. D2/D4/D5 only pass by assuming handshakes the IR does not hold. | `dq.pop` from Issue, `pick.stall` -> `ctx`/`pack`, `ctx.load`, `asm.valid` -> `run`. |
| D-5 | CIRCUIT | major | `ar_arb`,`aw_arb`, Chan `armux`,`awmux`,`wmux` | Contention (D10) cannot be traced: no grant return to channels; `armux` has no select (priority claim not in the IR). | Add `gnt0/gnt1` back to channel FF hold; `armux.sel` from Fetch. |
| D-6 | CIRCUIT | minor | WrGen `wgen` ("strobe all ones"), Issue `split` | Length is in bytes; a tail not a multiple of 16 B writes beyond the destination; unaligned first beat needs a strobe. | First/last strobe from `split`, or add a length-multiple-of-16 assumption. |
| D-7 | CIRCUIT | minor | `awg`,`bdec`; ID `{ch,isDesc,slot}` | Channel bit is a per-instance constant but the IR has no parameter; both channels share module `Chan`. Status write ID needs isDesc=1; not shown. | Instance parameter or `chan_id` net. |
| D-8 | CIRCUIT | minor | `csr`/`dec`/`head0`; `done`(4) | No busy/error input to `dec`; doorbell on busy channel undefined; meaning of the 4-bit `done` unspecified. | Add `busy` from `run`; document `done` fields. |
| D-9 | CIRCUIT | minor | `free.slot`/`free.release`,`seen.clr`,`rdone`(5) | Slot buses with no valid strobe: no event cannot be told from slot 0. | Valid bit or one-hot. |
| D-10 | DRAWING | minor | Chan `armux` "descriptor fetch over data read" | Label asserts a priority that no net shows. | Relabel "AR merge (priority: assumption)". |
| D-11 | DRAWING | minor | FIFOs without pop/full | Drawing must not imply handshakes the IR does not hold. | Legend note: handshakes omitted. |

### 1.4 Verdict: needs revision r2

Net-level checks pass, but D-1 and D-2 are functional errors present in the IR, and D-3/D-4/D-5 mean contention and flow control cannot be traced. Fit as a structural block diagram of the shared AXI master and read pipeline; not fit as a correct circuit.

---

## 2. L2C v2

### 2.1 Scenario traces

| # | Scenario | Result | Net trace / reason |
|---|---|---|---|
| L1 | Read hit | PASS | `t_req0` -> `rq0`.in -> `t_q0` -> `issue`.in0 and `bs0` -> `t_sel0` -> `issue` -> `t_b1req` -> Bank `bk_req` -> `s0` -> `bk_query` -> Arrays `ar_query` (`split`.set -> all `ra`; `delay`) -> `ar_ways`(1277) -> Lookup `lk_record` -> `unpack` -> `cmp0/1` -> `choose` -> `select` -> `word` -> `result` -> `lk_hitrsp` -> `bk_hit` -> `reply`.hit -> `bk_return` -> `t_b1rsp` -> top `reply` -> `t_o0` -> `rs0` -> `t_rsp0`. Widths: 1277 = 200+2*26+2*512+1. Geometry: 256 sets x 2 x 64 B = 32 KiB; PA[7:6] bank, PA[15:8] set, tag PA[39:16], consistent. |
| L2 | Read miss, MSHR allocate, memory read | PASS with gaps | `lk_miss`(208) -> `bk_miss` -> `miss`.alloc -> `cam`/`table`/`pack`; `allocr`.new -> `pack` -> `rq` -> `ms_read` -> `bk_read` -> `t_b2mrq` -> `mrd` -> `mem_rd`; `mrd`.g2 -> `rd_gnt` -> `miss`.gnt -> `rq`.gnt. Gaps: no reservation (L-1), no waiter count (L-5), Read Q depth (L-7). |
| L3 | Refill, install, replay, response | PARTIAL | `mem_fill` -> `fdemux` -> `bk_fill` -> `install`: `fq` -> `dec` -> `slot` -> `bk_slot` -> `miss`.slot -> `table`.ra -> `bk_pending`(416) -> `replay` -> `first`(208) -> `merge` -> `bk_refwr` -> `update`.refill -> `commit` -> `array`.write -> `steer`; `word` -> `fillff` -> `bk_refrsp` -> `reply`.refilled; `rf_rel` -> `bk_done` -> `allocr`.rel. Two waiters (2 x 208) but one `first` output and one `rsp`: secondary response not carried (L-6). Fill queue has no flow control (L-9). |
| L4 | Eviction of dirty line | FAIL | `lk_evict` -> `vvalid` -> `bk_vvalid` -> `wbuf`.push with `bk_victim`(552) -> `fifo`; `wbuf`.wb -> `bk_wb` -> `t_b0mwb` -> `mwr`; `mwr`.g0 -> `wb_gnt` -> `fifo`.sent; `mem_ack` -> `akdemux` -> `bk_ack` -> `ackd` -> `free`. Chain exists. Failures: the victim way is never invalidated or reserved (L-2); `ackd` -> `free` carries no entry index (L-10). |
| L5 | New miss to a line still in the WB buffer | FAIL | `bk_maddr` -> `wbuf`.chk -> `wcam` -> `bk_wbhit` -> `miss`.wbhit -> `rq`.hold. The check is a combinational compare of the incoming miss at alloc time; `hold` is one bit on the whole queue. It drops as soon as `chk` changes while the WB entry is still unacked, releasing the stale read; while asserted it blocks older reads to other lines (L-3). |
| L6 | MSHR full: stall to requester ready | PARTIAL | `ms_full` -> `bk_mfull` -> `stall` -> `bk_full` -> `t_b3full` -> `issue`.busy3 -> no `pop` -> `rq`.full -> `t_rdy` -> `req_rdy`. The chain is complete as nets, but it is late (L-1: requests already in S1..S3 still allocate), blocks hits too (L-12), and `req_rdy` is wired to `full` (L-11). |
| L7 | Store hit vs refill write; hit vs refill response | FAIL | `update`.store/refill -> `commit` (refill wins); `reply`.hit/refilled -> `return`. No net tells `probe`/`s0`/`install` that the loser lost; the store or hit response is dropped (L-4). |
| L8 | Memory read/write arbitration, fill and ack return | PASS | `mrd`/`mwr` grants return to banks; fills and acks return by bank bits (ID format is an unstated assumption, L-10). |

### 2.2 Source classification

| Claim | Class | Evidence |
|---|---|---|
| One MSHR per concurrent miss; comparator over all MSHRs for data in transit | (a) | "n way comparator... data in transit from memory" - Kroft, https://www.cs.auckland.ac.nz/courses/compsci703s1c/resources/Kroft.pdf (PDF read with pdftotext) |
| Four MSHRs near optimal | (a) | "4 registers appear to be optimal" - same |
| OpenPiton L2: 64 KB/tile, 4-way, 64 B lines | (a) | "default configuration is 64KB per tile and 4way" - https://parallel.princeton.edu/openpiton/docs/micro_arch.pdf (PDF read with pdftotext) |
| OpenPiton L2: 8-entry MSHR, tag 26 b/way, state 256 x 66, data 4096 x 144, single R/W port | (a) | "The MSHR has 8 entries and each entry has 2 bits" - same |
| OpenPiton: 4-stage and 3-stage pipelines; stall when MSHR cannot be allocated; stall on same-set alias | (a) | "stalled from entering the pipeline if any other operations" alias same set - same |
| OpenPiton write-back guard prevents read overtaking write-back (network, L1.5 to L2) | (a) | "to prevent read requests from overtaking writeback requests" - same |
| RSIM: reserve WB-buffer slot before allocating MSHR | (a) | "no MSHR will be allocated for this REQUEST" - https://ditec.um.es/gacop/tools/rsim-x86/manuals/html/node106.html |
| CVA6: one miss at a time, dirty victim written back before refill, LFSR when set full | (a) | `state_d = WB_CACHELINE_MISS;` - https://raw.githubusercontent.com/openhwgroup/cva6/master/core/cache_subsystem/miss_handler.sv |
| Primary/secondary MSHR split | (b) | Tuck et al. MICRO 2006 not read |
| H&P write buffers, lockup-free | (b) | not fetched |
| Home-slice mapping by low address bits (S7) | (b) | not read |
| Miss vs WB-buffer policy (hold) | (c) | author says no source; OpenPiton's guard is a network ordering device, not a cache-internal hold |
| 2-way, 4 banks, PA split, widths, MSHR depth 8 with one secondary, WB depth 4, LRU, stage numbering | (c) | author parameters |
| Refill beats store on the write port | (c) | OpenPiton stalls the other pipeline's stage; it does not say refill wins |
| Dispatch blocks the queue head on a full bank | (c) | author design |

### 2.3 Findings

| ID | Type | Sev | Ids | Why | Proposed fix |
|---|---|---|---|---|---|
| L-1 | CIRCUIT | major | `stall`.hold -> `s0`.hold only; `bk_full`; Lookup `mrec`,`vaddr` | Stall holds only S0. Requests already in S1..S3 can miss and push/alloc into a full MSHR file or WB buffer. No credit or reservation (RSIM reserves first [a]). | Reserve MSHR + WB slot at S0/S1 (credit count), or hold every stage; `full` = free slots minus in-flight. |
| L-2 | CIRCUIT | major | `choose`,`mrec`,`vd`,`lru`,`array.write`,`table` | The victim way is neither invalidated nor reserved at miss time. (i) A store hit to the victim line after the WB push is overwritten at refill (lost update). (ii) A third miss in the same 2-way set can pick the way of a miss still in flight and evict it before its refill. OpenPiton stalls same-set aliasing [a]. | Per-set/way pending bit (written from `mrec`, cleared on refill); `choose` skips pending ways and stalls when none. |
| L-3 | CIRCUIT | major | `wbuf`.chk/hit, `bk_wbhit`, `rq`.hold | Policy check is one combinational bit about the incoming miss applied to the whole Read Q. Not state: hold drops while the WB entry is pending; unrelated older reads are blocked. Author already marks it unverified. | Per-entry wait tag set at enqueue from `wcam`, cleared by `free`; or forward from WB. |
| L-4 | CIRCUIT | major | `update` (store vs refill), Bank `reply`, top `reply` | Arbiter losers have no back path: store hit lost when refill wins (data corruption); a response lost. | Add `commit_ack`/replay to `probe`/`s0`; response grant to `result`/`fillff`. |
| L-5 | CIRCUIT | major | `cam`,`allocr`,`table` (1 primary + 1 secondary) | A third request to an in-flight line has no refusal path: `ms_full` reflects only free slots. | Per-entry waiter count and `waiter_full` -> `stall`. |
| L-6 | CIRCUIT | major | `replay`,`fillff`,`rf_rel`,`rsp`(144),`bk_done` | Two waiters per entry but one `first`, one `rsp`, and `done` frees the slot after one replay. The secondary waiter is never answered. | `replay` as a sequencer (counter, two outputs); `done` after the last waiter. |
| L-7 | CIRCUIT | major | `rq` (4 x 48) vs 8 MSHR entries; `stall` | 8 primary misses need 8 queue entries (more while held); `rq` has no `full` and `stall` ignores it. | `rq.full` into `stall`, or depth 8. |
| L-8 | CIRCUIT | major | Refill write vs in-flight lookup (author: "not modelled") | A request whose S1 read precedes the refill write but whose CAM check (S3) follows slot release misses a now-resident line and allocates a duplicate fetch; the line may then sit in both ways. Same for load after store to the same line in S1..S3. | Re-lookup or forward at S3, or block lookups to a set with an install in progress. |
| L-9 | CIRCUIT | minor | Refill `fq` (2 x 520), `mem_fill`,`mem_ack`; `rs0/1` | No ready/credit: up to 8 fills outstanding per bank against a 2-deep queue; response FIFOs have no `full` (acknowledged). | `fq.full` credit to memory side, `rs.full` into top `reply`. |
| L-10 | CIRCUIT | minor | `ackd` -> `free`; ack ID 8 b; commands 48 b | Ack carries no entry index, so frees the oldest sent entry: needs in-order acks (undocumented). Fill/ack ID bank bits are not a field in the 48/552 b commands. | Document ordered ack and ID format, or carry entry index. |
| L-11 | CIRCUIT | minor | `t_rdy0`,`t_rdy1` | Ports named ready are wired to `rq.full` (inverted sense). | Rename `req*_full` or add inversion. |
| L-12 | CIRCUIT | minor | `stall` (mfull or wfull blocks all) | Hits are blocked at saturation, not hit-under-miss as the spec implies ("keep serving hits", Kroft). Author decision (c) but not stated. | State as assumption, or stall only misses. |
| L-13 | DRAWING | minor | Arrays2 `delay` / `array` S1 | `delay` ("S1 request align") and `array` ("S1") can read as two stages; it is one. | Draw `delay` inside S1. |
| L-14 | DRAWING | minor | `t_rdy*`,`full`/`busy` nets | Active-low/high sense invisible. | Show polarity on labels. |
| L-15 | DRAWING | minor | `stall` -> `s0.hold` | A picture implying a global pipeline stall is wrong for the IR (only S0 holds) until L-1 is fixed. | Do not draw as global stall. |

### 2.4 Verdict: needs revision r2

Geometry, widths and the hit path are correct and the back-pressure chain exists as nets. Miss, eviction, merge and arbitration scenarios fail (L-1 to L-8): the IR lacks victim reservation, per-entry WB wait, arbiter loser paths and waiter sequencing.

---

## 3. Summary

- DMA2 v2: needs r2. Top: D-1 (ROB complete bit never cleared), D-2 (status write-back interleaves with the next descriptor's AW/W via shared `wbsel`, breaking W-in-AW-order and `acc`), D-3 (`w_ord` overflow).
- L2C v2: needs r2. Top: L-1 (stall holds S0 only), L-2 (no victim way reservation), L-3 (WB hold is a combinational bit on the whole queue), L-4 (arbiter loser lost), L-6 (secondary waiter unanswered).
- Unverified (b): PG021 `Core-Overview`/`Scatter/Gather-Mode`, iDMA paper, AXI spec, Tuck MICRO'06, H&P, OpenPiton slice-mapping papers.
- Validators not implemented in the harness that would have caught these: FIFO consumers must have pop/full; arbitration switches must have a grant-return net; registers with two writers need a select; per-slot flag memories need set and clear.
