# DMA2 write-pair Operation IR replay

This artifact exercises the generic model-trace → Operation IR → frozen-layout overlay path on the existing two-channel DMA fixture.

## Evidence and limits

- `examples/dma2/model/run-reference-model.mjs` is an executable reference model of the fixture's documented two-beat write-grant lock. It verifies the channel-0 pair completes before the waiting channel-1 pair is served.
- It is not an RTL simulation, does not model AXI handshakes, and does not model the complete DMA controller.
- `examples/dma2/model/trace.json` is the deterministic model output; `operation-ir.json` contains explicit Circuit IR references and trace provenance/hash.
- The generated base candidate has validation status `BLOCKED` (run id `43257165dbb6`). These images demonstrate Overlay replay and fixed geometry; they do not establish base-diagram acceptance or visual quality completion.
- All four manifests record the same base layout and diagram hashes and `placement_recomputed: false`.

## Reproduce

Run from the repository root in PowerShell:

```powershell
$run = Join-Path $env:TEMP 'dma2-operation-run'
node harness/cli.js generate examples/dma2 $run
node examples/dma2/model/run-reference-model.mjs examples/dma2/model/trace.json
node harness/cli.js operation-ir $run examples/dma2/model/trace.json examples/dma2/model/bindings.json examples/dma2/model/operation-ir.json
node harness/cli.js overlay $run samples/dma2/operation-overlays/write-pair/cycle_0 examples/dma2/model/operation-ir.json --event cycle_0
node harness/cli.js overlay $run samples/dma2/operation-overlays/write-pair/cycle_1 examples/dma2/model/operation-ir.json --event cycle_1
node harness/cli.js overlay $run samples/dma2/operation-overlays/write-pair/cycle_2 examples/dma2/model/operation-ir.json --event cycle_2
node harness/cli.js overlay $run samples/dma2/operation-overlays/write-pair/cycle_3 examples/dma2/model/operation-ir.json --event cycle_3
```

`generate` currently emits a base run with status `BLOCKED` and exit code 2, but writes the frozen artifacts needed for this replay. The diagrams and four states are intended for renderer and data-flow verification only.
