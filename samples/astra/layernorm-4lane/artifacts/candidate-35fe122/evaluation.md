# LayerNorm 4-lane recheck on harness-v0.12-view

Date: 2026-12-14  
Engine commit: `35fe12291ab57bba494873472176be7a678ddc8e` (PR #15 candidate).  
Circuit: `ln4x128-v1`, SHA-256 `9f2815a8ab95f6774a29d6b3e3db23156d51480c26546ba65190562bab713dca`.  
Operations SHA-256: `0bd8c35b12ce4b2e1bede60bcf75466a0c7b3df925a74fb1b4574e0f6fd15aab`.

The fixture is a synthetic 4-lane, 128-value LayerNorm proposal: 59 resources, 99 Nets, 274 ports, five functional groups, and four operation definitions. It is not RTL-verified or a golden reference.

## Reproduction

From the PR candidate worktree, using the unchanged fixture in the evaluation worktree:

```powershell
node harness/cli.js generate `
  'C:\path\to\astra-eval\Semiconductor-Diagram-Harness\samples\astra\layernorm-4lane' `
  'C:\path\to\astra-eval\Semiconductor-Diagram-Harness\samples\astra\layernorm-4lane\artifacts\candidate-35fe122' `
  --auto
```

The run exited 1 with `FAIL: no feasible placement`. The only emitted artifact is [`validation.json`](validation.json); no SVG, PNG, Layout, or operation view exists. The independent fixture checker was rerun on the same input and reports `PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY`; that check covers endpoint/width mapping, lane structure, shared inverse-square-root references, operation identifiers, and four mathematical vectors, not rendering, RTL, or cycle timing.

## Same-IR comparison to current main

| Engine | Automatic candidates | First/recurring failures | Image |
|---|---:|---|---|
| Main `8a59010` | 21 | Basic: `xbuf1_read`, `var_pair1_q`, `mean_q` route failures; structured: `normalize_affine` / `xbuf0` group overlap; spread: `xbuf1` / `xbuf0` overlap | None |
| PR #15 `35fe122` | 13 | Basic: `beta0_in`, `beta2_in`, `beta1_in`, `xbuf3_read` route failures; lanegrid: `boundary_gamma0` / `boundary_x0` overlap; structured: `no junction for x3_fanout` | None |

The exact circuit and operation hashes match the main recheck report at [`current-main-8a59010b-recheck-20261214`](../current-main-8a59010b-recheck-20261214/evaluation.md). Candidate search reports a different set of failing constraints and adds lanegrid attempts, but both revisions fail before rendering. This is a changed failure signature, not a demonstrated placement, correctness, or visual improvement. No image quality verdict is possible.

## Classification and acceptance

- Circuit topology/reference-vector check: **PASS within its stated synthetic scope**.
- Candidate automatic generation: **FAIL / no feasible placement**.
- Visual quality and Operation Overlay behavior: **NOT REVIEWED**; no base image was produced.
- LayerNorm design validity: **UNVERIFIED**; inverse-square-root implementation/accuracy, precise FSM timing, and RTL semantics remain assumptions.

Required follow-up is to render this exact IR on the candidate, preserve four independent lanes, three-pass activation SRAM reuse, shared centered-variance/inverse-square-root dependencies, and stallable outputs, then independently review the PNG and fixed-geometry operation views. Do not infer a visual result from topology PASS or from changed failure IDs.
