# NOC5 router evaluation requirements

These are acceptance targets for the synthetic contract in `contract-v0.1.md`. They are not production design requirements.

| ID | Requirement | Evidence required |
|---|---|---|
| N5-R01 | Preserve all 64 flit bits from an accepted ingress queue head to the selected output. | Exact data comparison across every modeled transfer. |
| N5-R02 | Preserve FIFO ordering independently for all 10 input/VC queues. | Per-queue sequence and conservation checks. |
| N5-R03 | Reject VC-bit/queue mismatch without accepting or rerouting the flit. | Negative vector and stable queue/pointer state. |
| N5-R04 | Apply signed XY routing with X priority and Local ejection. | Boundary and direction vectors for N/E/S/W/Local. |
| N5-R05 | Select at most one VC per physical input per cycle, work-conserving among currently eligible heads. | Dual-VC contention, blocked preferred VC, fairness and priority transition vectors. |
| N5-R06 | Grant at most one input per output per cycle and preserve a losing head. | Same-output contention and loser-next-cycle vectors. |
| N5-R07 | Permit concurrent grants on independent outputs. | Multiple disjoint transfer vectors, up to five outputs. |
| N5-R08 | Respect independent per-output/per-VC credit counts and exactly-once credit return. | Exhaustion, wrong VC, underflow/overflow, simultaneous return/launch and conservation checks. |
| N5-R09 | Return ingress credit exactly one cycle after a matching queue pop. | Cycle-indexed per-input/per-VC assertion. |
| N5-R10 | Maintain all queue, arbitration and credit state across stalls; do not change blocked head data. | Backpressure at each output and per-VC hold assertions. |
| N5-R11 | Reset all state and prevent transfer while reset is asserted. | Reset assertion/release vectors with queued flits and outstanding credits. |
| N5-R12 | Keep all 5×2 queue and 5×2 output-credit identities visible in the Circuit IR and diagram. | Endpoint inventory and view-to-IR bijection. |
| N5-R13 | Render full router hierarchy without omitting request, grant, credit, clock, reset, or data paths. | Hard Gate, connectivity diff, SVG/PNG, independent visual review. |
| N5-R14 | Show operation overlays on fixed base geometry. | Base/overlay coordinate hash equality and reviewed operation images. |
| N5-R15 | Compare conventional individual nets with indexed VC/port bundles without merging distinct nets. | Same-IR view comparison and automated member mapping. |
