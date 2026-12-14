# L2 Diagram Planning experiment

This is a direct, engine-free **architecture overview** experiment, not a replacement L2 renderer or a candidate-specific placement patch. It tests whether making view purpose, Bank-array abstraction, interface bundles, and symbol semantics explicit before drawing changes what the reader sees.

## Reproduce

From the repository root:

```powershell
node samples/astra/l2-diagram-planning/render-overview.mjs
```

The script reads `samples/results/L2C/circuit.json`, verifies every top-level Net appears exactly once in either a four-member indexed bundle or one of six singleton links, and writes `artifacts/direct-overview-v1/diagram.svg`, `diagram.png`, `view-map.json`, and `validation.json`.

## Scope and limits

- The diagram shows an architecture-level Bank Array and its interfaces. It does not show the 150-leaf, depth-3 detailed hierarchy or claim that abstraction replaces the detail view.
- The four interface families aggregate 16 independently checked Nets. The member table maps every Net ID to its bank and the sidecar includes endpoint ports and widths. A bundle edge is not an electrical join.
- The source IR explicitly marks `b0..b3` as generated instances of the same `Bank` module, with `generate_index` 0 through 3. The overview uses that existing repeated structure.
- `Fill DEMUX` follows the documented one-input/four-bank mapping. Dispatch and Response are labeled round-robin arbiters from their stated contracts. Memory arbitration policy and selector internals are unspecified; the diagram does not draw a MUX implementation that the IR cannot prove.
- This Codex-authored fixed plan and direct SVG renderer is a one-off experiment. It is not an autonomous Agent Core run and is not evidence that a generic Diagram Architect, Visual Planner, or automatic renderer has been implemented.

## Current comparisons

The four fixed-port/libavoid sketches in `samples/results/L2C/visual/L2C/` are exploratory illustrations, not outputs from the production CLI. Their own geometry gate checks the same 22 top-level Nets. The horizontal and peripheral proposals have large route lengths; the horizontal proposal has seven overlaps and is marked unusable. The vertical layout has the shortest measured length (4,646.72 px) but 24 crossings and 32 bends. The grid has 18 crossings and 50 bends. None includes indexed interface bundles or a complete same-view hierarchy.

The PR #15 Indexed Bundle result is a separate same-Circuit-IR comparison with an endpoint/member bijection audit: 16 crossings and 40 bends for individual Nets versus 8 crossings and 20 bends for Indexed Bundles in the reported comb layout. That is a real reduction in route clutter, but the reviewed overview still needs route-index and label-association work and does not complete the full L2 hierarchy.

The engine-free overview here changes the representation level. Compare it with the engine detail image and the indexed rendering as **different view purposes**, not as geometry-only candidates. Do not call it a design-ready detailed schematic until an independent reader can recover its scope, four transfer families, member mapping, shared-resource roles, and singleton links, and can open the Bank detail view for internal logic.

`artifacts/direct-array-macro-overview-v1/` adds a second architecture overview representation using one Bank Array macro glyph with indexed rows, alongside `artifacts/direct-plan-overview/`, which shows four Bank cards. Its source Net/member/index coverage is exact (22/22), and it received an independent image-only conditional pass for overview use. The image alone does not identify each member endpoint; the sidecar does. This is a representation comparison, not a side-by-side ranking or proof that the harness can choose/execute such views.

[`representation-comparison.md`](representation-comparison.md) compares those two overview abstractions with the existing individual-Net grid, including a separate blind readback of that grid. It records differences in visible scope and why routing metrics cannot rank an overview against a detailed individual-Net image.

## Plan v2 and same-source comparison

`plan-v2.json` makes the audience, top-level scope, 2×2 Bank array, visual-only four-family bundles, singleton links, symbol evidence, and label policy explicit. `render-plan-v2.mjs` checks the exact same L2C-1 Circuit IR hash and emits a direct SVG/PNG plus bijective `view-map.json` and `validation.json` under `artifacts/direct-overview-v2/`.

Reproduce with:

```powershell
node samples/astra/l2-diagram-planning/render-plan-v2.mjs
```

The independent image-only review accepts the result conditionally as a top-level overview. The bundle map is recoverable from the table, but Request/Refill bank-side branches are not drawn; this is not a detailed wiring diagram. The production CLI was also run on the same IR and current engine commit; all 21 candidates fail before emitting an image. `comparison-v2.md` records the provenance, image review, CLI failures and the reason an Engine-executed Diagram Plan (candidate C) is currently unsupported by the placement schema/API. Do not claim a matched visual bake-off or generic Diagram Planning support from these experiments.

`render-bank-detail-direct.mjs` is a separate direct-SVG companion experiment for the real `Bank` module. It renders 9 instances, all 19 Nets, and three fixed-geometry operation overlays from the same source IR, with a Net-ID/endpoint audit. The latest image-only review is conditional: a fill route still crosses the refill/return path ambiguously, and external `@rsp`/`@cmd` ports have no visible destination nodes. See [detail-v1-review.md](detail-v1-review.md). This candidate is intentionally not design-ready; it does not establish that direct SVG authoring solves the representation problem.
