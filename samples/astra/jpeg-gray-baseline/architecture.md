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

One shared 8-point FDCT processes eight vectors for the first dimension into transpose storage, then eight orthogonal vectors for the second dimension. It accepts one vector per cycle; a block consumes 16 vector issues plus pipeline drain. It is not two duplicated DCT engines. Quantization is eight lanes because one second-pass vector contains eight coefficients. The block buffer then serializes coefficients in zig-zag order to entropy coding.

For each entropy symbol, DC difference uses the previously coded quantized DC from this component; AC run/size coding emits ZRL for each 16-zero run before a nonzero and EOB for a zero tail. Huffman and amplitude bits enter the bit packer. A completed entropy byte FF emits a stuffed 00; marker bytes use a separate path. The output packer groups up to four ordered bytes and enables only valid lanes on a final partial word.

Output backpressure propagates from the output FIFO through entropy, coefficient buffering, transform scheduling, and stripe ownership. No stage advances state past an unaccepted beat.

## Alternatives

| Alternative | Tradeoff |
|---|---|
| Separate row and column DCT engines | Higher throughput and simpler scheduling, but duplicates arithmetic not required for the stated target. |
| Iterative scalar DCT | Smaller arithmetic core, but increases transform service time and scheduling complexity. |
| Full-frame SRAM | Simplifies raster addressing but uses far more storage than two eight-row stripes. |
| RGB 4:2:0 front end | Common camera profile, but requires color transform, chroma sampling, MCU buffering, and three component predictors. Deferred as a separate design, not silently omitted here. |
| Runtime Huffman table optimization | Adapts to image statistics but requires a histogram pass/frame buffering and table generation. Fixed selected tables support reproducible first evaluation. |

## Unresolved arithmetic boundary

The architecture selects an integer Loeffler-family FDCT candidate. A reference integer implementation documents 12 multiplies and 32 additions/subtractions per 1-D transform, but that is not a normative requirement. Fixed constants, Q format, intermediate widths, shifts, overflow, and rounding are unresolved. Do not infer numeric accuracy from this block diagram.

