# Independent recheck: two-channel scatter/gather DMA on 7db6dc7

Date: 2026-12-13. Engine: Claude `harness-v0.12-view`, commit `7db6dc7`. Fixture: `examples/dma2-v2` with its `understanding.md`, `circuit.json`, `operations.json`, and image-only `readback.json` archived in `input/`.

## Design intent and scope

This is a synthetic DMA proposal, not an RTL-verified implementation. Its stated intent includes two channels sharing one AXI master; descriptor chain fetch; AR/R/AW/W/B channels; W-order tracking; slot-based outstanding transactions; reorder/retire; status write-back and interrupt. The IR has 8 module definitions, 64 instances, 147 Nets, and 56 module ports. `readback.json` has 8 questions covering descriptor doorbell, AR arbitration, W-order queue, R demultiplexing, channel descriptor AR multiplexing, slot release, and completion interrupt.

Two runs were used to determine whether the failure was confined to the large integrated root:

1. Full DMA2V2 top, all modules present, original `top_module_id`, automatic layout.
2. A `Chan`-scoped projection of the exact same circuit definitions (only `top_module_id` and revision suffix changed), also automatic layout. This is a view-scope diagnostic, not an alternate design and not a per-example coordinate layout.

## Reproduction and provenance

From the candidate 7db6dc7 checkout:

```sh
node harness/cli.js generate examples/dma2-v2 <new-top-output> --auto
node <Astra-branch>/samples/astra/dma2-7db6dc7/make-chan-scope.mjs
node harness/cli.js generate <Astra-branch>/samples/astra/dma2-7db6dc7/chan-scope <new-chan-output> --auto
```

Captured input SHA-256: `circuit.json` `922b2e9ced363957977863d1deb9c14c70e911b34933b97cf5f440d7e4cf56d6`; `operations.json` `72b14b3fa4412e23daf8dcd361bd3d23dce127214db46fe5660dad1a41f20ac7`; `readback.json` `b9e81ab519aa3ec3f42d2bf1dd6fc975897c2a1d67a252f7106be09680e161ba`.

## Results

Neither scope produced an SVG or PNG; both fail with `no feasible placement`. Only `validation.json` was emitted, so image-only visual review is **not possible** and no image-quality verdict is claimed.

### Full DMA2V2 top

The placer records 25 failed candidates: center/right/fold/grid/columns (five variants) fail routing `hd0`; four lanegrid variants overlap `ch1` and `ch0`; sixteen structured variants fail routing `aw0` or `aw1`. Top-level diagram generation is blocked by long descriptor-head / address-write paths and channel separation. Because there is no layout, this does not establish that any other part of the renderer is visually good or bad.

### Chan-scoped projection

The 11-instance, 29-Net Chan module also cannot be placed. Its 21 candidates report failures on `wtick`, `rtick`, `daw`, `sa`, `meta`, `rdone`, and `dar`. The failure therefore is not limited to top-level channel integration; the current automatic placer also fails on a smaller module with several shared/feedback/address paths. The observed IDs suggest multi-sink and return/ticket paths are implicated, but the exact code-level cause is unconfirmed.

## Current conclusion

The candidate cannot produce a reviewable DMA2 image from the complete IR, and a smaller Chan projection does not recover feasibility. The current evidence cannot answer the 8 `readback.json` questions from an image because no image exists. This is a confirmed P2 automatic placement/routing blocker; it is not evidence of a DMA logic defect. The approved architectural assumptions and intended net mapping remain in the archived input files.

## Required follow-up and acceptance

1. On the exact archived IR, produce the complete DMA2 top and child diagrams using automated placement without handwritten per-sample coordinates.
2. Preserve both channels, all five AXI channels, descriptor-loop/next-pointer behavior, W order, outstanding slot release, out-of-order R/reorder, status write-back and interrupt routes.
3. Pass the eight image-only readback questions in `input/readback.json` against the generated image(s), then compare each answer with the exact IR endpoint and width.
4. Generate operation overlays for descriptor fetch, concurrent copy bursts, W-order under backpressure, out-of-order R retirement, and completion. Base geometry must remain fixed and all referenced nets must be visible or their hidden status explicit.
5. Save candidate attempts, image, geometry/congestion, validation, visual review, and reproduced commands. The next report must say whether each prior route (`hd0`, `aw0/aw1`, channel overlap, Chan ticket/retire/address paths) became feasible.

## Limits

The Chan projection changed only the selected top module, but it still uses the full original module definitions and was run by the same engine; it is a diagnostic, not an independent implementation. No RTL equivalence, protocol proof, timing closure, or physical implementation is claimed. Full tests were not run and the harness source was not changed.
