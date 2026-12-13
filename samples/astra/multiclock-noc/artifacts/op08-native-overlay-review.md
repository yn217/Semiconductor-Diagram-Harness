# MCS-OP08 fixed-layout native Renderer probe

Date: 2026-12-14
Renderer: candidate PR #15 head `35fe12291ab57bba494873472176be7a678ddc8e`
Saved NOC3 Circuit/Layout source: candidate `7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8`, MCS1 proposal revision `mcs1-hierarchical-proposal-0.1`.

## Reproduction

With the candidate worktree available, run from the evaluation checkout:

```powershell
$env:HARNESS_ROOT = 'C:\path\to\harness-v0.12-view'
node samples/astra/multiclock-noc/artifacts/op08-native-overlay-probe.mjs
Remove-Item Env:\HARNESS_ROOT
```

The probe calls the candidate's production `project`, `render`, `overlay`, and `png` functions directly with the saved NOC3 `layout.json`. It intentionally bypasses the CLI's full rebuild/verification so it can isolate rendering against fixed geometry. This is not a fresh full-run acceptance and does not claim the old layout is valid under the new candidate revision.

## Results

- Data-only `op08-data-vc1-forward` renders, and the SVG contains the exact base markup produced from the supplied saved layout (`exact_base_markup_retained: true`). PNG/SVG and `operation-overlay-capability-audit.json` are saved alongside this report.
- A second probe referencing the Circuit IR control Net `east_egress_credit_return` is rejected by the production renderer with `unknown, hidden or repeated net east_egress_credit_return`. The Net exists in NOC3 Circuit IR but is absent from the base datapath layout routes. Therefore this Overlay interface cannot reveal a hidden control route when an operation needs it; a separate control View/layout or an explicit control-relation overlay contract is required.
- Direct visual review of the data-only PNG finds the base unsuitable as a readable Operation View: the NOC3 detail remains extremely wide, its hidden-control endpoint dump occupies the footer, and the selected-data path is a long horizontal span to the crossbar. The overlay adds a numbered transfer list below the drawing; it does not show credit count, held grant, or credit-return event at the control resources. Image dimensions/layout geometry remain the saved base's; no repositioning was performed.

## Event evidence and limits

The saved MCS-OP08 log contains `downstream_credit_return` at 30 ns, `no_credit_hold` for E/VC1 at 30 ns, `credit_count_update` at 31 ns, and `read_take` for the same `RT-4-vc1` at 31 ns. The model log is synthetic and handwritten; the model does not emit Circuit IR Net IDs. Existing source mapping associates these facts with `NOC3.east_egress_credit_return`, `NOC3.east_egress_credit_available`, `NOC3.east_transmit_flit` and related resources, but those are a proposed crosswalk rather than simulator-emitted provenance. The control-route rejection is thus an interface capability finding, not proof of protocol behavior.

The CLI path was also attempted against saved run directories. It rebuilds and verifies the base; it did not reuse the saved base in these cases: the current-main MCS1 run failed auto-placement, the historical candidate run was rejected for stale module artifacts, and another candidate folder had an unexpected overlay artifact. These are distinct integrity/reproducibility failures, not evidence that the direct Renderer probe itself passed CLI acceptance.

## Acceptance gap

To meet the requested Operation View behavior, retain one accepted base geometry, map trace events to typed Circuit IR instances/ports/Nets/state, and permit selected hidden control relations to appear in an overlay without rerouting/replacing the base. Then generate separate views for the 30 ns hold/return and 31 ns counter-update/resume from the same input, and review both images independently. The present artifacts demonstrate only a data-only overlay and a blocked hidden-control overlay.


## Overlay schema/source audit (same candidate 35fe122)

Inspected `schemas/overlay.schema.json` and `harness/render.js::overlay` at candidate PR #15 head `35fe122`. The accepted operation structure has only an ID, base layout hash, operation title, and ordered text steps with `net_refs` and predecessor IDs. There is no typed timestamp/event provenance, instance state, FIFO occupancy/full flag, credit count, selected/granted input, stall reason, or hidden-control relation field. The renderer resolves each `net_ref` only by finding an exact route in `layout.routes`, and rejects a missing route as `unknown, hidden or repeated net`. It then draws arrows over those route segments and numbered step captions. A net cannot be reused in multiple steps within one overlay (`used` set). The base is dimmed, but there is no per-instance state rendering or selectable latent control-route layer.

Therefore the current overlay supports highlighting visible, routed data nets and adding explanatory prose; it does not yet support the requested control-aware Operation View semantics. Credit/FIFO/arbiter/stall descriptions can be typed into captions, but then they are unbound prose and cannot be reconciled with the Circuit IR or trace. The observed rejection of `NOC3.east_egress_credit_return` is the runtime manifestation of this schema/render boundary, not just a bad route label.

### Current-main capability recheck

Re-ran the production `project()`, `render()`, and `overlay()` APIs from the evaluation checkout after fetching `origin/main` at `8a59010b66d24c9a681e4c7a4c39b48729492add`. The relevant local `harness/model.js`, `harness/render.js`, `harness/run.js`, and `schemas/overlay.schema.json` have no diff from that main commit. Using the saved NOC3 Circuit IR and unchanged layout hash `9f5908…dd03`, `east_transmit_flit` rendered with the base retained, while the existing control Net `east_egress_credit_return` was rejected with `unknown, hidden or repeated net east_egress_credit_return`. The exact runnable probe and JSON are [`op08-current-main-overlay-capability.mjs`](op08-current-main-overlay-capability.mjs) and [`op08-current-main-overlay-capability.json`](op08-current-main-overlay-capability.json).

This confirms the hidden-control limitation on current main, but only at the renderer API boundary. It does not demonstrate that a complete control path can be exposed without changing geometry, nor does it validate any operation state value. No custom SVG path was drawn and no harness source was modified.

Acceptance for OP08 should extend the operation representation with typed trace event/time, source/provenance status, resource-state values, and typed Instance/Port/Net references. The base planning data must retain hidden control relations as unrouted placement/overlay relations distinct from electrical routes. An operation view should reveal only selected relations and render state badges without moving the base geometry; validation must reconcile state/event references against the trace and Circuit IR. Demonstrate 30 ns hold/return, 31 ns credit-update/resume, and Local VC0 backpressure while VC1 proceeds as separate overlays over one accepted base. Do not infer missing values from the synthetic log. Until this is implemented, classify control events/state overlays as unsupported rather than implying their caption text proves them.
