# Relative Diagram Planning contract experiment

This experiment checks whether the same **coordinate-free declarative Plan shape** can describe two different circuits and preserve exact source-Net identity before placement:

- L2C top overview: repeated four-Bank array, four indexed interface families, shared memory/response resources.
- DMA2 top overview: two parallel channels, repeated resource arrays, shared read/write fabrics, independent channel links, and hidden-but-retained release control Nets.

Both sources are synthetic fixtures. This is not an RTL-verified circuit model, a production Diagram Planner, or an image-quality result.

## Reproduce

From repository root:

```powershell
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

The validator checks the common schema, source hash/revision/module, resource/group/array references, repeated-array type/index consistency, relative-relation and route-zone references, exact all-Net coverage with no duplicates, each planned interface's source/sink endpoint mapping, consistent widths within each family, and member-index correspondence when an endpoint belongs to a declared repeated array. It rejects absolute geometry fields.

Captured output: `artifacts/relative-plan-validation.json`.

## Result

`PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY` for both fixtures:

| Plan | Resources | Source Nets | Interface families | Indexed arrays |
|---|---:|---:|---:|---|
| L2C | 14 | 22/22 | 4 indexed bundles | 4-bank array |
| DMA2 | 18 | 20/20, including two hidden semantic control Nets | 7 independent channel families | descriptor, issue, stream, retire, completion |

The L2 family members remain separate Net IDs. DMA ticket Nets preserve their two sinks. Control release Nets are absent from the visible datapath but remain accounted for by ID. The sidecar resolves each member against the exact Circuit IR endpoints and widths.

## Limits

- The schema intentionally expresses audience, view scope, abstraction, resource roles, arrays, relative spatial relationships, interfaces, and route-zone intent without x/y coordinates.
- `layout_intent` and relationship reasons remain declarative claims; the validator does not prove that a relationship is optimal or even visually feasible.
- No placement, pin assignment, routing, SVG/PNG rendering, or image-only review runs. The current production CLI does not accept this Plan format.
- Symbol choice is not yet portable in this contract; adding a symbol semantic requires evidence that distinguishes arbiter, mux/demux, switch, and queue instead of inferring internals from appearance.
- The role labels are grounded in fixture IR labels and port structures, not RTL or protocol verification.

This experiment shows that a no-coordinate Plan can retain traceable view/array/interface intent across L2 and DMA without sample coordinates. It does **not** show that the production Engine can consume it, that it improves a drawing, or that the schema is sufficient for NoC, AXI, or vector MAC. The next acceptance step is to implement or prototype a Plan executor that produces the same declared views without per-circuit coordinates, then independently review the resulting images and compare against the current Engine where it renders successfully.
