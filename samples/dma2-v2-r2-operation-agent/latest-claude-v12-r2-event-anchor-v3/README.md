# DMA2 frozen-base Operation Overlay v3

This Agent Core replay uses the tracked Claude-authored direct SVG and the same generic JSONL Operation IR as v2. It adds a `STEP index` legend and a separate 0.78-opacity copy of base SVG text labels while retaining the 0.32-opacity frozen base layer.

Reproduce:

```powershell
node harness/cli.js agent examples/dma2-v2-r2 samples/dma2-v2-r2-operation-agent/latest-claude-v12-r2-event-anchor-v3 --method direct --model fixture --script examples/dma2-v2-r2/model/agent-operation-script.json --max 2 --max-calls 20
```

The base geometry remains frozen. The CLI verdict is `BLOCKED` because fixture generation is not a live AI result and the Agent Core reviewer is not configured. Independent image-only review of `cycle_2` is saved as `review-cycle2.txt` and returned `CHANGES`: the route is visible, but the selected queue entry remains weakly connected to the route; base labels remain too faint; the event number is still not clearly tied to a selected event; and explanatory text is too small. Thus the SVG text-copy implementation did not produce an accepted visual result and needs investigation in the SVG-to-PNG path before claiming it works.

Regression tests currently cover `STEP index` legend content and the added SVG text layer, but those structural assertions do not prove the labels are rendered at the expected contrast. The other four v3 cycle images have not yet received independent review.
