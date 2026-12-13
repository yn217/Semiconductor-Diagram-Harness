# Current-main Softmax 4-lane generation recheck

Date: 2026-12-14
Harness baseline: `8a59010b66d24c9a681e4c7a4c39b48729492add`
Fixture revision: `smx4x64-v1` (synthetic architectural proposal; not RTL-verified)

## Reproduction

```powershell
node samples/astra/softmax-4lane/check.mjs
node harness/cli.js generate samples/astra/softmax-4lane samples/astra/softmax-4lane/artifacts/current-main-8a59010 --auto
```

Input SHA-256: Circuit IR `c2487d834fd61c685dfb4882ae11ae288534ea9a2ec0e9bc00a2bdf7c2626d74`; Operations `587cfe6ff1ce2e79e098dee00b455b6b3e9cc040fa50af1ab2f48fa5842426de`.

The independent fixture checker returns `PASS_TOPOLOGY_ONLY`: 65 instances, 102 Nets, 300 endpoint declarations, 4 groups and 4 operations. It explicitly does not prove approximation accuracy, cycle-level bank ownership/ready-valid, physical design or RTL equivalence. The CLI exits 1; only `validation.json` is emitted. No layout/SVG/PNG exists, so visual review is not possible and no image-quality verdict is claimed.

## Placement outcome

All 21 automatic candidates fail. Five base variants fail paths including `sum_total_b_q`, `rowmax_b_q`, `sum_total_a_q`, `score_in1`, and `rowmax_a_q`. Structured attempts repeatedly fail with `no junction for rowmax_next` (12 attempts by inspection of the diagnostics), with additional failures for `score_in3` and overlap `score_a1 score_a0`.

Circuit IR inspection confirms these are intentionally multi-sink data Nets: `rowmax_next` drives `rowmax_a.d` and `rowmax_b.d` (each bank has separate enable control); `score_in3` fans to `score_a3.d`, `score_b3.d`, and `max_cmp1.b`. These declarations pass endpoint/direction/width checks; their presence is not an omitted or unresolved wire. Current `harness/router.js::branchRoute` attempts a branch from an existing same-Net segment and tests a bounded list of projected/fixed offsets; when none routes it reports only `no junction for <Net>`, without identifying the blocking object or conflict geometry. The exact obstructing object for this failed run is therefore **unconfirmed**.

## Candidate comparison

The older candidate run `245352ee2d22ec7e49dfdb8d91809942fcfbdb34` on the same input hashes also emits no image, but reports different failures (`selected_score*`, `exp_value*`, `sum_pair_1`, `rowmax_previous`, and repeated `exp_read_a1`). The changed failure signatures in current main are not proof of a visual or feasibility improvement because neither run produces a drawing. The candidate's prior independent report and raw validation are archived alongside this current-main result.

## Separate judgments and next acceptance

- Circuit topology: **PASS only for authored structural consistency**; behavior and numerical correctness remain unproved.
- Automatic placement/routing: **FAIL** on the unchanged 65-instance IR.
- Visual quality/readback: **NOT REVIEWABLE**; there is no image.
- Operation coverage: **not emitted by this run**; 4 scenarios exist in input but no overlays are generated.

Requested harness follow-up: for the existing multi-sink Nets, report each candidate parent segment, tested junction coordinate, blocked segment/object and rejection reason; then produce at least one automatically routed image from this exact unchanged IR, preserving both bank enables, max feedback, balanced reduction, four lanes, and all 102 Nets. Emit all four operation views over the same accepted geometry. A repeatable route-only metric or topology PASS is insufficient; review PNG readback and reconcile endpoints/widths after rendering. Do not hardcode fixture coordinates or simplify the graph to force a pass.
