---
title: DMA2 v2 r2, 2-channel scatter/gather DMA with AXI master
fixture: ../examples/dma2-v2-r2
---
# DMA2 v2 (2-channel scatter/gather DMA)

A DMA engine with two channels that follows linked descriptor chains in memory (scatter/gather). Software writes the first descriptor address to a CSR (doorbell). Each channel fetches descriptors over AXI, splits each transfer into legal AXI bursts (4 KB boundary, 16 beats), reads with slot-tagged IDs, reorders returning data, writes it out, and writes a completion status into the descriptor. An interrupt reports completion. Research and sources: `examples/dma2-v2-r2/understanding.md`.

## What the designer wants to see
- The five AXI channels (AR, R, AW, W, B) as separate paths on one shared AXI master port, plus the CSR slave port and the interrupt.
- Descriptor fetch as an AXI read (AR/R) on the same master port, with the chain-following loop (next pointer).
- Burst splitter, slot (ID) allocation, reorder buffer with in-order drain, retire scoreboard and slot release loop.
- AW and W separate; W follows AW grant order across channels.
- Status write-back, done event, CSR status and interrupt.

## Assumptions
See `assumptions` in the circuit and `examples/dma2-v2-r2/understanding.md` section 5. No timing is claimed.

## Operations to show
1. Doorbell and descriptor fetch on channel 0.
2. Copy of one burst on channel 0.
3. Completion, status write-back and interrupt.
