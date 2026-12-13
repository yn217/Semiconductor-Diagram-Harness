# JPEG grayscale baseline encoder architecture proposal

**Design status:** proposed and not independently approved. No Circuit IR or diagram is created until the design blockers in design-review.json are resolved.

## Hierarchy

- JpegGrayEncoder
  - FrameIngress: ready/valid capture, frame and row counters, edge replication, two ping-pong stripes, block scheduler
  - Transform: eight-lane sample/level-shift registers, shared pipelined 8-point integer FDCT, 8×8 transpose storage, two-pass controller
  - QuantizeAndScan: quantizer table RAM, eight signed quantization lanes, 64-coefficient block buffer, zig-zag scanner
  - Entropy: DC predictor/difference/category, AC zero-run/category/EOB/ZRL, luminance DC/AC Huffman lookup, amplitude-bit generator
  - ContainerAndOutput: marker sequencer, bit packer, entropy-only byte stuffer, scan/marker arbitration, 32-bit output FIFO

## Physical and dataflow intent

Stripe SRAM is the dominant physical resource. Keep each row bank beside its address/control logic and place the block reader beside transpose storage. The DCT datapath sits between transpose storage and quantization. Entropy state stays near coefficient scan and the output FIFO; marker generation sits at the interface edge. These are relational constraints, not fixed coordinates.

One shared 8-point FDCT processes eight vectors for the first dimension into transpose storage, then eight orthogonal vectors for the second dimension. It accepts one vector per cycle; a block consumes 16 vector issues plus pipeline drain. It is not two duplicated DCT engines. The selected design proposal is a fully unrolled 8×8 Q15 coefficient matrix per 1-D pass (64 constant multipliers and 56 adders), pipelined across four sum stages. The first pass retains a Q16 intermediate without rounding; the second pass rounds once to Q16 before quantization. Exact coefficients and width bounds are in fdct-profile.json. This is intentionally audit-friendly, not area-optimized. Quantization is eight lanes because one second-pass vector contains eight coefficients. A pair of 8×8 pixel tile buffers allows the reader to fill one block while Transform consumes the other. Two quantized coefficient banks allow Entropy to scan one block while QuantizeAndScan writes the next.

For each entropy symbol, DC difference uses the previously coded quantized DC from this component; AC run/size coding emits ZRL for each 16-zero run before a nonzero and EOB for a zero tail. Huffman and amplitude bits enter the bit packer. A completed entropy byte FF emits a stuffed 00; marker bytes use a separate path. The output packer groups up to four ordered bytes and enables only valid lanes on a final partial word.

Output backpressure propagates from the output FIFO through entropy, coefficient buffering, transform scheduling, and stripe ownership. No stage advances state past an unaccepted beat.

## Throughput budget and buffer boundaries

At the 1080p60 target, one frame has 2,073,600 samples and 32,400 blocks. The required average is 124.416 Mpixel/s and 1.944 million blocks/s, or about 128.6 core cycles per block at 250 MHz. The provisional pipeline budgets are 64 cycles to gather a block, 32 cycles for both FDCT passes plus quantization/drain, and 70 cycles for entropy symbol service. Under the conservative 418-byte/block scan envelope, a continuously-ready 32-bit output requires 104.5 cycles/block and is the analytical limiting stage; this corresponds to about 0.8126 utilization against the 128.6-cycle target interval and leaves less headroom than the entropy-only estimate. The separate cycle-stepped finite-buffer proposal model reports 4,188,120 cycles (59.6927 fps) for target-rate input with output always ready, missing the one-frame 60 fps deadline by 21,453 cycles. This result is conditional on the model assumptions and does not yet establish the final throughput of a verified design. The analytical service-rate estimate and the frame-completion model measure different things; neither is a substitute for RTL simulation and independent schedule validation. See [`service-rate-review-2026-12-13.md`](service-rate-review-2026-12-13.md), [`cycle-buffer-review-2026-12-13.md`](cycle-buffer-review-2026-12-13.md), and [`design-review.json`](design-review.json).

The uncompressed scan bound is conservatively 1 DC code (20 bits max) plus 63 AC code/amplitude pairs (26 bits each), plus up to seven pad bits: at most 209 bytes/block. Doubling that for worst-case byte stuffing gives 418 bytes/block, or 812.592 MB/s at target block rate. A continuously-ready 32-bit, 250 MHz output can accept 1 GB/s. Continuous one-pixel-per-cycle input does not satisfy this same worst-case output bound; input backpressure is required. See throughput-model.json for assumptions and arithmetic.

## Alternatives

| Alternative | Tradeoff |
|---|---|
| Separate row and column DCT engines | Higher throughput and simpler scheduling, but duplicates arithmetic not required for the stated target. |
| Iterative scalar DCT | Smaller arithmetic core, but increases transform service time and scheduling complexity. |
| Full-frame SRAM | Simplifies raster addressing but uses far more storage than two eight-row stripes. |
| RGB 4:2:0 front end | Common camera profile, but requires color transform, chroma sampling, MCU buffering, and three component predictors. Deferred as a separate design, not silently omitted here. |
| Runtime Huffman table optimization | Adapts to image statistics but requires a histogram pass/frame buffering and table generation. Fixed selected tables support reproducible first evaluation. |

## Arithmetic tradeoff

The earlier Loeffler-family candidate would use fewer arithmetic units, but its fixed-point schedule was not fully specified. This proposal chooses a direct matrix transform to make every coefficient, rounding point, width, and bound reviewable. The resulting arithmetic count is deliberately larger and needs area/timing comparison before any implementation choice is final. Do not infer numeric accuracy from the diagram alone.

