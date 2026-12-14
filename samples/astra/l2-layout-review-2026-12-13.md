# L2 2×2 layout: latest user image review

## Provenance

This review records the user-provided screenshot from 2026-12-13 in [l2-layout-review-2026-12-13.jpg](l2-layout-review-2026-12-13.jpg). It is visual evidence only; the underlying Circuit IR for this exact image was not supplied with the screenshot, so this document does not certify its net connectivity.

## Decision

**Visual FAIL.** The 2×2 Bank layout remains hard to trace. Color helps distinguish request, refill, memory-command, and response families, but the routes still crowd the central channels. This is a placement/channel-allocation problem, not a color palette problem.

## Observed findings

- The central area between the four Banks is used by multiple transfer families; bus crossings/overlaps and white knockout gaps compete with the Bank symbols.
- Bank 0 and Bank 2 memory-command paths make long lateral/vertical detours to the arbiter at right. The arbiter sits outside the array, far from two of its four sources.
- The refill demux sits above the array and the response arbiter below it, producing a tall composition with unused left/right space.
- The 200, 520, 560, and 144 labels repeat on many parallel paths despite the family legend. Some labels are not immediately attributable to a single line.
- Widths are encoded by both color and stroke thickness; thick command/refill paths dominate local areas and make monochrome tracing harder.
- Banks are small compared with the number of four-sided connections they carry. The Bank Array boundary contains unrelated through-routes, so the function frame does not reserve a usable routing channel.
- Dispatcher, demux, and arbiter are rendered as generic blocks in this image; their symbol choice should be checked against the current semantic symbol registry.
- The 2×2 shape leaves broad corners unused while concentrating route density in the middle. It is not an acceptable chosen floorplan merely because its area or wirelength is smaller.
- The image uses individual nets; it does not demonstrate Indexed Interface Bundle. Bundle and individual-net renderings still require same-IR comparison and endpoint bijection checks.

## Existing evidence and next action

The same-IR prototype comparison in [review-cmp-recheck-11.md](../results/L2C/visual/compact/review-cmp-recheck-11.md) rejects the earlier 2×2 grid on central congestion. A route/SVG audit confirms all nine candidates in that earlier sweep retain the same 22 Net IDs, endpoint ports, widths, and route coordinates; reproduce it with [`audit-layout-candidates.mjs`](visual/audit-layout-candidates.mjs). The newer PR #15 branch adds a same-`L2C-1` comb-layout comparison between individual Nets and Indexed Bundles. Its images, exact endpoint/member audit, and independent review are recorded in [l2-indexed-review-a566242.md](l2-indexed-review-a566242.md). The Indexed overview is a substantial improvement but does not complete the full L2 package. [Issue #19](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/19) remains open for generic rendered congestion maps, per-Net trace/label-ambiguity checks, placement feedback/replanning, complete function/placement candidate comparisons, and machine-reviewed visual acceptance.

The next evaluation should extend the PR #15 comparison from its comb floorplan to the remaining *same complete IR* alternatives: horizontal, vertical, 2×2, function-oriented, and alternate pin-side/order plans; compare individual, indexed, and partial expansion. Placement must reserve transfer-family corridors and account for pin capacity before detailed routing. A candidate only advances if it preserves every Net and improves congestion and path traceability without relying on color. Operation views and the full hierarchy must retain their own acceptance checks.

