# DMA2 Operation IR through Agent Core

This fixture exercises the standard Agent Core loop on the existing DMA2 Circuit IR: read/analyze/measure, apply a saved Layout Plan, validate, compile the reference-model trace into Operation IR, and render one event over the candidate's frozen layout.

## Reproduce

Run from the repository root in PowerShell:

```powershell
$root = Join-Path $env:TEMP ('dma2-agent-overlay-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$run = Join-Path $root 'run'
node harness/cli.js agent examples/dma2 $run --model fixture --script examples/dma2/model/agent-operation-script.json --max 3 --max-calls 10
```

The CLI exits with code 1 because the base candidate fails `LAY-002`. That failure is expected for this fixture and means the diagram is not accepted. The run still writes the candidate and the `operation_overlay` step completes with `OK`; its image is under `candidates/001-dma2-agent-overlay/operation-overlays/dma2-write-pair-cycle_0/`.

`agent-layout-plan.json` preserves the 18 block centers from an existing generated DMA2 layout so the plan is replayable. It is not a layout-quality improvement. `agent-operation-script.json` drives the normal fixture-model interface in Agent Core; no temporary one-off drawing script is involved.

## Evidence

- `base-run/` and `cycle_0/` preserve the rendered candidate, validation, Operation IR, and image from a successful Agent Core invocation.
- The trace is produced by `examples/dma2/model/run-reference-model.mjs`. It is explicitly a reference model, not RTL simulation or a complete DMA model.
- The event records `write_arbiter` grant `ch0`, pair lock, one beat remaining, waiting channel `ch1`, and `write_command_fifo` level 1. The overlay highlights `beat0` and `send`, while the inactive channel path is subdued.
- The saved Operation IR hash is `05f422504b6c25a5b053da9c3cc46761d34253701fc138aefdfb9691587ad19d`. The existing `write-pair/cycle_0` view has the same Operation IR hash but a different base layout (`cf1e...` vs. `d948...`) and diagram (`e4c0...` vs. `9773...`). This demonstrates that the trace-to-IR mapping can be reused after a layout change.
- Both base diagrams remain quality failures. The new Agent Core candidate has validation status `FAIL` with `LAY-002`; the overlay pipeline result does not constitute visual acceptance.

The committed images are execution evidence. An independent image-only review was not performed in this run.
