# H1 L2 hierarchy expansion review on latest main

Date: 2026-12-15  
Source baseline: `bc7a0df27989780fc5cdf819390259f1b1c584b4`  
Evaluation checkout: Astra branch `7f21ae1`; `git diff origin/main HEAD -- harness examples/h1` is empty.  
Source: [`examples/h1`](../../examples/h1), revision `h1-v1`; Circuit IR SHA-256 `d167b8447dd61e52d919703a317a1c21f2594ed035c2791377691b7b51b723e4`.

## Reproduction and result

Command:

```powershell
node harness/cli.js generate examples/h1 samples/astra/h1-latest-main-review --auto
```

The command exited `1` with `BLOCKED: candidate ... see validation.json for outstanding checks`. This is an automatic CLI run, not a hand-placed figure. The generated output is preserved in [`samples/astra/h1-latest-main-review`](../../samples/astra/h1-latest-main-review).

The input specifies four `bank` occurrences with `BANK_ID` 0–3. Recursive expansion confirms 106 leaf resources and maximum leaf depth 5 (root edge depth), matching the H1 size/depth targets. `expansion.json` reports:

| View | Visible leaves | Hidden leaves | Visible nets | SVG dimensions |
|---|---:|---:|---:|---:|
| Full | 106 | 0 | 316 | 1132 × 2934 |
| Partial (bank0, bank1 expanded) | 54 | 52 | 186 | 1132 × 2296 |

All four ticket/address pipeline comparisons report `MATCH` at three FF stages. This confirms only the declared path/stage checks; it does not prove the whole L2 behavior or physical implementation.

CLI validation remains **BLOCKED**: 194 criteria, 41 PASS, 30 MANUAL, 88 UNIMPLEMENTED, 21 INPUT_MISSING, 13 NOT_APPLICABLE, one PARTIAL, zero validator errors. A zero MUST-failure count is not acceptance while required criteria remain unimplemented or lack inputs.

## Visual review

The review PNGs are rasterizations of the generated SVGs at 1200 px width, made with the repository's `@resvg/resvg-js` dependency. They are review aids; the SVGs remain the primary artifacts.

| Artifact | Dimensions / SHA-256 |
|---|---|
| Top-level `diagram.svg` | viewBox `-23.5 -69 380.5 1442`; `ba94dfaa2246b3c12564f2ef5ff4520c7068085db09fb5bc8828a737896aff4c` |
| Top-level CLI `preview.png` | 175802 bytes; `c8196893f39ff9de2cf4ecaf5284af059d06d3376655f0432a48ce91ea6bedbf` |
| Full expansion SVG | `26d84328016aa718da1ee424f2e6ab9e09110a74b4cd04fdb9d4f9a431408f69` |
| [Full expansion review PNG](../../samples/astra/h1-latest-main-review/modules/full-review.png) | 1200 px wide; `b45f2fefec1e63bca87a42d5dad464b479d42b6590396faf8b791d2e7dcdd1d2` |
| Partial expansion SVG | `a38804cb8d42f5ce37708e2c2064172993cae7af2a128579ca8857874ecaa3c9` |
| [Partial expansion review PNG](../../samples/astra/h1-latest-main-review/modules/partial-review.png) | 1200 px wide; `05f25bbea4f1c1024efe05219ea79b8c8fbbccdba461b42767a0b1005b0ec514` |

### Observations

- The full and partial expansions preserve the repeated bank hierarchy, identify the 26-leaf Bank instances, and show Tag/Data, Miss/MSHR, Refill, Writeback, Ticket, and Address resource paths. Bank 0 and Bank 1 expand symmetrically; the folded Bank 2/3 boxes retain individually named parent-facing interfaces.
- In the two expanded views, horizontal data paths, widths, and register stages are legible at the 1200 px review width. I saw no obvious overlap or crossing ambiguity in these rasterized views. This was a source-aware review by the generating agent, not a blind independent review; it is not final visual approval.
- The root `diagram.svg` is a narrow, 380.5 × 1442 top-level view. It shows only Issue, Bank 0–3, and Arbiter; because collapsed Bank boxes stretch across rows of their many ports, they appear as tall empty columns. Readers need to find the separate hierarchy/expansion view to understand the resources. Treat this root-only image as an index/overview, not the complete L2 design view.
- Full expansion is 1132 × 2934 and contains four repeated banks. Its tall scrolling format is acceptable for zoomable detail, but it is not a compact one-screen overview. The partial expansion (54 leaves visible) is the stronger review view for combining internal detail with shared Issue/Arbiter context.
- The line-per-path presentation is appropriate to this synthetic H1 fixture’s explicitly enumerated independent channel paths; it should not be generalized into a claim that every L2 architecture is a set of independent pipelines. The fixture explicitly excludes coherence, SRAM writes, control FSM, and arbitration behavior beyond its stated endpoints.

## Disposition and next acceptance evidence

**Structural expansion: PASS for this fixture.** The recorded leaf/depth counts, selected partial expansion, full expansion, and four timing comparisons match the declared expectations.

**Harness and visual acceptance: BLOCKED / NOT APPROVED.** CLI validation has 109 unimplemented or input-missing criteria; the blind readback gate remains unfulfilled; the root-only figure is not an adequate detailed L2 schematic; and this review was not independent of generation.

Before approving H1, require:

1. A separate reviewer to identify Tag/Data, MSHR, Refill, Writeback, all four bank indices, and the shared Issue/Arbiter from the generated images without using this report.
2. Explicit navigation/links between the top overview, partial expansion, full expansion, and per-module pages so readers do not mistake the sparse root view for the complete circuit.
3. Completion of the applicable MUST checks or a rule-by-rule documented applicability decision; the current `BLOCKED` result must remain visible.
4. A subsequent same-IR regeneration after the generic renderer/view changes, then image and coverage comparison. Do not tune only this L2 placement.

This is a synthetic architectural fixture, not a production L2 implementation or RTL simulation. No RTL correspondence is claimed.
