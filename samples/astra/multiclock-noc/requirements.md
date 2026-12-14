# MCS1 requirements and acceptance

## Scope

MCS1 is a host-connected NoC corner-router subsystem. It exercises a real NoC input/output path together with per-VC credits, async FIFOs, unequal clocks, and backpressure. This design is a synthetic evaluation target; it is not extracted from production RTL.

## Functional requirements

| ID | Requirement |
|---|---|
| MCS-R01 | Outside subsystem reset, preserve each accepted 64-bit flit and VC identity across both CDC paths with no loss, duplication, or within-VC reordering. Reset flushes queued transactions; the host must replay them in the new reset epoch. |
| MCS-R02 | Provide two independent virtual channels. Each local-direction queue has 16 entries per VC. Local FIFO full/empty/readiness and N/E credit accounting are tracked independently per VC; Local does not use N/E credit counters. |
| MCS-R03 | Input selection may issue at most one Local flit per router cycle. It may issue only when that flit's VC is permitted by the router input contract. A blocked VC must not prevent the other VC from advancing when it is eligible. |
| MCS-R04 | Output arbitration may issue at most one Local flit per router cycle. It may issue only when that VC's router-domain `r2h` FIFO is ready. A VC0 full/ready change must not alter VC1 eligibility. Local uses ready/valid; N/E retain NoC credit counters. |
| MCS-R05 | Host and router clocks are independent. Gray-coded FIFO pointers cross through the selected synchronizer depth; multi-bit data does not cross through per-bit synchronizers. |
| MCS-R06 | Each FIFO uses `w_take = w_valid && w_ready` and `r_take = r_valid && r_ready` on its local clock edge. A rejected operation must not alter memory, pointer, or occupancy. Fall-through read data remains stable while valid and not ready. |
| MCS-R07 | A common asynchronous subsystem reset assertion clears both sides of every FIFO and the router. Host/router reset release is synchronized separately. No transfer is accepted until all relevant sides leave reset-busy. A reset flushes queued flits; independent one-sided FIFO reset is unsupported. |
| MCS-R08 | NoC N/E traffic remains parallel when it does not contend for an output. Local CDC stalls must not globally stop unrelated N/E outputs. Current OP08 covers only the HostBridge Local input; it does not verify competing physical N/E inputs. |
| MCS-R09 | If either local output VC is blocked, that VC retains its head flit and does not write its FIFO. The other VC may continue if its queue and arbitration permit. |
| MCS-R10 | Operation overlays preserve base geometry and show the active VC, host/router clock edge, transfer, stall, and N/E credit events without fabricating data transfers. |
| MCS-R11 | Each N/E physical input has one depth-4 × 64 queue per VC. Credit returns only when the matching queue pops, through one router-clock register. The 3×3 crossbar grants at most once per input and output per cycle; disjoint input/output pairs may transfer in parallel. A router-cycle abstraction now covers a deterministic OP09 vector; full CDC integration and protocol review remain pending. |
| MCS-R12 | Each N/E input VC starts with four upstream credits after reset-busy deasserts. A credit is consumed for each accepted `rx_valid` flit and returned only after the matching ingress pop through one register. The source holds traffic when its credit count is zero; a no-credit arrival is a protocol violation, not a dropped flit. |

## Performance envelope

- Nominal host link peak: 500 Mflit/s × 64 bits = 32 Gbit/s = 4 GB/s, per direction.
- Nominal router local service peak: 1 Gflit/s × 64 bits = 64 Gbit/s = 8 GB/s, per direction.
- Sustained host traffic cannot exceed 4 GB/s per direction, regardless of the faster router clock.
- The 2:1 nominal frequency ratio is an analysis point only. Clock phase and jitter are not constrained; fixed cycle latency must not be inferred from the ratio.
- End-to-end CDC latency depends on pointer synchronization stages, FIFO flags, arbitration and clock phase. Do not claim fixed cycle latency from the 2:1 frequency ratio.

## Acceptance evidence

1. Independent protocol review accepts or amends the proposed MCS1 v0.2 contract. Each FIFO includes `w_valid/w_ready`, `r_valid/r_ready`, write/read clocks, and reset-busy behavior.
2. Router Local input/output interfaces expose transfer qualification and exact mapping between flit VC and the selected per-VC queue. N/E credit event semantics remain separate.
3. Resource and Net inventories cover the entire hierarchy; each Net has direction, width, source, sink, domain, and crossing type.
4. Event/cycle model covers both VCs active, one VC full, same-output competition, unrelated N/E transfers, pointer wrap, simultaneous read/write, common reset with skewed clock release, and resumption. OP09 covers one deterministic multi-input router-cycle vector; it is not yet CDC-integrated or exhaustive.
5. Invariants hold: accepted writes − accepted reads = FIFO occupancy; occupancy remains within each FIFO's declared capacity (16 for Local CDC queues, 4 for N/E ingress); for each N/E output/VC, available credits + downstream occupied slots + registered credit returns equals four; Local FIFO ready/full and accepted writes preserve per-VC capacity; no VC's progress changes another VC's state.
6. Circuit IR connectivity is independently checked before diagrams. Generate a detailed bridge view, router detail view and top-level subsystem view; do not replace internals with a single “CDC bridge” summary box. Include N/E ingress buffers, return-credit paths, per-input route decode/VC arbitration, and the 3×3 crossbar.
7. Standard CLI output, overlays, Hard Gate coverage, and independent visual review are reported separately. No PASS from unimplemented MUST rules. Current status is proposal: MCS1 is not yet eligible for Circuit IR or diagram generation because independent protocol review and full FIFO/CDC plus multi-input router integration remain open.
