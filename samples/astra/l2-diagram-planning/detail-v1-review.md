# Direct Bank detail v1: image-only review and disposition

Date: 2026-12-13. Source: `samples/results/L2C/circuit.json`, revision `L2C-1`, SHA-256 `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3`. Scope: the actual `Bank` module, not the L2 top overview.

## Method and reproducibility

`render-bank-detail-direct.mjs` directly authors a floorplan, terminal coordinates, orthogonal SVG paths, and three operation overlays without using the production placement engine. It draws the nine `Bank` instances and all 19 Bank Nets, including the two control Nets as dashed paths in operation views. The route list is explicitly keyed to the Circuit IR source and sink endpoint IDs. This is a deliberate direct-drawing experiment with per-sample coordinates, not a reusable planner or production Engine result.

```powershell
node samples/astra/l2-diagram-planning/render-bank-detail-direct.mjs
```

Outputs are under `artifacts/direct-bank-detail-v1/`: `base.png/.svg`, `ReadHit.png/.svg`, `ReadMissRefill.png/.svg`, `DirtyEviction.png/.svg`, and `source-audit.json`. All overlays call the same renderer with an unchanged node and route geometry; only emphasis changes.

The targeted source audit confirms 19/19 Net IDs, orthogonal segments, exact route source/sink IDs, and terminal coordinates on the named block boundaries. It does not compare those manually chosen boundary points with a production pin assignment. Nor does it prove wire-to-port geometry, short-free crossings, protocol behavior, or RTL correctness.

## Independent image-only review

Reviewer context received only `artifacts/direct-bank-detail-v1/base.png`; it did not receive the IR, plan, code, or previous review.

**Disposition: conditional pass as an explanatory Bank detail draft; not accepted as design-ready.** The second independent review was run on the current `base.png` only, with no IR, source, plan, or prior review supplied. It found that the revised geometry improves route readability: Reply arb now occupies its own upper area, the Fill trunk no longer crosses the old hit/Reply path, and Eviction-to-WB-priority and Miss-to-WB-priority can be followed. Labels generally belong to their paths, and no major box/text overlaps were reported.

The current review found two remaining problems:

1. A central `fill · 520` route crosses the refill/return vertical path. The drawing does not distinguish crossing from connection, so the two paths remain ambiguous.
2. `@rsp · 144` and `@cmd · 560` explain the external outputs, but their destinations are outside the drawing; the ports do not terminate at visible external nodes.

The revised layout reduces some central congestion but still leaves an ambiguous crossing and off-canvas endpoints. Do not resolve this only with colors or smaller text: reserve a separate corridor or change the representation, and show external ports in the view. This finding is consistent with the earlier top-level Bank-array draft: a complete Net map does not make paths and endpoints self-evident in the image.

## Circuit-IR coverage and view semantics

The static detail image draws the actual `Bank` module hierarchy's resources and does not synthesize RAM internals, a mux, or an arbitration policy that the IR does not specify. Switch-like blocks preserve their authored names; policies remain marked unspecified where the IR does not define one. The `ReadHit`, `ReadMissRefill`, and `DirtyEviction` overlays select existing IR Net IDs only. They demonstrate fixed geometry for this draft, but their path sequencing is an explanatory selection and has not been validated against cycle-accurate L2 behavior.

## Result for the Diagram Planning experiment

Direct AI-authored SVG can be generated and mechanically checked against the source IR, but this first companion detail is not good enough to replace the production Engine or serve as a Golden Reference. It reproduces the same deeper issue at a smaller scale: manually placing all boxes and drawing each known Net does not automatically yield a readable circuit schematic. Before claiming an AI-direct advantage, the next candidate must redesign the representation/floorplan, resolve the three review findings, preserve the same 19-Net coverage, and be independently read back again.
