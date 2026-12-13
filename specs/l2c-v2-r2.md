---
title: Banked non-blocking L2 cache v2 r2 (4 banks, 2 requesters, 2-way)
fixture: ../examples/l2c-v2-r2
---
# Banked non-blocking L2 cache (4 banks, 2 requesters, 128 KiB, 2-way)

A shared L2 cache that serves two upstream requesters and one memory port. Four banks each hold 32 KiB, 2 ways, 256 sets, 64-byte lines. Physical address is 40 bits: PA[5:0] line offset, PA[7:6] bank select, PA[15:8] set index within the bank, PA[39:16] tag. Research and sources are in `examples/l2c-v2-r2/understanding.md`.

## What the designer wants to see
- Upstream interface: two request ports with ready, two response ports. Downstream: memory read request, memory write (writeback), fill return and write ack, all connected at the top level.
- Bank select from PA[7:6]; a bank that is full is blocked at the dispatch switch, which stops popping the requester queue (backpressure to the requester).
- Inside a bank: request register, tag and data arrays per way, valid/dirty array, LRU array, tag compare and way select, hit response path, miss record to the MSHR file, victim line to the write-back buffer, refill install and replay.
- MSHR file: 8 entries, line CAM, allocator with a full output, waiters table, read queue that is held while the write-back buffer holds the same line.
- Write-back buffer: 4 entries, address check against each new miss, full output, entries freed by the memory ack.
- Stage tags S0 to S4 on the pipeline blocks.

## Assumptions
- 40-bit physical address, private cache without coherence. Widths of request (200), response (144), memory read (48), memory write (552) and fill (520) are illustrative.
- Replacement is LRU. MSHR depth 8 (1 primary + 1 secondary waiter), write-back buffer depth 4: configuration values, not from a single source.
- Clock and reset omitted. Control nets exist in the model.

## Operations to show
1. Read hit in bank 1.
2. Read miss in bank 2 with memory read and refill.
3. Store miss in bank 0 that evicts a dirty line: writeback, address check, ack.
4. MSHR full in bank 3: bank stall and requester backpressure.
