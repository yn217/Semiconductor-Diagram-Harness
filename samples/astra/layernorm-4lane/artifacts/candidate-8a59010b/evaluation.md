# LayerNorm 4-lane evaluation

Status: **BLOCKED at placement; no SVG/PNG emitted, so no visual-quality score.** The fixture is synthetic and not a golden RTL design.

## Reproduction and provenance

- Baseline engine/main commit: `8a59010b66d24c9a681e4c7a4c39b48729492add`.
- Evaluation branch before this fixture: `5d4160beddfad42768815c6e929d73b7acef6a7c` (`astra/complex-evaluation`).
- Command: `node harness/cli.js generate samples/astra/layernorm-4lane runs/astra-layernorm4-8a59010b --auto`.
- Result: exit 1, `no feasible placement` across all 21 generated candidates. Representative failures: no automatic route for `xbuf1_read`, `var_pair1_q`, `mean_q`; structured candidate group overlap `normalize_affine xbuf0`; spread candidate node overlap `xbuf1 xbuf0`.
- Exact harness output: `validation.json` beside this report.
- Circuit SHA-256: `9F2815A8AB95F6774A29D6B3E3DB23156D51480C26546BA65190562BAB713DCA`.
- Operations SHA-256: `0BD8C35B12CE4B2E1BEDE60BCF75466A0C7B3DF925A74FB1B4574E0F6FD15AAB`.

## Fixture and checks

Circuit IR contains 59 resources, 99 independent Nets, 25 top-level ports, five functional groups, and four operation overlays. It models a four-lane 128-element LayerNorm accelerator with four 32×16 activation SRAMs reused across three sequential passes, centered variance, one shared inverse-square-root resource, and four affine output lanes.

- `node samples/astra/layernorm-4lane/build.mjs` — PASS, emits Circuit IR, operations, inventory.
- `node samples/astra/layernorm-4lane/check.mjs` — `PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY`; verifies endpoint uniqueness, directions, widths, lane mapping, shared inverse-sqrt fanout, operations, and reference-vector regeneration.
- `node samples/astra/layernorm-4lane/reference.mjs` — creates four deterministic reference cases: zero, constant offset, signed ramp, alternating extremes.
- Full/RTL correctness, FSM timing, inverse-square-root approximation error, and ready/valid cycle behavior are not verified. These reference vectors test the stated mathematical model only.

## Failure classification

The current engine did not reach rendering. Evidence points to current placement/routing capacity: shared SRAM read Nets are unroutable, while larger structured candidates overlap groups/nodes. This experiment does **not** establish whether the eventual diagram is visually good or bad, and no image review is claimed.

## Follow-up acceptance criteria

1. This same Circuit IR hash produces a renderable base view and all four operation views without changing connectivity.
2. No group/node overlaps; independent shared-data nets retain their exact endpoints and are traceable.
3. An independent reviewer can identify the four SRAM lanes, three-pass storage reuse, mean/centered-variance dependency, single shared inverse-square-root path, and four affine lanes from the image.
4. Report visual quality separately from topology checks and preserve the current blocked artifact for before/after comparison.

## References and limits

See `spec.md` and `references.md`. Published designs inform the architectural resource classes only. This proposal's exact lane count, widths, schedule, epsilon and approximation are evaluation assumptions, not reported implementations or proven design choices.
