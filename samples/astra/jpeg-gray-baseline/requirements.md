# JPEG grayscale baseline encoder: requirements draft

**Status:** concrete design proposal, not an accepted implementation reference. This describes a new virtual evaluation circuit, not existing RTL. Evaluation source commit: main 8a59010.

## Scope and target

- Encode one 8-bit grayscale component using the sequential baseline DCT/Huffman process in ITU-T T.81 / ISO/IEC 10918-1.
- One frame at a time; programmable width and height 1..4096; raster input with valid/ready, SOF, and EOL.
- Single 250 MHz clock domain. No pixel-clock CDC is implied.
- Workload target: 1920×1080 at 60 fps average (124.416 Mpixel/s); pixels may burst at one per cycle. Backpressure is allowed and no accepted pixel may be lost or reordered.
- Process 8×8 blocks; replicate the last valid sample for incomplete right/bottom edge blocks. Header dimensions remain the unpadded dimensions.
- 8×8 quantization matrix, entries 1..255. Reset/default content is the luminance example from T.81 Annex K.1; software may replace it only between frames.
- Use the typical luminance DC/AC Huffman tables from T.81 Annex K.3/K.5 and serialize their definitions in DHT. They are examples, not JPEG defaults.
- Marker order: SOI, DQT, SOF0, DHT (DC then AC), SOS, entropy scan, EOI.
- Out of scope for this benchmark: color, APP metadata, progressive and arithmetic coding, restart intervals, custom Huffman-statistics generation.

## Functional requirements

| ID | Requirement |
|---|---|
| JG-R01 | Transfer a raster pixel only when input valid and ready are both high. |
| JG-R02 | Preserve accepted pixels exactly once and in order across stalls and stripe-buffer swaps. |
| JG-R03 | Emit one grayscale baseline frame with valid marker fields and the configured original dimensions. |
| JG-R04 | Replicate right and bottom edges to complete 8×8 blocks; never consume unwritten SRAM data. |
| JG-R05 | Subtract 128 from unsigned samples before FDCT. Declare intermediate widths, scaling, overflow and rounding in the detailed design. |
| JG-R06 | Quantize to nearest integer of DCT coefficient divided by its positive quantizer. Declare deterministic tie handling and verify the accuracy against T.81 before claiming conformance. |
| JG-R07 | Scan coefficients in zig-zag order; reset DC prediction to zero at scan start. |
| JG-R08 | Encode DC differences and AC run/size values with the selected tables, including EOB and ZRL cases. |
| JG-R09 | Insert 00 after each FF byte in entropy data only. Marker bytes bypass stuffing. |
| JG-R10 | During output stall, hold valid, data, and byte enables stable. Preserve bit-buffer and marker/scan order. |
| JG-R11 | Do not start a new frame before EOI is accepted. Active-frame configuration-update behavior must be fixed before implementation. |
| JG-R12 | Expose accepted-pixel, completed-block, emitted-byte, and stalled-cycle counters for evaluation. |

## Performance

- Sustain at least 124.416 Mpixel/s average at 250 MHz for the 1080p60 workload when output is continuously ready.
- Complete at least 1.944 million 8×8 blocks/s under that workload.
- Do not claim fixed worst-case frame latency or content-independent output size. Report throughput with the input corpus and stall counters.
- Stripe capacity is two stripes × eight rows × maximum width. At width 4096 and 8-bit samples this is 65,536 bytes.

## Acceptance limits

A future golden reference requires fixed-point FDCT details, quantization tie policy, complete table bytes, marker lengths, padding rules, and independent decoder agreement. The diagram must preserve stripe banks, transpose storage, DCT arithmetic/pipeline, quantization, entropy state, and backpressure. This proposal proves neither JPEG conformance nor RTL correctness, synthesis feasibility, or timing closure.

