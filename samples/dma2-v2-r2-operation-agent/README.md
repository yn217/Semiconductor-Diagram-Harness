# DMA2 v2-r2 Operation IR proof

This run imports the committed Claude direct top view (`examples/dma2-v2-r2/direct/top.svg`) into Agent Core, validates it against `DMA2V2`, compiles the bounded AW/W reference-model trace, and generates one frozen-geometry overlay for each model cycle. The event includes AW grant, W queue state, W mux selection, beat transfer, and pop state so arbitration, ordering, and the selected data path are visible. Typed `READY`/`SELECTED` states appear on their mapped resources; time and step are shown above the unchanged base geometry.

Reproduction commands and scope are documented in `docs/41-operation-ir-runtime.md`. The reference model covers only shared AW arbitration and W ordering; it is not RTL simulation. Each cycle directory contains a blind image-only review bound to that final image's SHA-256; all five final images were approved. The review confirmed event/resource correspondence and the final queue-pop state. Fine print at the bottom is small but does not obscure the event captions or highlighted paths. All five overlay manifests record `geometry_modified: false`, `placement_recomputed: false`, and `routing_recomputed: false`. The original Agent Core fixture verdict remains `BLOCKED` because its own reviewer model was not configured for that run; the separately recorded independent image reviews are not represented as an Agent Core `PASS`.

## Current Claude-base replay

Replayed the committed Agent Core script against the exact `harness-v0.12-view` base commit `217d4b733cde0b0202d10448a6122ba69862f0f5`, including the integrated DMA2 direct-drawing revision `14787dc471758bf199bdb156a07e5b17bbba32f0`, and Operation IR implementation `fcecbbb8b7490ac671f7587e5db8881446bab82b`. The fresh run produced five `operation_overlay` steps; all five outputs were byte-identical to the saved images carrying independent `approve` reviews. Every event retained the same base geometry hash (`c346f2ab62cb67ce9272837e695c40917d4c3ba8367e7532d5c3548073e1e54a`), with geometry, placement, and saved routing unchanged. The machine-readable hashes and verdict are in [`current-replay.json`](current-replay.json).

The overall Agent Core result is correctly **BLOCKED** because the replay used a fixture model and did not configure an in-run independent reviewer. The separate blind image reviews approve the five exact output PNGs but do not turn that run into a PASS or validate the base drawing's full quality gates.

## Current Operation IR port-coordinate replay

The shared Operation IR now also renders explicitly bound `instance.port` and top-level `@.port` references at their frozen drawing coordinates. The standard CLI was replayed with the AW/W trace updated to reference `aw_arb.o`, `w_ord.out`, `w_mux.o`, `@.m_aw`, and `@.m_w`. All five event images are saved under [`agent-core-cli-run-20261214-port-refs`](agent-core-cli-run-20261214-port-refs/); the cycle_1 image marks the arbiter, queue, mux, and shared AW/W endpoints while retaining the original diagram beneath the overlay.

Reproduce the trace and images with:

```powershell
node examples/dma2-v2-r2/model/run-reference-model.mjs examples/dma2-v2-r2/model/aw-w-trace.jsonl
node harness/cli.js agent examples/dma2-v2-r2 samples/dma2-v2-r2-operation-agent/agent-core-cli-run-20261214-port-refs --method direct --model fixture --script examples/dma2-v2-r2/model/agent-operation-script.json --max 2 --max-calls 20
```

The run records a stable base sheet hash `17639457cc4a257836b488ac5f46da1c98c8566fd903e37f769d240b593152dd` and Operation IR hash `a106c1a0ed36b1e6c3c868206bf3a0ce6797d1ef11c93d0224a25561eba3f430`. Each overlay reports unchanged geometry, placement, and base routing. The fixture run remains **BLOCKED** (no in-run independent review and no AI designer); the earlier blind approvals are bound to different PNG hashes and do not apply to these port-marker images.

## Historical e6 worktree import attempt (superseded)

An older, unmerged worktree at `e6e00e583a7669d163561ed958c24ac6d43a5ecc` failed the later Agent Core import check because its sheet scaled its smallest text to 5.1 pt. That finding does not apply to the current integrated DMA2 direct drawing: the newer `14787dc` source imports successfully and generated the five reviewed overlays above. The old branch/checker mismatch is preserved in [`historical-e6-import.json`](historical-e6-import.json); it is archived as superseded evidence, not a current drawing defect.
