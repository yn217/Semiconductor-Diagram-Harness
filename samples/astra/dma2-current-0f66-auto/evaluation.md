# DMA2 standard generation recheck on current Claude HEAD

Date: 2026-12-14. Target checkout: branch `harness-v0.12-view`, commit `0f66f0763101ee199330cd49f62bf0daeebfc707`, package `0.10.0`, Node `v24.18.0`. Existing fixture: `examples/dma2-v2-r2`.

## Reproduction and result

```powershell
node harness/cli.js generate examples/dma2-v2-r2 <OUTPUT_DIR> --auto
```

The command exited 1 with **FAIL: no feasible placement**. No SVG or PNG was emitted; the only output is `validation.json`, which reports all 206 quality rules `NOT_CHECKED`. Representative failures: center/right/fold/grid/columns cannot route `hd0`; structured candidates cannot route `aw0`/`aw1`; lanegrid candidates report overlap between `ch1` and `ch0`. Full candidate diagnostics are retained in the adjacent validation artifact.

Input hashes: `circuit.json` SHA-256 `3BC395DBD3E753E6141606582008BEA6E83247AB5409B8556B9BE8E2828EA503`; `operations.json` SHA-256 `250B62A4983C8FE1DA0A97F826ACA586875CF68F7018D807841639ABA2F17FBC`. Since the base layout failed, standard CLI Operation Overlays were not generated and no frozen-base check could be performed.

## Existing operation description boundary

The fixture contains three ordered Net-path narratives: descriptor fetch (9 steps), one burst copy (14), and completion/interrupt (9). In `harness/run.js`, each pair is converted to a step with deduplicated `net_refs`, a text caption, and a sequential predecessor. This supports path-sequence overlays when a base layout exists, but the fixture format contains no cycle/timestamp, typed event/state, FIFO occupancy, credit, arbiter selection, stall, or backpressure value. It is not a simulation trace or a complete typed Operation IR.

## Evidence separation and disposition

The current branch separately contains direct-SVG DMA2 sheets with independent `review-7`; those hand-authored sheets are useful design/review evidence and must not be reported as output from the failed `generate --auto` run. The direct reviewer approved `chan-data` and `rob`, but marked `chan-flow` **changes** with one major ambiguity in the right-side grant/advance wiring. Thus both paths remain incomplete for distinct reasons: standard placement emits no image, while the direct sheet set has an unresolved design-spec readability defect and does not encode timed simulation state.

Disposition: **FAIL for standard automatic generation; no visual verdict is possible for this run.** This is a placement/routing blocker, not evidence of circuit misunderstanding or semantic Operation IR correctness. No production code or full test suite was changed/run.

## Source-backed limit of the current route diagnostic

On the same target checkout, `harness/layout.js` routes every unlocked automatic Net through `findRoute(..., extended=true)` after choosing one candidate layout; nets are ordered by descending physical width, and sinks are ordered farthest-first. `harness/router.js` tests direct, one-bend, and two-bend orthogonal paths, tracks around expanded obstacles, and a bounded fallback (at most 20 nearby x-tracks × 20 y-tracks). Candidate segments are rejected for obstacle overlap, same-direction wire overlap, same-Net overlap, or crossings too close to a bend/endpoint; the search relaxes only its minimum interior segment length in the final limited fallback.

This source inspection confirms that a failed `hd0` is a **bounded automatic-route search failure under that candidate's geometry and already-routed wires**. The thrown diagnostic contains only `no automatic route hd0`; it does not retain which obstacle, wire, terminal clearance, or candidate track rejected the last alternatives. Therefore the current evidence cannot distinguish a poor placement/pin assignment from a route-search limitation, and it does not justify attributing the blocker solely to either one. The layout generator exhausts the candidate family, but does not provide a counterfactual test with an alternate pin assignment or an unbounded/independent router. Improving failure attribution is a generic harness requirement; this evaluation makes no engine change and does not claim a new root cause.
