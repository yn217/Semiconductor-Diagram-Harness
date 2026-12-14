# VMAC8 relative Plan extension: endpoint-specific array mappings

Input: `samples/astra/complex-vector-mac/circuit.json`, revision `vmac8-v1`, SHA-256 `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`. This is a synthetic fixture, not RTL-verified. Plan: `vmac8-overview.json`; generation: `build-vmac8-plan.mjs`.

## Plan coverage and checks

- 67 resource roles; every source instance resolves.
- 9 repeated arrays: seven eight-lane arrays plus the four-member and two-member reduction levels.
- 7 indexed families with 56 Net IDs: six regular one-to-one lane families plus eight accumulator feedback fanouts.
- 11 singleton Nets and 3 hidden-but-retained control Nets. Total coverage is 70/70.
- Each `acc_feedback_i` retains all three endpoints: `acc_i.q`, `accadd_i.feedback`, and `reduce_l0_floor(i/2).a|b`.
- `member_index_endpoint` identifies the lane index carried by a feedback family member. `endpoint_array_index_map` explicitly maps every repeated endpoint to its array and actual member index, including pair index `floor(i/2)`; exact terminal IDs retain the even/odd reducer port (`a`/`b`).
- The VMAC8 topology check passes 67 instances/70 Nets, including feedback/reduction membership. The four-fixture Plan matrix passes the schema/source mapping validator.

Reproduce:

```powershell
node samples/astra/diagram-planning-contract/build-vmac8-plan.mjs
node samples/astra/complex-vector-mac/check.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

VMAC-only captured result: `artifacts/vmac8-plan-validation.json`. Four-fixture result: `artifacts/relative-plan-validation.json`.

## Why the endpoint map was added

The first Plan attempted to give each `acc_feedback_i` only a single family index. Validation correctly rejected `acc_feedback1`: its lane arrays use index 1, but its reduction sink is `reduce_l0_0.b` (pair index 0). The old invariant that every repeated endpoint shares one member index could not represent this legal fanout. The optional endpoint-specific map now retains that strict same-index validation for existing families while allowing explicit per-endpoint mappings for cross-index fanout. All previous L2/DMA/NoC plans still pass unchanged.

The validator verifies each mapped endpoint is an actual source/sink of that Net and that its declared array/index matches the source Circuit IR. It does **not** infer or prove the textual `mapping_note`; the fixture-specific topology checker verifies the accumulator fanout and reduction contract. The Net remains one independent fanout Net and does not electrically join unrelated family members.

## Limits

This remains a coordinate-free schema and endpoint-mapping experiment. No Diagram Plan was executed through placement, pin assignment, routing, SVG/PNG rendering, or image-only review. It does not prove a more readable view, production Engine integration, RTL correctness, or plan genericity for arbitrary fanout transforms. The next evidence step is a Plan-consuming renderer with expanded/overview views derived from the same endpoint mapping, followed by independent review. AXI remains unevaluated in this contract.
