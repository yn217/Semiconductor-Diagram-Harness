# P0 Hard Gate negative replay on latest main

Date: 2026-12-15  
Latest main evaluated: `bc7a0df27989780fc5cdf819390259f1b1c584b4`  
Evaluation checkout: `0caa88281e28545fe3af497b57bbe689dac5f0d2` (the `harness`, `scripts`, and `examples` trees are identical to latest main; `git diff --stat origin/main HEAD -- harness scripts examples` was empty).  
Runtime: Node `v24.18.0`; CLI placement mode: `--auto`; generated candidate version: `0.10.0`.

## Result

Three previously identified semantic/rendering defects were replayed against newly generated CLI outputs. The normal candidates and one geometry-corrupted control were also checked. Hard Gate results are separate from the overall CLI validation status: all three generated candidates returned `BLOCKED` because required quality rules remain `NOT_CHECKED`; their geometry and rendered-artifact Hard Gate was nevertheless `LEGAL`.

| Candidate / mutation | Hard Gate | Meaning |
|---|---|---|
| Vector MAC baseline | LEGAL | Expected positive control |
| `net-sum` set to `opacity="0"` | **LEGAL** | Entire active connection can be hidden without a finding |
| `net-sum` translated by 24 px | ILLEGAL (`HG-007` ×2) | Rendered path and arrow mismatch are detected |
| Gate baseline | LEGAL | Expected positive control |
| All `0`/`1` labels inside `node-choose` inverted | **LEGAL** | Selection truth-table/display mismatch is not detected |
| L2 H1 baseline | LEGAL | Expected positive control |
| `bank0_outrefill` label changed from 576 to 512 | **LEGAL** | Incorrect displayed width is not detected |

The replay script records each layout and SVG SHA-256 and the exact CLI invocation in [`observed.json`](../../samples/astra/p0-current-main/run/negative/observed.json). The three fresh CLI outputs and their manifests are preserved in [`run/`](../../samples/astra/p0-current-main/run/); the negative SVG/PNG fixtures are under `run/negative/`. These are newly generated at the current engine version, not just the earlier `66970c4` screenshots. The expected mutation must be present; otherwise the script stops with `review fixture drift`.

## What this establishes

- `HG-007` detects geometry changes to the SVG route, but it does not establish that a route is visibly rendered: opacity zero preserved the SVG geometry and passed.
- The Hard Gate checks spatial drawing consistency, not the semantics of labels. It accepted the inverted SEL values and the wrong bus-width text.
- These are three independently reproducible validator coverage gaps. This replay does not implement the fixes and does not establish full harness completion.
- The hard-gate pass is not an overall acceptance. The `validate` command returned `BLOCKED` for all three generated runs due to remaining unchecked MUST rules.

## Reproduction

From the repository root, the preserved fresh run can be replayed directly:

```powershell
node samples/astra/replay-p0-current.mjs samples/astra/p0-current-main/run
```

To regenerate the base outputs, choose a new output root and run `node harness/cli.js generate examples/<detail|gates|h1> <new-root>/<id> --auto` for each fixture, then invoke the replay script with `<new-root>`.

The targeted replay does not run the full test suite. A non-zero result for a mutation means the existing Hard Gate rejected it. In this replay, only the deliberate geometry shift was rejected; the three semantic/render-visibility negatives remained `LEGAL`.

## Follow-up to Claude

1. Make the SVG visibility check account for inherited `opacity`, `display`, and clipping, or report the drawing unverifiable when rendered visibility cannot be established. Keep the valid dimming used by operation overlays.
2. Compare displayed SEL input values against the declared `select.zero` / `select.one` ports and recorded truth meaning. Preserve legitimate per-instance polarity differences.
3. Compare visible bus-width labels with the associated Circuit IR port/net width and direction. Do not require labels where the View policy intentionally suppresses repeated widths.
4. Add positive and negative fixtures to the standard validator path, then re-run these exact negatives after the implementation change.

These are implementation requests, not changes made by this evaluation branch. Until addressed and replayed successfully, the three cases remain FAIL for validator coverage.
