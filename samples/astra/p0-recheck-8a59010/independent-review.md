# P0 visual and route endpoint review — engine `8a59010`

## Provenance and reproduction

- Engine commit: `8a59010b66d24c9a681e4c7a4c39b48729492add` (`origin/main` at review).
- Runtime and generation method: Node `v24.18.0`, Arial, automatic placement. The saved run and mutation commands are listed in [README.md](README.md).
- Inputs: `examples/detail` (Vector MAC) and `examples/gates` (Mask combine pipeline).
- The input JSON objects match `origin/main` at the engine commit after parsing (byte hashes differ only because the working checkout has CRLF conversion). The committed input hashes recorded in each generated manifest are Vector MAC `91353bb9974fce449e2d69a412cf7da776be6f52c6b37009f31d3dffecc9b5c4` and Gate `7775692c8128fb294e72cf860883cd287e4b474553e25b4b3b9ad0e6aa6dfe85`.
- Reviewed PNGs: [`detail/preview.png`](detail/preview.png), [`gates/preview.png`](gates/preview.png).
- Recheck summaries: Vector MAC `BLOCKED`, 42/186 checks PASS, 78 unimplemented, 30 manual, 21 missing inputs, 5 partial. Gate `BLOCKED`, 46/186 PASS, 78 unimplemented, 30 manual, 21 missing inputs, 1 partial. Hard Gate legality is not a design-quality pass.

Recheck saved-layout endpoint coverage with:

```powershell
node samples/astra/visual/audit-ir-layout-endpoints.mjs examples/detail/circuit.json samples/astra/p0-recheck-8a59010/detail/layout.json
node samples/astra/visual/audit-ir-layout-endpoints.mjs examples/gates/circuit.json samples/astra/p0-recheck-8a59010/gates/layout.json
```

The audit reports all 34 Vector MAC data Nets and all 36 Gate data Nets routed, with every declared source/sink port coordinate present among the route endpoints. The single `mode` control Net is omitted from each standard view as intended. This only checks IR-to-layout endpoint coverage. It does not prove rendered SVG correspondence, correct widths, absence of unintended shorts, or behavioral correctness.

## Vector MAC (`detail`)

**Visual result: readable, with a placement/annotation refinement request.** Four parallel lanes visibly retain both RAM choices, the per-lane select, multiplier, product register, accumulator, and feedback. The two pairwise 41-bit reductions feed a 42-bit final reduction, then shift/saturate/output. The shared 16-bit coefficient is visibly one fanout trunk, rather than four unrelated values.

- The coefficient trunk crosses every lane's dashed function boundary and bisects the left portion of the lane array. Reserve a shared-resource corridor or compare indexed taps while retaining all four distinct destinations and the shared 16-bit source.
- Widths are repeated on many lane segments (16, 32, 40) and near the reduction tree (40, 41, 42). Compare family-level labeling with explicit exceptions while preserving each operand/segment association.
- The reduction tree and lane group leave broad unused space around the upper input area and between the lane array and reduction. Test compacting group bounds without shrinking labels or obscuring feedback.
- The Bank bit is listed as a control interface, not routed in the standard figure. Review its role and direction in an operation/control view; do not add it to the data view as a fabricated path.

The image is understandable at full size, but width and whitespace improvements should be generic rather than sample-specific. No behavior or physical timing sign-off is implied.

## Gate pipeline (`gates`)

**Visual result: pass for this bounded pipeline's structural readability.** The launch source, explicit inversions, AND/OR/XOR/compound gates, three aligned FF stages on the parallel paths, merge logic, final selector, inverter, and Result are distinguishable. The long horizontal form follows the parallel pipeline and should not be shortened by hiding stages.

- Repeated `32` labels add considerable visual noise; compare one clear family annotation with local width exceptions.
- Join/no-join behavior is explained by the footer and visible wires remain separable. This does not establish the truth-value-to-input semantics of the selector.
- The existing `select` negative flips the displayed 0/1 values at `node-choose`; `scripts/hardgate-check.js` still returns `LEGAL` (exit 0). Thus the drawing checker misses a semantic display defect even though the positive image is easy to read. Keep the P0 semantic check open until the negative is rejected or reported uncheckable.

## Disposition

The positive images are structurally traceable at native scale and pass the limited layout endpoint audit. Overall P0 remains **BLOCKED**: semantic false passes for hidden connectivity, selector values, and width labels remain reproducible; broader validator coverage is mostly unimplemented or unchecked. Keep visual, connectivity, semantic, and validator judgments separate. Re-evaluate these exact inputs and mutations after the checker repair.
