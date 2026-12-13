# MCS1 event model: scoped results

**Status: partial reference-model evidence; not a design approval, RTL verification, or complete NoC model.** The model encodes the synthetic assumptions in [`contract-v0.2.md`](contract-v0.2.md). It does not establish that those assumptions match an implementation.

## Reproduction

From the repository root:

```powershell
node samples/astra/multiclock-noc/event-model.mjs --log-dir=samples/astra/multiclock-noc/model-logs
```

Exit code 0 means all assertions in this reference model passed. The clock/FIFO cases and composed Local-path case write JSONL traces containing clock edges, accepted operations, occupancy, binary and Gray pointers, synchronized pointer stages, full/empty/reset-busy state, current queue head, decoded route and selected grant. Flit data is synthetic 64-bit payload plus VC and destination fields.

## Executed cases

| Case | Observed outcome | Scope |
|---|---|---|
| MCS-OP01 | PASS: 8 flits accepted and read in each `h2r` VC | Interleaved VC queues, independent sequences, simultaneous host/router edges |
| MCS-OP02 | PASS: VC0 reaches 16 entries and holds its head; VC1 accepts/reads 18 flits | Per-VC full isolation and one host egress acceptance per host edge |
| MCS-OP03 | PASS: 28 writes and reads preserve order | Phase offset and delayed router-clock start |
| MCS-OP04 | PASS: 44 writes, 42 reads, occupancy 2 after pointer wrap | Gray pointer wrap, skewed clock start, conservation |
| Common reset | PASS: pre-reset writes are observed, reset clears queue state, post-reset flits are delivered | Common reset flush and epoch separation |
| MCS-OP07 | PASS: all 24 flits per VC traverse host ingress, router Local input/output queues, and host egress in order | Composed fixed-Local-path loopback; VC0 stalls until 85 ns, its egress queue fills, VC1 continues, then both resume |
| MCS-OP08 | PASS: VC1 launches 12 flits to E and 12 to N while Local VC0 is blocked; all four output/VC credit counts return to four | Composed Local-origin route decode, N/E credit gating, no-credit hold, sink-return stimulus 16 router edges later, and registered credit update |
| MCS-OP05 | PASS: independent N→E and E→N abstract launches update their own credit entries | Local stall isolation vector only; not coupled to FIFO state or a router cycle model |
| MCS-OP06 | PASS: W wins the declared E/VC0 conflict; Local stays pending; VC1 credit return leaves VC0 unchanged | Abstract priority and per-VC credit conservation vector only |
| MCS-OP09 | PASS: three disjoint transfers grant in parallel; a two-input E conflict grants one request, preserves the loser, then grants it next cycle; N/E ingress credits return to matching VCs after the one-stage register; six negative guards reject duplicate-input/output grants, wrong-VC return, overflow, underflow, and pop-without-grant | Deterministic three-port router-cycle abstraction with preloaded N/E/Local queues, per-input VC round-robin, per-output input round-robin, output credit gating, queue pops and credit conservation. Exhaustively checked all 5,488 combinations of one request choice per input (none or VC0/VC1 to N/E/Local) and binary availability for each N/E output/VC. A four-cycle persistent-contender vector confirms basic RR rotation; broader temporal fairness, reset, full credit-count trajectories, and async FIFO/CDC integration remain unverified. |
| MCS-OP10 | PASS: N/VC0 fills to four and holds a fifth flit while N/VC1 pops, returns credit, and accepts another flit; after a VC0 pop and one registered return, the pending VC0 flit enters in order; no-credit `rx_valid` is rejected | N/E ingress-credit abstraction with one physical N input, two independent depth-4 VC queues, per-VC upstream credit conservation, and a one-router-edge registered return. Router arbitration and CDC are not involved in this case. |

These outcomes are deterministic reference-model evidence, not randomized/formal proofs or RTL results. OP09 exhaustively enumerates one-cycle request and credit-availability combinations, but its multi-cycle scenario is still a fixed vector. OP10 isolates ingress-credit behavior from arbitration and CDC. The simulator uses ideal synchronizers with two destination-edge stages; it does not model metastability or analog timing. It represents logical dual-clock storage with fall-through reads, not a selected physical SRAM.

## Still required before Circuit IR

- Independent protocol review of the Local ready/valid adapters and queue selection.
- Extend OP09 beyond one-cycle request enumeration: cover multi-cycle fairness under changing contention/backpressure, reset, full credit-count trajectories, and router FIFO push/pop timing. Integrate the router-cycle state with the Local async FIFO and N/E ingress FIFOs rather than leaving it as a preloaded queue abstraction.
- Add negative checks for wrong-VC writes, credit overflow/underflow, invalid destinations, duplicate/lost transfers across composed paths, and stopped-clock reset-busy behavior.
- Integrate OP10's ingress-credit path with OP09's arbitration and actual N/E queue pop state; currently the two cases exercise separate abstractions.
- Confirm boundary-cycle full/empty and synchronizer update semantics against an independent implementation or reviewer.
- Expand complete hierarchical resource/Net inventory and build Circuit IR; only then generate standard CLI views and compare geometry-fixed operation overlays.

Until the above gaps close, keep MCS1 marked proposal / in-progress.
