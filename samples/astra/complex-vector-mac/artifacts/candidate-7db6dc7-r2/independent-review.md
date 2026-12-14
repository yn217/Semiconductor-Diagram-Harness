# Independent review: VMAC8 candidate on engine 7db6dc7

Date: 2026-12-13. Branch: `astra/complex-evaluation`. Engine commit: `7db6dc7` (Claude `harness-v0.12-view`). Fixture revision: `vmac8-v1`.

## Provenance and reproduction

- Fixture: `samples/astra/complex-vector-mac/` (`spec.md`, `build.mjs`, `check.mjs`, `circuit.json`, `operations.json`).
- Input SHA-256: `circuit.json` `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`; `operations.json` `77fbb98dc7700dfc51398bded1a1b404ae9907702f6b9744856a0dc6b188d1c6`.
- Commands:
  ```sh
  node samples/astra/complex-vector-mac/build.mjs
  node samples/astra/complex-vector-mac/check.mjs
  node harness/cli.js generate samples/astra/complex-vector-mac samples/astra/complex-vector-mac/artifacts/candidate-7db6dc7-r2 --auto
  ```
- Targeted topology check: PASS. It verified 67 instances, 70 nets, all endpoint existence/directions/widths, full port connectivity, exact weight fanout, lane accumulator feedback, and reduction-tree source mapping. No repository-wide test suite was run.
- Harness CLI: FAIL before a layout or image was emitted. Evidence: `validation.json` in this directory; its `unresolved` field records all attempted variants.

## Circuit contract

This is a synthetic architecture stress fixture, not a production design or RTL-verified golden. It models eight signed 16-bit lanes, local A/B operand SRAMs and one MUX per lane, one shared 16-bit coefficient broadcast, 8 pipelined multipliers, product FFs, 40-bit accumulator adders and feedback FFs, a 7-adder balanced 43-bit reduction tree, quantization, and a result FIFO. Three control nets remain in Circuit IR. The timing/control contract is intentionally incomplete: the scheduler control outputs stress structural retention but do not assert cycle-accurate valid/ready semantics.

## Result and defect

The current auto placer could not find a feasible placement. No SVG/PNG exists, so this is an engine feasibility failure, **not** a visual pass/fail judgment. The captured run tried center, right, fold, grid, columns, and structured candidates. Distinct failures include:

- No junction for `acc_feedback0` in center/right candidates.
- No automatic route for `acc_feedback1..3` in fold/grid/columns candidates.
- No automatic route for `acc_next1` across most structured candidates.
- Folded structured candidate also raised `Cannot read properties of undefined (reading 'gate')`.

The dominant stress is repeated lane-local accumulator feedback combined with each accumulator output branching to the shared reduction tree. The evidence points to feedback/fanout routing and candidate failure handling as the immediate blocker. It does not isolate whether floorplanning, pin assignment, global routing, or junction construction is the primary code-level cause; source-level diagnosis remains required.

## Required follow-up and acceptance

1. Preserve the same `vmac8-v1` IR and produce a layout using automated placement/routing, without per-sample coordinates.
2. The resulting layout must pass existing Hard Gate, with all 8 feedback paths returning to their own accumulators and all 8 lanes reaching the correct unique reduction-tree leaf. No dropped/duplicated/shorted endpoint.
3. Emit SVG/PNG, layout, manifest, metrics, and validation even when no candidate is feasible; summarize the limiting nets and candidate reasons instead of returning only a large opaque error.
4. Independently inspect the image for lane identity, shared-vs-replicated resources, branch structure, density, crossings, bends, and label attribution. Trace one lane from SRAMs through the accumulator feedback and its reduction branch without relying on color.
5. Compare against a second non-hardcoded placement strategy only after feasibility is achieved; retain the exact same IR and command conditions.

## Status

Fixture topology exists and its local structural checker passes. Automated drawing is BLOCKED by `7db6dc7` candidate placement/routing; no visual review can be claimed. This is useful P0 evidence but does not complete P0 Vector MAC evaluation. No harness implementation was changed.
