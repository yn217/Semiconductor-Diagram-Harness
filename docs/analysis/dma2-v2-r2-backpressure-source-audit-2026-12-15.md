# DMA2 v2-r2 backpressure overlay: source audit

## Scope and provenance

- Compared the user-provided `dma2-write-pair-backpressure / Operation Overlay` image with the current Claude working source at `harness-v0.12-view` commit `0f66f0763101ee199330cd49f62bf0daeebfc707`, revision `dma2v2-r2`.
- The screenshot title and resource labels resemble this design (`ch0/ch1`, `aw_arb`, W-ordering, W mux), but the image has no source manifest or input trace hash. Findings below are conditional on it claiming to represent this exact Circuit IR.
- Preserved source files and a compact source audit in [the evidence package](../../samples/astra/dma2-v2-r2-backpressure-audit-0f66f07/).
- Circuit SHA-256: `3bc395dbd3e753e6141606582008bea6e83247ab5409b8556b9be8e2828ea503`. `operations.json` SHA-256: `250b62a4983c8fe1da0a97f826aca586875cf68f7018d807841639aba2f17fbc`.

## Findings

### DMA2-BP-01 — The shown downstream W backpressure state is outside the fixture model

**Result: FAIL if the image is presented as a trace of `dma2v2-r2`; high confidence.** The fixture has top-level `m_w` (145-bit output) but no `m_w_ready` input and no top-level READY input at all. Its written assumption explicitly says external AXI READY on `m_*` is not modelled and the memory accepts every granted transfer. Thus the diagram state `downstream_ready=false`, `beat_accepted=false`, and a W-channel stall cannot be obtained from this fixture's defined interface/environment. The operation header alone cannot supply a missing hardware/environment event while still claiming the fixture trace.

The screenshot may come from a separate reference model that adds downstream READY; if so, identify that model, its trace, and how it binds to this circuit. Without that evidence, label the condition as an external hypothetical stimulus rather than a modeled operation.

### DMA2-BP-02 — AW capacity hold and W sink backpressure are different causes

The IR’s `awhold` is sourced from `w_ord.full` and feeds `aw_arb.hold`. It prevents another AW grant when the 16-entry W-order FIFO is full. It does not represent a downstream WREADY signal. The W-order queue head drives `w_mux.sel`; `w_mux.wlast` pops the queue; `w_mux.a0/a1` are the per-channel accepted-beat strobes. There is no READY input to `w_mux`, so the IR does not define how `a0/a1` would deassert because of the external sink.

The channel selected by the W-order queue remains at its head until the last beat pops it, which supports ordered AW/W pairing structurally. The IR does not expose a separate `lock` signal. If a viewer is told “ch0 lock persists,” the image should show that the queue head remains ch0 and distinguish this structural lock from an unmodeled downstream stall.

### DMA2-BP-03 — Existing sample operations are not the shown cycle trace

`examples/dma2-v2-r2/operations.json` contains three named narrative paths with `[net_id, description]` tuples: descriptor fetch, copy one burst, and completion/interrupt. It has no cycle/event objects, no backpressure scenario, and no time-varying WREADY, FIFO occupancy, lock owner, or wait state. It cannot reproduce the screenshot’s `STEP 2 @ 1` event or prove the listed state values.

### DMA2-BP-04 — Image causality depends on the header

In the screenshot, the highlighted W route reaches the external `m_w` port, but no ready-return pin or feedback connection shows why the transfer is blocked. The orange status panel states the stall condition and the lock/beat numbers; absent a source-bound trace, a reader cannot infer that causal chain from the circuit itself. The same base diagram can still be a valid frozen-overlay presentation, but this specific dynamic claim needs a compatible model and stable IDs.

## Reproduce the source audit

From the root of the Astra review branch, using the preserved files:

```powershell
node samples/astra/dma2-v2-r2-backpressure-audit-0f66f07/audit-dma-wready.mjs
```

The audit records the exact interface/port lists, `awhold`, `wsel`, `wlast`, `wa0`, and the source assumption in [audit.json](../../samples/astra/dma2-v2-r2-backpressure-audit-0f66f07/audit.json). No simulation or new generator behavior is claimed.

## Required correction / acceptance

1. Attach the screenshot to a source Circuit IR hash, Operation IR hash, model/trace provenance, and render command.
2. If WREADY backpressure is intended to be real, update the model/contract so the external ready event is an input and accepted-beat strobes derive from `valid && ready`. Keep the existing “always accepted” fixture as a separate assumption/version unless the design specification itself changes.
3. Bind the channel lock to the W-order FIFO head, `wlast` pop, and per-channel acceptance using hierarchical Instance/Net/Port IDs. Do not invent a standalone lock resource unless one exists in the circuit.
4. Reproduce a trace with `ch0` at the W-order head, `downstream_ready=0`, no accepted beat, ch1 waiting, then WREADY returning high and the same beat accepted. Include a second trace that proves the FIFO head does not switch before `wlast`.
5. Generate all states from one frozen base and compare geometry hashes. Independent image review must identify the blocked resource, the cause, the held channel, and the exact resume condition without relying only on the status prose.

## Status

| Item | Verdict |
|---|---|
| W-order head selection and last-beat pop structure | PARTIAL PASS (structural only) |
| External WREADY / downstream stall in r2 fixture | FAIL / absent by explicit assumption |
| Screenshot trace bound to this Circuit IR | NOT PROVEN |
| Existing `operations.json` reproduces screenshot cycles | FAIL |
| RTL simulation correspondence | NOT PROVIDED |
| Overlay quality for the asserted backpressure event | BLOCKED pending trace provenance and model support |

