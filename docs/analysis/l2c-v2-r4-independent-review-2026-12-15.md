# L2C v2-r4 independent review

## Scope and provenance

- Source checkout: Claude working branch `harness-v0.12-view`, commit `0f66f0763101ee199330cd49f62bf0daeebfc707`.
- Reviewed files: `examples/l2c-v2-r4/circuit.json`, `operations.json`, `assumptions.json`, `understanding.md`, `r4-changes.md`, and five rendered sheets under `examples/l2c-v2-r4/direct/`.
- The source IR SHA-256 is `d8ea25ec0e457afb080f58da6c3f153adeb54c816b978d4c8ddeb051d3ca42a7`. The `operations.json` SHA-256 is `6c8385d52a5037a6a366c230de434544c4e5a6356f2ad47335b9926a6f1b6e24`.
- Copied source, operations, assumptions, understanding, author change notes, and five PNGs are preserved in [the review package](../../samples/astra/l2c-v2-r4-review-0f66f07/).
- These PNGs are the author’s `direct/` sheets. They are useful for source review but are not evidence that the standard auto-layout path can generate the same result. The author records `generate --auto` as blocked by infeasible placement; this review did not rerun that unchanged failure.

## Findings

### L2R4-01 — R3-1 wiring topology is present; behavior is not independently proven

**Result: PARTIAL / medium confidence.** The copied IR confirms the structural signal path claimed in r4:

`Mshr2.allocr.merge` → `Mshr2:ms_merge` → `Bank2:bk_sec` → `Bank2.probe.sec` → `Lookup2:lk_sec` → `Lookup2.choose.sec` and `Lookup2.lrupd.sec`.

The same IR connects `Lookup2.choose.pm` through `lk_pm` to `rsvg.pm`, `choose.evict` through `lk_evict` to the bank’s `vvalid` boundary, and `lrupd.tchv` through `lk_tchv` to the bank’s `tchv` boundary. Those prove the ports and nets exist and are connected as described. They do **not** prove the equations `pm = miss AND NOT sec`, `evict = pm AND dirty`, or the behavior of the pending-bit and LRU memories: compute/control instances have ports and prose `detail` fields, not machine-executable equations or transition semantics. Accordingly, the change is not a verified functional fix based on the graph alone.

### L2R4-02 — Operation paths do not identify hierarchical resources uniquely

**Result: FAIL for direct, deterministic Overlay binding; high confidence.** The r4 `operations.json` contains eight named paths and 97 ordered `[id, prose description]` tuples. It contains no event records, timestamps/cycles, state values, transaction IDs, or instance paths. The `Bank2` module is instantiated four times (`L2C2.b0` through `L2C2.b3`), while operation steps refer to module-local IDs such as `bk_req`, `bk_query`, `lk_hit`, and `lk_sec` without a hierarchy path. Those names resolve to four runtime candidates each. The audit found 69 of the 97 steps with multiple runtime bindings; 28 resolve uniquely. All references matched a declared module-level net or top-level net, but a matching spelling is not a unique instance binding.

For example, the “Read hit” path says “Bank 1 chosen” at `t_b1req`, then names `bk_req` and `bk_query` without saying `L2C2.b1:bk_req` / `L2C2.b1:bk_query`. A human may infer the intended bank from the prose; a generic overlay generator cannot safely do so from the structured fields. This also prevents a reliable claim that the operation steps map to a specific expanded bank instance.

Reproduce from this package:

```powershell
node samples/astra/l2c-v2-r4-review-0f66f07/audit-operation-bindings.mjs
```

The complete output is in [audit.json](../../samples/astra/l2c-v2-r4-review-0f66f07/audit.json). It records 86 module instances, 303 module Nets, four expanded Bank2 occurrences, eight operation paths, 97 steps, 69 multiply-bound steps, and the R3-1 endpoint map.

### L2R4-03 — Current operation data is a narrative path list, not a dynamic trace

**Result: FAIL for timed/stateful operation overlays; high confidence.** The tuple list can indicate a selected signal sequence with explanations, but cannot specify whether steps are simultaneous or sequential in a cycle, which transaction owns a signal, which FIFO occupancy/credit/arbiter state is active, or the exact stall/release transition. The eight paths therefore are scenario narratives, not evidence of an RTL trace or a complete Operation IR. No timestamps or cycle counts are claimed elsewhere in the r4 assumptions; this is appropriately disclosed, but it means the dynamic overlay acceptance criteria remain unmet.

### L2R4-04 — Direct sheets communicate the broad architecture, but are not a harness pass

**Visual review: useful architecture reference; not Golden.** The [overview](../../samples/astra/l2c-v2-r4-review-0f66f07/reference/overview.png) compactly shows two requesters, four banks, shared dispatch/response, and distinct read/write/fill/ack interfaces. The [front sheet](../../samples/astra/l2c-v2-r4-review-0f66f07/reference/front.png) aligns each bank row to dispatch and response ports, making bank selection and response aggregation easier to compare. The [memory sheet](../../samples/astra/l2c-v2-r4-review-0f66f07/reference/mem.png) separates four channel classes and identifies unspecified ID bits instead of hiding that uncertainty. The [bank detail](../../samples/astra/l2c-v2-r4-review-0f66f07/reference/bank.png) and [admission detail](../../samples/astra/l2c-v2-r4-review-0f66f07/reference/admission.png) expose more control relationships than the overview.

The bank detail remains dense around the MSHR and write-back buffer ports; the compact `Lookup` block abstracts several compare/select/merge/reservation resources, so those internals require that detailed sheet or IR inspection. Explanatory prose supplies some arbitration/admission rules that are not represented as full signal paths. The images were generated by authored direct SVG scripts and split into five sheets; they do not establish standard-CLI automatic generation or a single-view representation. Do not treat these authored sheets as completion of the harness goal.

## Summary by evidence class

| Area | Result | Evidence |
|---|---|---|
| Structural connectivity of r4 secondary-miss control path | PARTIAL PASS | Exact source/sink endpoints in the IR; Boolean behavior remains prose-only |
| Operation hierarchy binding | FAIL | 69/97 steps have multiple expanded instance candidates |
| Timed/stateful Operation IR | FAIL / not supplied | 8 narrative paths, no event/cycle/state/transaction fields |
| Visual architecture communication | PARTIAL PASS | Five direct-authored PNGs; source-aware visual review |
| Standard harness auto-generation | BLOCKED (as recorded by author) | `r4-changes.md` reports `no feasible placement`; not rerun because the version is unchanged |
| RTL correspondence | NOT PROVEN | Synthetic/model assumptions; no RTL simulation evidence in this package |
| Golden approval | NOT APPROVED | Behavior, hierarchy binding, dynamic overlay, and standard generation remain incomplete |

## Handoff / acceptance criteria

1. Keep all four bank paths distinct in machine-readable operations using stable hierarchical instance IDs and fully qualified Net/Port IDs; retain prose only as a display label.
2. Express the `choose`, `rsvg`, `lrupd`, `wc`, and refill-sequencer behavior in executable equations/state transitions, or explicitly constrain the claim to structural wiring and keep it unverified.
3. Add a trace format for cycle/event, transaction, resource/port/net references, FIFO occupancy, credit, arbitration result, stall/backpressure, and accepted transfer; use actual values only when a model/trace supplies them.
4. Generate the overview and focused detail Views through the standard Agent Core/CLI from this same Circuit IR, with no hand-authored coordinates or per-sample SVG generator. Preserve current direct sheets as comparison references.
5. Independently verify scenario expectations for primary miss, secondary merge, refill, eviction/writeback, and admission stall, then re-evaluate the same source after implementation. The unresolved timing assumptions AS-L2C-01..05 and requester contract AS-L2C-06 need explicit evidence or remain BLOCKED.

