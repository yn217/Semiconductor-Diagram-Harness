# MCS-OP08 native-renderer trace overlay probe

## Result

**Partial capability demonstrated; not an accepted Operation View.** Three data-only overlays rendered from the audited synthetic event-to-Circuit-IR crosswalk while reusing saved base SVG markup and layout hashes. Two use the same NOC3 base geometry; the 86 ns FIFO dequeue is an internal HostBridge detail and therefore uses that child module's separate fixed layout. The underlying NOC3 base image remains visually rejected; the overlays do not repair its detached control-resource row or crowded control-only footer.

## Reproduction

From the repository root, with the candidate renderer worktree available:

```powershell
$env:HARNESS_ROOT='C:\Users\yuuna\.codex\worktrees\astra-candidate\Semiconductor-Diagram-Harness'
node samples/astra/multiclock-noc/artifacts/render-op08-native-trace-overlays.mjs
```

The script reads the saved candidate `35fe122` run, the fixed NOC3 and HostBridge layouts, and [`op08-event-binding-audit/binding-audit.json`](op08-event-binding-audit/binding-audit.json). It resolves the event's candidate Circuit IR data Net IDs, then calls the production `render.overlay()` / `render.png()` APIs. Each SVG hash and layout hash, source event, Net list, and exact-base-markup comparison is recorded in [`native-trace-overlay-results.json`](native-trace-overlay-results.json).

## Rendered events

| Event | Source fact | Rendered data route | Scope and limitation |
|---|---|---|---|
| [31 ns image](op08_31ns_e_read_take.png) | Synthetic model `read_take` of `RT-4-vc1`, route E; binding maps candidate path to `local_input_selected_data` and `east_transmit_flit`. | Local input selected data → E transmit | NOC3; stable layout hash `9f5908…dd03`. The trace did not emit Net IDs; this remains a reviewed crosswalk, not simulator provenance. |
| [74 ns image](op08_74ns_n_read_take.png) | Synthetic model `read_take` of `RT-15-vc1` toward N while `r2h_vc0.full=true`. | Local input selected data → N transmit | Same NOC3 layout hash. Model event proves dequeue and modeled full condition; no separate physical output-grant event is present. |
| [86 ns image](op08_86ns_local_vc0_read_take.png) | Synthetic model `read_take` of `RT-0-vc0` from `r2h_vc0`. | `r2h_vc0_r_data` | HostBridge child layout hash `69c021…df14`; this is a different module view. The log does not contain an explicit host-ready-return event, so none is claimed. |

All three SVGs report `exact_base_markup_retained: true`. The first two have the same Circuit IR module, unchanged saved NOC3 geometry, and same layout hash. Open the PNGs at full-page scale; they retain the base diagram's existing readability defects and add a small numbered transfer-step caption below the figure.

## Not expressible in the current Operation IR

The renderer highlights routed Net paths only. It does not render a state-only wait or typed protocol state. Consequently this probe does **not** visualize:

- the 30 ns no-credit hold or downstream credit return;
- the 31 ns credit-counter value/update;
- the 72 ns FIFO full state as an explicit `full`/occupancy annotation;
- selected Arbiter input/output, grant, or backpressure control path;
- a common geometry across NOC3 and HostBridge internal detail views.

Captions were intentionally written from recorded synthetic events and their evidence limits. No inferred ready-reassertion time, RTL state, or exact control connection is drawn. This is a Renderer API probe, not a successful `harness/cli.js overlay` run: that CLI reruns auto placement from a base whose manifest says `placement: auto`; its generated hierarchy differs from the saved base and it exits `FAIL: base changed: hierarchy.json`. The saved run's `placement.json` has empty centers and cannot freeze the selected auto geometry. A production path needs to save/replay the chosen plan or accept the saved layout directly, then support event/state/control references in Operation IR.

### CLI replay failure: source-level diagnosis

The exact two-state failed run is recorded in [`op08-cli-replay-data-only-35fe122/validation.json`](op08-cli-replay-data-only-35fe122/validation.json), with attempted operations in [`op08-data-only-operations.json`](op08-data-only-operations.json). Candidate `35fe122` exits `FAIL: base changed: hierarchy.json`; this reproduction contains only the 31 ns and 74 ns NOC3 states rendered by the fixed-layout probe.

Command (run from the PR #15 candidate checkout):

```powershell
node harness/cli.js overlay C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc\artifacts\candidate-35fe122-noc3-recheck C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc\artifacts\op08-cli-replay-data-only-35fe122 C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc\artifacts\op08-data-only-operations.json
```

The base `manifest.json` records `placement: auto`, while `placement.json` is only the empty auto request (`centers: {}`, `via: {}`). `harness/run.js` selects `modeOf(dir)` during `overlay`; `build()` calls `automatic(circuit.revision)` for auto placement. `harness/hierarchy.js` separately calls `automatic()` for each child definition when `plan.modules` has no saved child plan. The structured search in `harness/auto.js` stops at a time budget (`config/placement.json`: 120,000 ms) or evaluation cap. Selected per-view centers/routes are not written back as a replayable placement plan. Overlay then compares regenerated artifacts, including `hierarchy.json`, byte-for-byte with the saved base.

The observed error proves the regenerated `hierarchy.json` differs. It does **not** show which hierarchy record or child rectangle differs, so this report does not claim a specific moved block or a measured nondeterminism result. Missing replayable plans plus time-bounded reruns are the source-level defect and a credible cause. To isolate the exact differing fields, the engine would need to retain that rebuild or serialize selected root/child layout plans. Saved child `layout.json` files are not authoritative replay inputs on this CLI path.

A production fix should save/replay the complete selected layout plan per module, or let overlay mode consume saved View/Layout artifacts directly without rerunning placement. The same path must also support event/state/control references in Operation IR.

## Disposition

- Fixed-layout data-path overlay: **demonstrated for these two NOC3 steps**.
- Trace-to-IR binding: **candidate mapping only**; source log is a hand-authored synthetic reference model without IR IDs.
- Same-base NOC3 state switching: **partially demonstrated for 31 ns and 74 ns**.
- Credit wait/return, FIFO/Arbiter state, and selective control reveal: **blocked by current data-only overlay schema**.
- Overall Operation View and visual quality: **FAIL / incomplete** until the base view is improved and typed trace events bind to stable Instance/Port/Net/state IDs.
