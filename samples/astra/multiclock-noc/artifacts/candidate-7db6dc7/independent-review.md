# MCS1 independent review — Claude candidate `7db6dc7`

## Provenance and reproduction

- Engine: Claude candidate `7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8` (PR #15 head).
- Circuit: `samples/astra/multiclock-noc/circuit.json`, revision `mcs1-hierarchical-proposal-0.1`.
- Input hash in `manifest.json`: `49f6e354aa6c2da24ec9bd01ea94526eea23aa9d103f548327c7376f1f9e3515`.
- Runtime: Node 24.18.0, Arial, automatic placement, seed null.
- Command, run from the Claude candidate checkout:

```powershell
node harness/cli.js generate "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc" "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc\artifacts\candidate-7db6dc7" --auto
```

- This is a current-candidate recheck of the earlier failure recorded in `generation-review-2026-12-13.md` at engine `4b78624`; it is not the same run. The earlier CLI attempt had no feasible placement. The current candidate renders the hierarchy, but validation exits 1 with a MUST failure.
- Exact run outputs are preserved in this directory. `manifest.json` records the hashes of circuit, layout, root PNG/SVG, seven module PNG/SVG/layout sets, and validation/quality artifacts.

## Disposition

**Generation now completes, but the circuit and diagram remain not accepted.** The output status is FAIL, not BLOCKED or PASS.

| Judgment | Result |
|---|---|
| Structural assembly | Prior builder/map checks PASS; 7 module definitions and nested endpoints represented |
| CLI render | Output generated for MCS1 and child module definitions |
| Circuit protocol | NOT APPROVED: synthetic contract, adapters/arbiters/reset assumptions still require independent protocol review |
| Rule validation | FAIL: 1 MUST and 3 SHOULD violations, 66 MUST checks unimplemented, 30 inputs missing, 29 manual |
| Visual review | FAIL for use as a design reference; see observations below |
| Physical/bandwidth | No automated performance warnings; this does not validate the assumed traffic/clock model or physical implementation |
| Operation views | None: `operations.json` is empty; goal requirement for multiple behavior views is unmet |

MCS1 top selected metrics: 2,332 px total wire length (quality.json baseline 2,332), 13 crossings, 23 bends, area 155,832.6, peak density 4.41, straightness 0.20, 1 missing-arrow metric. Layout comparison reports no candidate improved the selected plan. These values are measurements of the saved drawing, not acceptance criteria or a semantic pass.

## Visual readback

Images reviewed: `preview.png`, `modules/m-486f7374427269646765.png` (HostBridge), and `modules/m-4e4f4333.png` (NOC3).

- The top view is a context overview of `host_if → HostBridge → NOC3 → north/east_if`, with return paths and a separate clock/reset controller. It is not the detailed router or CDC diagram. The title does not say “overview”; a reader can mistake the handful of large boxes for the full implementation.
- HostBridge internal view preserves two VC queues in each direction and the two different clock-domain egress/ingress arbiters. It uses very wide labeled rectangles for VC decode/select functions; it is readable as a functional datapath, but does not expose internal register, ready/valid, reset synchronization, or arbiter implementation. Control-only relationships are reduced to long text in the footer.
- NOC3 internal view contains the expected N/E/Local paths, per-VC FIFO blocks, input selectors, route decoders, 3×3 crossbar, output channels, and credit-related control resources. Its native image is extremely wide, repetitive, and dominated by a band of control-only descriptions at the top/bottom. The crossbar remains a single large box; arbitration, route/credit dependency, and pipeline staging are not visually separable enough for detailed design review. Data links are color-coded; the diagram does not yet establish unambiguous monochrome readback.
- The root overview has large open areas and long wraparound paths. This is not fixed by the fact that child modules can be opened: the overview needs an explicit scope cue and navigable hierarchy relationship.
- The current generated drawings support the earlier root-cause finding: an overview can preserve a large hierarchical Circuit IR yet still look like a sequence of module boxes. Conversely, its straight rows are not automatically wrong; the missing issue is whether the selected View exposes shared resources, protocol state, and internal structure for its declared purpose.

## Measured defects and requested repairs

1. **MUST LAY-002:** route `MCS1: host_rx_data>host_if.rx_data` is 306 px versus direct distance 210 px. Inspect the module-boundary route and its parent/child pin assignment; do not accept the 46% detour as a styling issue.
2. **SHOULD RT-010:** MCS1 `host_rx_data>host_if.rx_data` has four bends; NOC3 `local_input_selected_data>crossbar_3x3.local_data` has four bends. Compare pin side/order and boundary alignment before detailed routing.
3. **SHOULD LC-001:** HostBridge boundary group `local_out_vc1_data..r2h_vc1` has label positioned on `m0.p0>m1.p0`.
4. **SHOULD VIEW-004:** at least eight resources exceed 4:1 aspect ratio due to port count, including `HostBridge.host_tx_vc_decode` 240×48, `HostBridge.local_ingress_vc_rr` 248×48, `NOC3.n_ingress_vc_demux` 292×48, and `NOC3.e_ingress_vc_demux` 287×48. Replace a flat multi-port pseudo-block with a semantically accurate decomposed subview or explicit indexed/bundled boundary; do not delete connections.
5. **Control relationship display:** preserve full control graph for planning/readback while hiding control wires in the standard view. Replace the massive “Control only (wires hidden)” endpoint dump with compact, indexed control bundles and a linked Control view that keeps the same block placement.
6. **View scope and hierarchy:** label the root as a subsystem overview and expose a clear hierarchy drilldown cue. Keep overview and NOC3/HostBridge detail judgments separate.
7. **Behavior diagrams:** add operation scenarios only after the synthetic contract receives independent protocol approval; keep coordinates/base layer stable. Do not turn the current empty operation set into a false PASS.

## Next step

Keep this sample PROPOSED/BLOCKED for circuit correctness and FAIL for current generated layout. First review and resolve the synthetic contract and model gaps; then hand the measured boundary detour, stretched resource IDs, control-relationship rendering, and missing view-scope cue to Claude. Re-run this exact IR on the post-fix candidate and compare each judgment separately. Do not treat the root image or a zero bandwidth warning as proof of a correct multi-clock subsystem.
