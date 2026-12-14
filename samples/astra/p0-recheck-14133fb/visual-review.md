# P0 generated image review (`14133fb`)

Review scope: rendered PNGs in this directory, inspected at their native display size. The SVG/PNG are outputs from `harness-v0.12-view` commit `14133fb`; this review evaluates visual comprehension and does not replace source-to-sink IR verification. Positive drawing Hard Gate results are recorded separately in README.md. The generation CLI itself returned exit 2 / BLOCKED because required rules remain unchecked.

## Vector MAC — `detail/preview.png`

**Visual result: readable with a placement refinement request.** Four lanes, per-lane RAM selection, multiplier, pipeline register, accumulator feedback, and the pairwise reduction into the final sum can be followed. The 41-bit and 42-bit reduction stages are visibly distinct.

- The shared 16-bit coefficient is drawn as one long vertical trunk down the left side of the four lanes, with taps into each multiplier. Its sharing is explicit, but the trunk crosses every dashed lane boundary and divides the left-side lane inputs from the arithmetic path. Put this broadcast in a reserved shared-resource corridor or compare a compact bus-with-indexed-taps view; retain the four independent endpoints and the exact 16-bit width.
- The diagram has substantial blank space above the lane array and between the lane array and reduction tree. Tighten the groups around their contents without shrinking text or making lane feedback obscure the next lane.
- Some labels (e.g. repeated 16/32/40 widths) are readable but numerous. Compare family/segment labeling that keeps each lane's operand mapping clear; do not remove information or depend on color.
- The `Bank bit` input is shown as a named control-only connection in the footer rather than a routed wire. This is consistent with the stated control-wire omission, but its direction and target should remain in a readable interface/operation view.

The long trunk is not a visual defect that can be solved by hiding it: it expresses real shared fanout. Preserve that topology and compare corridor placement, endpoint ordering, and an indexed Bundle representation.

## Gate pipeline — `gates/preview.png`

**Visual result: PASS for this bounded gate/pipeline example.** The eight launch inputs and inversion, four Boolean functions, three FF stages on each of four paths, merge gates, final select/inversion, and output are distinguishable. Repeated pipeline stages align consistently and the join/no-join convention is explained in the footer.

- The XOR and lower OR/NOR paths need careful tracing around their converging inputs, but the wires remain separated and the gate symbols carry the intended logic shape.
- The image is wide; that follows the intentionally parallel pipeline. Do not compress it by shortening the three visible FF stages or hiding logic.
- This result does not prove the more difficult negative-label/hidden-route checks. The corrupted SVGs in `negative/` still passed standalone Hard Gate in the prior replay, so the circuit image may look clear while the checker misses a defect.

## L2 interface / H1 — `h1/preview.png`

**Visual result: usable interface comparison, insufficient as a complex L2 review.** The four Bank interfaces align in a repeated pattern; the Issue-to-Bank and Bank-to-Arbiter directions and bit widths are easy to compare.

- The tall repeated stack is dominated by seven individual channels per Bank side. It needs an individual-versus-indexed-Bundle comparison with stable member ordering and endpoint mapping.
- The central Bank symbols are narrow relative to the amount of interface detail. A compact interface view is useful, but it cannot stand in for the full L2 controller: it does not show the Tag/Data arrays, MSHRs, miss/refill/writeback control and datapaths, or complete interactions among those resources.
- Keep this view explicitly scoped as an interface view. Evaluate the full, multi-level L2 separately; do not infer full-cache readability from this compact diagram.

## Acceptance implications

1. Keep the Gate image as the current positive visual control, while separately requiring negative visual-semantic fixtures to be detected.
2. For Vector MAC, compare shared coefficient corridor placements and Bundle form on the same IR; measure route crowding and have a reviewer trace each lane's coefficient, product, accumulator feedback, and reduction contribution.
3. For L2, generate a detailed internal view in addition to H1. Preserve all required resources and connections. The current user-provided 2×2 image remains visual FAIL and remains tracked in [Issue #19](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/19).
4. Do not convert these visual judgments into a global PASS: the three generation runs are BLOCKED, and the P0 semantic-negative findings in README.md remain open.
