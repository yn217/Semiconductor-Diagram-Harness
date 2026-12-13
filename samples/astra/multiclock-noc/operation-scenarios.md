# MCS1 combined operation scenarios

These are acceptance scenarios for the proposed integrated system, not simulation results. Exact cycle numbers remain blocked until FIFO read mode, synchronizer stages, edge phase, and router Local valid/credit semantics are approved.

## MCS-OP01 — interleaved VC ingress and independent routing

1. Host submits VC0 flits A0, A1, A2 and VC1 flits B0, B1, B2 in alternating order at the 500 MHz interface.
2. The HostBridge writes each flit only to its selected VC queue. The router-clock selector reads only a non-empty VC permitted by the corresponding Local input condition.
3. Route A0/A1/A2 to E and B0/B1/B2 to N. N and E are distinct outputs, so grants may proceed in parallel once each head is available.
4. Expected: each VC's accepted/emitted sequence is preserved; no flit is duplicated or lost; one VC's full/blocked status does not alter the other VC's occupancy or credit.

## MCS-OP02 — VC0 egress blocked while VC1 progresses

1. Make the host stop accepting VC0 output while keeping VC1 ready.
2. Fill `r2h_vc0` to its 16-entry boundary; keep `r2h_vc1` below capacity.
3. Expected: VC0 credit reaches zero before any write can exceed depth. VC0 remains queued at the router; VC1 may still be granted and written if the router's output arbitration permits. No VC1 credit return makes VC0 eligible.
4. Resume host VC0 reads. Only the resulting VC0 capacity return may re-enable VC0; ordering within VC0 remains stable.

## MCS-OP03 — independent clocks and pointer visibility

1. Run host and router domains at nominal 500 MHz and 1 GHz with an unconstrained phase offset; include a slower/paused host interval.
2. Write several entries, then stop host writes while router reads. Separately, stop router reads while host writes.
3. Expected: each local full/empty decision is conservative under synchronized remote-pointer visibility. Stalls change occupancy/latency but not sequence correctness. Do not assert a fixed number of cycles from the frequency ratio alone.

## MCS-OP04 — simultaneous read/write, wrap and reset skew

1. Exercise same-FIFO read and write acceptance on concurrent edges near pointer wrap.
2. Assert host reset while router is active, then reverse the reset order; also reset both together.
3. Expected: no ghost transfer, overflow, underflow, or pointer disagreement. No transfer is accepted while the approved reset contract says either endpoint is unavailable. Recovery behavior and first-valid cycle must match the chosen RAM/FIFO implementation.

## MCS-OP05 — local backpressure does not stop unrelated outputs

1. Block both HostBridge egress VCs while sending N→E and E→N traffic.
2. Expected: Local output credit reaches zero and only Local-bound traffic stalls. Independent N/E output grants continue when their own VCs have capacity and do not contend for the same router resources.

## Required cycle-level model

Bind the above transactions to a two-clock event model with declared edge times, synchronizer stages, RAM read behavior, full/empty equations, reset release, arbitration priority, and grant/credit update ordering. Record every accepted write/read, occupancy, Gray pointer, synchronized pointer, per-VC credit, route, grant, and emitted flit. Current source fixtures are insufficient to produce a trustworthy cycle trace; inventing an exact timing table would falsely certify a protocol that is not specified.
