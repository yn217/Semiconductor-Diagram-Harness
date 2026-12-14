# HBM4PC controller harness evaluation — v2

## Status

**BLOCKED at diagram generation.** This is a synthetic evaluation fixture. No image was emitted, so visual review and Operation Overlay validation remain blocked. Circuit-structure checks and the reference model do not constitute RTL, JEDEC, or vendor-controller verification.

## Fixture and provenance

- Fixture revision: `hbm4pc-eval-v2`
- Evaluation harness/main commit: `8a59010b66d24c9a681e4c7a4c39b48729492add`
- PR #15 comparison commit: `35fe12291ab57bba494873472176be7a678ddc8e`
- Evaluation branch HEAD when recorded: `84620e18fab7795d9e34ca641f235474d6947ccf`
- Circuit IR SHA-256: `8A2BB82DF6A7115B67A8FFE0E342CD5A1B86DB8DF9ACF27FB1FC2671F79076EB`
- Scale: 113 elaborated leaf resources, 3 module definitions, 4 hierarchy levels; four independent 64-bit DQ interfaces and two shared-CAC controller pairs.
- Added explicit `{client,tag}` uniqueness table, request acceptance pulse and response-handshake retirement path. Responses are tagged and may return out of acceptance order; the fixture does not require an in-order reorder buffer.

## Reproduction

```powershell
node samples/astra/hbm4pc-controller/build.mjs
node samples/astra/hbm4pc-controller/check.mjs
node samples/astra/hbm4pc-controller/reference-model.mjs
node harness/cli.js generate samples/astra/hbm4pc-controller samples/astra/hbm4pc-controller/artifacts/current-main-8a59010-v2-r3 --auto
```

For the PR candidate, run from the evaluation checkout:

```powershell
node C:\Users\yuuna\.codex\worktrees\astra-candidate\Semiconductor-Diagram-Harness\harness\cli.js generate C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\hbm4pc-controller C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\hbm4pc-controller\artifacts\pr15-35fe122-v2 --auto
```

The fixture build/check/reference commands pass: 113 leaves, two shared-CAC pairs, independent DQ interfaces, BL4 line shape, and 13 synthetic contract vectors. Reference-model timing is symbolic only.

## Generation results

| Harness | Result | Preserved diagnostics |
|---|---|---|
| main `8a59010` | FAIL: no feasible placement | Common layouts could not route `response_from_pc2` (center/right/columns), `response_from_pc1` (fold), or `response_from_pc3` (grid). Structured variants encountered `group overlap tagLifecycle master_rr`; one spread variant had `node overlap write_client_select pc_address_router`. See [`current-main-8a59010-v2-r3`](artifacts/current-main-8a59010-v2-r3/validation.json). |
| PR #15 `35fe122` | FAIL: no feasible placement | Common layouts could not route `client0_response_route`; structured variants could not route `request_to_pc3`. See [`pr15-35fe122-v2`](artifacts/pr15-35fe122-v2/validation.json). |

Both runs emitted only `validation.json`; neither emitted an accepted layout, SVG, or PNG. Thus no visual comparison is possible. Main and candidate failures differ, but neither demonstrates an improvement. The main structured-layout group overlap is a harness finding exposed by this fixture; whether it is caused by new group definitions, group-boundary geometry, or another interaction needs source-level reproduction in a focused follow-up.

An initial invocation used a file path where the CLI expects a fixture directory and is retained separately at `current-main-8a59010-v2-r2`; it is an invalid-input invocation, not a layout result, and is excluded from the table above.

## Interpretation and next acceptance conditions

1. The fixture now represents the tagged request/response lifecycle it claims to evaluate, but generation remains blocked before rendering.
2. Keep the full four-PC/two-pair topology and tag lifecycle; do not reduce resources or remove response paths to make routing pass.
3. Investigate main's shared-group overlap and high-fan-in/fan-out response routing as separate failures. Preserve exact failure artifacts and add a narrow regression case before modifying the engine.
4. Acceptance requires generated SVG and PNG from this unchanged CIR; exact endpoint/width and tag-allocation/retirement connection checks; independent review of shared-CAC versus independent-DQ relationships; and stable IDs suitable for multiple operation overlays.
5. Until then, Operation IR/overlay work is blocked for this fixture. Do not call the structural or reference-vector PASS a diagram-quality PASS.
