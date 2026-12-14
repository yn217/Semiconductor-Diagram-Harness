# Understanding: banked non-blocking L2 cache (4 banks, 2 requesters, 2-way), revision r4

This file describes revision r4 only (`examples/l2c-v2-r4/circuit.json`, built by `examples/build-l2c-v2-r4.js`). It was rewritten in full for r4 (docs/36 section 3). It is the author's statement, not a verification: r4 needs its own independent review. Net ids are written `Module:net`, instances `Module.inst`. Modules: top `L2C2`, bank `Bank2`, `Arrays2`, `Lookup2`, `Mshr2`, `WbBuf`, `Refill2`. Source classes (a), (b), (c) are defined in the table before the source list.

## 1. Purpose and what the designer wants to check

An L2 cache sits between L1 requesters and memory. A lockup-free cache keeps accepting requests while earlier misses are outstanding (Kroft) [S1]. In this model that is limited by an admission rule: when the bank is saturated, hits are stalled too (assumption 4 of the IR). A designer reading the picture wants to check:

1. The interfaces: upstream request/response with ready, downstream memory read, memory write (write-back), fill return, write ack.
2. How the address becomes bank (PA[7:6]), set (PA[15:8]) and tag (PA[39:16]).
3. The arrays: tag and data SRAM per way, valid/dirty, LRU, and pending (reserved victim way) state [S2].
4. Where the bank stalls and how the stall reaches the requester: all of it is admission control at S0, nothing after S0 is ever stalled.
5. The miss path: tag mismatch, primary or secondary miss, MSHR CAM and waiter count, memory read, fill, install, replay of up to two waiters in program order [S1, S2].
6. The eviction path and the check of a new miss against lines still in the write-back buffer [S4]. Only a primary miss reserves a way and evicts.
7. The one-write-port conflicts: array write (store hit vs refill), reply (hit vs refilled response), LRU array (array write vs queued touch).
8. That the stall conditions release (deadlock freedom, scenario 10) and that refill cannot starve (scenario 7).
9. The requester contract at the top level (scenario 13).

## 2. Data flow and processing order

Hit: requester queue -> bank select (PA[7:6]) -> dispatch -> request register S0 -> admission -> arrays read in parallel with the set index (S1) -> tag compare and way select (S2) -> word select and response register (S3) -> bank response queue -> response arbiter -> requester response queue. Stage names S0..S4 follow the OpenPiton pipeline shape [S2] and are the author's choice.

Admission (S0) decides everything that can stall. A request is admitted only if each of MSHR entries, write-back entries, response-queue space and LRU-touch-queue space exceeds the number of requests already in S1..S3, and its set has no request in S1..S3, not both ways are pending, the line's MSHR entry has fewer than 2 waiters, no refill write is happening in its set this cycle, and no refill is starved. After admission the request cannot find a resource full.

Miss: no tag match. The MSHR CAM is searched with the S3 miss record. No hit = primary miss (`Mshr2:ms_merge` = 0, `Lookup2:lk_sec` = 0, `Lookup2:lk_pm` = 1): victim way (invalid non-pending way, else LRU among non-pending), victim way marked pending, dirty victim to the write-back buffer, MSHR entry allocated, memory read queued. CAM hit = secondary miss (`Mshr2:ms_merge` = 1, exported as `Mshr2:ms_merge` -> `Bank2:bk_sec` -> `Lookup2:lk_sec`): the request is added as the second waiter; no memory request, no second victim reservation, no write-back push, no LRU touch. The signal `sec` is 1 only together with `mv`. Combinational check: `mv` comes from `mrec` and does not depend on `sec`; `way` does not depend on `sec` (the miss record carries `way` to the CAM). `sec` gates only `pm`, `evict` and `tchv`, so there is no loop `mv -> merge -> sec -> mv`.

Refill: fill queue -> slot decode -> waiters read -> store of waiter 0 applied (line l0), store of waiter 1 applied on top (installed line) -> array write (store hit wins the write port, refill waits) -> pending bit cleared (the one bit set by the primary) -> one response beat per waiter from the line as it was after that waiter's store -> last beat frees the MSHR entry and pops the fill queue.

Refill strobes (two separate nets): `Refill2:rf_f0` (`Bank2:bk_rfire`) = beat 0 fires, once per refill; sinks are `update.f0` (array write commit, `cv`) and `rcmp.f0` (S0 delay check). `Refill2:rf_beat` (`Bank2:bk_rbeat`) = a response beat is accepted by the reply arbiter, every beat, beat 0 included; sinks are `reply.beat` (Fill FF accepted) and `rage.beat` (age counter clear). `wreq` is the array write wanted (beat 0 only, until `f0`). `rreq` is the response beat wanted (every beat, until accepted).

Shared single-port resources: dispatch (2 requesters per bank), array write port, reply port, LRU write port, memory read and write arbiters (4 banks to 1), response arbiter (4 banks to 2 requesters). Round-robin pointers are loaded only when a grant is actually taken (CSC-009).

Polarity (CSC-007): `full` = 1 no space; `empty`/`e` = 1 no data; `stall`, `busy`, `hold` = 1 stops; `req_rdy`, `rsp_v`, `rsp_rdy`, `mem_fill_rdy` active-high; `wg`, `rg` = 1 granted; `blk` = 1 refill blocked; `fe` (`Refill2.rctl`) = fill queue empty, 1 = no fill; `te` (`Arrays2.lrua`) = LRU touch queue empty, 1 = no queued touch; `wv`, `tp`, `we` active-high strobes; `sec`, `pm`, `tchv` active-high.

### 2.1 Scenario traces (net-id sequences)

1. Read hit. `L2C2:t_req0`, `L2C2:t_reqv0` -> `L2C2:t_q0`, `L2C2:t_sel0` -> `L2C2:t_pop0` (only if `L2C2:t_b1full`=0 and `L2C2:t_qe0`=0) -> `L2C2:t_b1req` -> `Bank2:bk_req` -> `Bank2:bk_query` (admission `Bank2:bk_go`, i.e. `Bank2:bk_stall`=0) -> `Arrays2:ar_set` -> `Arrays2:ar_ways` -> `Bank2:bk_ways` -> `Lookup2:lk_record` -> `Lookup2:lk_eq0` -> `Lookup2:lk_hit` -> `Lookup2:lk_word` -> `Lookup2:lk_hitrsp`, `Lookup2:lk_hv` -> `Bank2:bk_hit`, `Bank2:bk_hv` -> `Bank2:bk_ret` -> `Bank2:bk_rvld` -> `Bank2:bk_rsp` -> `L2C2:t_b1rsp` -> `L2C2:t_o0` -> `L2C2:t_push0` -> `L2C2:t_rsp0`. The request leaves S3: `Lookup2:lk_fin` -> `Bank2:bk_fin` -> `Bank2.ifs` (entry removed); the touch is queued by `Lookup2:lk_tchv` -> `Bank2:bk_tchv` -> `Arrays2:ar_lruv` (valid, not a secondary miss).

2. Read miss, primary, MSHR allocate, memory read. `Lookup2:lk_ms` -> `Lookup2:lk_miss`, `Lookup2:lk_mv` -> `Bank2:bk_miss`, `Bank2:bk_mv` -> `Mshr2:ms_alloc` -> `Mshr2:ms_hit` = 0 / `Mshr2:ms_new` (primary: `Mshr2.rq` push, waiter count 1) -> `Mshr2:ms_cmd` -> `Mshr2:ms_read` -> `Bank2:bk_read` -> `L2C2:t_b2mrq` and, through the sendable check, `Mshr2:ms_rqe0` -> `Mshr2:ms_rqe` -> `Bank2:bk_rqe` -> `L2C2:t_b2mre` -> `L2C2:t_memrd`; `L2C2:t_b2rdg` -> `Bank2:bk_rdgnt` -> `Mshr2:ms_gnt` (pop). Victim way pending: `Lookup2:lk_pm` -> `Lookup2.rsvg` -> `Lookup2:lk_rsv` -> `Bank2:bk_rsv` -> `Arrays2:ar_pset`. Credits before allocation: `Bank2:bk_mfree`, `Bank2:bk_wfree`, `Bank2:bk_infl`, `Bank2:bk_rsqf` -> `Bank2.adm`.

3. Refill with two waiters in program order. Waiter 0 is a load, waiter 1 a store to the same word. `L2C2:t_memfill`, `L2C2:t_memfillv` -> `L2C2:t_b2fill`, `L2C2:t_b2fv` -> `Bank2:bk_fill`, `Bank2:bk_fillv` -> `Refill2:rf_head` -> `Refill2:rf_slot` -> `Bank2:bk_slot` -> `Mshr2:ms_rslot` -> `Mshr2:ms_pending`, `Mshr2:ms_rcnt` -> `Bank2:bk_pending`, `Bank2:bk_rcnt` -> `Refill2:rf_w0`, `Refill2:rf_w1`. Data: `Refill2:rf_data` -> `Refill2.m0` -> `Refill2:rf_l0` (line with store 0 only, the load changes nothing) -> beat 0: `Refill2:rf_sel`=0 -> `Refill2.word` takes `rf_l0` -> `Refill2:rf_word` -> `Refill2:rf_rsp` -> `Bank2:bk_refrsp` -> `Bank2:bk_ret`: the load returns the data before store 1. Then `Refill2:rf_l0` + `Refill2:rf_w1` -> `Refill2.m1` -> `Refill2:rf_upd` -> `Bank2:bk_refwr` -> `Bank2:bk_commit` -> `Arrays2:ar_write` (installed line contains both stores); `Refill2:rf_upd` -> `Refill2.word` (sel=1, beat 1) answers waiter 1. Last beat `Refill2:rf_rel` -> `Bank2:bk_done` -> `Mshr2:ms_done` (entry and waiter count freed), `Refill2:rf_pop` -> `fq.pop`. Fill queue full: `Refill2:rf_full` -> `Bank2:bk_fqfull` -> `L2C2:t_b2fqf` -> `L2C2:t_memfillrdy`. If waiter 0 is a store and waiter 1 a load, the load sees store 0 through `rf_upd` (sel=1).

4. Dirty eviction (primary miss only). `Lookup2:lk_evict` (= `pm` and dirty victim) -> `Bank2:bk_vvalid` + `Lookup2:lk_victim` -> `Bank2:bk_victim` -> `WbBuf` entry; `WbBuf:wb_out` -> `Bank2:bk_wb`, `Bank2:bk_ov` -> `L2C2:t_b0mwb`, `L2C2:t_b0mwv` -> `L2C2:t_memwr`; grant `L2C2:t_b0wbg` -> `Bank2:bk_wbgnt` -> `WbBuf:wb_gnt`; ack `L2C2:t_memack` -> `L2C2:t_b0ack` -> `Bank2:bk_ack` -> `WbBuf:wb_ack` -> `WbBuf:wb_fx` frees that entry.

5. Miss to a line still in the write-back buffer. `Lookup2:lk_maddr` -> `Bank2:bk_maddr` -> `WbBuf:wb_chk` -> `WbBuf:wb_hitn` -> `Bank2:bk_wbhit` -> `Mshr2:ms_wbw` (wait tag on that Read Q entry only; `rq.wset` is effective only with the enqueue `Mshr2:ms_new`, so a secondary miss sets no wait tag). Release: `WbBuf:wb_fx` -> `Bank2:bk_fidx` -> `Mshr2:ms_wfr`. If every queued read waits: `Mshr2:ms_wt` -> `Mshr2.snd` -> `Mshr2:ms_rqe` = "nothing to send" -> `Bank2:bk_rqe` -> `L2C2:t_b0mre`.

6. MSHR full stall to the requester. `Mshr2:ms_afull`, `Mshr2:ms_rqf` -> `Mshr2:ms_full` -> `Bank2:bk_mfull` -> `Bank2.adm` -> `Bank2:bk_stall` -> `Bank2.s0` hold and `L2C2:t_b3full` -> `L2C2.issue` busy -> no `L2C2:t_pop0` -> `L2C2:t_full0` -> `L2C2:t_rdy0` -> `req0_rdy`. The stall acts at S0, before any allocation.

7. Store hit vs refill, hit vs refilled response, refill starvation bound. Store hit: `Lookup2:lk_sv` -> `Bank2:bk_sv` -> `Bank2.update`; `Bank2:bk_wg`=0 -> `Refill2:rf_wg` -> refill holds, `Refill2:rf_f0` not raised, fill queue not popped. Reply: `Bank2:bk_hv` -> `Bank2:bk_rg`=0 -> `Refill2:rf_rg`. While `Refill2:rf_wreq` or `Refill2:rf_rreq` is up and `Refill2:rf_beat` is 0, `Bank2.rage` counts (`Bank2:bk_wreq`, `Bank2:bk_rreq`). The counter saturates at 8 and holds; `Bank2:bk_rstv` = 1 at 8 -> `Bank2.adm` stops admission; S1..S3 drain within 3 cycles, `bk_sv` and `bk_hv` fall, `bk_wg`, `bk_rg` rise, the refill beat 0 fires (`Bank2:bk_rfire`, array write) and `Bank2:bk_rbeat` clears `rage`. Beat 1 of a two-waiter refill that waits for `rg` is also counted (`rreq` up, `beat`=0) and cleared by its own `beat`, so every beat has the same 8-cycle bound plus the 3-cycle drain.

8. Memory arbitration, response arbitration, pointer update on fire (CSC-009). `L2C2:t_b0mre`..`L2C2:t_b3mre` -> `L2C2.mrd` -> grants `L2C2:t_b0rdg`..`L2C2:t_b3rdg`; `L2C2:t_mre` (fire) -> `L2C2.rp_mrd` enable; `L2C2:t_mrn` (next pointer) -> `rp_mrd.d`; `L2C2:t_mrp` -> `mrd.ptr`. The same for write (`L2C2:t_mwn`, `L2C2:t_mwe`, `L2C2:t_mwp`), dispatch (`L2C2:t_isn`, `L2C2:t_ise`, `L2C2:t_isp`) and response (`L2C2:t_rpn`, `L2C2:t_rpe`, `L2C2:t_rpp`). Response: `L2C2:t_b0rse` -> `L2C2:t_b0rsg`, granted only if `L2C2:t_rsf0`=0. Fill/ack return: `L2C2:t_b*fill`, `L2C2:t_b*ack`.

9. Same-set race. Request vs in-flight: `Bank2:bk_query` -> `Bank2.sscmp` with `Bank2:bk_ents` -> `Bank2:bk_sset` -> `Bank2.adm` (held). Refill vs in-flight: `Bank2:bk_refwr` -> `Bank2.rbcmp` with `Bank2:bk_ents` -> `Bank2:bk_blk` -> `Refill2:rf_blk`. `Bank2:bk_ents` holds admitted requests only (S1..S3), so `rbcmp` has no S0 input. Request vs refill write in the same cycle: `Bank2:bk_refwr`, `Bank2:bk_rfire`, `Bank2:bk_query` -> `Bank2.rcmp` -> `Bank2:bk_rcf` -> `Bank2.adm` (S0 waits one cycle, so it never reads pending bits that the write is clearing). `bk_rcf` depends on `bk_rfire` (beat 0) only, and `bk_rfire` does not depend on `adm`: no loop.

10. Deadlock freedom of the stalls at S0. Case A, both ways pending: request X is held at S0 by `Arrays2:ar_pnd` -> `Bank2:bk_pq` -> `adm.npend` -> `Bank2:bk_stall`. X is not an entry of `Bank2.ifs` because `Bank2:bk_go` -> `ifs.ins` never fired for X. The refill R that clears a pending bit of X's set: `Refill2.rctl` needs `rf_fe`=0 (fill present), `Refill2:rf_blk`=0, `Refill2:rf_wg`, `Refill2:rf_rg`. `Bank2:bk_blk` = `rbcmp(bk_refwr, bk_ents)`; X is not in `bk_ents` and `bk_query` is not an input of `rbcmp`, so X does not block R. Older requests of the same set in S1..S3 (at most one, `bk_sset`) leave through `Bank2:bk_fin` within 3 cycles, since nothing after S0 can stall. `bk_wg`, `bk_rg` are eventually 1 (scenario 7). R fires: `Bank2:bk_rfire` -> `Bank2:bk_commit` -> `Arrays2:ar_write` -> `Arrays2:ar_pclr` -> `pnd.sclr` -> `Arrays2:ar_pnd` -> `Bank2:bk_pq` = 0. X is admitted the cycle after (`Bank2:bk_rcf` delays X one cycle at most). Case B, third request to a line with 2 waiters: X held by `Mshr2:ms_qhit`, `Mshr2:ms_qfull` -> `Mshr2:ms_wfull` -> `Bank2:bk_wcf` -> `adm.wcf`. The refill of that line L is waiting for its fill, not for X; after it arrives the same chain as case A holds (X not in `bk_ents`). Beats: `Refill2:rf_sel` -> `Refill2:rf_rel` -> `Bank2:bk_done` -> `Mshr2:ms_done` clears the waiter count -> `Mshr2:ms_qfull`=0 -> `Mshr2:ms_wfull`=0 -> X admitted. Case C, X waits for an MSHR or WB credit: freed by `Bank2:bk_done` / `WbBuf:wb_fx`, both independent of S0. In no case does a signal needed to release X depend on X. With a primary-only reservation (scenario 12) a set has at most one pending way per line in flight, so case A "both ways pending" needs two different lines in flight in the set.

11. LRU write port, two writers. Touch: `Lookup2:lk_lruupd` -> `Bank2:bk_lruupd` -> `Arrays2:ar_lruw` -> `lq.in`, with `Lookup2:lk_tchv` -> `Bank2:bk_tchv` -> `Arrays2:ar_lruv` -> `lq.push`. Array write (refill or store): `Bank2:bk_commit` -> `Arrays2:ar_write` -> `steer` -> `Arrays2:ar_lwr` -> `Arrays2.lrua`, `Bank2:bk_cv` -> `Arrays2:ar_wv`. Select: if `ar_wv`=1 the array write drives `Arrays2:ar_lwa`, `Arrays2:ar_lrw`, `Arrays2:ar_lwe`, and the touch stays in `lq` (`Arrays2:ar_lqo`, `Arrays2:ar_lqe`, empty polarity: `te`=1 means nothing queued); if `ar_wv`=0 and `te`=0 the touch is popped (`Arrays2:ar_lqp`) and drives the same nets. Overflow: `Arrays2:ar_lqf` -> `Bank2:bk_lqf` -> `adm.lqf` -> `bk_stall` (full asserted at 3 of 6 entries, 3 slots for the requests in S1..S3).

12. Secondary miss: merge, no second reservation, no write-back push (CSC-004 trace). Request A (primary) to line L, set s: scenario 2; `Lookup2:lk_pm`=1 -> `Lookup2:lk_rsv` -> `Bank2:bk_rsv` -> `Arrays2:ar_pset` sets pending bit of way w only; `Lookup2:lk_evict` -> `Bank2:bk_vvalid` -> `WbBuf` push if the victim of w was dirty. A leaves S3 (`Bank2:bk_fin`), so same-set serialisation (`Bank2:bk_sset`) lets request B to line L (second request, same set) be admitted; `Arrays2:ar_pnd` -> `Bank2:bk_pq` shows only way w pending, so `adm.npend` does not stall B. B at S2: way w cannot match (`Lookup2:lk_pn0`/`lk_pn1` pending), the other way has another tag, so `Lookup2:lk_ms` = 1 (tag miss). B at S3: `Lookup2:lk_miss`, `Lookup2:lk_mv` -> `Bank2:bk_miss`, `Bank2:bk_mv` -> `Mshr2:ms_alloc` -> CAM hit `Mshr2:ms_hit` -> `Mshr2:ms_merge` -> `wc.inc` (waiter count 2, second waiter written to `table`) and `Mshr2:ms_merge` -> `Bank2:bk_sec` -> `Lookup2:lk_sec` -> `choose.sec`: `Lookup2:lk_pm` = 0, `evict` = 0. Therefore `Lookup2:lk_rsv` raises nothing (`Arrays2:ar_pset` not driven with enable), `Lookup2:lk_evict` -> `Bank2:bk_vvalid` = 0 (no push to `WbBuf`, its credit is not consumed), `Lookup2:lk_tchv` = 0 (no touch pushed to `lq`). `rsvg` is the only writer of the set port of `pnd`; the clear port `Arrays2:ar_pclr` (refill write of line L, way w, scenario 3) clears the one bit that was set. State bit `pnd[s][w]`: set path = `ar_pset` by the primary, clear path = `ar_pclr` by its refill; there is no other set, so no bit stays 1 forever and the set is 2-way for later misses.

13. Requester contract and head-of-line blocking. Request path: `L2C2:t_req0` -> `L2C2:t_q0` -> pop `L2C2:t_pop0` only if the bank is not busy (`L2C2:t_b1full`). The head of `rq0` decides the bank (`L2C2:t_sel0`); if that bank is full the head is not popped and a younger request to another bank stays behind it (head-of-line blocking, accepted; the dispatch of a bank is shared by both requesters, round robin `L2C2:t_isp`). Response path: `L2C2:t_b1rsp`, `L2C2:t_b1rse` -> `L2C2:t_b1rsg` (granted only if `L2C2:t_rsf0`=0) -> `L2C2:t_o0`, `L2C2:t_push0` -> `rs0` -> `L2C2:t_rsp0`, `L2C2:t_rspv0`; the requester raises `L2C2:t_rrdy0` (`rsp0_rdy`) -> `rs0.pop`. Contract: `rsp0_rdy` must not wait for `req0_rdy`. If a requester only took responses after its request was accepted, a full `rs0` would stop the response arbiter, keep the entry in the bank Response Q (`Bank2:bk_rsqf` -> `adm.rfull`), stall S0 (`Bank2:bk_stall`), make the bank busy (`L2C2:t_b1full`), stop `L2C2:t_pop0` and keep `req0_rdy` low, which is the wait the requester would be in. This is a requirement on the environment, not a mechanism in the IR.

## 3. Components, why they exist, standard implementation

| Component | Why it exists | Standard implementation / source class |
|---|---|---|
| Bank select | Spread lines over banks | Low-order line-address bits; home-slice mapping in OpenPiton [S7, S2]. Here PA[7:6] (c). |
| Tag and data SRAM per way | One read gives all ways | OpenPiton: tag, data, state arrays with one port [S2]. Here per-way tag and data SRAM (c). |
| Valid/dirty, LRU, pending arrays | Replacement, write-back, reserved victim | OpenPiton state array has valid, dirty, LRU bits [S2]. Pending (reserved way) bit is the author's mechanism (c); one bit per line in flight, set by the primary miss. |
| MSHR file with waiter count and `sec` | Keep serving during misses, merge, tell the pipeline a miss is secondary | One MSHR per concurrent miss, comparator over all MSHRs [S1]; primary/secondary split [S6]. 8 entries as in OpenPiton [S2]; 1 secondary (c). |
| Admission credits | Stall before allocating | RSIM reserves a write-back slot before allocating an MSHR [S4]; OpenPiton stalls when an MSHR cannot be allocated [S2]. Credits over S1..S3 (c). |
| Write-back buffer and address check | Refill without waiting for the victim; avoid stale read | Buffer slots reserved as in RSIM [S4]. Hold policy per entry, no forwarding (c). |
| Same-set serialisation | Avoid duplicate fetch and double residency | OpenPiton stalls a request whose index matches an in-flight MSHR [S2]. Here per set in S1..S3 plus rblk/rcf (c). |
| Refill sequencer with ordered merge, beat 0 strobe `f0` and per-beat strobe `beat` | Install and answer waiters in program order | Fill queue, slot decode, replay [S2, S5]. Two-stage merge and the two strobes are (c). |
| Array write, reply, LRU write arbiters | One port per array | One read/write port per OpenPiton array, the other pipeline stalls [S2]. Loser hold paths and touch queue (c). |
| Refill age counter (saturating) | Bound refill wait | (c). |
| Round-robin pointers on fire | Fair arbiters | Pointer advances only on a taken grant; (c). |

## 4. What to emphasise, what may be omitted

Emphasise: the interfaces and the full/ready chain (bank full -> dispatch -> queue pop -> requester ready); four identical banks; inside a bank the hit path S0..S3, the miss path (MSHR, `sec` back to the lookup), the eviction path (write-back buffer); the address split; the admission block as the only place where a stall starts; the three single-port conflicts. May be omitted from the drawing: control nets, clock/reset, ECC, byte lanes, coherence.

## 5. Unknowns and guesses

- Hold policy against the write-back buffer is not confirmed by a source (c).
- OpenPiton has a write-back guard on its network; no write-back buffer in the L2 itself was found [S2]. This model is a private cache with a buffer, as in textbook designs and RSIM [S4].
- Widths (request 200, response 144, memory read 48, memory write 560, fill 520), MSHR depth 8 with one secondary waiter, WB depth 4, LRU, stage numbering, queue depths, thresholds (response queue 5, LRU touch queue 3, refill age 8) are the author's parameters.
- LRU touches may be applied late (touch queue). LRU is a hint, so this is correctness-neutral; it can cost one suboptimal victim.
- Requester contract: responses are drained independently of request acceptance (scenario 13). It is an assumption on the environment, not checked by the IR. Head-of-line blocking of the requester queues and of the shared bank dispatch is accepted.
- The same-cycle rule of the waiter-count memory (`Mshr2.wc`, three writers) is stated in its detail and relies on admission and refill blocking (no select signal for clear vs merge); a reviewer should check the claim that a merge never coincides with the last beat of the same entry.
- Not modelled: memory-side READY, error responses, coherence, partial (byte) stores on a miss beyond the 16-lane merge, cycle counts, clock and reset.
- No harness validator exists for CSC-001..009 (NOT_CHECKED as validators). Checks done: pipeline IR validation inside `generate`, a scratch script (dangling, multi-driver, FIFO ports, cited ids), and manual traces above. CSC-006 and CSC-008 were checked by trace only. `generate --auto` layout is a drawing-side matter (see r4-changes.md).

## Source classification

| Claim | Class |
|---|---|
| One MSHR per concurrent miss; comparator over all MSHRs | (a) Kroft PDF [S1], as read by the r2 independent reviewer; not re-read for r4 |
| OpenPiton L2: 8-entry MSHR, array sizes, pipeline shape, stall on MSHR full and same-set alias | (a) [S2], as read by the r2 reviewer; not re-read for r4 |
| RSIM: reserve write-back slot before allocating the MSHR | (a) [S4], as read by the r2 reviewer; not re-read for r4 |
| CVA6: LFSR victim when no invalid way | (a) [S5], as read by the r2 reviewer; not re-read for r4 |
| Primary/secondary MSHR split | (b) [S6], search excerpt only |
| Write buffers, lockup-free (H&P) | (b) [S3] |
| Home-slice mapping by low address bits | (b) [S7] |
| 2-way, 4 banks, PA split, widths, depths, LRU, stage numbering, admission credits, pending victim bit set by the primary miss only (`sec` gating), same-set serialisation including rblk over S1..S3 and rcf, ordered two-stage merge, LRU touch queue and arbiter, saturating refill age counter, `f0`/`beat` strobes, sendable check, RR pointers on fire, per-entry WB wait, requester contract | (c) |

## Sources

- [S1] Kroft, Lockup-free instruction fetch/prefetch cache organization (ISCA 1981): https://www.cs.auckland.ac.nz/courses/compsci703s1c/resources/Kroft.pdf
- [S2] OpenPiton Microarchitecture Specification, L2 cache: https://parallel.princeton.edu/openpiton/docs/micro_arch.pdf
- [S3] Hennessy and Patterson, Computer Architecture: not fetched.
- [S4] RSIM manual, L2 MSHR allocation and write-back buffer: https://ditec.um.es/gacop/tools/rsim-x86/manuals/html/node106.html
- [S5] CVA6 miss handler: https://raw.githubusercontent.com/openhwgroup/cva6/master/core/cache_subsystem/miss_handler.sv
- [S6] Tuck et al., MSHR organisation (MICRO 2006): https://sampa.cs.washington.edu/new/papers/micro06_mshr.pdf (search excerpt only)
- [S7] OpenPiton home-slice mapping: https://parallel.princeton.edu/papers/piton-micro-mag-17.pdf (search result only)

## IR cross-check

Counts from the builder: 86 instances, 303 nets, 7 modules.

| IR resource | Implements |
|---|---|
| `rq0/1`, `rs0/1`, `bs0/1`, `issue`, `reply`, `rp_issue`, `rp_reply` (top) | Request queues, bank select, dispatch (head-of-line, shared), response arbitration with fire-enabled pointers |
| `mrd`, `mwr`, `rp_mrd`, `rp_mwr`, `fdemux`, `akdemux` (top) | Memory arbiters with fire-enabled pointers, fill and ack demux |
| `s0`, `adm`, `ifs`, `sscmp`, `rbcmp`, `rcmp`, `rage`, `update`, `reply`, `rsq` (Bank2) | Request register, admission, in-flight sets and the three set checks, saturating refill age, write and reply arbiters, response queue |
| `split`, `steer`, `lq`, `lrua`, `lru`, `pnd`, `tag0/1`, `data0/1`, `vd`, `delay`, `join` (Arrays2) | Set decode, write steer, LRU touch queue and write arbiter, arrays, S1 align |
| `cmp0/1`, `choose`, `select`, `vtag`, `word`, `merge`, `vaddr`, `mrec`, `rsvg`, `lrupd`, `fing`, `result` (Lookup2) | Compare, way choice with `sec`/`pm`, hit data, store merge, victim, miss record, primary-only reserve, touch with `tchv`, finish |
| `cam`, `allocr`, `wc`, `wfc`, `table`, `pack`, `rq`, `snd`, `fo` (Mshr2) | Line CAM, allocator (exports `sec`), waiter count with same-cycle rule, waiters, read command, Read Q with sendable check |
| `ent`, `wcam`, `ackd` (WbBuf) | Write-back buffer, address check, ack decode |
| `fq`, `dec`, `rctl`, `replay`, `m0`, `m1`, `word`, `fillff` (Refill2) | Fill queue, sequencer (`f0`, `beat`), ordered merge, per-waiter word, response FF |
