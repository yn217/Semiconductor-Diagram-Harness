# JPEG grayscale operation scenarios

Proposal-level expected values only; no simulation has been run. The selected luminance Huffman tables are the typical examples in T.81 Annex K.3 and K.5.

## JG-T01: neutral 8×8 block

Input one 8×8 block with all pixels 128; default T.81 Annex K.1 luminance quantizer; DC predictor starts at 0; no restart marker; output continuously ready.

1. Level shift produces 64 zeros; both FDCT passes and quantization produce 64 zeros.
2. DC difference is 0, category 0, whose Annex K.3 typical luminance code is 00.
3. AC tail is all zero; Annex K.5 EOB symbol 0x00 uses code 1010.
4. Entropy bits are 001010. Pad the final byte with one bits: 00101011 = 0x2B. This byte is not stuffed.
5. Header order is SOI, DQT, SOF0, DHT, SOS; width and height are both 8 and component count is one; EOI follows the scan.

The byte expectation depends on selected tables and the one-bit end padding rule. Verify exact marker syntax with T.81 and an independent decoder before promoting this vector.

## JG-T02: AC run/size and ZRL

Inject a post-quantizer block: DC=0; zig-zag AC positions 1..16 zero; position 17 is +1; positions 18..63 zero. Expected symbols: DC category 0, one ZRL, AC run/size 0/1 with positive amplitude bit 1, then EOB. This tests the run counter at exactly 16; it does not test FDCT.

The generated reference stream is [`golden-vectors/JG-T02-ZRL-run16-8x8.jpg`](golden-vectors/JG-T02-ZRL-run16-8x8.jpg), entropy bytes `3F C9 AF` using the selected tables. It was decoded by Pillow 10.4.0 as an 8×8 grayscale JPEG. This validates reference syntax and symbol serialization only; the injected coefficients are not produced by the proposed FDCT/quantizer.

## JG-T03: DC differential state

Inject consecutive quantized DC values 5, 5, -2 in one scan, all AC zero. Expected differences are 5, 0, -7. Predictor resets to zero at a new scan/frame and is not shared with another component.

## JG-T04: byte stuffing

Inject a baseline-legal quantized coefficient block at the entropy input that produces entropy byte FF followed by more scan bytes. The deterministic reference vector in [`golden-vectors/JG-T04-entropy-ff-stuffed-8x8.json`](golden-vectors/JG-T04-entropy-ff-stuffed-8x8.json) produces eleven FF bytes; the stored JPEG scan contains eleven FF 00 pairs and Pillow decodes it. Marker bytes from the marker sequencer remain outside the entropy stuffing path. This vector checks entropy serialization with injected coefficients, not FDCT reachability.

## JG-T05: output backpressure

Stall output during header bytes, an entropy FF/00 pair, and the final partial 32-bit word. Valid, data, and enables stay stable; after resume, no byte is lost, duplicated, reordered, or inserted, and EOI occurs once.

## JG-T06: padded edge

Set width=9, height=9 and pixel P(x,y)=x+16y. Replicate x=8 for padded columns 9..15 and y=8 for padded rows 9..15. SOF0 still declares 9×9. Check no unwritten stripe location is consumed.

## JG-T07: target throughput

For 1920×1080 at 60 fps, expect 2,073,600 accepted pixels and 32,400 blocks/frame, at 1.944 million blocks/s average. Compressed byte count is content-dependent. Record input/output stalls and buffer occupancy; report the input corpus with throughput.

## JG-T08: constant nonzero block and quantized DC

Input one 8×8 block with every pixel 130, the T.81 K.1 quantizer, and zero DC predictor. The declared Q15 matrix should produce DC approximately 16 and all AC coefficients zero; Q[0,0]=16 therefore yields quantized DC +1. Expected entropy symbols are DC category 1, positive amplitude bit 1, then EOB. With the selected K.3/K.5 tables the entropy bits are 010 1 1010 = 01011010, byte 5A. A reference JPEG vector should decode to 8×8 samples all equal to 130. This vector checks a nonzero DCT/quantizer path; it does not replace fixed-point comparison against an independent FDCT.

