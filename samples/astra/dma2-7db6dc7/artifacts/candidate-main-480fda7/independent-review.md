# Two-channel DMA2V2 recheck on main-derived evaluator

Date: 2026-12-13
Evaluator commit: `480fda7` (main-derived from `8a59010b66d24c9a681e4c7a4c39b48729492add`)
Harness CLI version: `0.10.0`; Node `v24.18.0`
Source snapshot: `samples/astra/dma2-7db6dc7/input/`

## Result

**FAIL before rendering: no feasible placement.** Current CLI emitted no SVG, PNG, layout, or manifest, so current-main visual quality cannot be reviewed. This is the same preserved circuit and operations snapshot that was already tested on candidate `7db6dc7`; its hashes match the archived review (`circuit.json` `922b2e9ced363957977863d1deb9c14c70e911b34933b97cf5f440d7e4cf56d6`, `operations.json` `72b14b3fa4412e23daf8dcd361bd3d23dce127214db46fe5660dad1a41f20ac7`).

## Current CLI evidence

All 21 automatic candidates fail. Initial variants report no route for `hd0`, `aw0`, or `m_w`; structured variants repeatedly report `group overlap g_axi csr`, with one `node overlap ch1 ch0`. Full diagnostics are retained in [`validation.json`](validation.json).

The older `7db6dc7` review also had no full-top or Chan-scope image, but it reported a different set of failing nets (`hd0`, `aw0/aw1` and Chan ticket/retire/address routes). Current output still fails at placement and cannot answer the eight image-only readback questions or support operation-overlay review. The changed diagnostics do not prove which generic code change caused the failure, because this is not an isolated source diff experiment.

## Reproduction

```sh
node harness/cli.js generate samples/astra/dma2-7db6dc7/input samples/astra/dma2-7db6dc7/artifacts/candidate-main-480fda7 --auto
```

Expected result: nonzero exit, `no feasible placement`, no image.

## Design scope and acceptance

The source is a synthetic, not RTL-verified two-channel scatter/gather DMA proposal. Its design intent covers shared AXI AR/R/AW/W/B channels, descriptor fetch/next pointers, write ordering, outstanding transaction slots, reordering/retirement, status writeback, and interrupt. The prior review records 8 image-only readback questions; current run cannot answer any from an image.

To accept a future result, render the complete top and child views from this exact IR without hand coordinates; preserve all two-channel and AXI relationships; answer all 8 readback questions against the image and reconcile endpoints/widths against the IR; create the requested descriptor/copy/backpressure/out-of-order-retire/completion overlays with stable base geometry; and independently review the images. Protocol and RTL limitations must remain explicit. A layout score or partial module render is not acceptance.
