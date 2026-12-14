# l2c-v2-r3: response to the r2 circuit review

Source: docs/circuit-review-r2-dma2-l2c.md section 2.5 and docs/36 (CSC-003, CSC-009). r1 and r2 folders and builders are unchanged. Status is "fixed in the IR by the author", not "verified": r3 needs an independent review. Id format `Module:net` or `Module.inst`.

| Finding | Change in r3 | Ids | Status |
|---|---|---|---|
| N-L1 (major) | `ifs` holds only admitted requests (S1..S3); the S0 request is not an entry. The comparators are split out: `sscmp` (S0 request vs entries, for `sset`) and `rbcmp` (refill write vs entries, for `rblk`), the latter with no S0 input. A request held at S0 by `npend` or `wcf` therefore cannot block the refill that releases it. Added `rcmp`: a refill write firing in the set of the S0 request delays S0 by one cycle (so S0 never reads pending bits that are being cleared); it depends on `fire` only, no loop with `adm`. Deadlock-freedom trace: understanding.md section 2.1 item 10. | `Bank2.ifs`, `Bank2.sscmp`, `Bank2.rbcmp`, `Bank2.rcmp`; `Bank2:bk_query`, `bk_ents`, `bk_sset`, `bk_blk`, `bk_refwr`, `bk_rcf`, `bk_rfire` | fixed |
| N-L2 (major) | `Refill2.merge` split into `m0` (store of waiter 0 applied: line `l0`) and `m1` (store of waiter 1 on top of `l0`: installed line). `word` takes `l0` for sel=0 and the installed line for sel=1, so each waiter's response reflects the stores of waiters 0..k only. | `Refill2.m0`, `m1`, `word`; `Refill2:rf_data`, `rf_l0`, `rf_w0`, `rf_w1`, `rf_upd`, `rf_sel` | fixed |
| N-L3 (major) | LRU array has one write port behind a new arbiter `lrua`: array write (refill or store, `wv` from `update.cv`) wins; the S3 touch is queued in `lq` (6 entries, loser hold) and popped only when no array write. `lru` gets an explicit write enable `we`. `lq.full` (asserted at 3 entries) joins admission (`adm.lqf`). `steer` no longer has the LRU write path. | `Arrays2.lq`, `Arrays2.lrua`, `Arrays2.lru`; `Arrays2:ar_lruw`, `ar_lruv`, `ar_lwr`, `ar_lqo`, `ar_lqe`, `ar_lqp`, `ar_lwa`, `ar_lrw`, `ar_lwe`, `ar_wv`, `ar_lqf`; `Bank2:bk_cv`, `bk_lqf` | fixed |
| N-L4 (minor) | Bounded refill wait: `rage` counts cycles a refill request is raised without `fire`; at 8 it stops admission (`rstv`), S1..S3 drain in 3 cycles, the refill wins both arbiters. | `Bank2.rage`; `Bank2:bk_wreq`, `bk_rreq`, `bk_rfire`, `bk_rstv` | fixed |
| N-L5 (minor) | Documented only: response credit relies on at most one push per cycle (5 + 3 in flight <= 8); the same reasoning is stated for the LRU touch queue. | circuit assumption 4; `Bank2.rsq` detail | fixed (documentation) |
| N-L6 (minor) | New `snd` in `Mshr2`: `nse` = Read Q empty or every entry waiting (per-entry wait tags `rq.wt`); drives `rqe` so the memory arbiter never sees an unsendable request. | `Mshr2.snd`, `Mshr2:ms_rqe0`, `ms_wt`, `ms_rqe` | fixed |
| N-L7 (drawing) | Not handled (drawing task; IR detail of `adm` now says "admission control only"). | `Bank2:bk_stall` | not in scope |
| CSC-009 | The four round-robin arbiters (`issue`, `reply`, `mrd`, `mwr`) now have an explicit pointer register `rp_*` with `en` = the arbiter `fire` output (a grant was taken) and `ptr`/`nptr` nets. No unconditional load. | `L2C2.rp_issue`, `rp_reply`, `rp_mrd`, `rp_mwr`; `L2C2:t_isn/ise/isp`, `t_rpn/rpe/rpp`, `t_mrn/mre/mrp`, `t_mwn/mwe/mwp`. The LRU array write is enabled by `Arrays2:ar_lwe` (wv or touch pop). | fixed |
| CSC-003 | LRU array now has one source (`lrua`) with a select. The `rage` counter uses the counter exception (clear wins over increment, stated in its detail). | `Arrays2.lrua`, `Bank2.rage` | fixed |

## Checks run

- `node examples/build-l2c-v2-r3.js` (width, port and operations-id checks inside the builder): pass. 86 instances, 296 nets.
- `node harness/cli.js generate examples/l2c-v2-r3 <scratch> --auto`: IR validation passed, then FAILED in layout: `no feasible placement`, every variant ending in `no automatic route t_memwr` (or `t_b1rsp`, `t_b0mrq` for the structured variants, `Cannot read properties of null (reading 'pins')` for comb). Reported as is; not investigated (drawing/routing side, not the IR).
- Scratch script (not committed): no dangling instance or module port, no multi-driven sink, every FIFO has push, pop, full and empty on nets; 0 violations (r2 also 0).
- Ids cited in understanding.md section 2.1 exist (scratch script, 349 references).

## Unresolved / assumptions

- No independent review of r3 yet. No harness validator exists for CSC-001..009; they were checked by scratch script and manual trace.
- The LRU touch may be applied late (queue); LRU is a hint, so this costs at most a suboptimal victim.
- Thresholds (lq full at 3, response queue 5, refill age 8) are the author's choice.
- Refill delay bound assumes S1..S3 drain in 3 cycles (no stall after S0).
- Memory-side READY, error responses and cycle counts are not modelled.
- Layout/routing of the 86-instance bank is not solved by `--auto`.
