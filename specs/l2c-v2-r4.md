---
title: Banked non-blocking L2 cache v2 r4 (4 banks, 2 requesters, 2-way)
fixture: ../examples/l2c-v2-r4
---
# Banked non-blocking L2 cache (4 banks, 2 requesters, 128 KiB, 2-way)

A shared L2 cache that serves two upstream requesters and one memory port. Four banks each hold 32 KiB, 2 ways, 256 sets, 64-byte lines. Physical address is 40 bits: PA[5:0] line offset, PA[7:6] bank select, PA[15:8] set index within the bank, PA[39:16] tag. Research and sources are in `examples/l2c-v2-r4/understanding.md`; changes from r3 are in `examples/l2c-v2-r4/r4-changes.md`.

## What the designer wants to see
- Upstream interface: two request ports with ready, two response ports. Downstream: memory read request, memory write (writeback), fill return and write ack, all connected at the top level.
- Bank select from PA[7:6]; a bank that is full is blocked at the dispatch switch, which stops popping the requester queue.
- Inside a bank: request register, admission control, tag and data arrays per way, valid/dirty, LRU with its write arbiter and touch queue, pending bits, tag compare and way select, hit response path, miss record to the MSHR file, victim line to the write-back buffer, refill with ordered two-waiter replay.
- Same-set hazard control (primary-only victim reservation via the MSHR merge signal): in-flight sets (admitted requests only), request check, refill block check, refill-versus-S0 check, saturating refill age counter.
- MSHR file: 8 entries, line CAM, waiter count, Read Q with per-entry wait tags and sendable check.
- Write-back buffer: 4 entries, address check, entries freed by the memory ack.
- Round-robin pointer registers loaded only on a taken grant.

## Assumptions
See `assumptions` in the circuit and `examples/l2c-v2-r4/understanding.md` section 5. No timing is claimed.

## Operations to show
1. Read hit in bank 1.
2. Read miss in bank 2 with memory read and refill.
3. Store miss in bank 0 that evicts a dirty line.
4. MSHR full in bank 3: bank stall and requester backpressure.
5. Refill with two waiters in program order.
6. Stalled request released by a refill.
7. LRU write with two writers.
8. Secondary miss merged into an in-flight line: no second reservation, no write-back push.
