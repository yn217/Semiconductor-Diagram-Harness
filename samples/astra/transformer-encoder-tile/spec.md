# Transformer encoder accelerator tile — evaluation contract

Status: **architecture proposal; not RTL-verified, not a Golden, and not yet represented by Circuit IR.** The fixture expands the attention/FFN computation into actual storage, arithmetic, control, and interface resources. Do not replace it with a sequence of function boxes or reduce its stages to obtain a diagram.

## 1. Scope and design point

One dense Transformer encoder layer processes a 64-token sequence with `d_model=128`, two attention heads of `d_head=64`, and feed-forward width `d_ff=512`. The design targets inference only. The matrix engine is shared and scheduled across projection, attention-score, context, output-projection, and FFN matrix products; the two Softmax engines operate on separate head score rows. LayerNorm is one shared engine reused after attention residual addition and after FFN residual addition.

All values use signed INT16 Q5.10 for activations and weights, 32-bit signed multiplier products, and 40-bit signed partial sums/accumulators. The attention score is explicitly scaled by `1/sqrt(64)` and rounded/saturated to signed Q5.10 before Softmax. Softmax outputs use unsigned Q1.15. The exact approximations, rounding circuitry, saturation corner behavior, and accuracy bounds are **TBD**; the Circuit IR must mark these boundaries rather than implying bit-exact implementation.

## 2. Computation and sharing

The sequencer schedules these jobs through one shared matrix-computation array:

1. `Q=X·Wq`, `K=X·Wk`, and `V=X·Wv` projections.
2. For each head, `Scores=Q·Kᵀ`, score scaling, row max/subtract/exp/normalization, then `Context=Probabilities·V`.
3. Head concatenation and `Wo` output projection.
4. Residual addition with `X`, followed by LayerNorm over 128 channels.
5. `W1` projection from 128 to 512, ReLU, then `W2` projection from 512 to 128.
6. Residual addition with the post-attention LayerNorm result, followed by a second LayerNorm over 128 channels.

The two heads have separate Q/K/V partitions and Softmax state. Their score/context matrix jobs are sequenced on the shared matrix engine; they must not be drawn as concurrent engine instances. The heads may keep independent intermediate rows buffered. Both LayerNorm call sites share one physical LayerNorm engine and are serialized by the sequencer. Operation views must show this shared-resource reuse without duplicating the engine.

The matrix engine is one shared 8-lane INT16 MAC datapath with a 40-bit accumulator, a balanced 8-input reduction tree, product/accumulator state, and post-processing. One engine is intentionally shared across all projection, score, context, and FFN jobs; eight multipliers execute one dot-product tile in parallel. The engine performs output-stationary tiles; A and B operands are each delivered as one 8×16-bit vector from banked storage. The issue interval and supported tile sizes are synthetic assumptions and must be explicit in `resource-inventory.json`.

## 3. Storage and external interface

The accelerator reads the token block and weight tiles from external memory over one AXI4 master and writes the completed 64×128 output block. A DMA contains descriptor state, address generation, separate read/write queues, outstanding transaction tracking, and response retirement. AXI handshake signals are retained in Circuit IR even when hidden in the default datapath view.

On-chip storage must distinguish at least: input/residual ping-pong banks; per-head Q, K, and V banks; score-row and probability storage; context storage; FFN hidden activations; output storage; and weight-tile buffers. Q/K/V and score/probability data must not be collapsed into an unlabeled generic memory. The installed-capacity target is **339 KiB**, distributed as input/residual 32 KiB, per-head Q/K/V 48 KiB, score rows 2 KiB, probability 16 KiB, per-head context 16 KiB, merged context 16 KiB, FFN hidden 64 KiB, output 16 KiB, ping-pong weight tiles 128 KiB, and four 256-byte LayerNorm parameter banks (1 KiB). The current macro partition assigns one 8 KiB macro to each head's Q, K, and V matrix; two 8 KiB macros to each complete 64 × 64 probability matrix; and one 8 KiB macro to each complete per-head context matrix. The 2 KiB score store is tiled: each head owns two 512-byte stripes (score indices 0–31 and 32–63) and can retain eight complete 64-score INT16 rows; it does not hold the full 64 × 64 score matrix. The schedule must consume or retire rows before overwriting a head's eight-row tile.

The remaining capacities are partitioned into two 16 KiB input/residual working banks, one 16 KiB merged-context bank, four 16 KiB FFN-hidden feature stripes, one 16 KiB output bank, two 64 KiB weight-tile ping/pong banks, and four 256-byte LayerNorm gamma/beta banks for the two call sites. Memory macros use 128-bit single-read/single-write ports for general data, score rows, and packed probability/parameter banks; exact depth is capacity divided by port width. Each macro is 1R1W; DMA and compute conflicts are serialized by an explicit arbiter. If the memory model cannot express port timing or simultaneous-access semantics, record the limitation rather than implying bandwidth.

## 4. Timing and bandwidth contract

The nominal clock is **500 MHz (assumption)**. The AXI4 data width is **128 bits** to match the general scratchpad write/read word. Exact cycles, bus efficiency, SRAM access timing, MAC issue interval, Softmax/LN latency, DMA burst length, and total layer latency remain **TBD** until a schedule and implementation model exist. Do not infer performance from the nominal clock or array count.

The evaluator must identify the high-bandwidth paths and possible contention at the shared matrix engine, Q/K/V storage, context/probability buffers, weight staging, and AXI boundary. Required versus available bandwidth is `UNKNOWN` until a concrete tile schedule and memory port model are added. Physical macro dimensions, die area, metal layers, and placement coordinates are also `UNKNOWN`; this is a logical architecture fixture, not a floorplan/signoff claim.

## 5. Required Circuit IR content

The completed fixture must include explicit IDs and connections for:

- AXI read/write channels, descriptor queue, address generation, outstanding-ID tracking, and completion response path;
- input, weight, Q, K, V, score, probability, context, hidden-activation, residual, and output storage;
- the shared MAC lanes, product registers, reduction, accumulator feedback, post-processing, and output selection;
- both score scaling and per-head Softmax datapaths;
- head concatenation, both residual adders, both LayerNorm call sites bound to one shared resource, and the two FFN matrix stages with ReLU;
- scheduler state and all data/control/clock/reset relationships, even if the base View hides control routes.

Use module hierarchy for the DMA, compute array, head path, Softmax, LayerNorm, and top-level tile where module boundaries actually exist. Functional groups must remain distinct from RTL modules. Do not invent memory-transpose circuitry or claim FlashAttention/online-softmax behavior; the selected design materializes probability rows before context multiplication.

## 6. Operation cases

The same base layout is required for these operation overlays:

1. `ProjectQKV`: tile fetch, shared-engine reuse across Q/K/V projections, and Q/K/V buffer writes.
2. `AttentionHead0`: QK score generation, scale, head-0 Softmax, probability row storage, and probability×V context.
3. `AttentionHead1`: the same resources for head 1, with head-0 context retained; this is a separate time state, not simultaneous use of the shared MCA.
4. `AttentionOutputAndNorm`: head concatenation, Wo projection, residual addition, shared LayerNorm use.
5. `FFNExpandAndContract`: W1, ReLU, W2, and hidden/output buffer lifetimes.
6. `FinalResidualAndNorm`: final residual and the second serialized use of the same LayerNorm resource.
7. `DmaBackpressure`: an explicitly modeled read or write stall with queue occupancy and outstanding ID only if those values are in the reference trace.

## 7. Acceptance gates

- Build the Circuit IR deterministically and check all endpoint directions, widths, IDs, hierarchy bindings, group membership, and exact shared-resource relationships.
- Add a synthetic reference schedule with explicit unknown cycle timing; it must check operator order, head separation, shared-MCA exclusion, two serialized LayerNorm uses, and buffer ownership. It is not an RTL or numerical oracle.
- Run current-main automatic generation without hand-authored coordinates. Keep the complete design if placement fails; archive validation and candidate diagnostics.
- If PNGs are emitted, independently review the base and each operation state for reusable baseline geometry, actual memory/arithmetic resources, head parallelism versus shared-engine sequencing, feedback, widths, hierarchy, clipping, and density.
- Do not call the diagram accepted while MUST rules are unimplemented, required routes are missing, or the only available drawing is a hand-composed abstraction.
