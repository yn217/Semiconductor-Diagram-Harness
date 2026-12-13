# Independent FDCT arithmetic review

## Scope and reproduction

- Design baseline: JPEG proposal at upstream main `8a59010`.
- Reviewed proposal: `FDCT-8X8-SEPARABLE-Q15-MATRIX-R1` in `fdct-profile.json`.
- Independent check implementation: [`fdct-independent-check.mjs`](fdct-independent-check.mjs); saved output: [`fdct-independent-check.json`](fdct-independent-check.json).
- Reproduce from repository root: `node samples/astra/jpeg-gray-baseline/fdct-independent-check.mjs`
- The check uses a direct two-dimensional double-precision cosine sum, independent of the proposed separable two-pass integer implementation, and compares all resulting coefficients after the declared Q16 and quantization rounding steps.

## Results

### Verified for the declared design

- All 64 Q15 entries exactly match independent recomputation using round-to-nearest, ties away from zero.
- All eight absolute-row sums match the profile.
- Triangle-inequality bounds recompute to 23,726,080 for pass one and 4,397,866,188,800 for the second-pass accumulator. The proposed signed 27-bit, 44-bit and rounded signed 28-bit storage widths fit those respective bounds.
- Tested corpus: all 256 constant 8×8 blocks; every one of 64 pixel positions at all 256 sample values over a neutral-128 background; and 2,048 deterministic full-range blocks. Total 18,688 blocks / 1,196,032 coefficients.
- Maximum observed absolute unquantized coefficient error was 0.04197693, at the DC term for an input block whose pixels are all 0 (centered samples −128), for this corpus.

### Quantization boundary finding

On the stated corpus, 140 quantized coefficients differ from directly quantizing the mathematical double-precision reference with the proposal's ties-away rounding. Of these, 135 are exact half-step cases under the mathematical transform; the remaining mismatches are at most 0.00016926 quantizer steps from a half boundary. Examples include constant sample 127/129 blocks: ideal DC is −8/+8 with quantizer step 16, exactly ±0.5, while the Q15 matrix's small coefficient error shifts the fixed result just inside the zero bin.

This is a precision finding, not by itself a T.81/T.83 failure. T.81 defines quantization as rounding to the nearest integer and states that combined FDCT/quantization accuracy requirements are specified in Part 2. The review has not run the normative T.83 generic encoder compliance vectors or established its acceptance threshold for this implementation. The five non-exact-half mismatches also require review against the normative test method. Do not claim conformance based on this corpus or the independent JPEG decoder vectors.

### End-to-end reference-path reachability vector

`golden-vectors/find-fdct-stuffed-ff-vector.mjs` deterministically searches legal 8×8 input samples using the declared Q15 two-pass transform, Q16 rounding and K.1 quantizer, then applies the selected Annex K Huffman tables. Search seed `0x51F15EED` reaches an entropy byte `FF` at attempt 24. The generated scan contains `FF 00`; the resulting baseline grayscale JPEG decodes in Pillow 10.4.0 as 8×8. An independent direct cosine-matrix double-precision calculation produces the same 64 quantized coefficients for this vector.

This closes the earlier *reference arithmetic reachability* gap for the stuffing example: `FF` is reachable from this declared transform/quantization path, not only from injected coefficients. It still does not test RTL or prove T.83 conformance, and one matching block does not resolve the broader boundary mismatches above. Reproduction and the full vector are recorded in [`golden-vectors/decoder-validation.md`](golden-vectors/decoder-validation.md) and the adjacent JSON.

## Reference basis

- T.81 Annex A.3.4 describes quantization as nearest-integer rounding and directs FDCT-plus-quantization accuracy requirements to Part 2: [ITU-T T.81 / ISO/IEC 10918-1 text](https://t.thedigitalwalters.org/Data/DigitalGalen/Documents/External/itu-t81.pdf).
- ISO/IEC 10918-2 specifies normative compliance tests for encoder DCT/quantization accuracy: [ISO official standard page](https://www.iso.org/standard/20689.html). The complete normative test vectors are not included in this repository or in this review.
- T.873 explains that sample encoder output is not a conformance proof and that compliance involves syntax constraints and maximum tolerable reconstructed DCT coefficient errors: [ITU-T T.873](https://www.itu.int/rec/dologin_pub.asp?id=T-REC-T.873-202106-S%21%21PDF-E&lang=e&type=items).

## Required next steps

1. Obtain or otherwise use the applicable T.83 Annex A/B generic encoder test vectors and implement their exact compliance procedure; record input, output, and pass threshold without substituting this custom corpus.
2. Resolve/document quantization tie behavior in the hardware contract and test negative as well as positive half-boundary cases. Do not silently change the rounding mode to make the custom comparison pass.
3. Validate all supported quantization-table values and prove the quantized coefficient width from the worst-case transform bound, including the DC differential range.
4. Extend entropy reference vectors to final partial-word byte enables and marker boundaries; compare exact output bytes and decode with independent software. The current fixed-point reference path now reaches one stuffed `FF` vector, while RTL stuffing and the serialized byte-enable contract remain unverified.
5. Complete cycle-level tile/stripe ownership and output-stall model before Circuit IR conversion. The area/timing/throughput figures remain proposal estimates.
6. Keep JPEG marked proposal/BLOCKED until an independent design review and system-level diagram review pass.

## Decision

The Q15 coefficient matrix and stated arithmetic width bounds are internally consistent for the reviewed equations. The finite numerical check is useful evidence but cannot close the normative FDCT accuracy blocker. JPEG remains design-only; no Circuit IR, generated diagram, or golden reference has been approved.
