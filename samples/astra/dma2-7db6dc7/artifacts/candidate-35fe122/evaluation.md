# DMA2V2 same-IR recheck on harness-v0.12-view

Date: 2026-12-14  
Engine commit: `35fe12291ab57bba494873472176be7a678ddc8e` (PR #15 candidate).  
Circuit SHA-256: `922b2e9ced363957977863d1deb9c14c70e911b34933b97cf5f440d7e4cf56d6`.  
Operations SHA-256: `72b14b3fa4412e23daf8dcd361bd3d23dce127214db46fe5660dad1a41f20ac7`.  
Readback SHA-256: `b9e81ab519aa3ec3f42d2bf1dd6fc975897c2a1d67a252f7106be09680e161ba`.

This is the archived synthetic DMA2V2 fixture (8 module definitions, 64 instances, 147 Nets, 56 ports), not RTL-verified.

## Reproduction

Run from PR #15 candidate worktree, using the unchanged input folder in the evaluation checkout:

```powershell
node harness/cli.js generate `
  'C:\path\to\astra-eval\Semiconductor-Diagram-Harness\samples\astra\dma2-7db6dc7\input' `
  'C:\path\to\astra-eval\Semiconductor-Diagram-Harness\samples\astra\dma2-7db6dc7\artifacts\candidate-35fe122' `
  --auto
```

Result: exit 1, `FAIL: no feasible placement`. The only output is [`validation.json`](validation.json). There is no SVG/PNG, so visual quality and image-only readback are not reviewable.

## Comparison to current main on identical inputs

| Engine | Candidate failures | Failure progression |
|---|---:|---|
| Main `8a59010` | 25 | Five basic variants fail `hd0`/`aw0`/`m_w`; 19 structured variants fail overlap on `g_axi csr`; one lanegrid candidate overlaps `ch1`/`ch0`. |
| PR #15 `35fe122` | 25 | Five basic variants fail `hd0`; four lanegrid candidates overlap `ch1`/`ch0`; 16 structured variants progress past the earlier `g_axi csr` group overlap and fail later on `aw0` (15) or `aw1` (one). |

This is concrete feasibility progress on the unchanged IR: the structured candidates no longer stop at the prior `g_axi csr` group-overlap check and reach address-write routing. It is not a completed layout, connection-integrity pass, visual improvement, or design-quality acceptance. The recurring `hd0` and `aw0` routes still block every automatic solution.

## Decision and follow-up

- Automatic generation: **FAIL / no feasible placement**.
- Candidate change: **improves the observed structured-candidate progression past `g_axi csr` overlap**.
- Image quality / operation overlays: **NOT REVIEWED**, because no image exists.
- Circuit/protocol correctness: **UNVERIFIED**, synthetic proposal only.

Next acceptance: render the unchanged 64-instance IR, then independently verify descriptor/AGU, both channels, AXI AW/W/B and AR/R paths, outstanding-ID ordering, retire/writeback and interrupt behavior against the saved readback. Preserve the existing eight readback questions and operation-view requirements. Do not treat the changed failure signature as a visual pass.
