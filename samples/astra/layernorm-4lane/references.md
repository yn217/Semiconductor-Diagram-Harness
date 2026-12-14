# LayerNorm architecture references

1. Cha et al., “Hardware Accelerator for Approximation-Based Softmax and Layer Normalization in Transformers,” *Electronics*, 14(12), 2337, 2025. <https://www.mdpi.com/2079-9292/14/12/2337>
   - Used only to ground the high-level operation/resource vocabulary: mean/variance, normalization, affine transform, processing-element array, accumulation, and square-root/division hardware. The cited architecture includes configurable/shared resources and approximation choices; this sample does not claim to reproduce it.
2. “Accuracy-preserving Layer Normalization Approximations for Efficient Transformer Hardware Accelerators,” IEEE ISCAS 2025. <https://ieeexplore.ieee.org/document/11044257/>
   - Abstract-level support for the sequential dependency between statistics and normalization and for a pipelined pairwise-variance alternative. This sample instead explicitly proposes a stored-row centered-variance pass to keep its own arithmetic definition clear.
3. Ba et al., “Layer Normalization,” arXiv:1607.06450. <https://arxiv.org/abs/1607.06450>
   - Functional definition: compute per-example/per-layer mean and variance, normalize, then apply learned scale and bias. The hardware schedule and fixed-point choices here are independent assumptions.

## Evidence limits

The architecture is a synthetic test fixture. Paper abstracts/high-level descriptions do not validate its exact widths, epsilon, rounding, inverse-square-root approximation, SRAM behavior, handshake FSM, throughput, or timing. Those values are explicitly proposed for this evaluation and must not be reported as measured or paper-derived.
