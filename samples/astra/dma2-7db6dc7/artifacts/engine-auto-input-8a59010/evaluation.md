# DMA2 current-main placement recheck

Date: 2026-12-14. Harness baseline: `8a59010b66d24c9a681e4c7a4c39b48729492add`. Circuit fixture: archived synthetic DMA2V2 proposal, not RTL-verified. No harness source was changed for this recheck.

## Reproduction

```powershell
node harness/cli.js generate samples/astra/dma2-7db6dc7/input samples/astra/dma2-7db6dc7/artifacts/engine-auto-input-8a59010 --auto
```

The source directory is `samples/astra/dma2-7db6dc7/input`, which contains the archived `circuit.json`, `operations.json`, `readback.json`, and `understanding.md`. Circuit hash `922b2e9ced363957977863d1deb9c14c70e911b34933b97cf5f440d7e4cf56d6`; operations hash `72b14b3fa4412e23daf8dcd361bd3d23dce127214db46fe5660dad1a41f20ac7`; readback hash `b9e81ab519aa3ec3f42d2bf1dd6fc975897c2a1d67a252f7106be09680e161ba`. The fixture has 8 module definitions, 64 instances, 147 Nets, and 56 module ports.

## Result

CLI exits with `FAIL: no feasible placement`; only `validation.json` is produced. All 25 candidates fail: 5 variants fail on routes `hd0`, `aw0`, or `m_w`; 19 structured variants fail overlap on group `g_axi csr`; one overlaps `ch1` with `ch0`. No image exists, so visual quality and image-only readback are **not reviewable**. The current main therefore cannot yet generate the integrated DMA2 drawing from this archived IR. The per-channel and full-top failures observed on the earlier Claude candidate also remain relevant, but differing candidate failure signatures are not evidence of improvement.

A previous artifact directory named `engine-auto-8a59010` refers to an invalid command whose source path lacked `circuit.json`; its `ENOENT` result must not be treated as a placement failure. The valid run and raw validation are in `artifacts/engine-auto-input-8a59010/`.

## Bounded conclusion and acceptance

This confirms an integrated complex-circuit placement blocker for the current main on the exact archived fixture. It does not identify which geometry prevents the `hd0`/`aw0` routes or group overlaps, and it does not verify any visual or protocol property. Next acceptance requires an image generated from the unchanged IR, passing the eight saved image-only readback questions against exact Net endpoints/widths, and operation views over the same geometry. Preserve both channels, all five AXI channels, descriptor-loop, W order, outstanding/reorder/retire behavior, status write-back, and interrupt.
