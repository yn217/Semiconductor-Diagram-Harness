# VMAC8 current-main placement reproduction

Date: 2026-12-14

Harness source: `8a59010b66d24c9a681e4c7a4c39b48729492add` (evaluation branch is based on this current-main commit; no tracked harness source changes since it).

Fixture: `circuit.json`, SHA-256 `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`.

Operation input SHA-256: `decdbe0f4716309f768f5216451e83c52ce70ab39ad502acacf95333fe0ad25e`.

## Reproduction

```powershell
node harness/cli.js generate samples/astra/complex-vector-mac samples/astra/complex-vector-mac/artifacts/current-main-6f46c15-op0 --auto
node samples/astra/complex-vector-mac/check.mjs
```

The generator exits 1 and writes `validation.json`, but emits no `diagram.svg` or PNG because no placement candidate routes the full circuit. The targeted structural checker exits 0: 67 instances, 70 Nets, endpoints, widths, lane feedback and reduction topology verified. These checks cover different properties; structural PASS does not imply routable layout.

The auto-placement diagnostic reports failures including `no junction for acc_feedback0`, `no automatic route acc_feedback3`, `no automatic route acc_feedback2`, `no automatic route acc_feedback1`, and repeated `no automatic route acc_next1`. One fold candidate also fails with `Cannot read properties of undefined (reading 'gate')`. The full variant diagnostics are preserved in `validation.json`.

## Evaluation

**Circuit structure: targeted checker PASS. Placement/render: FAIL. Visual review: not possible because no image was emitted.** The fixture is a 67-resource, 70-Net design with per-lane accumulator state feeding both its lane-local accumulator adder and the balanced reduction tree. Candidate failure is consistent with the router/layout path being unable to honor this cyclic multi-sink feedback topology; it does not establish an error in the Circuit IR. Keep the complete circuit unchanged and address the general cycle/fanout routing path.

The prior PR #15 VMAC8 image from `35fe122` is a separate rendered-but-rejected candidate. It must not be confused with this current-main failure reproduction.
