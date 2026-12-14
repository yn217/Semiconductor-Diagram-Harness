# MCS1 proposed 3-port NoC subsystem

`contract-v0.2.md` defines clock, transaction, FIFO, reset, routing, and Local ready/valid behavior. This file defines the planned hierarchy and placement intent. The design remains synthetic and is not production RTL.

## Hierarchy and repeated resources

```text
MCS1 host-connected corner-router subsystem
├─ ResetController
├─ HostBridge  [host_clk ↔ router_clk]
│  ├─ host flit VC decode / queue selection
│  ├─ h2r_vc0, h2r_vc1  [16 × 64 asynchronous FIFOs]
│  ├─ r2h_vc0, r2h_vc1  [16 × 64 asynchronous FIFOs]
│  ├─ host egress ready/valid VC arbiter
│  └─ host/router reset-release synchronizers
└─ NOC3  [router_clk]
   ├─ N ingress  [2 × VC FIFO, depth 4 × 64; input VC arbiter; route decode]
   ├─ E ingress  [2 × VC FIFO, depth 4 × 64; input VC arbiter; route decode]
   ├─ Local ingress  [HostBridge h2r queues; input VC arbiter]
   ├─ N/E/Local output arbiters
   ├─ N/E output credit counters  [4 credits per output VC]
   ├─ N/E ingress credit-return registers  [one stage per input VC]
   └─ 3 × 3, 64-bit crossbar
```

The NoC has N, E, and Local ports with two VCs each. The Local host path uses the four HostBridge asynchronous queues. N/E ingress queues are synchronous router-domain FIFOs. The crossbar permits parallel transfers only when they use distinct input and output resources; one input and one output can each participate in at most one grant per router cycle. The N/E inputs are part of the planned architecture but are not yet exercised by the composed MCS1 event vectors.

## Storage and flow-control inventory

- Four HostBridge asynchronous queues: `4 × 16 × 64 = 4096` data bits.
- Four N/E ingress queues: `4 × 4 × 64 = 1024` data bits.
- Planned total data storage: 5120 bits, excluding pointers, flags, arbiters, crossbar, and reset state.
- Each asynchronous FIFO has 5-bit binary and registered Gray pointers, with two 5-bit Gray synchronizer chains crossing in opposite directions. Across four FIFOs that is eight chains / 80 synchronizer bit registers.
- N/E output credits are tracked independently for each output and VC. Local queue ready/full state is independent of N/E credit state.

These are architectural counts, not elaborated primitive leaves, cell area, or physical memory dimensions. See [`resource-table.json`](resource-table.json) for the planned inventory and open checks.

## Placement intent for later views

- Keep HostBridge beside the Local NoC edge; keep host-domain queue write ports toward the host and router-domain read ports toward NOC3.
- Show N/E ingress buffers at their corresponding router edges. Place route decode and per-input VC selection near each ingress.
- Put the 3 × 3 crossbar at the router core. Keep each N/E egress arbiter and its credit state near the matching output edge.
- Keep the Local egress ready/valid path beside HostBridge `r2h` queues. N/E route channels must not cross the Local CDC corridor unnecessarily.
- Treat these as schematic floorplan constraints only. Do not infer wire length, SRAM macro dimensions, MTBF, area, or timing closure.

## Evidence boundary

The reference model composes HostBridge Local traffic with N/E route decode, output-credit gating, local backpressure, and the registered return path on the Local-origin route. It does not yet model N/E ingress queues, multiple physical input FIFOs competing for outputs, or complete crossbar grant constraints. The independent cross-input and crossbar audit is still required before Circuit IR is accepted as a complete NoC model.
