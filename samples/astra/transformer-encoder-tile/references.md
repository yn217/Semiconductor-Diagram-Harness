# Source notes and transfer boundary

## Transformer computation structure

- Vaswani et al., [Attention Is All You Need](https://arxiv.org/abs/1706.03762), NeurIPS 2017, Fig. 1 and §3: the encoder layer contains multi-head attention and position-wise feed-forward sublayers, with residual connections and layer normalization around each sublayer. This is the algorithmic ordering reference, not a hardware microarchitecture.
- Yang and Su, [EFA-Trans: An Efficient and Flexible Acceleration Architecture for Transformers](https://www.mdpi.com/2079-9292/11/21/3550), *Electronics* 11(21), 3550 (2022), §§2.1, 3.1–3.4: the described accelerator uses AXI-fed off-chip data, on-chip Q/K/V and intermediate buffers, a configurable matrix-computation array, softmax and LayerNorm blocks, output-stationary reuse, pipelined arithmetic, and scheduling across transformer workloads. The paper also describes optional sparse preprocessing and a design-specific optimization for K transposition.

## What this fixture adopts

The fixture evaluates an encoder sublayer pipeline with a shared tiled matrix engine, dedicated per-head Softmax blocks, a reused LayerNorm block, DMA, and banked scratchpad. These resource classes and data dependencies are motivated by the references above.

## What this fixture does not inherit

The fixture is not EFA-Trans RTL, does not implement its sparse preprocessing or its K-buffer transpose scheme, and does not inherit its published FPGA performance, pruning results, or latency. Its head count, tensor dimensions, INT16 fixed-point formats, engine parallelism, SRAM sizes, scheduler behavior, and all cycle estimates are synthetic harness assumptions. No RTL or numerical-accuracy claim is made.
