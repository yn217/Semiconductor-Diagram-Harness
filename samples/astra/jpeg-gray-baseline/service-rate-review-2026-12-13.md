# JPEG service-rate review — 2026-12-13

## Finding

The prior throughput model used 70 cycles/block (entropy symbol service) as the slowest stage, but its own conservative output bound is 418 stuffed bytes/block and its output interface accepts four bytes/cycle. The output service therefore requires 104.5 cycles/block, making it the limiting stage in that bound.

At the stated 1080p60 target, the average budget is 128.6008 cycles/block. The conservative service interval yields 0.812592 utilization and an analytical ceiling of 73.84 frames/s. It therefore retains nominal headroom for 60 fps, but the headroom is materially smaller than the previously reported 0.544361 utilization. Continuous one-pixel-per-cycle ingress still requires backpressure.

The proposed output FIFO in `resource-table.json` is 512 words × 36 bits (32 data bits plus four byte enables), or 2,048 data bytes. One 418-byte block envelope fits with 1,630 bytes remaining. This does not prove multi-block burst tolerance because marker bytes, producer timing, FIFO occupancy at burst start, and ready-low duration are not modeled.

This is a targeted arithmetic audit of the model, not cycle simulation. The 418-byte bound may not be achievable by a legal block under the chosen Huffman tables, and the report does not establish FIFO depth, marker overhead, simultaneous buffer ownership, or stall propagation. The circuit remains BLOCKED pending those checks and independent design review.

## Reproduction

From repository root:

```powershell
node samples/astra/jpeg-gray-baseline/buffer-service-check.mjs
```

Expected key results: `output_service_cycles_per_block_at_stated_worst_case = 104.5`, `target_utilization_at_stated_worst_case = 0.812592`, and `target_frame_rate_supported_by_stated_worst_case ≈ 73.8378`.

## Classification and follow-up

- Confirmed arithmetic/model omission: the stated output service was absent from the `steady_state_interval_cycles` calculation.
- Not confirmed: whether a legal coefficient block reaches the byte bound, and whether the actual entropy stage produces a one-block burst or a more distributed stream.
- Required next: build a small cycle-level ready/valid ownership model with finite stripe/tile/coefficient/output capacities; derive actual entropy byte vectors including FF stuffing and partial words; then update the service interval from measured stage behavior.
- No Circuit IR or diagram was created; no harness code was modified.
