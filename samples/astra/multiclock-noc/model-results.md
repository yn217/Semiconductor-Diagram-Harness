# MCS1 event model: scoped results

**Status: partial reference-model evidence; not a design approval, RTL verification, or complete NoC model.** The model encodes the synthetic assumptions in [`contract-v0.2.md`](contract-v0.2.md). It does not establish that those assumptions match an implementation.

## Reproduction

From the repository root:

```powershell
node samples/astra/multiclock-noc/event-model.mjs --log-dir=samples/astra/multiclock-noc/model-logs
```

Exit code 0 means all assertions in this reference model passed. Each clock/FIFO case writes a JSONL trace containing clock edges, accepted operations, occupancy, binary and Gray pointers, synchronized pointer stages, full/empty/reset-busy state, and current queue head. Flit data is synthetic 64-bit payload plus VC and destination fields.

## Executed cases

| Case | Observed outcome | Scope |
|---|---|---|
| MCS-OP01 | PASS: 8 flits accepted and read in each `h2r` VC | Interleaved VC queues, independent sequences, simultaneous host/router edges |
| MCS-OP02 | PASS: VC0 reaches 16 entries and holds its head; VC1 accepts/reads 18 flits | Per-VC full isolation and one host egress acceptance per host edge |
| MCS-OP03 | PASS: 28 writes and reads preserve order | Phase offset and delayed router-clock start |
| MCS-OP04 | PASS: 44 writes, 42 reads, occupancy 2 after pointer wrap | Gray pointer wrap, skewed clock start, conservation |
| Common reset | PASS: pre-reset writes are observed, reset clears queue state, post-reset flits are delivered | Common reset flush and epoch separation |
| MCS-OP05 | PASS: independent N→E and E→N abstract launches update their own credit entries | Local stall isolation vector only; not coupled to FIFO state or a router cycle model |
| MCS-OP06 | PASS: W wins the declared E/VC0 conflict; Local stays pending; VC1 credit return leaves VC0 unchanged | Abstract priority and per-VC credit conservation vector only |

These outcomes are deterministic vectors, not randomized or exhaustive proofs. The simulator uses ideal synchronizers with two destination-edge stages; it does not model metastability or analog timing. It represents logical dual-clock storage with fall-through reads, not a selected physical SRAM.

## Still required before Circuit IR

- Independent protocol review of the Local ready/valid adapters and queue selection.
- Integrate route decode, shared input/output arbitration, N/E credits, Local FIFOs, and common reset into one cycle/event model; current MCS-OP05/06 are isolated vectors.
- Add negative checks for wrong-VC writes, credit overflow/underflow, invalid destinations, duplicate/lost transfers across composed paths, and stopped-clock reset-busy behavior.
- Confirm boundary-cycle full/empty and synchronizer update semantics against an independent implementation or reviewer.
- Expand complete hierarchical resource/Net inventory and build Circuit IR; only then generate standard CLI views and compare geometry-fixed operation overlays.

Until the above gaps close, keep MCS1 marked proposal / in-progress.
