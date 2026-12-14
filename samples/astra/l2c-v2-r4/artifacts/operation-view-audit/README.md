# L2C r4 operation-view scope audit

Reproduce from repository root:

```powershell
node samples/astra/l2c-v2-r4/audit-operation-view-coverage.mjs
```

The audit resolves each step in the eight authored operation scenarios to exactly one Net in the seven-module Circuit IR and compares it with the top-level overview Plan. It records per-step module, endpoint, kind and width in `coverage.json`.

| Scenario | Steps | Visible in top overview | Hidden controls | Hierarchical detail required | Status |
|---|---:|---:|---:|---:|---|
| Read hit | 15 | 5 | 0 | 10 | BLOCKED_SINGLE_OVERVIEW_SCOPE |
| Read miss with refill | 21 | 8 | 1 | 12 | BLOCKED_SINGLE_OVERVIEW_SCOPE |
| Eviction with writeback | 13 | 6 | 0 | 7 | BLOCKED_SINGLE_OVERVIEW_SCOPE |
| Refill with two waiters, program order | 9 | 1 | 0 | 8 | BLOCKED_SINGLE_OVERVIEW_SCOPE |
| Stalled request released by refill | 9 | 0 | 0 | 9 | BLOCKED_SINGLE_OVERVIEW_SCOPE |
| LRU write with two writers | 7 | 0 | 0 | 7 | BLOCKED_SINGLE_OVERVIEW_SCOPE |
| Secondary miss, merge, no second reservation | 15 | 1 | 0 | 14 | BLOCKED_SINGLE_OVERVIEW_SCOPE |
| MSHR full stall | 8 | 2 | 4 | 2 | BLOCKED_SINGLE_OVERVIEW_SCOPE |

All Net references resolve uniquely. The single R7 overview intentionally shows only top-level architecture, so operation explanations need a linked set of stable-geometry views across L2C2 and its child modules. The audit is a scope/traceability check only: it does not verify step-to-step port adjacency, protocol timing, or images, and is not a substitute for the requested operation overlays.
