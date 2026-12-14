# Four-lane, 128-value LayerNorm engine

Status: synthetic accelerator proposal for diagram-harness evaluation; not RTL-verified and not a golden design. Revision `ln4x128-v1`.

## Purpose and reference boundary

This fixture represents a four-lane LayerNorm datapath with a stored activation row, mean accumulation, a centered second pass for variance, a shared inverse-square-root unit, and a four-lane affine output stage. Published hardware work identifies the sequential dependency between statistics and normalization, and discusses dedicated or shared square-root/reciprocal hardware; see [Hardware Accelerator for Approximation-Based Softmax and Layer Normalization in Transformers, Electronics 14(12), 2025](https://www.mdpi.com/2079-9292/14/12/2337) and [Accuracy-preserving Layer Normalization Approximations for Efficient Transformer Hardware Accelerators, ISCAS 2025](https://ieeexplore.ieee.org/document/11044257/).

Those references motivate the resource classes and dependency, not this exact design. The three-pass schedule, widths, four-lane parallelism, epsilon, rounding, saturation, and single shared inverse-square-root engine are explicit evaluation assumptions here. No published implementation result or accuracy claim is inherited.

## Proposed function and schedule

- Normalize one 128-element vector (one token/channel group) at a time. Four signed activations are accepted per beat, so each pass uses 32 beats.
- Phase 1 stores the 128 inputs in four 32×16-bit lane SRAMs and accumulates the signed sum. The mean is `round_even(sum / 128)` in raw Q5.10 units.
- Phase 2 rereads the stored row, subtracts the completed mean in four lanes, squares each centered value, reduces four squares per beat, and accumulates 128 squares. The variance is `round_even(sum((x-mean)^2) / 128)` in Q10.20. This centered second pass avoids using the cancellation-prone raw-moment identity `E[x²] - E[x]²`.
- Add fixed epsilon `2^-10` in Q10.20, then compute one shared inverse standard deviation. The proposed unit returns unsigned Q6.10 using round-to-nearest-even. Its approximation implementation, error bound, latency, and zero/underflow behavior require independent design review; this fixture does not claim numerical implementation accuracy.
- Phase 3 rereads the row, subtracts mean, multiplies by the shared inverse standard deviation, rounds to signed Q5.10, then applies per-element `gamma` and `beta` through four affine MAC lanes. Coefficients are supplied by an external parameter memory interface in the same lane order. Four output registers hold data during backpressure.
- A single row sequencer runs the phases sequentially. The row SRAM is not overwritten until output retirement. `start` begins one row; `done` asserts after the final output handshake. There is no inter-row overlap in v1.

## Numeric contract

| Quantity | Representation | Width / rule |
|---|---|---|
| Input, gamma, beta, output | signed Q5.10 | 16 bits; clamp/saturate where stated |
| Sum of 128 input raw values | signed raw Q5.10 sum | 23 bits |
| Mean | signed Q5.10 | divide raw sum by 128, round-even |
| Centered activation | signed Q6.10 | 17 bits |
| Centered square | unsigned Q12.20 | 34 bits |
| Sum of 128 centered squares | unsigned Q19.20 | 41 bits |
| Variance | unsigned Q12.20 | 32-bit result after divide by 128, round-even |
| Epsilon | Q10.20 | fixed `2^-10` |
| Inverse standard deviation | unsigned Q6.10 | 16 bits; `round_even(2^20 / sqrt(variance_raw + epsilon_raw))` |
| Scaled centered value | signed Q12.20 intermediate | 34 bits, rounded to signed Q5.10 |
| Affine output | signed Q5.10 | `sat16(round_even(norm_raw*gamma_raw/2^10) + beta_raw)` |

The input Q5.10 range is approximately `[-32, 32)`. Widths are selected for the declared finite input range and row size; checker arithmetic asserts bounds for the generated corner vectors. The inverse-square-root unit is modeled by this reference equation only; its hardware approximation remains unspecified.

## Cycle and handshake contract

- `start` is accepted only while idle. `x_valid/x_ready` transfers one four-value beat in the input phase. Each phase counts 32 beats and resets the shared five-bit row address at phase boundaries.
- Mean accumulation consumes the same accepted beat written to the activation SRAM. Variance and normalization phases wait for the preceding phase's completed state; there is no reading and writing of an active row simultaneously.
- `coef_valid/coef_ready` is a four-lane coefficient beat handshake. The source holds gamma/beta stable while valid and not ready. A coefficient beat is accepted only when the corresponding normalized beat is held and an output slot is available.
- `y_valid/y_ready` follows ready/valid hold behavior. Output data and valid remain stable during a stall. The row storage remains owned until all 32 output beats retire.
- Reset is synchronous active-low for state elements. Reset cancels the in-flight row; restart requires a new `start`.

The FSM encoding, inverse-square-root microarchitecture, SRAM collision semantics, exact cycle latency, and formal CDC/timing behavior are not specified. `phase_ctrl` is an abstract sequencer, not a verified RTL block.

## Expected structure and review

The Circuit IR has 59 resources and explicit independent Nets. It includes four activation SRAM lanes, independent mean and variance reductions/accumulators, four centered-square lanes, one shared inverse-square-root resource, four normalization lanes, four affine MACs, and four stallable output registers. The row address is shared across the four SRAMs; the mean and inverse-standard-deviation values are broadcast to the four corresponding lanes.

Review the generated PNG for these relationships, numeric widths, storage reuse across three passes, the shared scalar inverse-square-root path, and four parallel affine lanes. Do not accept an image that reduces the design to a single left-to-right chain or hides the repeated lane structure. Review all operation overlays against the same base placement.

## Reproduction

```sh
node samples/astra/layernorm-4lane/build.mjs
node samples/astra/layernorm-4lane/check.mjs
node harness/cli.js generate samples/astra/layernorm-4lane runs/astra-layernorm4-<engine-revision> --auto
```

No golden or production claim is made until the fixed-point contract, inverse-square-root accuracy/latency, FSM ownership, and generated diagrams receive independent review.
