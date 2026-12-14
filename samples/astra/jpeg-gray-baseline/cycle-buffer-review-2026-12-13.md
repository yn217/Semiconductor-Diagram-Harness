# JPEG cycle-stepped buffer review — 2026-12-13

## Result

The proposed finite buffer inventory was exercised in a per-cycle service and ownership model. The model accepts the full 1920×1080 frame, moves each 8×8 block through stripe gathering, transform/quantization, entropy service, and a 512-word output FIFO, then drains the scan payload. It uses the conservative 418-byte/block envelope, a maximum 32-bit output word per cycle, and ready/valid source holding with one pending pixel.

| Scenario | Cycles to accept and drain | Modeled fps | Input stalls | Full-FIFO stalls | FIFO peak | 60 fps budget |
|---|---:|---:|---:|---:|---:|---|
| Target input, output always ready | 4,188,120 | 59.6927 | 0 | 0 | 1/512 words | Miss by 21,453 cycles |
| Target input, output ready 85% | 4,192,566 | 59.6294 | 0 | 519,178 | 512/512 words | Miss by 25,899 cycles |
| Target input, output ready 75% | 4,563,115 | 54.7871 | 358,933 | 1,133,316 | 512/512 words | Miss by 396,448 cycles |
| Peak 1 pixel/cycle input, output always ready | 3,415,543 | 73.1948 | 1,306,546 | 0 | 1/512 words | Meets the single-frame budget, with input backpressure |

The 60 fps frame budget is 4,166,666.667 cycles. Under the modeled target-input, always-ready case, input completes before the tail of the final stripe is fully processed; the resulting frame drain is about 0.515% over budget. The 75%-ready case fills the output FIFO and propagates stalls to the input. The proposed throughput therefore needs more than average stage-rate arithmetic: final-stripe latency and sustained backpressure must be included.

## Reproduction

From repository root:

```powershell
node samples/astra/jpeg-gray-baseline/cycle-buffer-model.mjs
```

Machine-readable output is [`cycle-buffer-model-results.json`](cycle-buffer-model-results.json).

## Model contract and limits

- Stripe readiness follows raster order: a block becomes readable once the final row of its 8-row stripe has received the block's eight samples. The reader gathers at one sample/cycle (64 cycles/block), matching the existing budget.
- Stripe SRAM can be read while a different row bank is written. Same-bank collision behavior and actual macro porting are unspecified and unmodeled.
- The shared transform/quantize service is 32 cycles/block. The entropy compute budget is 70 cycles/block; it overlaps output serialization, which emits at most one 32-bit word/cycle. These are proposal values, not measured implementation timings.
- Two tile buffers, two coefficient buffers, two stripe banks, and 512 36-bit output FIFO words are taken from `resource-table.json`. A coefficient bank is held until the modeled scan payload is serialized.
- Output readiness is always true, 17/20 cycles, or 15/20 cycles. A target-rate source holds one pending beat stable during backpressure; no unbounded input queue is assumed.
- All scan blocks are assigned the worst-case 418-byte envelope. This is deliberately conservative and may not be attainable by legal coefficient blocks. Marker bytes, exact Huffman symbols, output lane order, FSM handshakes, FDCT drain, quant-table accesses, and inter-stripe SRAM collision timing are omitted.
- This is a cycle-stepped architecture proposal model, not RTL simulation, formal proof, or conformance evidence. The throughput warning is conditional on the stated reader schedule and must be checked against the final resource/port architecture.

## Required design decision

Do not claim the 1080p60 requirement from the 104.5-cycle steady-state service estimate alone. The design must either demonstrate frame completion within 4,166,667 cycles under the specified readiness/input contract, or update the architecture/requirements to support inter-frame overlap safely and then demonstrate a sustained two-frame rate. Include marker serialization, exact SRAM ports and ownership, finite queues, and an independently derived legal entropy corpus. The single-frame R11 rule (no next frame before EOI acceptance) makes tail drain part of the current frame interval unless it is explicitly redesigned.
