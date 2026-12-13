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

## Follow-up: replicated-slice scale diagnostic

To separate a single-cell problem from route congestion that appears when slices are replicated, `samples/astra/gate-simd8/probe-pruned-slices.mjs` generated 1-, 2-, 4-, and 8-slice projections from the same original IR and ran the automatic CLI with engine `7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8`.

| Slices | Instances | Nets | Image | Result |
|---:|---:|---:|---|---|
| 1 | 16 | 18 | Generated | CLI status FAIL with 102 unresolved quality/spec rules; geometry and PNG exist, but this is only a diagnostic. The image title still says “8-bit” despite containing one slice. |
| 2 | 30 | 34 | None | All 21 automatic candidates fail. First failures include `a_q0`, `b_in0`, `b_in1` routing and `b_q0` label space. |
| 4 | 58 | 66 | None | All 21 automatic candidates fail, primarily `a_q0`/`b_in0`/`b_in3` routing or `b_q0` label space. |
| 8 | 114 | 130 | None | All 21 automatic candidates fail, primarily `a_q0`/`b_in0`/`b_in1` routing or `b_q0` label space. |

The generated 1-slice diagnostic is [`slice-scale-probe-v3/1-slice/run/preview.png`](../slice-scale-probe-v3/1-slice/run/preview.png). Reproduction summary and exact projected-input hashes are in [`slice-scale-probe-v3/summary.json`](../slice-scale-probe-v3/summary.json). This establishes a failure threshold between the one-slice projection and two-or-more-slice projections for this topology and engine candidate; it does not prove a general size limit.

### Code-level interpretation

- `harness/layout.js` routes visible nets sequentially and adds each accepted route to the obstacle set before routing the next net. There is no rip-up/reroute stage after a later net fails.
- `harness/router.js` enumerates direct/elbow routes, midpoint/obstacle-edge tracks, and a bounded nearby-track fallback. Multi-sink branches use existing segments from the same net. The route failure does not report which obstacle or candidate constraint eliminated every path.
- The evidence therefore supports an interaction between replicated slices, earlier committed routes, and bounded route search as the immediate failure class. The exact conflicting obstacle/net ordering is unconfirmed; this report does not attribute the failure solely to instance count, routing density, or symbol size.

### Visual reading of the one-slice projection

### Recheck against main-derived evaluator (commit `5de4350a61f08fe5665dcd3913f64f09589a0807`)

The earlier v3 probe summary was not a clean rerun: the probe script targeted an already populated output directory and the CLI refused to overwrite it. To avoid using that stale summary as current-engine evidence, the saved projected inputs were rerun into fresh `slice-scale-probe-v4` output folders with the CLI from the main-derived evaluation branch (`harness` version `0.10.0`, Node `v24.18.0`). No harness source files were changed by this task.

| Slices | Input SHA-256 | Fresh CLI result | Image |
|---:|---|---|---|
| 1 | `296d5bda6c8d707fa83a59cd78fdbf74acdba2706fa372b0a2de2da684731ce9` | `FAIL`; one MUST RT-006, 102 unresolved rules | Yes |
| 2 | `9f87cb8d7d47c1268a166bf26880b1124638b40972a82724fb14ab66dd4ca3ab` | `FAIL`; no feasible placement, routes `a_q0` / `b_in0` / `b_in1` and label space `b_q0` among failures | No |
| 4 | `06914c6601bde254db37a2ec20a30953cea8a24762b8149e7f6e5a53bc3f4c0c` | `FAIL`; no feasible placement, routes `a_q0` / `b_in0` / `b_in3` and label space `b_q0` among failures | No |
| 8 | `01631f335b794fd44e3b3f757b8c5f8225af7ca9bbc56d47f624719cc949d79c` | `FAIL`; no feasible placement, routes `a_q0` / `b_in0` / `b_in1` and label space `b_q0` among failures | No |

Fresh artifacts are in [`slice-scale-probe-v4/`](../slice-scale-probe-v4/). Reproduce each projection with:

```sh
node harness/cli.js generate samples/astra/gate-simd8/artifacts/slice-scale-probe-v3/1-slice/input samples/astra/gate-simd8/artifacts/slice-scale-probe-v4/1-slice/run --auto
node harness/cli.js generate samples/astra/gate-simd8/artifacts/slice-scale-probe-v3/2-slice/input samples/astra/gate-simd8/artifacts/slice-scale-probe-v4/2-slice/run --auto
node harness/cli.js generate samples/astra/gate-simd8/artifacts/slice-scale-probe-v3/4-slice/input samples/astra/gate-simd8/artifacts/slice-scale-probe-v4/4-slice/run --auto
node harness/cli.js generate samples/astra/gate-simd8/artifacts/slice-scale-probe-v3/8-slice/input samples/astra/gate-simd8/artifacts/slice-scale-probe-v4/8-slice/run --auto
```

The full fixture's structural checker still passes (114 instances, 130 Nets, 8 isolated slices, selector truth table, and three DFF boundaries). The one-slice PNG is a topology/layout diagnostic only and is visually rejected: its title still claims “8-bit” although only bit 0 is present; the operation-select controls are omitted from the visible connections, so the complete selection function cannot be recovered from the image. No image exists for two or more slices, so there is no visual quality pass for the requested full fixture. This fresh rerun supports that the placement/routing failure persists on current main-derived code; it does not identify the specific internal route conflict or prove a general slice-count threshold.

The PNG clearly shows the Boolean gate symbols, candidate DFFs, two MUX levels, and output DFF. It is not acceptable as the target design because it depicts only bit 0 while its title claims an 8-bit datapath, and its hard review still fails. No visual-quality judgment is made for 2/4/8 slices because no image was generated.
