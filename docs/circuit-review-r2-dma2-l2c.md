# Independent circuit review of r2: dma2-v2-r2 and l2c-v2-r2

Reviewer is not the author. Inputs: `examples/<name>-r2/{r2-changes.md, understanding.md, circuit.json (all modules)}`, docs/36 (CSC-001..008), r1 findings in docs/circuit-review-dma2-l2c.md. No circuit, example, spec or harness file was edited. Net ids are `Module:net`, instances `Module.inst`.

Mechanical check (own script, all modules of both circuits): every net endpoint exists, widths equal port widths, no unconnected instance or module port, no multi-driven sink. Violations: 0 for both. Every net/instance id cited in understanding.md section 2.1 and r2-changes.md exists (four cosmetic exceptions: the author writes `Chan:arpri`, `Chan:cid`, `Issue:ictl`, `Rob:valid` with a colon, but they are instances). "Fixed in the IR" below means I checked the ids; "verified" additionally means the behaviour follows from them.

---

## 1. DMA2 v2 r2

### 1.1 Finding verification

| Id | Author | Verified | Evidence |
|---|---|---|---|
| D-1 | fixed | yes | `Rob.valid` has `clr`,`clv`. `Rob:rslot` -> `rob.rslot` and `valid.clr`; `Rob:pop` -> `order.pop` and `valid.clv`. Complete bit is set by `Rob:rlast`+`Rob:slot`, cleared at the last drained beat. |
| D-2 | fixed (Issue stops at descriptor end) | yes, with cost | `Issue.ictl` input `dne` <- `Issue:dne` <- `Chan:dne` <- `Retire:dne` (`wbfsm.dne`, pulsed with B of the status write). `lastc` is raised by `both` only when the last burst is committed, which needs drained and B received, so all data AW/W/B of the channel are complete. `Chan:wbsel` is high only while `wbfsm` is active; status AW arbitrates through `Chan:awsel`, `awdec`, then the top `aw_arb` and `w_ord` (`DMA2V2:awpush`,`gch`). `acc` holds one descriptor (cleared by `Retire:aclr`). |
| D-3 | fixed | yes | `aw_arb.push`,`gch` -> `w_ord.push`,`in`; `w_ord.full` -> `aw_arb.hold` (`DMA2V2:awhold`); depth 16 = 8 slots x 2 channels, status AW only when none outstanding. `w_mux.wlast` -> `w_ord.pop` (`DMA2V2:wlast`), `emp` from `w_ord.empty`. |
| D-4 | fixed | yes | `Chan:ldp` (`issue.pop`) -> `dq.pop` and `ret.mv`; `Chan:dqe` -> `issue.ce`; `Issue:stall` -> `ictl`, which gates `go`/`en`; `ctx.sel` = `Issue:ld`; `Fetch:dvn` -> `run.got`; `Chan:dfull` -> `fetch.full`; `Chan:hold` (OR of three ticket-queue fulls) -> `issue.hold`; `Rob:sfull`,`se`,`spop` and `Chan:stall` (dbuf full) chain to `drain`. |
| D-5 | fixed | yes | `ar_arb.g0/g1` -> `Chan:argnt` -> `ardec` -> `Chan:dgnt` (`fetch.gnt` -> `arff.clr`) / `Chan:rgnt` (`issue.gnt`). Same for AW (`awdec`, `Chan:agd`, `Chan:ags`) and W (`DMA2V2:wa0/1` -> `Chan:wacc` -> `wdec`). `arpri.sel` drives `armux.sel` and `ardec.sel` (priority is now a net). Loser's FF stays valid until grant. |
| D-6 | fixed | yes | `Issue:strb` (32 b) -> `pack` -> `wtick` (96 b) -> `tq`,`wq` -> `wgen.cnt`. Alignment src vs dst mod 16 B remains an assumption (stated, assumption 3). |
| D-7 | fixed | yes | `Chan.cid` (`chan_id` parameter 0/1 on `ch0`/`ch1`) -> `Chan:cidn` -> `fetch.cid`, `issue.cid`, `wr.cid`, `ret.cid`. |
| D-8 | fixed | partly | `Chan.bz` -> `Chan:busy` -> `DMA2V2:bz0/1` -> `Csr:busy0/1` -> `dec.ign` -> `sts.ign`. Layout of `done`/`rdone` is documented. But `bz` = fetch busy OR dq not empty OR `ret.busy`; see N-D1. |
| D-9 | fixed | yes | `Issue:rv`,`go` (set strobe `free.av`), `Retire:rv` -> `seen.clv`, `Rob:pop` -> `valid.clv`; `rdone`/`bd` carry a valid bit. |
| D-10 | fixed | yes | `Chan:arpri` exists and drives `armux`. |
| D-11 | DRAWING, not in scope | n/a | IR now has handshakes for FIFOs; legend note is a drawing task. |

### 1.2 Scenario traces on r2

| # | Scenario | Result | Trace / reason |
|---|---|---|---|
| D1 | Doorbell, busy doorbell | PASS (N-D1) | `DMA2V2:csr_req` -> `Csr:req` -> `dec` -> `Csr:w0` -> `head0` -> `Csr:k0`,`hd0` -> `DMA2V2:k0` -> `Chan:kick` -> `Fetch:kick`. Busy: `Chan:busy` -> `bz0` -> `Csr:busy0` -> `ign`. |
| D2 | Descriptor fetch | PASS | `Fetch:cur` -> `arq` -> `arff` -> `Fetch:ar`/`arv` -> `Chan:dar`/`dvf` -> `arpri`/`armux` -> `DMA2V2:ar0`/`arv0` -> `ar_arb` -> `arg0` -> `ardec` -> `Chan:dgnt` -> `arff.clr`. R: `m_r` -> `r_dmx` -> `r0` -> `rsplit` (isDesc) -> `Chan:rd` -> `asm` -> `dsc` -> `Fetch:dvn` -> `run.got`. |
| D3 | Chain / end marker | PASS | `Fetch:nxt` -> `pmux.next`, `endf` -> `run.endf`; serial fetch (one descriptor in flight) so `dq` cannot overflow even though AR is gated only by `dfull`. |
| D4 | dq to splitter, flow control | PASS | `Fetch:desc` + `dv` -> `dq`; `dq.out` -> `fork` -> `Chan:cmd` -> `Issue:cmd` -> `ctx` (sel = `ld`); pop `Issue:ld` -> `ldp`; meta -> `Retire:mq`. |
| D5 | Split, no free slot | PASS | `ctx.cur` -> `split` -> `burst`,`nbytes`,`strb` -> `adv` -> `next` -> `ctx`; `pick.stall` -> `ictl`; `go`,`en` withheld so ctx, free list, pack, AR FF all hold. |
| D6 | Read, ROB, drain | PASS | `Chan:rr` -> `Rob:rdec` -> `rob.wr`, `valid.set`; `Rob:ready`+`head` -> `drain`; `re` -> `skid` -> `xfer` -> `Rob:beat` -> `WrGen:dbuf`; `Rob:pop`,`rslot` clear the bit (D-1). Stale complete flag no longer possible. |
| D7 | AW then W order | PASS | `WrGen:tick` -> `awg` -> `Chan:daw` -> `awmux` -> `aw_arb` -> `awg0` -> `agd` -> `tq.pop`; `w_ord` records winner; `w_mux` passes W of `wsel` channel only if not `wemp`; `wlast` pops. `wq` pops at `bdone`. |
| D8 | B, slot release, slot reuse | PASS | `b_dmx` -> `Chan:b` -> `bdec.bd` -> `seen`; `Rob:rdone` -> `seen.rd`; `both` commits head of `order` in issue order -> `Retire:rel`,`rv` -> `Issue:release`,`rv` -> `free` clear. A slot is re-allocated (`free.av`, `pick`) only after both flags were cleared by commit; its old R data was drained (`valid` cleared) and B received, so ID reuse cannot collide. |
| D9 | Status write-back vs W order | PASS | See D-2 row. Sequence: last burst committed (`lastc`) -> `wbfsm` -> `awreq` -> `Chan:awvs` -> `awpri` (status wins) -> `aw_arb` -> `Chan:ags` -> `sgnt`; `wreq`, `wbsel` -> `wmux` (data W of this channel is not outstanding by construction); `swadv` via `Chan:was`; status B (`bdec.wback`) -> `wbfsm` -> `done`,`dne`,`mpop`,`aclr`. W-in-AW order across channels held by `w_ord` including the status AW. |
| D10 | Two channels contend | PASS | `arv0/1`,`arg0/1`; `awv0/1`,`awg0/1`; `wv0/1`,`wa0/1`; loser's AR/AW FF kept. |

### 1.3 CSC table

| CSC | Result | Note |
|---|---|---|
| 001 FIFO | PASS | Every FIFO (`dq`,`order`x2,`mq`,`skid`,`tq`,`wq`,`dbuf`,`w_ord`) has push/pop/full/empty on nets; full has a consumer (`Fetch.run.full`, `Issue.hold`, `aw_arb.hold`, `Rob.stall`). `w_ord` depth 16 matches the bound. |
| 002 Arbiter | PASS | grants returned, loser holds in FF. |
| 003 Multi-writer | PASS | `ctx` (sel `ld`), `armux`/`awmux`/`wmux` (sel), `free` (set/clear ports). |
| 004 State bits | PASS | `valid` set/clear, `seen` set/clear, `free` set/clear. |
| 005 Backpressure before allocation | PASS | slot, ticket queues, AR FF, dbuf all gate `go` before allocation; R/B space reserved at issue. |
| 006 Select/data same stage | PASS | `wbsel` held for the status interval; `awsel` per cycle with `ardec`/`awdec` using the same select as the mux. |
| 007 Polarity | PASS | assumption 7 lists polarities. |
| 008 Docs vs nets | PARTIAL | N-D1 (busy), N-D2 (status W `last`). |

### 1.4 Design trade-off: no descriptor overlap within a channel

Acceptable. It removes the whole class of D-2 hazards with one gating net (`dne`), is stated in assumption 5 and understanding.md section 5, and descriptor fetch still overlaps through the 4-deep `dq`. The cost is one full memory round trip of write completion plus status AW/W/B per descriptor, so throughput for many short descriptors is lower, and it must not be presented as a performance model or as iDMA-like behaviour. A per-channel W order queue would be the alternative; not needed for a structural benchmark.

### 1.5 New findings

| ID | Type | Sev | Ids | Why | Fix |
|---|---|---|---|---|---|
| N-D1 | CIRCUIT | minor | `Chan.bz`, `Retire.wbfsm.busy`, `Issue.ictl` | `busy` = fetch busy OR dq not empty OR `ret.busy`. Between `ld` (dq popped) and `lastc`, with the chain fetch finished and dq empty, no listed term is obviously true (`wbfsm.busy` only shows `me` as input, not a definition covering "meta queue non-empty"). A doorbell in that window may be accepted while a descriptor is mid-transfer. The IR cannot show either way. | Add `Issue` busy (or `mq` not empty) into `bz`, or state `wbfsm.busy = !mq.empty or active`. |
| N-D2 | CIRCUIT | minor | `Retire.wbgen`, `Chan:sw` | Status W beat must carry WLAST=1 and a strobe, since `w_mux.wlast` pops `w_ord` from it; not stated. A missing last would stall W order for both channels. | State in `wbgen` detail. |
| N-D3 | DRAWING | minor | `Chan.arpri`/`awpri`/`ardec`/`awdec`/`wdec` | Many small control instances; drawing must group them as "AR/AW/W merge". | Group in Layout Plan. |

(Documented limitations unchanged: no AXI READY, no error abort, zero-length descriptors.)

### 1.6 Source spot-check

- iDMA descriptor page, fetched in this review: "Each descriptor is a 256-bit packed struct stored in shared memory"; end marker `0xFFFFFFFF_FFFFFFFF` in `next`; no status write-back described (completion by status register or irq flag). Matches the (a) rows.

### 1.7 Verdict: accept r2

All nine CIRCUIT findings are verified fixed by ids and by tracing; D-2 is fixed by construction. Remaining points are minor (N-D1, N-D2) and can be folded into a note or r3 without redoing the circuit.

---

## 2. L2C v2 r2

### 2.1 Finding verification

| Id | Author | Verified | Evidence |
|---|---|---|---|
| L-1 | fixed | yes | `adm` (`mfree`,`wfree`,`infl`,`rfull`,`npend`,`sset`,`wcf`) -> `Bank2:bk_go` -> `ifs.ins`, `Bank2:bk_stall` -> `s0.hold` and `^.full`. `infl` = `ifs.cnt` (`bk_infl`). Resources compared are `miss.nfree` (`bk_mfree`), `wbuf.nfree` (`bk_wfree`), `rsq.full` threshold (`bk_rsqf`). MSHR/WB/response credits are held before S1. Conservative (hits and secondaries also reserve). |
| L-2 | fixed | yes | `Lookup2.rsvg` -> `lk_rsv` -> `bk_rsv` -> `Arrays2:ar_pset` -> `pnd.sset`; clear `steer.pclr` (`ar_pclr`) -> `pnd.sclr` on the refill write. `pnd.rd` -> `ar_pnd` -> `delay`/`bk_pq` -> `adm.npend`; `lk_pn0/1` -> `cmp.pn` and `choose.pn`. Old line cannot match once its way is pending, so no lost store (the store misses). |
| L-3 | fixed | yes (small caveat N-L6) | `wbuf.wcam` `hit` (`wb_hitn`,`bk_wbhit`) -> `Mshr2:ms_wbw` -> `rq.wset`; `wb_fx` -> `bk_fidx` -> `ms_wfr` -> `rq.wclr`. Per entry, other reads not blocked. |
| L-4 | fixed | yes | `Bank2:bk_wg` -> `install.wg`, `bk_rg` -> `install.rg`, `bk_rfire` -> `update.fire`,`reply.fire`; `Refill2.rctl` fires only with `fe`,`wg`,`rg`,`blk`. Top: `L2C2:t_b*rsg` -> `rsq.pop`; `reply` grants only if `t_rsf*`=0. Nothing dropped; refill is the only loser. |
| L-5 | fixed | yes | `cam.chk` (S0 address) -> `qhit`,`qidx` -> `wc.qi`,`wfc` -> `ms_wfull` -> `bk_wcf` -> `adm.wcf`. `wc` set by `ms_new`, `inc` by `ms_merge`, cleared by `ms_done`. |
| L-6 | fixed | yes, with data hazard N-L2 | `ms_rcnt` -> `bk_rcnt` -> `rf_rcnt` -> `rctl.n`; `rf_sel` -> `word.sel`; `rf_rel` (last) -> `bk_done` -> `ms_done` (`allocr.rel`, `wc.clr`) and `rf_pop` -> `fq.pop`. Two waiters answered. |
| L-7 | fixed | yes | `rq` 8 deep; `rq.full` -> `fo` -> `ms_full` -> `bk_mfull` -> `adm`. Also `rq` occupancy cannot exceed MSHR occupancy. |
| L-8 | fixed in structure | partly | `ifs.sset` -> `adm.sset` (new request waits while its set is in S1..S3); `bk_refwr` -> `ifs.rw` -> `rblk` -> `bk_blk` -> `rf_blk` -> `rctl.blk`. Serialisation is present, but see N-L1 (deadlock risk if `rblk` covers S0). |
| L-9 | fixed | yes | `fq` 8 deep = MSHR entries with `full` -> `bk_fqfull` -> `t_b*fqf` -> `fdemux.f*` -> `t_memfillrdy`. `rs0/1` `full` -> `reply.f0/1`. `rsq` 8 deep with full at 5 (worst case 5 + 3 in flight = 8). |
| L-10 | fixed | yes | `mem_wr` 560 b with `ID = {bank, entry}`; `wb_ack` -> `ackd` -> `wb_fx` -> `ent.fx`; ID formats in assumption 3. |
| L-11 | fixed | yes | `L2C2.rdy0/1`: `t_full0` -> `rdy0.a` -> `t_rdy0` -> `req0_rdy`. `rsv0/1` for `rsp_v`. |
| L-12 | not changed, stated | n/a | Assumption 4. See 2.4. |
| L-13..15 | DRAWING, not in scope | n/a | `delay` detail now says "inside S1". |

### 2.2 Scenario traces on r2

| # | Scenario | Result | Trace / reason |
|---|---|---|---|
| L1 | Read hit | PASS | `t_req0` -> `rq0` -> `t_q0` -> `issue` (only if `t_b1full`=0, `t_qe0`=0) -> `t_b1req` -> `bk_req` -> `s0` -> `bk_query` -> `array` (`ar_set`, `delay`) -> `ar_ways` (1279 = 1277 + 2 pending bits) -> `lk_record` -> `unpack` -> `cmp0/1` (+`pn`) -> `choose` -> `select`,`word` -> `result` -> `bk_hit` -> `reply` -> `bk_ret` -> `rsq` -> `bk_rsp` -> `t_b1rsp` -> top `reply` -> `t_o0` -> `rs0` -> `t_rsp0`. `lk_fin` -> `ifs.fin`. |
| L2 | Miss, allocate, memory read | PASS | `lk_miss`,`lk_mv` -> `bk_miss` -> `ms_alloc` -> `cam`,`table`,`pack`; primary -> `ms_new` -> `rq.push`; `ms_cmd` -> `ms_read` -> `bk_read` -> `t_b2mrq` -> `mrd` -> `t_memrd`; `rd_gnt` -> `ms_gnt` -> `rq.pop`. Victim way `lk_rsv` -> `pnd`. |
| L3 | Refill, install, two waiters | PASS with N-L2 | `t_memfill` -> `fdemux` -> `bk_fill` -> `rf_line` -> `fq` -> `dec` -> `rf_slot` -> `ms_rslot` -> `ms_pending`,`ms_rcnt` -> `rf_w0`,`rf_w1` -> `merge` -> `rf_upd` -> `bk_refwr` -> `update` -> `bk_commit` -> arrays (`pclr`); beat per waiter `rf_sel` -> `word` -> `fillff` -> `bk_refrsp` -> `reply` (`bk_rg`) -> `rsq`; last beat `rf_rel` -> `bk_done`, `rf_pop`. |
| L4 | Dirty eviction | PASS | `lk_evict` -> `bk_vvalid` -> `wbuf.push` with `bk_victim`; `wb_out` -> `bk_wb` -> `t_b0mwb` -> `mwr` -> `t_b0wbg` -> `wb_gnt`; ack `t_memack` -> `akdemux` -> `bk_ack` -> `ackd` -> `wb_fx` frees that entry. Victim way pending from S3 (`lk_rsv`), store to old line misses. |
| L5 | Miss to line still in WB buffer | PASS | `lk_maddr` -> `bk_maddr` -> `wcam` -> `wb_hitn` -> `bk_wbhit` -> `ms_wbw` -> `rq.wset` (tag on that entry only); `wb_fx` -> `bk_fidx` -> `ms_wfr` -> `rq.wclr`. Hold persists until the ack, not just while the address is presented. |
| L6 | MSHR full stall through S1..S3 | PASS | `ms_afull`/`ms_rqf` -> `ms_full` -> `bk_mfull` -> `adm`; credits compare `bk_mfree` with `bk_infl`, so requests already in S1..S3 each hold an entry; `bk_stall` -> `s0.hold`, `^.full` -> `t_b3full` -> `issue.busy3` -> no `pop` -> `rq.full` -> `t_rdy`. |
| L7 | Victim pending bit, store/refill loser | PASS | Store S3 wins `update`; `bk_wg`=0 -> `rf_wg` -> `rctl` holds, `fq` not popped. Hit beats refilled response, `bk_rg`=0 likewise. |
| L8 | Secondary waiters | PASS with N-L2 | `wc`/`wfc`: second request merges (`ms_merge`), third refused (`bk_wcf`). Replay answers each. |
| L9 | Same-set race | PASS | `ifs.sset`, `rblk`. |
| L10 | Stall resolution when `wcf` or `npend` stall | FAIL if `rblk` includes S0 | N-L1. |
| L11 | Mem arb, fill/ack return | PASS | `t_b*mre` -> `mrd.g*` -> `t_b*rdg`; `mwr`; fill/ack demux by bank bits; `fqfull` back to memory side. |

### 2.3 CSC table

| CSC | Result | Note |
|---|---|---|
| 001 FIFO | PASS | `rq0/1`,`rs0/1`,`rsq`,`fq`,`Mshr2.rq` have push/pop/full/empty with consumers. `ms_rqe` = `rq.empty` is ambiguous when all entries wait (N-L6). |
| 002 Arbiter | PASS | `issue`, `reply`, `mrd`, `mwr` return grants; `update`/`reply` give losers a hold path (`wg`,`rg`). |
| 003 Multi-writer | FAIL | N-L3: `lru` array has two write sources into one port. Others pass (`array.write` via `update`, `table` select `new`, `pnd` set and clear ports). |
| 004 State bits | PASS | `pnd` set/clear, `wc` set/inc/clr, WB entry valid push/fx, `rq` wait tag wset/wclr, `ifs` ins/fin. |
| 005 Backpressure before allocation | PASS | credits at S0 (L-1). |
| 006 Select/data same stage | PASS | pending bits read at S0 and aligned through `delay.apnd` with the SRAM latency; `rf_sel` with `word`. |
| 007 Polarity | PASS | assumption 9, `rdy0` inverter. |
| 008 Docs vs nets | PARTIAL | N-L1 (`ifs` detail vs behaviour), N-L2. |

### 2.4 Design trade-off: hits stalled when the bank saturates

Acceptable as a documented decision, with two caveats. (1) Credits count every in-flight request, so a hit stalls once free MSHR entries are not greater than `infl` (up to 3), i.e. from 5 to 8 busy entries, before the file is truly full; throughput claim "hit-under-miss" only holds below that. (2) The same stall mechanism also contains the same-set serialisation (`sset`): consecutive accesses to one cache line (sequential words) complete one per ~4 cycles per bank. Neither is a correctness problem. understanding.md section 1 still opens with "must keep serving hits" without qualification; the qualification is in assumption 4 only (docs-vs-net, minor).

### 2.5 New findings

| ID | Type | Sev | Ids | Why | Fix |
|---|---|---|---|---|---|
| N-L1 | CIRCUIT | major | `Bank2.ifs` (`rblk`, `ins`, `q0`), `adm.npend`, `adm.wcf` | `ifs` detail and assumption 5 say a refill write waits while its set is in "S0..S3". A request stalled at S0 by `npend` (both ways pending) or `wcf` (third request to a line with 2 waiters) can only proceed after a refill of that very set clears a pending bit / frees the entry. If `rblk` matches the stalled S0 request (`q0`), that refill is blocked by it: deadlock. Both stalls are reachable (two misses in one 2-way set, then a third request; or three requests to one in-flight line). IR cannot show the S0 exclusion (`ifs` entries are inserted only on `go`, but the label says S0..S3). | Define `rblk` over inserted entries only (admitted S1..S3) and say so; add a trace for the npend/wcf stall releasing; or let the refill win over an S0 request that is stalled. |
| N-L2 | CIRCUIT | major | `Refill2.word` inputs `w0`,`w1`,`write` (`rf_upd`); `merge` | The response word for each waiter is taken from the merged line that already has both waiters' stores applied (`word.write` = `merge.write`). With waiters (load, then store to the same word), the load returns the later store's data. | Take waiter k's response from the line after stores 0..k, or answer w0 before applying w1. |
| N-L3 | CIRCUIT | major | `Arrays2.steer` (`write`, `lruw`), `ar_wset`, `lru.wa/wd` | LRU is written from `lruw` (S3 hit/miss touch, direct from `probe` via `bk_lruupd`) and from `write` (refill, through `update`). One `wset` address bus and one `lru` write port, no select or arbitration. A load hit (no store, so refill wins `update`) at S3 and a refill write to a different set (not blocked by `rblk`, which is per set) collide in the same cycle. CSC-003. | Route `lruw` through `update`, or give `lru` a second write port / flop array and a select. |
| N-L4 | CIRCUIT | minor | refill starvation | Pipeline beats refill at both arbiters (stated, assumption 8), but the deadlock freedom of the stalls in N-L1 depends on refills progressing. | State a fairness rule or bound. |
| N-L5 | CIRCUIT | minor | `Bank2.rsq`, `adm.rfull` | Response credits use `rsq.full` at 5 plus `infl`; correct (max 8) but relies on single push per cycle; undocumented. | Add to assumption 4. |
| N-L6 | CIRCUIT | minor | `Mshr2.rq`, `ms_rqe`, `mrd.e0` | `rq` sends the oldest non-waiting entry, but its `empty` is `rq.empty`: if all entries are waiting for the WB buffer, the bank presents `mrqe`=0 with no sendable entry. | Make `empty` mean "no sendable entry". |
| N-L7 | DRAWING | minor | `Bank2:bk_stall` | Stall now holds only S0 but gates admission for everything; draw as admission control, not a global pipeline stall. | Label. |

### 2.6 Source spot-check

- RSIM manual, fetched in this review: "no MSHR will be allocated for this REQUEST" until write-back buffer space is available. Matches the (a) row and supports reserving before allocation.

### 2.7 Verdict: needs r3

Eleven of twelve r1 CIRCUIT findings are fixed in the IR and verified by trace (L-12 kept by decision). But r2 introduces or leaves three major issues: a probable stall deadlock through `rblk` (N-L1), a wrong response value for a load that precedes a store in the same entry (N-L2), and an unarbitrated second writer on the LRU array (N-L3). They are local edits to `ifs`/`rblk`, `Refill2.word`, and `Arrays2.steer`.

---

## 3. Summary

| Circuit | Verdict | Top issues |
|---|---|---|
| dma2-v2-r2 | accept r2 | all D-1..D-10 verified; minor: N-D1 busy window, N-D2 status WLAST |
| l2c-v2-r2 | needs r3 | N-L1 refill vs stalled S0 request (deadlock), N-L2 secondary-waiter response sees later store, N-L3 LRU array two writers |

Not checked: external READY, timing, error recovery, zero-length descriptors (all author-declared). Unverified (b) sources are unchanged from r1 review (PG021 Core-Overview and S/G pages, iDMA paper, AXI spec, Tuck MICRO'06, H&P). No harness validators exist for CSC-001..008; checks above were by my scripts plus manual tracing.
