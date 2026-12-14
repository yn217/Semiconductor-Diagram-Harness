# DMA2 frozen-base Operation Overlay v2

This run uses the tracked Claude-authored SVG/PNG in `examples/dma2-v2-r2/direct/top.svg` and one generic Operation IR compiled from `model/aw-w-trace.jsonl`. The Agent Core CLI emits one frozen-base overlay for each of `cycle_0` through `cycle_4`.

Reproduce from the repository root:

```powershell
node harness/cli.js agent examples/dma2-v2-r2 samples/dma2-v2-r2-operation-agent/latest-claude-v12-r2-event-anchor-v2 --method direct --model fixture --script examples/dma2-v2-r2/model/agent-operation-script.json --max 2 --max-calls 20
```

The five overlay manifests all reference base SVG SHA-256 `17639457cc4a257836b488ac5f46da1c98c8566fd903e37f769d240b593152dd`; `geometry_modified`, `placement_recomputed`, and `routing_recomputed` are false. The CLI result is `BLOCKED` because fixture generation is not a live AI result and no Agent Core reviewer was configured. The standalone image-only reviews below assess visual presentation only, not RTL behavior or connectivity.

## Independent image-only review

The five PNGs were reviewed individually in separate Codex CLI contexts using `gpt-6-luna`. Verdicts: `cycle_0 CHANGES`, `cycle_1 APPROVE`, `cycle_2 CHANGES`, `cycle_3 CHANGES`, `cycle_4 CHANGES`. Each response is saved as `review-cycleN.txt` beside this file.

Shared remaining findings: frozen base notes and labels are faint at this scale; some selected routes are crowded near `w_ord`/`w_mux`; the numbered route anchor can be confused with the `STEP n OF 5` caption because the caption identifies the selected event by label/time but does not name the anchor as that step index. Cycle 1 is the only image approved by the reviewer. Do not treat this run as a completed DMA2 visual-quality acceptance.

The implementation change underlying this run is generic: all data Nets in one event share a highlight color, one numbered anchor is emitted per event, participating resource outlines are separate, and the explanatory legend wraps to the drawing width. Targeted regression coverage is in `tests/operation-direct.test.js`.
