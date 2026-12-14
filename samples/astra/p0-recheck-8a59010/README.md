# P0 semantic-fault recheck on current main

- Evaluated engine commit: `8a59010` (`origin/main` at recheck).
- Evaluator branch HEAD at run: `11cc4d6`.
- Runtime: Node `v24.18.0`, Arial, automatic placement (`--auto`).
- Circuit inputs: unchanged P0 fixtures `examples/detail`, `examples/gates`, `examples/h1`.
- Scope: regenerate three positive drawings, then rerun the existing SVG mutation fixtures through `scripts/hardgate-check.js`. This is targeted regression evaluation, not a full suite.
- Reproduce from repository root:

```powershell
node harness/cli.js generate examples/detail runs/p0-recheck/detail --auto
node harness/cli.js generate examples/gates runs/p0-recheck/gates --auto
node harness/cli.js generate examples/h1 runs/p0-recheck/h1 --auto
node samples/astra/replay-p0.mjs runs/p0-recheck runs/p0-recheck-negative
```

## Result

All three generated diagrams return `BLOCKED` (exit 2) because the validator leaves MUST rules unchecked. Their Hard Gate positive checks are LEGAL. The targeted replay confirms three semantic defects still pass the drawing checker, while a geometry mismatch is rejected:

| Fixture | Mutation | Hard Gate result | Expected |
|---|---|---|---|
| Vector MAC `detail` | Set `net-sum` group opacity to zero, hiding the connection | **LEGAL** | Reject invisible/fully clipped required connection or report uncheckable |
| Gate `gates` | Invert displayed 0/1 values on `node-choose` | **LEGAL** | Reject or semantically validate select-value-to-input mapping |
| L2 `h1` | Change only `bank0_outrefill` displayed width from 576 to 512 | **LEGAL** | Reject label mismatch against its endpoint/net width contract |
| Vector MAC `detail` | Shift `net-sum` by 24 px without changing layout | **ILLEGAL**, HG-007 ×2 | Reject geometry/endpoint mismatch |

The three visible diagrams are present in `detail/preview.png`, `gates/preview.png`, and `h1/preview.png`; the mutated PNG/SVG evidence is in `negative/`. `negative/observed.json` records command arguments, exit codes, and SHA-256 hashes. Per-run layout, SVG, manifest and validation results are retained alongside each preview.

The validator summarizes `BLOCKED` coverage for every positive generation: detail 186 checks (42 pass, 78 unimplemented, 30 manual, 21 input missing, 5 partial); gates (46 pass, 78 unimplemented, 30 manual, 21 input missing, 1 partial); H1 (41 pass, 80 unimplemented, 30 manual, 21 input missing, 1 partial). There were no MUST failures, but these results are not a visual or semantic pass.

## Independent visual notes

- Vector MAC conveys four parallel multiply-accumulate lanes and a two-stage reduction, but occupies a very wide canvas. The coefficient trunk is long, and the basic image alone does not make the coefficient's intended lane fanout immediately clear.
- Gate diagram's 32-bit lanes and three FF stages are legible and aligned. Repeated width labels add clutter; a semantically inverted SEL image looks geometrically valid, illustrating why image structure checks cannot establish logic meaning.
- H1's 4-bank, deep-hierarchy figure is tall. Width labels are essential to compare bank interfaces, but the checker accepts a deliberately wrong single endpoint label.

## Required repair / acceptance

1. **SVG visibility (A01, critical):** evaluate computed ancestor opacity, `display`, clip/mask, and effective viewport for every required net segment. Invisible required connectivity must be FAIL or explicit NOT_CHECKED. Preserve dimmed operation overlays when the base net remains visible. Positive detail drawing stays accepted; the `hidden` negative must no longer return LEGAL.
2. **Semantic display mapping (A03, critical):** validate displayed SEL truth values against signal identity, pin side, and declared selection semantics; validate width text against each connected endpoint/net contract. The `select` and `width` negative fixtures must fail with IDs and expected/observed values. A generic SVG text/shape checker is insufficient.
3. Keep geometry negative behavior: `shift` must continue to fail HG-007; do not weaken hard-gate thresholds to pass the semantic negatives.
4. Each repair must run these same inputs and negative mutations, preserve hashes for unmodified fixtures, and separately report circuit semantics, geometry, hard gate, rule coverage, and visual review.

**Current disposition:** P0 recheck reproduces the 3 semantic false passes from the earlier review on the `8a59010` engine. Vector MAC/Gate/H1 visuals remain independent review items; none is approved as Golden. No RTL equivalence or silicon physical sign-off is claimed.
