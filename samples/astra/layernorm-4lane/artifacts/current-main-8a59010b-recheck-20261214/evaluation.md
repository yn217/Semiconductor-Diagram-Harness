# LayerNorm 4-lane current-main recheck (2026-12-14)

## Provenance

- Evaluated engine: main `8a59010b66d24c9a681e4c7a4c39b48729492add` (verified from fetched `origin/main`).
- Circuit SHA-256: `9F2815A8AB95F6774A29D6B3E3DB23156D51480C26546BA65190562BAB713DCA`.
- Operation SHA-256: `0BD8C35B12CE4B2E1BEDE60BCF75466A0C7B3DF925A74FB1B4574E0F6FD15AAB`.
- This is an assumed synthetic LayerNorm proposal, not RTL/source verified and not a golden reference.

## Reproduction

```powershell
node samples/astra/layernorm-4lane/check.mjs
node harness/cli.js generate samples/astra/layernorm-4lane samples/astra/layernorm-4lane/artifacts/current-main-8a59010b-recheck-20261214 --auto
```

Topology/reference-model check: `PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY` (59 instances, 99 Nets, 274 ports, 5 groups, 4 operation definitions, 4 mathematical reference vectors). This check does not validate RTL, cycle timing, approximation error or rendering.

Automatic layout: **FAIL, no feasible placement**. Center/right/fold/grid/columns candidates fail routing `xbuf1_read`, `var_pair1_q` or `mean_q`; structured candidates collide at `normalize_affine`/`xbuf0`, while spread mode overlaps `xbuf1`/`xbuf0`. The exact latest validation is [`validation.json`](validation.json). No SVG or PNG was emitted, so visual quality is **NOT REVIEWED**, not a visual fail or pass.

## Interpretation and follow-up

This recheck uses the same exact IR hashes as the pre-existing evaluation and reproduces the same root symptom against fetched main. It corroborates the shared-reduction-to-parallel-lane placement gap tracked in [Issue #30](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/30); it does not independently prove that issue's proposed root cause. Keep the 4-lane LayerNorm at 59 meaningful resources; do not simplify it to get a render. Acceptance requires this unchanged IR to render a base plus its four operations, no unintended overlaps, exact shared-resource/lane connectivity, and independent image readback. Until a rendered image exists, no aesthetic judgment is possible.
