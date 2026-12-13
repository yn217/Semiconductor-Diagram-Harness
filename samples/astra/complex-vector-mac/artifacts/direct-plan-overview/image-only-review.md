# Independent image-only review: Vector MAC diagrams

These are separate reviews of different abstraction levels. They are not an equivalent-detail comparison.

## (1) Architecture overview — `direct-plan-overview.png`

Reviewed image SHA-256: `e013301ce659b455d4250d25a3369697ba398eeab3a05e6f4219c4f4b0951d88`.

- **Disposition:** Accept as an overview; not suitable as the pin-level detail view.
- **Readable structure/endpoints:** Eight lane boxes are explicitly numbered (0–7), with activation/residual SRAM inputs, shared Weight FF, scheduler/state control, pair/group/final sums, scale/saturate, result FIFO, and `result_out`. The output chain is clear.
- **Parallelism and shared weight:** The 8-lane array and identical lane-local datapaths are clear. The shared-weight net is labeled as one 16-bit Net with eight multiplier sinks, so sharing is conveyed at the right abstraction. Per-lane weight branches are intentionally collapsed.
- **Feedback and reduction:** Lane-local feedback is named in each lane box but has no drawn loop, so the actual accumulator feedback route cannot be followed here. Balanced reduction is clearly represented as four pair sums → two group sums → final sum, then scaling and queue.
- **Visual issues:** Clean, legible, and well-spaced. SRAM bundles enter the array boundary with index-to-lane note rather than individual routes. Control wires are explicitly hidden. These choices limit endpoint-level tracing but are consistent with an overview.
- **Image-only limits:** Cannot establish electrical correctness, control behavior, or exact per-instance wiring from grouped lane summaries.

## (2) Expanded detail — `engine-detail-preview.png`

- **Disposition:** Conditional accept as a detail view; useful for instance and route inspection, but visually dense.
- **Readable structure/endpoints:** All eight MAC lanes show local Activation/Residual SRAM, Operand MUX, Signed MUL, Product FF, Accumulator ADD, and Accumulator FF. The output proceeds through pair sums, group sums, final sum, scale/saturate, Result FIFO, and `result_out`.
- **Parallelism and shared weight:** The eight numbered lane groups make replication explicit. A single Weight register and fanout spine feed the repeated lane paths, communicating common weight distribution. Each lane's 16-bit operand inputs remain separately shown.
- **Feedback and reduction:** Accumulator FF-to-ADD feedback loops are drawn in each lane. The reduction tree is present with pair/group/final stages, but the long converging routes and junctions around the right side require careful tracing.
- **Visual issues:** This is a very large canvas with considerable vertical repetition. The feedback and reduction wiring overlaps visually with lane boundaries and nearby routes; junction dots help, but tracing individual reduction branches is demanding. Labels remain mostly readable at native scale, though dense near the tree. The control-wire note describes hidden control destinations rather than drawing them.
- **Image-only limits:** The image alone cannot verify arithmetic semantics, timing, or whether every crossing/junction matches intended connectivity.

## Summary

The overview is the clearer choice for architecture communication and makes the balanced reduction easy to understand, while abstracting away individual feedback and lane wiring. The expanded candidate exposes repeated resources, feedback loops, and endpoints, but its reduction region and long shared routes are harder to follow. Their dispositions reflect their different intended abstraction levels, not a like-for-like quality ranking.

## Updated detail image review

- Current image SHA-256: `05DDBDAB7F49D650B9F1A2950A0960E49BB78597CDCF948DB6035B20155B1C67`
- **Lane tile overlap:** The accumulator-to-pair routes from lanes 0, 2, 4, and 6 now run through the channel below/beside the lane tiles rather than visibly overlaying the tile interiors. No unintended line-through-box overlap is apparent in the updated image.
- **Reduction branches:** Pair, group, and final stages are all visible and the dataflow order can be followed. The branches terminate at the pair adders, then feed the two group adders and final adder. Long 40-bit routes still converge in a dense area at the right edge of the lane array; dots distinguish junctions, but individual branches need deliberate tracing.
- **Overview disposition:** The separate `direct-plan-overview.png` remains the recommended architecture overview. Its compact repeated-lane representation and balanced reduction are easier to scan; the expanded image is a detail view, not an equivalent overview candidate.
- **Updated detail disposition:** Conditional accept as a detail diagram. The reroute removes the obvious lane-box overlap; remaining reduction-region density limits quick readability. Image-only review does not establish electrical correctness.
