# NOC3 latest-candidate same-IR recheck

Date: 2026-12-14. Generator: candidate PR #15 head `35fe12291ab57bba494873472176be7a678ddc8e`. Placement mode: automatic. Input proposal revision: `mcs1-hierarchical-proposal-0.1`; this is synthetic, not RTL sign-off.

## Reproduction

```powershell
node harness/cli.js generate "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc" "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc\artifacts\candidate-35fe122-noc3-recheck" --auto
```

Circuit SHA-256 is `49f6e354aa6c2da24ec9bd01ea94526eea23aa9d103f548327c7376f1f9e3515`. The command renders successfully but exits FAIL: 33/206 PASS; 1 MUST and 3 SHOULD fail; 66 are unimplemented, 30 input-missing, 29 manual, 43 not applicable, and 1 partial. The MUST is `LAY-002` on the MCS1 boundary route `host_rx_data>host_if.rx_data` (306 px vs 210 px direct); SHOULD include this detour, a four-bend route, label position, and stretched multiport resources.

## NOC3 exact comparison with saved candidate `7db6dc7`

The latest candidate output's NOC3 `layout.json`, SVG, and PNG are byte-identical to the saved `7db6dc7` output:

- Layout SHA-256: `9f5908dda09724e188dda88c1d651dfd59ca99a9f6f6014ba7343302d8d9dd03`
- SVG SHA-256: `f5a77929845f069407049685463c6c5cc82c0068de19ef8da8fc255231dbe9bc`
- PNG SHA-256: `46c1725de574608e4cc7026a1c7ff7c74d30bce00eecaeca6879e7c3ad2d0493`

The ten control-only resources remain at `y=-363 px`. Candidate `35fe122` leaves `harness/placer.js` and `harness/model.js` byte-for-byte unchanged from `7db6dc7`: hidden control/clock/reset Nets are still excluded by `visible` before placement; resources disconnected in the visible-edge graph are still assigned to the header row. This is direct confirmation that the identified control-placement cause remains unfixed at the latest reviewed PR head, and that the changed auto candidate search did not alter this fixture's selected NOC3 image.

The independent visual review at `samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/independent-review.md` applies to this recheck because the PNG hash is identical. It rejects the NOC3 image as a design reference: it is extremely wide/repetitive, the footer is dominated by hidden-control endpoint prose, and arbitration/credit/pipeline relations are not visually separable. The new rendering does not improve these observations.

## Operation Overlay implication

The fixed-layout production Renderer probe against this same layout rendered a data-only VC1 forwarding overlay while preserving base markup, but rejected the actual Circuit IR control Net `east_egress_credit_return` as `unknown, hidden or repeated net`. `operations.json` for this sample is empty, and the saved model does not emit IR Net IDs. Consequently the evidence supports fixed-geometry reuse for visible data route overlays only; it does not yet demonstrate typed trace-to-IR overlay, credit-state annotation, or control-wire reveal.

## Disposition

Base-view quality: **FAIL**. Operation overlay: **partial capability; hidden control relation BLOCKED**. Circuit behavior: **not independently proven**. No hardware implementation or protocol correctness is inferred. Required repair remains placement-only use of typed control relations (with global clock/reset treated separately), plus a control overlay layer anchored to Instance/Net/Port/state IDs. Re-run on the same IR and compare images only after these changes.
