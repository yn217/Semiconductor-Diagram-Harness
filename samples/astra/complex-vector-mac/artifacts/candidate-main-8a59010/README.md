# VMAC8 current-main automatic placement failure

Status: **FAIL / no image emitted**. This is a current-main P0 reproduction, not an accepted layout. Fixture `vmac8-v1` is a synthetic architectural stress case, not RTL-verified.

## Provenance and reproduction

- Repository main commit: `8a59010b66d24c9a681e4c7a4c39b48729492add`.
- Circuit IR SHA-256: `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`.
- Operations SHA-256: `decdbe0f4716309f768f5216451e83c52ce70ab39ad502acacf95333fe0ad25e`.
- Circuit: 67 instances and 70 nets; the targeted structural checker verifies endpoints, widths, lane feedback and reduction mapping.
- Runtime: Node 24.18.0, automatic placement, no fixed coordinates.

Run from repository root:

```powershell
node samples/astra/complex-vector-mac/check.mjs
node harness/cli.js generate samples/astra/complex-vector-mac samples/astra/complex-vector-mac/artifacts/candidate-main-8a59010 --auto
```

The CLI command was repeated into `candidate-main-8a59010-r2`. Both attempts returned the same no-feasible-placement diagnostics; the two `validation.json` files are byte-identical (SHA-256 `17cb18a403f01fb45489f6131f7e04f91d0d8b59986f6888f4c9bfaf0096eed0`). No SVG or PNG was emitted, so this run has no visual-quality verdict.

## Confirmed outcomes

- `node samples/astra/complex-vector-mac/check.mjs` → PASS: 67 instances, 70 nets, lane feedback and reduction checked.
- CLI → FAIL before rendering. Center/right fail `no junction for acc_feedback0`; fold/grid/columns fail automatic routing on `acc_feedback3`, `acc_feedback2`, or `acc_feedback1`; structured variants repeatedly fail on `acc_next1` or feedback routes. The folded structured candidate also reports `Cannot read properties of undefined (reading 'gate')`.
- This proves a repeated placement/routing failure for this exact 8-lane feedback-heavy fixture on the current main snapshot. It does **not** prove that feedback is the only cause or establish a general capacity limit.
- Prior engine snapshot `245352e` did render this same topology, but its image was independently rejected for a detoured coefficient broadcast, 17 crossings, 83 bends, poor lane regularity and detached scheduler. Do not treat that old image as current-main output or acceptance.

## Repair request and acceptance

Priority: **P0**. The harness must preserve every lane, accumulator feedback edge, reduction membership and endpoint while generating a renderable layout from this exact unchanged Circuit IR with `--auto`. A fix must not omit or merge nets, add fixture-specific coordinates, or weaken the MUST checks. Keep placement failure diagnostics actionable and avoid uncaught candidate-specific exceptions.

After a generic fix, rerun the same input hash on a named engine commit, emit SVG/PNG and validation artifacts, independently review shared coefficient broadcast, all eight lane paths, accumulator feedback, balanced reduction and operation overlays, then verify the generic change transfers to L2, NoC or DMA. The current run has no image and cannot satisfy those visual acceptance conditions.
