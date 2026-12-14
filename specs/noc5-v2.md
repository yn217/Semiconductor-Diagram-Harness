---
title: 5-port VC mesh router (NOC5 v2)
fixture: ../examples/noc5-v2
---
# 5-port virtual-channel mesh router

A mesh router with five ports (N, E, S, W, local), 2 virtual channels per port, 4-flit buffers per VC, 64-bit flits and credit-based flow control. Structure follows the canonical input-queued VC router: input units with per-VC state, XY route computation, separable VC and switch allocators, a 5x5 crossbar, and output units with output-VC state and credit counters. Research and sources: `examples/noc5-v2/understanding.md`.

## What the designer wants to see
- Per input port: buffers per VC and a VC state machine (idle, routing, waiting for VC, active) that holds the route and output VC from head flit to tail flit.
- XY route computation using the router coordinate, and where that coordinate comes from.
- VC allocator and switch allocator as separate separable allocators (input-first: per-input arbiters, then per-output arbiters).
- Crossbar, output units with output-VC busy state and per-VC credit counters, credit return upstream.
- Pipeline stage tags: BW/RC, VA, SA, ST, LT.

## Assumptions
- Deterministic XY routing, non-speculative allocation, 2 VCs, 4-flit buffers, router coordinate as an 8-bit strap input. Control nets exist in the model and are hidden in drawings. Clock and reset omitted. No timing claimed.

## Operations to show
1. Head flit traversal from W to E (BW, RC, VA, SA, ST, LT).
2. Credit return.
3. Two inputs (N and W) contending for output E.
