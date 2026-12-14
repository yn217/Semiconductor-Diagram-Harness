# VMAC8 independent image review

Status: **rendered, but rejected**. The fixture is synthetic and is not an RTL-verified golden design.

## Reproduction and provenance

- Engine snapshot: detached `245352ee2d22ec7e49dfdb8d91809942fcfbdb34`.
- Fixture: `vmac8-v1`; Circuit IR SHA-256 `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e` (unchanged from the previous 7db6dc7 blocked run).
- Operation IDs were normalized to the CLI's identifier syntax; step Net IDs, mappings, and descriptions were unchanged. Operations SHA-256: `081ed976ccaed1d063ce40f218657f5438b7f250aefad4f2589e2660f254f909`.
- Targeted topology check: `node samples/astra/complex-vector-mac/check.mjs` → PASS (67 instances, 70 Nets, endpoints, widths, lane feedback and reduction mapping).
- CLI: `node harness/cli.js generate <fixture> <artifact-dir> --auto` from engine snapshot `245352e`; produced base SVG/PNG, layout, manifest, validation, and three operation SVGs. Overlay SVGs were rasterized to PNG with `@resvg/resvg-js` for visual review because the CLI emitted SVG only for overlays.
- Run artifact hash: `e889e2823f70191e7042da9715f1b6a69ceb135584f2e00f711423494d742be6`.

The earlier 7db6dc7 attempt could not place this exact Circuit IR because of accumulator feedback routes. The `245352e` snapshot did render it after operation IDs were made valid. This isolates a fixture/CLI operation naming incompatibility from the placement result; it is not a circuit topology change.

## Machine results

- Validation: **FAIL**, 41/206 pass, 1 MUST failure, 2 SHOULD failures, 75 unimplemented, 30 manual, 21 input-missing, 35 N/A, 1 partial.
- MUST `LAY-002`: `weight_broadcast>mul1.weight` route length 158 px vs 126 px Manhattan distance.
- SHOULD `RT-010`: six reported routes have three or four bends without a recorded justification, including shared coefficient fanout and accumulator-to-reduction paths.
- SHOULD `LC-001`: repeated lane consistency score 0; the report identifies differing node/port offsets, route shapes, labels and frame geometry across the eight lanes.
- Selected layout: 17 crossings, 83 bends, route length 14,079 px, area 2,957,262 px², aspect 1.98, peak density 3.57, quality subtotal 19.42/35.
- Three overlays exist: `IssueOperands`, `MultiplyAccumulate`, and `ReduceRetire`. Base PNG and overlay PNGs are included in this artifact directory.

## Independent image observations

- All eight lanes are present and individually named. Each shows its two SRAMs, operand MUX, pipelined multiplier, product FF, accumulator adder and accumulator FF. The reduction tree and output quantizer/FIFO are explicit, so this is materially more informative than the prior two-lane MAC example.
- The static picture reads as eight repeated left-to-right pipelines. That is partly faithful to the authored per-lane datapath, but it gives little visual priority to the shared coefficient register and the parallel reduction network.
- The shared coefficient wire is a long vertical trunk at the left of the lane group, branching to all multipliers. The reduction/feedback routes gather at the right; numerous bends and crossings concentrate there. The two ideas central to this fixture—shared broadcast and balanced reduction—are harder to scan than the repeated lane stages.
- The reduction tree is visibly balanced, but the lane-to-pair membership and accumulator fanout require tracing. The selected image is unusually wide, with much unused whitespace around the functional field; shrinking it would risk illegible labels.
- In `ReduceRetire.png`, the numbered overlay is present and base geometry appears unchanged. On the full-canvas image, the small orange step markers and the bottom step text are difficult to associate with the corresponding active routes at normal viewing size. A true geometry/hash comparison across all operation SVGs has not been independently performed.
- The control-only scheduler appears as a detached small box at the upper left. Its control wires are hidden, so it does not visually explain lane enables or accumulator clearing. The fixture explicitly treats timing/control as incomplete.

## Conclusion and follow-up request

This is useful P0 progress: the newer engine renders a 67-resource, feedback-heavy replicated datapath and emits operation overlays, whereas the earlier engine could not place it. It remains a **visual and validation failure**, not proof of complex-vector-MAC quality.

High-priority generic follow-up for the harness owner:

1. Correct the `weight_broadcast>mul1.weight` detour without dropping or merging any of the eight independent sinks.
2. Improve repeated-lane placement and route/label congruence so all eight lanes have the same structure, while reserving visible channels for shared coefficient distribution and balanced reduction.
3. Make repeated-structure quality metrics identify lane-template differences accurately and distinguish intended branch-specific endpoints from genuine asymmetry.
4. Emit operation PNGs directly and verify their base block/route geometry hashes match the base diagram; the operation overlay should allow reliable step-to-route association at normal display scale.
5. Preserve and display control dependency in an optional control view without detaching the scheduler from the lanes.
6. Re-run the exact same fixture after a generic fix, then check transfer to L2, NoC or DMA. Do not add fixture-specific coordinates or relax the MUST gate.

No harness source was changed. This evaluation adds a review of the generated artifacts only.

## Recheck on Claude integration head `0f66f076`

On 2026-12-14, the same fixture input was passed to the standard auto-generation CLI from the clean Claude integration checkout at `0f66f0763101ee199330cd49f62bf0daeebfc707` (package version 0.10.0, Node 24.18.0):

```powershell
node harness/cli.js generate '<candidate-245352e-r3 fixture directory>' '<candidate-0f66f076-auto output directory>' --auto
```

The CLI rendered the result but returned **FAIL** on rule violations. Its manifest has the same artifact hash as this reviewed candidate (`e889e2823f70191e7042da9715f1b6a69ceb135584f2e00f711423494d742be6`); all 20 per-file hashes match, including the preview PNG. Therefore the independent visual findings above also apply to this run. This establishes reproducibility on the current Claude integration head, not an improvement or an accepted golden image. The fixture is synthetic and is not RTL simulation evidence.
