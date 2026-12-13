# AXI4 4×4 evaluation on harness-v0.12-view candidate (2026-12-14)

## Provenance and input identity

- Candidate: open PR #15 head `35fe12291ab57bba494873472176be7a678ddc8e`; base main `8a59010b66d24c9a681e4c7a4c39b48729492add`.
- Exact copied Circuit IR SHA-256: `741661ACFE086BA0DEE9CB371B4D15A3AC982AD9FAD655CF471CA310C95EAD3D` (78 resources, 181 Nets, 40 top-level payload ports, 9 groups).
- Exact operations SHA-256: `B95BAFE236D628F6E4E2771B03CBAC0172CADDE8A3AF6C2D5B1941FC2097E38C`.
- Fixture is the synthetic AXI proposal documented in `samples/astra/axi4-crossbar-4x4/spec.md`, not RTL verified or a golden.

## Commands

Run in a clean candidate checkout after `npm ci`. Copy `circuit.json`, `operations.json`, `spec.md`, `check.mjs`, `reference.mjs`, and `golden-vectors.json` from the Astra evaluation branch's AXI fixture into `samples/astra/axi4-crossbar-4x4/` first.

```powershell
node samples/astra/axi4-crossbar-4x4/check.mjs
node harness/cli.js generate samples/astra/axi4-crossbar-4x4 samples/astra/axi4-crossbar-4x4/artifacts/eval-pr15-35fe122 --auto
node harness/cli.js analyze samples/astra/axi4-crossbar-4x4 samples/astra/axi4-crossbar-4x4/artifacts/analyze-pr15-35fe122
```

The topology/reference-model checker passes only its stated synthetic checks (four operations, address/ID mapping, AW-ordered W association); no RTL, AXI assertion, exact ready/valid cycle, or timing proof is made.

## Results

- **Auto placement:** FAIL, no feasible placement and no SVG/PNG. The candidate fails with repeated W-channel route failures (`m0_w_to_s2`, `m0_w_to_s3`, `m1_w_to_s3`, etc.). The main 8a59010 validation on the exact same circuit hash also failed pre-render, with W routes plus one decoder overlap in a spread candidate. The candidate report contains route failures and no reported overlap in its candidate list; however, because neither produced an image, this does not establish a quality improvement or a passing design.
- **Wiring analysis CLI:** completed successfully, emitted 181 individual wire units as 181 interface units and **0 indexed interface candidates**, despite the five explicit 4×4 AW/AR/W/B/R matrices represented by the direct architecture view. It did detect the repeated manager/target resources. The report explains its current candidate rule: nets are grouped only between the same exact two instances; boundary ports remain separate. This means the new analysis tool does not infer crossbar matrix interface families from this complex input.
- `analysis.md` and `analysis.json` preserve the analyzer result; `validation.json` is the exact candidate generation output. None is a visual review because the engine did not emit an image.

## Current-main CLI availability recheck (2026-12-14)

After fetching `origin/main` at `8a59010b66d24c9a681e4c7a4c39b48729492add`, attempted the same AXI analyzer command against the unchanged fixture:

```powershell
node harness/cli.js analyze samples/astra/axi4-crossbar-4x4 samples/astra/axi4-crossbar-4x4/artifacts/analyze-current-main-8a59010-r1
```

Current main exits with usage error; its CLI exposes `generate`, `validate`, `overlay`, `check-layout`, and `registry`, but not `analyze`. The 0-indexed-bundle result above is therefore evidence for PR #15 candidate `35fe122` only and must not be attributed to current main. The production generator still fails pre-render on the unchanged 4×4 fixture, so no image or interface-bundle visual review can be produced from current main.

## Interpretation

This same-IR candidate run is a bounded post-change evaluation of PR #15, not a main result. It confirms a remaining placement failure for 4×4 W routing and a gap between repeated-resource detection and many-to-many interface detection. The 2D bundle contract request is tracked in [Issue #46](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/46). Acceptance still requires an unchanged IR to render its base and operation views, preserve exact Net/member mapping, and pass independent image readback; the direct Plan overview is a separate architecture-view experiment.
