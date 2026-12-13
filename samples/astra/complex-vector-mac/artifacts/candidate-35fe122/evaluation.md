# VMAC8 Operation Overlay review — PR #15 candidate `35fe122`

Date: 2026-12-14  
Candidate source: `yn217/Semiconductor-Diagram-Harness` PR #15, commit `35fe12291ab57bba494873472176be7a678ddc8e`  
Evaluation branch: `astra/complex-evaluation`  
Result: **generated; visually reviewable; not accepted**

## Reproduction

From the candidate checkout, with the fixture input unchanged:

```powershell
node harness/cli.js generate "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\complex-vector-mac" "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\complex-vector-mac\artifacts\candidate-35fe122" --auto
node samples/astra/complex-vector-mac/check.mjs
```

The generator exits 1 because of rule failures, but emits the base SVG/PNG and three operation SVGs. The sample checker exits 0: 67 instances, 70 Nets, endpoints, widths, lane feedback and reduction topology are checked. This structural checker does not establish that every view is electrically or visually correct.

Circuit SHA-256: `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`  
Operation input SHA-256: `decdbe0f4716309f768f5216451e83c52ce70ab39ad502acacf95333fe0ad25e`  
Layout SHA-256 (base reference in each Operation IR): `e4ce54a30795b083f75bfe450cb9da5c9d55c6cf2e228eb6a6c93cb0bc94e3fb`  
Base preview SHA-256: `05ddbdab7f49d650b9f1a2950a0960e49bb78597cdcf948db6035b20155b1c67`

## Results

`operations.json` generated three state overlays: `IssueOperands`, `MultiplyAccumulate`, and `ReduceRetire`. All three Operation IR documents refer to the same base layout hash. Their generated SVG/PNG backgrounds show the same 8-lane geometry; the operation highlights and numbered transfer annotations differ. This is evidence that the existing overlay path can reuse a fixed layout for this fixture. It does not prove a general invariant across layout changes or that the referenced operation is semantically correct.

The targeted structure checker passes. The generator's review remains **FAIL**: 206 checks total; PASS 41, FAIL_MUST 1, FAIL_SHOULD 2, N/A 35, manual 30, unimplemented 75, input missing 21, partial 1. Failures:

- `LAY-002` MUST: `weight_broadcast > mul1.weight` path 158 versus Manhattan lower bound 126.
- `RT-010` SHOULD: six long-bend routes, including three accumulator-to-reduction routes and weight broadcast to lanes 0, 1, and 7.
- `LC-001` SHOULD: repeated lane consistency score 0; checker reports mismatches across nodes/routes/labels (109 additional differences in the detailed rule report).

The geometry score is 19.42/35 with 17 crossings, 83 bends, area 2,957,262, aspect ratio 1.984, fill 0.08, peak density 3.57, and straight-route ratio 0.57. The run tried multiple layout variants; many failed route or overlap constraints before a structured candidate rendered. The selected candidate is not a visual-quality pass.

## Independent visual review

A separate reviewer received only the four PNGs and no source, IR, or specification. From pixels alone, the reviewer correctly identified the eight lane datapaths, shared weight path, per-lane accumulation feedback, four/two/one reduction stages, result queue and output. This is a meaningful readback of the visible architecture, not proof of electrical correctness.

- `IssueOperands`: the 1/2/3 transfer phases are mostly traceable, though the shared coefficient broadcast is less clear where its trunk fans out to the multiplier lanes.
- `MultiplyAccumulate`: product register, accumulator adder/write and prior-state feedback are traceable in the lane rows. The repeated markers show a common phase order, not per-lane timing.
- `ReduceRetire`: reduction and retirement order is identifiable. The reviewer noted the densest attribution region is where accumulator routes converge on the pair-sum leaves and where step markers approach labels.
- Across all views, base datapath topology and relative placement appear consistent; operation canvases are taller because captions/step lists are appended below. The reviewer found no obvious block clipping. At whole-canvas scale, bus labels/footer are small; shared-weight and accumulator-to-reduction paths require extra visual search.

This independent image-only readback is stronger than the generator's own review, but it does not satisfy RTL or source-IR semantic review.

- The base is extremely wide with large blank margins. At whole-canvas fit, lane labels, bus widths, and the footer become small, although the reviewer could reconstruct the architecture from the images.
- Shared weight routing and lane feedback create long trunks and many bends. Lane rows are not fully identical in route geometry, consistent with the `LC-001` failure.
- `IssueOperands` communicates the three phases; the shared coefficient broadcast fanout is the least direct path to follow.
- `MultiplyAccumulate` keeps the accumulator-feedback cycle visible and is relatively easy to trace, though repeated step numbers are phase labels rather than lane-specific sampled timing.
- `ReduceRetire` shows the output reduction order, with the greatest visual density around accumulator fan-in and the pair/group boundary.
- Operation descriptions below the base increase total canvas height but remain visible. The fixed geometry is useful; the content remains an explanatory sequence rather than a trace-bound simulation view.

Images: [base preview](preview.png), [IssueOperands](overlays/op-IssueOperands.png), [MultiplyAccumulate](overlays/op-MultiplyAccumulate.png), [ReduceRetire](overlays/op-ReduceRetire.png). Source: [Circuit IR](circuit.json), [Operation IR input](operations.json), [layout](layout.json), [validator report](review.md), [full validation](validation.json), [run manifest](manifest.json).

## Limits and follow-up

This evaluation uses the saved VMAC8 fixture and candidate generator. It is not a new simulation run and proves no RTL timing/state values. Overlay events are generic transfer steps identified by Net IDs, without timestamps, sampled register/FIFO values, or trace provenance. A future layout replacement must retain the semantic references and regenerate overlays from the same Operation IR; only the current candidate's fixed-layout render has been observed. A layout-change replay remains outstanding.

Reusable finding: keep Operation IR bound to semantic identifiers and a layout identity; render visual state changes on a shared base without restating circuit structure. Next improvements should address typed/time-stamped trace mapping, repeated-lane layout consistency, density/scale and marker placement, then rerun the same fixture and review the same three states.

## Current-main follow-up (2026-12-14)

The complete 67-instance/70-Net fixture was regenerated on the current-main harness baseline `8a59010` via the Astra branch without changing the circuit input. The targeted structural checker passes, but automatic placement fails for all candidates (`acc_feedback*` junction/routing and `acc_next1` routing failures); no image is emitted. Reproduction and the full failure diagnostics are preserved in [`../current-main-6f46c15-op0/README.md`](../current-main-6f46c15-op0/README.md) and `validation.json`. This is a placement failure, so there is no visual verdict for this run. Keep the earlier `35fe122` image review separate: that candidate rendered but failed visual/rule acceptance.
