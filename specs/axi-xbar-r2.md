---
title: AXI4 crossbar r2, 2 managers x 3 subordinates
fixture: ../examples/axi-xbar-r2
---
# AXI4 crossbar (2 managers x 3 subordinates)

An interconnect that lets two AXI4 managers (M0, M1) reach three subordinates (S0, S1, S2) through the five AXI channels: AW, W, B, AR and R. Data width is 64 bits, address width 32 bits, manager ID width 4 bits. The design follows the structure of the open-source PULP `axi_xbar` (a demultiplexer per manager port, a multiplexer per subordinate port). Research and sources are in `examples/axi-xbar-r2/understanding.md`.

## What the designer wants to see
- Each channel drawn separately. AW, AR and W run manager to subordinate; B and R run subordinate to manager.
- Every manager reaches every subordinate: 2 x 3 wires per channel, plus a route to a decode error slave for unmapped addresses.
- Manager side (per manager): an address decoder picks the target. An ID table stalls a new request whose ID is already in flight to a different subordinate, which keeps same-ID ordering. A W route FIFO remembers which subordinate each write burst goes to, so W follows AW order. B and R from the subordinates are merged by round-robin joins.
- Subordinate side (per subordinate): a round-robin arbiter merges AW from the two managers (AR likewise). The crossbar prepends one manager-index bit to the ID, so responses can be routed back. A W order FIFO records which manager won each AW, so the W mux follows the same order. B and R are demultiplexed back to the manager by the top ID bit, which is stripped on the way.
- Spill registers on AW and AR cut combinational paths.

## Assumptions
- AXI4 signal widths with USER and ATOP omitted: AW and AR carry ID + 61 bits, W carries 73 bits (data, strobe, last), B carries ID + 2 bits, R carries ID + 67 bits. Subordinate-side IDs are 5 bits.
- Three non-overlapping address ranges, one per subordinate. Each manager has its own decoder, ID table, W route FIFO and decode error slave.
- FIFO depths, ID-table size, outstanding-transaction limits and the spill-register mode are configuration choices and are not specified. No timing or latency number is claimed.
- Control signals (target select, stall, grant, address-map rules) exist in the model but are not drawn. Clock and reset are omitted.

## Operations to show
1. Write from M0 to S2: AW, W, then B returning to M0.
2. Read from M1 to S0: AR, then R returning to M1.
3. Both managers write S1: the S1 arbiter serialises AW, W follows the AW grant order, and each B is routed back to its own manager.

## r2 additions (circuit revision `axixbar2`)
- The IR uses sub-modules `Demux` (x2, one per manager) and `Mux` (x3, one per subordinate).
- The decoded select is registered together with AW. The ID table gets the target index and counts on the AW handshake. W route and W order FIFOs are pushed on the AW handshake, popped on the WLAST handshake, and expose empty/full; W passes only when the FIFO is not empty. Round-robin pointers are explicit registers.
- Benchmark limits: per-channel VALID/READY is abstracted into fire/grant/done nets; R burst atomicity at the join is not modelled. Changes against r1: `examples/axi-xbar-r2/r2-changes.md`.
