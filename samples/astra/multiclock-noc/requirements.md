# MCS1 requirements and acceptance

## Scope

MCS1 is a host-connected NoC corner-router subsystem. It exercises a real NoC input/output path together with per-VC credits, async FIFOs, unequal clocks, and backpressure. This design is a synthetic evaluation target; it is not extracted from production RTL.

## Functional requirements

| ID | Requirement |
|---|---|
| MCS-R01 | Preserve each 64-bit flit and its VC identity across the host-to-router and router-to-host CDC paths. No loss, duplication, or within-VC reordering. |
| MCS-R02 | Provide two independent virtual channels. Each local-direction queue has 16 entries per VC. Full/empty and credit accounting must be VC-specific. |
| MCS-R03 | Input selection may issue at most one Local flit per router cycle. It may issue only when that flit's VC is permitted by the router input contract. A blocked VC must not prevent the other VC from advancing when it is eligible. |
| MCS-R04 | Output arbitration may issue at most one Local flit per router cycle. It may issue only for a VC with output FIFO capacity. A VC0 capacity change must not modify VC1 credit, or vice versa. |
| MCS-R05 | Host and router clocks are independent. Gray-coded FIFO pointers cross through the selected synchronizer depth; multi-bit data does not cross through per-bit synchronizers. |
| MCS-R06 | Each FIFO uses a write-side acceptance event and a read-side acceptance event. A rejected write/read must not alter memory, pointer, or occupancy. |
| MCS-R07 | Reset assertion, per-domain release synchronizers, reset skew, and restart behavior are explicit. No transfer is accepted before both relevant FIFO sides leave reset according to the approved contract. |
| MCS-R08 | NoC N/E traffic remains parallel when it does not contend for an output. Local CDC stalls must not globally stop unrelated N/E outputs. |
| MCS-R09 | If either local output VC is blocked, that VC retains its head flit and does not consume a credit. The other VC may continue if its queue and arbitration permit. |
| MCS-R10 | Operation overlays preserve base geometry and show the active VC, host/router clock edge, transfer, stall, and credit return without fabricating data transfers. |

## Performance envelope

- Nominal host link peak: 500 Mflit/s × 64 bits = 32 Gbit/s = 4 GB/s, per direction.
- Nominal router local service peak: 1 Gflit/s × 64 bits = 64 Gbit/s = 8 GB/s, per direction.
- Sustained host traffic cannot exceed 4 GB/s per direction, regardless of the faster router clock.
- The 2:1 nominal frequency ratio is an analysis point only. Clock phase and jitter are not constrained; fixed cycle latency must not be inferred from the ratio.
- End-to-end CDC latency depends on pointer synchronization stages, FIFO read mode, RAM latency, arbitration and clock phase. It remains TBD until these are selected and modeled.

## Acceptance evidence

1. Approved internal FIFO interface includes `wvalid/wready`, `rvalid/rready`, write/read clocks, and reset contracts, or an equivalently explicit interface with matching events.
2. Router Local input/output interfaces expose transfer qualification and exact mapping between flit VC, the two backpressure/credit bits, and the queue being accepted.
3. Resource and Net inventories cover the entire hierarchy; each Net has direction, width, source, sink, domain, and crossing type.
4. Event/cycle model covers both VCs active, one VC full, same-output competition, unrelated N/E transfers, pointer wrap, simultaneous read/write, each-domain reset, reset skew, and resumption.
5. Invariants hold: accepted writes − accepted reads = FIFO occupancy; occupancy remains in [0,16]; per-VC issued credits + occupied slots = 16; each output/VC transfer consumes exactly one credit; returned credit affects only its own VC.
6. Circuit IR connectivity is independently checked before diagrams. Generate a detailed bridge view, router detail view and top-level subsystem view; do not replace internals with a single “CDC bridge” summary box.
7. Standard CLI output, overlays, Hard Gate coverage, and independent visual review are reported separately. No PASS from unimplemented MUST rules.
