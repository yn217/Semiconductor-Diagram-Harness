# Relative Diagram Planning contract experiment

This experiment checks whether one **coordinate-free declarative Plan shape** can describe structurally different circuits and preserve source-Net identity before placement:

- L2C: repeated four-Bank array and four indexed interface families.
- DMA2: parallel channels, repeated resource arrays, shared fabrics, and hidden control Nets.
- NoC5: five directional units, shared crossbar core, boundary groups, and compass-indexed flit families.
- VMAC8: eight parallel MAC lanes, local feedback, shared coefficient fanout, and a balanced width-changing reduction tree.

All inputs are synthetic fixtures, not RTL-verified Golden designs. This experiment validates Plans only; it is not a production Diagram Planner or an image-quality result.

## Reproduce

From repository root:

```powershell
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

Pass optional Plan paths to validate selected cases. Without arguments, the script evaluates each Plan JSON beside the schema.

The validator checks schema, source hash/revision/module, resource/group/boundary/array references, repeated-array type/index consistency, relative-relation and route-zone references, exact once-only coverage of all source Nets, endpoint and width mappings, member indexes at every repeated-array or grouped-boundary endpoint, and external port direction/kind/width. It also rejects absolute coordinates. Optional endpoint-specific array index maps validate each mapped endpoint against the exact Net and array membership while retaining the family member's primary index.

## Results

`PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY` for all four fixtures:

| Plan | Resources | Source Nets | Indexed Net families | Repeated arrays |
|---|---:|---:|---:|---|
| L2C | 14 | 22/22 | 4 | Bank array |
| DMA2 | 18 | 20/20 | 7 | descriptor, issue, stream, retire, completion |
| NoC5 | 14 | 92/92 (20 data + 72 hidden control) | 4 | InputUnit, OutputUnit |
| VMAC8 | 67 | 70/70 (3 hidden control) | 7 | seven lane arrays + two reduction levels |

VMAC8's eight `acc_feedback` Nets fan out to a same-lane adder and a reduction member. Each member has a primary lane index plus endpoint-specific mappings; lane `i` maps to pair `floor(i/2)` and the `a`/`b` terminal is preserved. The first same-index-only Plan was rejected by the validator; the endpoint-specific map resolves that schema limitation while leaving earlier Plans unchanged. Details and reproduced commands are in [vmac8-plan-evaluation.md](vmac8-plan-evaluation.md).

## Limits

- Relative placement intent is declarative; validation does not prove optimality or feasibility.
- No placement, pin assignment, routing, SVG/PNG rendering, or image-only review runs. Production CLI does not accept Diagram Plans.
- Symbol choice is not portable in this contract; symbol meaning must distinguish Arbiter, MUX/DEMUX, Switch, and Queue based on evidence.
- A mapping note is human-readable rationale; the validator checks the explicit endpoint/index values, while fixture-specific topology checks are needed to verify the intended relationship.
- Resource roles are grounded in fixture specs/labels, not independent RTL or protocol verification.

This shows a shared coordinate-free contract can preserve traceable view/array/interface intent across four unlike synthetic fixtures. It does not show production Engine integration, visual improvement, sufficiency for AXI, or genericity of execution. Next acceptance requires Plan-driven rendering of overview and expanded detail views from the same source, exact endpoint preservation, and independent image review.
