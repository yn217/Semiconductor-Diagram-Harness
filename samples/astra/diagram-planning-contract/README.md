# Relative Diagram Planning contract experiment

This experiment checks whether the same **coordinate-free declarative Plan shape** can describe three structurally different circuits and preserve exact source-Net identity before placement:

- L2C top overview: repeated four-Bank array, four indexed interface families, shared memory/response resources.
- DMA2 top overview: two parallel channels, repeated resource arrays, shared read/write fabrics, independent channel links, and hidden-but-retained release control Nets.
- NoC5 top overview: five directional input/output units, shared VA/SA/crossbar core, external boundary-port groups, four indexed flit families, and hidden-but-retained control Nets.

Both sources are synthetic fixtures. This is not an RTL-verified circuit model, a production Diagram Planner, or an image-quality result.

## Reproduce

From repository root:

```powershell
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

Pass optional Plan paths to evaluate selected cases. Without arguments, the script evaluates every Plan JSON beside the schema.

The validator checks the common schema, source hash/revision/module, resource/group/boundary/array references, repeated-array type/index consistency, relative-relation and route-zone references, exact all-Net coverage with no duplicates, each planned interface's source/sink endpoint mapping, consistent widths within each family, and matching member indices at **every** repeated-array or grouped-boundary endpoint. It also checks all external endpoints—including hidden control Nets—against module-port direction, kind, and width. It rejects absolute geometry fields.

Captured output: `artifacts/relative-plan-validation.json`.

## Result

`PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY` for all three fixtures:

| Plan | Resources | Source Nets | Interface families | Indexed arrays |
|---|---:|---:|---:|---|
| L2C | 14 | 22/22 | 4 indexed bundles | 4-bank array |
| DMA2 | 18 | 20/20, including two hidden semantic control Nets | 7 independent channel families | descriptor, issue, stream, retire, completion |
| NoC5 | 14 | 92/92 (20 data Nets + 72 hidden control Nets) | 4 indexed five-port families | InputUnit and OutputUnit arrays, N/E/S/W/Local order |

The L2 family members remain separate Net IDs. DMA ticket Nets preserve their two sinks. NoC boundary ports and compass/local member mapping are retained; control Nets remain in the semantic input while hidden from the planned datapath view. The sidecar resolves each member against the exact Circuit IR endpoints and widths.

## Limits

- The schema intentionally expresses audience, view scope, abstraction, resource roles, arrays, relative spatial relationships, boundary-port groups, interfaces, hidden semantic Net classes, and route-zone intent without x/y coordinates.
- `layout_intent` and relationship reasons remain declarative claims; the validator does not prove that a relationship is optimal or even visually feasible.
- No placement, pin assignment, routing, SVG/PNG rendering, or image-only review runs. The current production CLI does not accept this Plan format.
- Symbol choice is not yet portable in this contract; adding a symbol semantic requires evidence that distinguishes arbiter, mux/demux, switch, and queue instead of inferring internals from appearance.
- The role labels are grounded in fixture IR labels and port structures, not RTL or protocol verification.

This experiment shows that a no-coordinate Plan can retain traceable view/array/interface intent across L2, DMA, and NoC fixture shapes without sample coordinates. It does **not** show that the production Engine can consume it, that it improves a drawing, or that the schema is sufficient for AXI or vector MAC. The next acceptance step is to implement or prototype a Plan executor that produces the same declared views without per-circuit coordinates, then independently review the resulting images and compare against the current Engine where it renders successfully.
