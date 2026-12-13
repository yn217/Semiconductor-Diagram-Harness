# Independent review: GATE-SIMD8 candidate on engine 7db6dc7

Date: 2026-12-13. Branch: `astra/complex-evaluation`. Engine commit: `7db6dc7`. Fixture revision: `gate-simd8-v1`.

## Provenance and reproduction

- Fixture files: `samples/astra/gate-simd8/{spec.md,build.mjs,check.mjs,circuit.json,operations.json}`.
- Input SHA-256: `circuit.json` `de8737f2ffebdbc60f472d3222db770c8859b5030f99e2fd94b4026b701e4a25`; `operations.json` `9fe013e6c9b83250665052e6265c72732eff75aa0c028c28ef0e7817c7bbb3b9`.
- Commands:
  ```sh
  node samples/astra/gate-simd8/build.mjs
  node samples/astra/gate-simd8/check.mjs
  node harness/cli.js generate samples/astra/gate-simd8 samples/astra/gate-simd8/artifacts/candidate-7db6dc7-r6 --auto
  ```
- Structural checker: PASS. It checked 114 instances, 130 nets, 8 isolated bit slices, widths/directions/endpoints, gate types, MUX control signals, fanout mapping, 8 latency declarations and the 4-operation select function.
- CLI: FAIL before layout/image generation. The captured `validation.json` contains the selected-candidate attempts. The CLI passed input and pipeline-join checks and reached automatic placement/routing.

## Fixture contract

This is a synthetic, not RTL-verified gate-level layout probe. Eight explicit one-bit slices each compute AND/OR/XOR/NOT(A), register the four candidates, select by two MUX levels, then capture an output DFF. It has a positive-edge `core` clock domain, no reset pin and no enable; state is undefined until primed. Operation controls are external and must remain stable for the transaction. There is no carry or cross-bit path. The purpose is to make replicated-bit identity explicit instead of labeling vector-wide gates as “32-bit” and leaving their physical interpretation ambiguous.

## Result

No candidate layout was feasible. The 7db6dc7 placer tried center, right, fold, grid, columns and structured variants. The recurring failures are `no automatic route a_q0` and `no automatic route b_in0`; the spread structured variant additionally reports `no bus label space b_q0`. The output folder contains validation evidence only, with no SVG/PNG. Therefore no visual-quality judgment is claimed.

This does not establish that bit slicing itself is the problem: it shows that the current candidate generation/routing path cannot place this 114-instance fixture. A source-level trace is needed to distinguish slice grouping, repeated one-bit routes, MUX symbol constraints, and route-channel congestion. The routing failure is the immediate, confirmed blocker; its internal cause remains unconfirmed.

## Required follow-up

1. Generate at least one automated layout for the exact same IR without per-sample coordinates.
2. Preserve all 8 bit indices, all 4 Boolean candidates per slice, correct SEL semantics, and 3 data-register boundaries. Existing hard checks must confirm every endpoint and stage declaration.
3. Emit an image and metrics before visual review. An independent reviewer must trace one bit through all candidate gates and selection without relying on color, identify shared control fanout, and distinguish replicated slices from a single vector cell.
4. Test the same generic improvement on another gate-level or datapath fixture; no one-sample layout exception counts as completion.

## Limitations

No SVG/PNG exists, so aesthetic quality is unassessed. This evaluation has not verified RTL equivalence, physical timing, or reset behavior. Full tests were not run; only fixture regeneration, a narrow structural checker, and the targeted generation CLI were used. No harness implementation was changed.
