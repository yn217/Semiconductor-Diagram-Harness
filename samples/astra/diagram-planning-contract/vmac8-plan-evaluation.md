# VMAC8 relative Plan extension: fanout/index limitation

Input: `samples/astra/complex-vector-mac/circuit.json`, revision `vmac8-v1`, SHA-256 `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`. The fixture is synthetic, not RTL-verified. Plan: `vmac8-overview.json`; generated from the source by `build-vmac8-plan.mjs`.

## Plan coverage

The coordinate-free L2/DMA/NoC contract also describes a structurally different 8-lane Vector MAC:

- 67 resource roles; all top-level instances resolved.
- 9 repeated arrays: activation SRAMs, residual SRAMs, operand MUXes, multipliers, product FFs, accumulator adders, accumulator FFs, level-0 reduction adders, and level-1 reduction adders.
- 48 Net IDs in six eight-lane, same-width indexed families.
- 19 individual singleton Nets and 3 hidden-but-retained control Nets; exact coverage 70/70.
- Accumulator feedback remains explicit as eight multi-sink Nets. Each Net preserves its local same-lane feedback sink and its cross-index reduction sink in the validation output.

Reproduce:

```powershell
node samples/astra/diagram-planning-contract/build-vmac8-plan.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/diagram-planning-contract/vmac8-overview.json
```

Full four-fixture regression:

```powershell
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

Captured VMAC-only result: `artifacts/vmac8-plan-validation.json`. Captured full matrix: `artifacts/relative-plan-validation.json`.

## Rejected bundle proposal exposed a schema limitation

The initial Plan grouped `acc_feedback0..7` as one eight-member indexed family with member index equal to lane index. Validator rejected it at `acc_feedback1` because `acc1` and `accadd1` have index 1, while the other sink is `reduce_l0_0` (pair index 0). For general lane `i`, the reducer index is `floor(i/2)` and reducer port is `a` for even `i`, `b` for odd `i`. The current contract's one integer member index implicitly requires every repeated-array endpoint of that Net to have the same index. It cannot express this valid many-to-many index transform in the bundle declaration.

The accepted Plan therefore keeps all eight accumulator feedback Nets as individual singleton Net records rather than inventing a misleading bundle. Their exact endpoints and width remain validated, but the family-level index transform is not declaratively modeled. This is evidence of a plan-schema/validator gap, not a Circuit IR failure. A future plan contract needs endpoint-specific mappings (or an explicit index transform such as lane `i` → reducer `floor(i/2)`, reducer port `i mod 2`) before these fanout Nets can be safely abstracted.

## Limits

This is a schema and endpoint-mapping result only. No view was rendered, no layout feasibility was tested, and no visual review was performed. It does not show that the production Engine accepts Diagram Plans, that these relationships produce a better diagram, or that the synthetic architecture is RTL-correct.
