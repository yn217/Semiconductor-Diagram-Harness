# Diagram Planning cross-circuit check: DMA2

Date: 2026-12-13. Evaluator branch includes commit `50f155f`; the saved DMA2 base artifacts identify main commit `8a59010`.

## Question

Does the L2 finding transfer to a different complex circuit: does an explicit representation plan improve how the drawing communicates repeated resources and shared paths, and can the production Engine consume such a plan?

## Fixed source and artifacts

- Circuit: `samples/results/DMA2/circuit.json`, SHA-256 `394fdb406f494544b141b6b61cc7569213799e023f36bfcfe5c5b6fe94015a9e`.
- Top module: 14 instances, 18 data Nets and 2 control Nets; complete hierarchy is 62 leaves at depth 2.
- Engine overview: `samples/results/DMA2/diagnostics/DMA2/base.png` and `base.svg`.
- Explicit-intent hybrid: `samples/results/DMA2/visual/DMA2/intent.json`, `hybrid-paths.json`, `hybrid.png`, `hybrid-Contest.png`, and associated comparison/metrics artifacts.
- Existing independent visual findings: `samples/astra/dma-noc-visual-review-2026-12-13.md` and `samples/results/DMA2/review.md`.

The hybrid artifact is a diagnostic experiment with hand-authored floorplan intent and fixed placement/pin positions followed by libavoid routing. It is not output from the production Engine's automatic planner and must not be presented as a generic automatic success.

## Image observations

The production overview makes the two descriptor/AGU/Stream/Retire channels visible, but the central shared read/write paths cross the channel picture. The existing review identifies congested central paths, close width labels, and a competition overlay that did not originally identify the winner/waiter.

The hybrid view makes the two repeated channel rows immediately recognizable and places the shared read/write port resources in a common middle band. That better communicates the duplicated channel structure and shared resources. It retains all individually routed data Nets; it does not use indexed bundle glyphs or remove member identity. The displayed Contest overlay distinguishes the winning channel's two-beat write lock from the waiting channel. The image remains a top-level summary: the 62-leaf descriptor, reorder, and retirement implementation must be read in child views.

The current hybrid layout stores explicit coordinates and pin positions in a hand-authored intent artifact. It therefore demonstrates that diagram-level structure is useful, but does not establish that the engine can infer or synthesize that structure generically. The plan also lacks a formal view-scope/abstraction declaration and a machine-readable link from the overview to expanded child detail.

## Endpoint check

The new audit compares every directed source-to-sink pair in `hybrid-paths.json` with the same top-module Circuit IR. It reports `PASS_ENDPOINT_PAIR_COVERAGE`: 18/18 data Nets and all 20 expected endpoint pairs are present, with no unknown, missing, unexpected, or duplicate route pairs. Two control Nets are omitted by the datapath view.

Reproduce:

```powershell
node samples/astra/visual/audit-intent-path-map.mjs samples/results/DMA2/circuit.json samples/results/DMA2/visual/DMA2/hybrid-paths.json
```

Captured result: `artifacts/diagram-planning-transfer/endpoint-audit.json`.

This checks the route artifact's declared endpoint pairs only. It does not certify pixel-level SVG attachment, unintended shorts, width presentation, or DMA protocol correctness. The existing hard gate and visual review remain separate evidence.

## Cross-circuit conclusion

The transferable part of Diagram Planning is not a fixed Bank or channel layout. It is an explicit step that decides before routing:

1. view purpose and depth (`DMA2` overview versus `Issue`, `Stream`, or `Retire` detail);
2. repeated-instance arrays (`channel 0/1`) and preserved index identity;
3. shared-resource placement (`Read RR`, `Write RR`, queues) relative to both channels;
4. which independent interfaces remain separate and which can be visually bundled, with an exact member map;
5. reserved route regions and pin ordering for the shared paths;
6. operation overlays that preserve the base geometry and reveal winner, waiter, and retained state.

This cross-circuit check supports a generic Diagram Plan schema/API request, but does **not** prove a generic planner: both the coordinates and route geometry in this DMA diagnostic are authored explicitly. The production CLI still has no supported Diagram Plan input. A follow-up should execute the same plan with the Engine and produce overview plus expanded detail from the fixed IR, without case-specific coordinates. If automatic placement fails, keep the full IR and report the blocker rather than flattening or simplifying the design.

## Acceptance for a generic implementation

- Consume the declarative channel-array/shared-resource intent without copying this sample's coordinates.
- Emit the DMA2 top overview and child detail views from the same Circuit IR; keep all Net IDs and channel indexes traceable.
- Offer indexed bundles only as visual grouping; expanding one must restore the exact independent Net endpoints and widths.
- Keep operation overlays on the same geometry and make both the selected and waiting channel/state explicit.
- Pass the endpoint auditor, production hard gate, and independent image readback separately.
- Repeat the same plan schema on another structure (L2 bank array, NoC ports, or Vector MAC lanes) before claiming it is generic.

## Limits and next step

This uses existing saved images and route artifacts; it is not a fresh regeneration on the current branch, an RTL/protocol proof, or an independent reviewer session. The current machine-readable endpoint audit passed; the production automatic DMA hierarchy remains blocked in the preserved candidate report. Next work is to file this as a generic Diagram Planning acceptance case for Claude, then re-evaluate against the first production Engine/API that accepts declarative planning data.

## Current main automatic generation recheck (2026-12-14)

The current checkout based on main `8a59010` was run on the exact DMA2 input under `input/`:

```powershell
node harness/cli.js generate samples/astra/dma2-7db6dc7/input samples/astra/dma2-7db6dc7/artifacts/engine-auto-8a59010-r2 --auto
```

Outcome: **FAIL, no SVG/PNG**. The report is `artifacts/engine-auto-8a59010-r2/validation.json`. Center/columns fail on `hd0`, right/fold on `aw0`, grid on `m_w`; structured candidates hit `g_axi`/`csr` group overlap or `ch1`/`ch0` node overlap. This differs from L2's failed Net IDs but shares both infeasible routing and pre-render structural overlap. The separate hand-authored DMA2 overview and its conditional R2 remain visual experiments, not proof of current production auto-generation.
