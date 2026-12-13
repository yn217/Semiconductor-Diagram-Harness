# MCS1: dual-clock NoC local-port subsystem

**Status: DESIGN CANDIDATE / BLOCKED before Circuit IR.** This is a system-level evaluation case, not another standalone FIFO fixture. It combines a 3-port, 2-VC corner router, per-VC local-port ingress and egress queues, credit arbitration, and a host clock boundary. No final diagram or golden has been generated.

The candidate is based on the repository's synthetic NOC5 design and the AFIFO smoke fixture. Source evidence and missing interface contracts are in [`design-review.json`](design-review.json). The current models omit enough acceptance, reset, and clock semantics that composing them directly would invent behavior. The next step is to resolve these contracts and then build the exact Circuit IR; do not use this proposed graph as implementation fact.

## Target configuration

- Host domain: nominal 500 MHz; single 64-bit flit stream in each direction.
- Router domain: nominal 1 GHz; N/E/Local corner router, two virtual channels, 64-bit flits, single-flit packets.
- N and E links stay in the router domain in this evaluation case. Only the Local host interface crosses clock domains.
- Local bridge: two 16-entry × 64-bit asynchronous FIFOs in each direction, one queue per VC. Independent queues prevent one VC's full condition from consuming the other VC's credit.
- Approximate logical size after hierarchy expansion: 62 router leaf resources + 60 FIFO leaf resources + about 7 bridge decode/select/credit/reset resources = about 129. This is a planning estimate, not a verified resource count.
- Host-link peak is 64/8 × 500 MHz = 4 GB/s in each direction. Router local-link peak is 8 GB/s at 1 GHz. Host link is the bottleneck; do not label the router rate as host throughput.

## Files

- [`requirements.md`](requirements.md): user-visible correctness and acceptance conditions.
- [`architecture.md`](architecture.md): proposed hierarchy, port roles, flow control and physical assumptions.
- [`resource-table.json`](resource-table.json): planned inventory and unverified counts.
- [`connectivity.json`](connectivity.json): interface-level nets; internal FIFO and router nets remain deferred until the source contracts are fixed.
- [`operation-scenarios.md`](operation-scenarios.md): required combined traffic and backpressure cases.
- [`assumptions.json`](assumptions.json): explicit values and unresolved decisions.
- [`references.md`](references.md): repository sources and external design references.
- [`design-review.json`](design-review.json): blockers preventing Circuit IR and diagram generation.

## Reproduction state

There is no generation command yet because there is no accepted `circuit.json`. The design must first pass independent protocol review and a complete port/Net inventory. Any later generated artifact must record the then-current harness commit, the exact input hash, and separate correctness, rule-coverage and visual judgments.
