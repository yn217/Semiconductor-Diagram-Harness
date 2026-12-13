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

The same-IR prototype comparison in [review-cmp-recheck-11.md](../results/L2C/visual/compact/review-cmp-recheck-11.md) already rejects the 2×2 grid on central congestion and rejects the other current candidates for their own visual or layout violations. A separate route-data audit confirms all nine candidates retain the same 22 Net IDs, endpoint ports, widths, and route endpoint coordinates; reproduce it with [`audit-layout-candidates.mjs`](visual/audit-layout-candidates.mjs). This is evidence about saved route data, not a rendered-image connectivity sign-off. No candidate is accepted. [Issue #19](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/19) tracks the generic missing capabilities: rendered congestion map, per-Net trace/label ambiguity, placement feedback, indexed Bundle comparison, and human image review.

The next evaluation should compare the six documented modes from the *same* complete and connectivity-checked IR: horizontal, vertical, 2×2, function-oriented, individual-net, and indexed-bundle. Placement must reserve transfer-family corridors and assign Bank pin sides/order before detailed routing. A candidate only advances if it preserves every Net and improves congestion and path traceability without relying on color.

