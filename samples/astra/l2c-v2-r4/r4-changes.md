# l2c-v2-r4: response to the independent r3 review

Source: the independent review of r3 (findings R3-1..R3-5, delivered by the requester; the review file itself is in another worktree and was not read here) and docs/36 (CSC-001..009). r1, r2 and r3 folders and builders are unchanged. Status is "fixed in the IR by the author", not "verified": r4 needs an independent review. Id format `Module:net` or `Module.inst`.

| Finding | Change in r4 | Ids | Status |
|---|---|---|---|
| R3-1 (major, CIRCUIT; CSC-004) | `Mshr2` exports the merge signal as boundary port `sec` (`allocr.merge`, 1 only with `mv`). `Lookup2` gets input `sec`; `choose` derives `pm` = miss and not `sec` (primary miss) and gates `evict` with `pm`; `rsvg` is driven by `pm` (no reservation for a secondary miss); `lrupd` gets `sec` and outputs `tchv`, which now drives the touch push (`lq.push`) instead of `fin` (`fin` still drives `ifs.fin`). A secondary miss therefore reserves no second way, pushes no victim to the WB buffer (`bk_vvalid`=0) and queues no LRU touch. The one pending bit set by the primary is cleared by its refill. No combinational loop: `mv` and `way` do not depend on `sec`. Scenario trace: understanding.md 2.1 item 12 and operations.json "Secondary miss, merge, no second reservation". `rq.wset` is stated as effective only with the enqueue (`new`). | `Mshr2.allocr`, `Mshr2:ms_merge`; `Bank2:bk_sec`; `Lookup2:lk_sec`, `lk_pm`, `lk_ms`, `lk_evict`, `lk_rsv`, `lk_tchv`; `Bank2:bk_vvalid`, `bk_rsv`, `bk_tchv`; `Lookup2.choose`, `rsvg`, `lrupd` | fixed |
| R3-2 (minor) | `Refill2.rctl` outputs split: `f0` = beat 0 fires (once per refill), `beat` = every accepted response beat (beat 0 included). Sinks: `f0` -> `update.f0` (array write commit, `cv`) and `rcmp.f0` (S0 delay); `beat` -> `reply.beat` (Fill FF accepted) and `rage.beat` (age counter clear). `wreq` (beat 0 only) and `rreq` (every beat) meanings stated in `rctl`. `rage` is a 4-bit saturating counter (holds at 8, never wraps), counts while a request is raised and `beat`=0, cleared by every `beat`, so beat-1 waits are counted and cleared by their own beat. | `Refill2.rctl`; `Refill2:rf_f0`, `rf_beat`; `Bank2:bk_rfire`, `bk_rbeat`, `bk_wreq`, `bk_rreq`, `bk_rstv`; `Bank2.rage`, `update`, `reply`, `rcmp` | fixed |
| R3-3 (minor; CSC-007) | Polarity stated in the details: `lrua.te` = touch queue empty (1 = no queued touch), `wv`, `tp`, `we` active-high; `rctl.fe` = fill queue empty (1 = no fill, fill present when 0), `wg`/`rg` 1 = granted, `blk` 1 = blocked. Collected in understanding.md section 2. Port ids unchanged (no polarity inversion in the IR). | `Arrays2.lrua`, `Arrays2:ar_lqe`; `Refill2.rctl`, `Refill2:rf_fe` | fixed (documentation) |
| R3-4 (minor; CSC-003) | `Mshr2.wc` same-cycle rule stated: new and inc are mutually exclusive (one S3 request per cycle, select = new); clr and new never address the same entry (a freed slot is allocatable from the next cycle); clr and inc never address the same entry (a merge precedes refill beat 0 because rblk blocks the refill while a request of its set is in S1..S3; done comes at the last beat); fallback priority clr over inc. No select signal added. Listed as a point for the reviewer in understanding.md section 5. | `Mshr2.wc`, `Mshr2:ms_new`, `ms_merge`, `ms_done` | fixed (rule stated, not a mechanism) |
| R3-5 (minor) | Requester contract stated: responses are drained (`rsp_rdy`) independently of request acceptance (`req_rdy`); the wait cycle that would otherwise form is traced in understanding.md 2.1 item 13. Head-of-line blocking of the in-order requester queues and the shared per-bank dispatch noted. Environment assumption, no IR mechanism. | `L2C2.issue`, `L2C2.rs0/rs1`, circuit assumptions | fixed (documentation) |

## Checks run

- `node examples/build-l2c-v2-r4.js` (width, port, operations-id checks inside the builder): pass. 86 instances, 303 nets (r3: 296).
- `node harness/cli.js generate examples/l2c-v2-r4 <scratch> --auto`: IR validation passed, then FAILED in layout with `no feasible placement` (`no automatic route t_memwr` and others), the same failure as r3. Drawing/routing side, not investigated.
- Scratch script (not committed): no dangling instance or module port, no undriven input, no multi-driven sink, module-instance ports equal module ports, every FIFO has push, pop, full, empty, in, out on nets; 0 violations. Ids cited in understanding.md exist (323 references, 0 missing).
- Validators for CSC-001..009 do not exist in the harness: NOT_CHECKED as validators, checked by scratch script and manual trace.

## Unresolved / assumptions

- No independent review of r4 yet.
- R3-4 relies on admission and refill blocking for the claim that a merge never coincides with the last beat of the same entry; no select signal enforces it.
- R3-5 is an environment assumption, not an IR mechanism.
- The `generate --auto` layout does not solve; unchanged from r3.
- Thresholds (lq full at 3, response queue 5, refill age 8), memory-side READY, error responses and cycle counts are as in r3.
