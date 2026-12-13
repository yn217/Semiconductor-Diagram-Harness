# AXI4 4×4 direct Plan-authored architecture overview

Date: 2026-12-13. This evaluation transfers the representation-first overview to a much larger proposal: 4 managers, 4 subordinates, 5 independent AXI4 channel relations, 78 top-level resources, and 181 Nets. The SVG is composed from a coordinate-free Plan and the fixture's saved Circuit IR; it bypasses the production auto placer/router.

## Reproduce

From repository root:

```sh
node samples/astra/axi4-crossbar-4x4/build.mjs
node samples/astra/axi4-crossbar-4x4/create-diagram-plan.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/diagram-planning-contract/axi4-overview.json
node samples/astra/axi4-crossbar-4x4/render-direct-plan-overview.mjs
node samples/astra/axi4-crossbar-4x4/check.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

`check.mjs` is a targeted topology/reference-model check, not an RTL/protocol test. The last command validates the full L2C/DMA2/NoC5/VMAC8/AXI Plan matrix and refreshes the matrix report.

## Source and coverage

- Circuit: `samples/astra/axi4-crossbar-4x4/circuit.json`, revision `axi4x4-v1`, SHA-256 `741661acfe086ba0dee9cb371b4d15a3ac982ad9fad655cf471ca310c95ead3d`.
- Plan: `samples/astra/diagram-planning-contract/axi4-overview.json`, ID `axi4-4x4-manager-target-fabric-overview`.
- Resource and source mapping: 78/78 resources have declared roles; 181/181 Net IDs are assigned once. Eighty manager-target channel Nets appear in five 4×4 matrix views (AW 54b, AR 54b, W 145b, B 6b, R 135b). The remaining 101 Nets retain exact source/sink/width/kind entries in `net-mapping.json` but are not individually routed in the overview.
- Independent Plan validator passes all 181 Net endpoints, widths, 18 repeated resource arrays, 10 external boundary groups, and 80 matrix members' two endpoint-array index mappings. The renderer separately checks each matrix cell against the exact expected channel Net ID, source, sink, and width; SVG/PNG hashes are stored in the sidecar.

The fixture is a synthetic architecture proposal, not an RTL golden. Explicit VALID/READY connectivity is absent. Unaligned/narrow width-conversion behavior, precise cycle arbitration, same-ID ordering implementation, throughput, and timing are outside the evidence.

## Reading the overview

Each colored matrix dot is one independent manager-target Net candidate. AW/AR/W go M→S; B/R go S→M. The matrix does not assert an electrical join, simultaneous grants, or one physical central crossbar block. It depicts connectivity candidates; target-side arbitration, manager-side response merge, width adaptation, and ID steering remain shown as repeated resource-group summaries below. Target 0/1 and 2/3 retain their 128/64-bit width difference. DECERR is a separate group with its three incoming arbitration resources, one responder and two return demultiplexers.

This abstraction was chosen because the production candidate fails before rendering, with no SVG/PNG for independent image review. The direct overview has a separate image-only verdict recorded in `image-only-review.md`. It is an architecture view only; operation overlays and detailed AW/W association or per-target arbitration diagrams have not been rendered here.

## Known Plan-schema limitation

A 4×4 channel family is a two-dimensional relation: each Net has one manager-array index and a different subordinate-array index (or vice versa for B/R). The current contract requires unique `member.index` values within one family and checks that index against one `member_index_endpoint`. A single 16-member family cannot encode a 2D pair without violating that uniqueness/owner-index rule. This Plan therefore uses 4 manager-row families for each forward channel and 4 subordinate-column families for each reverse channel: 20 families × 4 members. Each member carries explicit source and sink array indexes in `endpoint_array_index_map`.

That workaround passes validator checks but is not a general 2D-array API: a production planner must accept tuple/coordinate indexes or a declared pair mapping, preserve it in a matrix glyph, and support reversible expansion to exact Net IDs/endpoints.

## Baseline and verdict

The existing production auto-layout attempt (`artifacts/candidate-8a59010b/evaluation.md`) returns BLOCKED at placement; it created no image. The independent image-only review of this separate direct SVG judged it **PASS as an architecture overview**, because channel widths/directions, manager/target indices, resource arrays, and DECERR separation are readable. It cannot establish detailed arbitration, cycle timing, exact pixel-level wiring, or protocol correctness. It is not a same-scope comparison to the failed Engine run and does not demonstrate production Plan execution.
