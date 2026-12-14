# DMA2 pair-lock backpressure through Agent Core

This run exercises the generic trace compiler and frozen-base Operation Overlay with a two-channel DMA2 write-pair contention scenario. It emits five event images from one JSONL trace and one cached Operation IR.

## Reproduce

From the repository root:

```powershell
$tag = [guid]::NewGuid().ToString('N')
$input = Join-Path $env:TEMP "dma2-operation-input-$tag"
$out = Join-Path $env:TEMP "dma2-operation-agent-$tag"
Copy-Item examples/dma2 $input -Recurse
Copy-Item samples/dma2/operation-overlays/agent-core-pair-lock-backpressure-compact/candidates/001-dma2-agent-overlay (Join-Path $input 'candidate-base') -Recurse
node examples/dma2/model/run-pair-lock-backpressure-model.mjs (Join-Path $input 'model/pair-lock-backpressure-trace.jsonl')
node harness/cli.js agent $input $out --model fixture --script examples/dma2/model/agent-operation-script-pair-lock-adopt.json --max 12 --max-calls 22
```

The fresh Agent Core run adopts the saved candidate from `candidate-base`, validates it, and renders all five event states. It does not call the plan executor. The final process exit code is 2 (`BLOCKED`) because this reproduction uses the fixture designer and supplies no Agent Core reviewer; the overlay steps should still complete successfully. The saved base remains the source of the published sample images and independent visual review.

The bounded reference scenario assumes round robin initially selects channel 0, both channels request a pair, the sink stalls for one cycle between beats, and the lock is retained until beat 2 is accepted. The trace is a reference model, not RTL simulation. The model includes arbiter grant/owner/lock, waiting channel, FIFO occupancy, stall/backpressure, per-Net held/waiting state, and explicit source Port references. The bindings map those stable IDs to DMA2 Circuit IR objects; there is no name-based guessing.

## Saved result

`candidates/001-dma2-agent-overlay/operation-overlays/` contains `cycle_0` through `cycle_4`, each with SVG, PNG, Operation IR, and a manifest. All five manifests use the same layout and diagram hashes; geometry modification, placement recomputation, and routing recomputation are all false.

The Agent Core run verdict remains `BLOCKED`: fixture output is not a live AI result, and that run did not include an independent reviewer. A separate ephemeral, read-only Codex CLI image-only review approved the refreshed `cycle_1` PNG; its exact image hash and findings are in [the review record](reviews/cycle_1-codex-image-only-review-r3.json). An earlier Claude review attempt hit the session limit; its failure record is retained [here](reviews/cycle_1-review-attempt.json). Image approval covers visual readability only. This is not a production-quality or RTL correctness claim. The model encodes explicit assumptions; it does not establish that the RTL implements this exact schedule.

The event caption stays compact so the state summary does not dominate or push down the frozen circuit. It shows sequence, time, stall/backpressure, arbiter lock/grant, and FIFO occupancy; full event values, status details, and Port/Net references remain in the saved Operation IR.

![DMA2 cycle 1 operation overlay](candidates/001-dma2-agent-overlay/operation-overlays/dma2-pair-lock-backpressure-cycle_1/overlay.png)
