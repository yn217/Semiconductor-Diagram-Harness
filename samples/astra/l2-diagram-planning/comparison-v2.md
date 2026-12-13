# L2 Diagram Planning v2: representation experiment

Date: 2026-12-13. Input revision: `L2C-1`, top module `L2C`, SHA-256 `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3` (same bytes as the copied input in `samples/astra/l2c-review-7db6dc7/circuit.json`). Engine/main baseline commit: `8a59010b66d24c9a681e4c7a4c39b48729492add`.

## Candidates and results

| Candidate | Method and scope | Result |
|---|---|---|
| A: current automatic Engine | `node harness/cli.js generate samples/results/L2C runs/astra-l2-plan-current-auto-0bce936 --auto` on the same Circuit IR; CLI recursively plans its hierarchy | **BLOCKED before rendering**. All 21 root layout candidates fail; most cannot route `cmd1`/`cmd3`, and one overlaps `ret` and `mem`. Only `validation.json` is emitted. No image means no visual-quality comparison for A. |
| B: direct SVG from Diagram Plan v2 | `node samples/astra/l2-diagram-planning/render-plan-v2.mjs`; explicit L2C top-level overview, all 14 top resources, 4 indexed bundle glyphs, six singleton links, member table | Topology mapping **PASS**: all 22 source Nets map bijectively to either one family member or one singleton. Independent image-only review: **conditional overview pass; not a detailed design schematic**. |
| C: Diagram Plan executed by production Engine | Plan v2 asks for view purpose, abstraction, repeated array, indexed bundles and symbol semantics; production path is the CLI placement/layout/renderer | **UNSUPPORTED/BLOCKED**. `placement.schema.json` accepts only placement fields (`centers`, `pins`, `via`, etc.) and rejects additional plan fields; CLI has no Diagram Plan input. Its layout model operates on individual visible Nets, not Bundle members. No valid same-IR Engine render of plan v2 can currently be produced without adding an adapter/feature to the harness. |

This is not a matched visual bake-off: A has no image, B is an architecture overview, and C is not implemented. Do not compare B with an expanded leaf schematic as if they had identical detail. It is an experiment showing that the Diagram Planning layer is absent from the production interface, not evidence that direct SVG is generally superior.

## B topology evidence

`artifacts/direct-overview-v2/validation.json` records `PASS_TOPOLOGY_MAPPING_ONLY`, 22 mapped Nets out of 22. `view-map.json` carries the exact four-member bank maps and six singleton endpoint maps. Bundle marks group independent signals for display; they do not merge conductors. The source hash is checked at render time.

The image intentionally keeps all 14 top-level resources and shows the repeated four-Bank group, the 2-to-4 dispatcher, refill DEMUX, shared memory arbiter with unspecified policy, response arbiter, and queues. Widths appear once in the legend/member table. Bank internals are outside this overview's scope and require a linked detail view.

## Independent image-only review

Reviewer received only `artifacts/direct-overview-v2/diagram.png`, without Circuit IR or the plan.

- Improved after v1: bus-width label clutter is removed from routes; singleton response and memory labels have room; the memory command arrow reaches the arbiter; the response bundle reaches the response arbiter; blocks and text do not materially overlap.
- The table makes all four member mappings recoverable, e.g. `req0 → b0.req`, `fill0 → b0.fill`, `b0.cmd → cmd0`, `b0.rsp → rsp0`.
- Still unclear from routes alone: which Bank ports the Request and Refill indexed glyphs expand to. Their group edges terminate at the Bank Array boundary; the table, rather than local connection branches, carries the exact index mapping.
- Disposition: **acceptable as a top-level overview with member table; fail as a self-contained detailed connection schematic**. The absent bank-side expansion is an intentional view abstraction but must be addressed by a companion detailed view or clickable/expandable interface.

This reviewer confirms image readability and table-based readback, not electrical correctness. The renderer's 22-Net bijection check is the topology evidence; neither is RTL/protocol verification.

## Production API gap and follow-up

1. Add a schema-validated Diagram Plan artifact between Circuit IR and placement. It must express purpose/scope/abstraction, generated arrays, bundle member maps, symbols with evidence, channel reservations, and detail-view links.
2. Add a renderer/executor path that consumes the plan while retaining each source Net ID and endpoint. Bundle expansion must occur at explicit expansion points; a bundle glyph must never become an electrical junction.
3. For one source IR, emit overview and expanded detail views from the same plan and keep endpoints bijective across both. Then compare plan-driven Engine output with the direct SVG.
4. Add structured fallback diagnostics when the plan abstraction is unsupported. Do not route unrelated bundle members as if they were one conductor.
5. Reproduce the plan on DMA, NoC, or Vector MAC without L2-specific coordinates before claiming genericity.

Reproduction:

```powershell
node samples/astra/l2-diagram-planning/render-plan-v2.mjs
node harness/cli.js generate samples/results/L2C runs/astra-l2-plan-current-auto-0bce936 --auto
```
