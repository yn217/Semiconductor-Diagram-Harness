# MCS1 design references

## Repository sources

- `samples/results/NOC5/spec.md`, `circuit.json`, `operations.json`, and `cycle-scenarios.md`, evaluation base `8a59010`. These define the project's synthetic 5-port/2-VC router assumptions; they are not production RTL.
- `samples/astra/afifo-recheck-14133fb/circuit.json` and `assessment.md`, generated using target `harness-v0.12-view` commit `14133fb`. The assessment classifies it as a smoke fixture and records missing reset, read/write boundary, and data-order semantics.

## External design material

- Clifford E. Cummings, “Simulation and Synthesis Techniques for Asynchronous FIFO Design,” SNUG San Jose 2002: [paper copy](https://twins.ee.nctu.edu.tw/courses/ip_core_04/resource_pdf/cummings1_final.pdf). Used as a reference for binary local pointers, registered Gray-pointer crossings, and separate full/empty decisions. This is a design technique reference, not an implementation specification for MCS1.
- AMD, [XPM_FIFO_ASYNC product guide, 2026.1](https://docs.amd.com/r/2026.1-English/ug1485-versal-architecture-premium-series-libraries/XPM_FIFO_ASYNC). It documents accepted write/read enable gating, reset-busy conditions, and configuration-dependent read/flag latency. This is a vendor-IP reference, not the assumed MCS1 implementation.
- AMD, [Asynchronous Reset Synchronizer](https://docs.amd.com/r/2020.2-English/ug906-vivado-design-analysis/Asynchronous-Reset-Synchronizer). It describes synchronous reset release in the destination clock domain. MCS1 uses this only as context for its explicitly selected per-domain reset-release assumption.
- “System and NoC Design,” Chalmers University repository: [document](https://odr.chalmers.se/server/api/core/bitstreams/b1b0da96-f0c2-46f7-b333-8edc2e35e09f/content). Used for the general credit-flow invariant that a credit represents one free downstream VC buffer slot and is consumed on transmit and returned on dequeue.

## Limits

These references support the design choices listed above; they do not establish flit encoding, reset policy, MTBF target, physical dimensions, or performance for a specific implementation. Those remain TBD until the underlying design contract is selected and reviewed.
