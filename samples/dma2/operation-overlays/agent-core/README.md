# DMA2 Operation IR through Agent Core

This fixture exercises the standard Agent Core loop on the existing DMA2 Circuit IR: read/analyze/measure, apply a saved Layout Plan, validate, compile the reference-model trace into one cached Operation IR, and render four events over the candidate's frozen layout.

## Reproduce

Run from the repository root in PowerShell:

```powershell
$root = Join-Path $env:TEMP ('dma2-agent-overlay-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$run = Join-Path $root 'run'
node harness/cli.js agent examples/dma2 $run --model fixture --script examples/dma2/model/agent-operation-script.json --max 12 --max-calls 20
```

The CLI exits with code 2 (`BLOCKED`): the candidate has no MUST failures, but checks remain unimplemented and Agent Core has no review for every event. Four `operation_overlay` steps complete with `OK`; their images are under `candidates/001-dma2-agent-overlay/operation-overlays/dma2-write-pair-cycle_0` through `cycle_3`.

`agent-layout-plan.json` preserves 18 block centers and 38 port-side/order assignments inferred from an existing generated DMA2 layout. Preserving port assignments avoids a `LAY-002` detour seen when only centers were replayed (`ack1>c1.ack`, 577 px vs. 431 px direct). The plan executor still computes new routes; it does not restore the original route geometry. `agent-operation-script.json` drives the normal fixture-model interface in Agent Core; no temporary one-off drawing script is involved.

## Evidence

- `base-run/` preserves the rendered candidate and validation. `cycle_0/`–`cycle_3/` preserve each event's manifest, the cached Operation IR, and image from a successful Agent Core CLI invocation. All four manifests record the same base hashes and `placement_recomputed: false`.
- The trace is produced by `examples/dma2/model/run-reference-model.mjs`. It is explicitly a reference model, not RTL simulation or a complete DMA model.
- The event records `write_arbiter` grant `ch0`, pair lock, one beat remaining, waiting channel `ch1`, and `write_command_fifo` level 1. The overlay highlights `beat0` and `send`, while the inactive channel path is subdued.
- All four time points are emitted through the same operation ID and cached Operation IR; their event IDs are `cycle_0`–`cycle_3` and each keeps the same frozen candidate geometry.
- The saved Operation IR hash is `05f422504b6c25a5b053da9c3cc46761d34253701fc138aefdfb9691587ad19d`. The existing `write-pair/cycle_0` view has the same Operation IR hash but a different base layout (`cf1e...` vs. `4f45...`) and diagram (`e4c0...` vs. `2e5d...`). This demonstrates that the trace-to-IR mapping can be reused after a layout change.
- The Agent Core candidate passes `LAY-002` and has zero MUST failures, but overall validation remains `BLOCKED` due to unimplemented checks. The overlay pipeline result does not constitute visual acceptance.
- The latest `cycle_0` PNG was independently reviewed in an image-only context (`reviews/dma2-agent-core-cycle_0-final.review.json`, preview SHA-256 `6e0ea9580d2e0a7efb8bb02875e2179e41bd66556caf569afa8b72570ee9f336`): verdict `approve`, q1–q4 yes. The reviewer noted minor source-origin and crossing clutter; this is one event review, not approval of all four states or of the base drawing.

The committed images are execution evidence. The NoC event images have not yet received an independent image-only review.
