# MCS1 proposed architecture

## Hierarchy

```text
MCS1 host-connected NoC subsystem
├─ HostBridge (host_clk 500 MHz ↔ router_clk 1 GHz)
│  ├─ Host-to-router VC decode and VC0/VC1 async queues
│  ├─ Local input eligible-VC selector
│  ├─ Router-to-host VC0/VC1 async queues
│  └─ Host-side output arbiter and credit/status mapping
└─ NOC3 corner router (router_clk 1 GHz)
   ├─ N / E / Local ingress, each with two VC queues and route decode
   ├─ Per-output, per-VC credit state and arbitration
   └─ 3 × 3 crossbar and registered outputs
```

The candidate narrows the existing five-port router topology to N/E/Local so that the local CDC bridge remains reviewable while N/E can demonstrate independent output concurrency. The NOC5's Ingress, Egress, crossbar, and credit-arbitration patterns are source material, not proof that a reduced NOC3 has been validated.

## CDC queue topology

The HostBridge has four independent depth-16, width-64 async queues:

| Queue | Write clock/domain | Read clock/domain | Purpose |
|---|---|---|---|
| `h2r_vc0` | host | router | Host flits selected for VC0 |
| `h2r_vc1` | host | router | Host flits selected for VC1 |
| `r2h_vc0` | router | host | Router Local output flits for VC0 |
| `r2h_vc1` | router | host | Router Local output flits for VC1 |

Per-VC queues let the router's two credit values represent actual independent capacity. One shared FIFO with its full flag broadcast as two independent credits could over-allocate capacity, so that representation is rejected unless a separately reviewed shared-slot allocator maintains a strict total-capacity invariant.

Both directions use source-domain binary pointers for RAM addresses and registered Gray pointers for CDC. Each remote Gray pointer passes through the selected destination-domain synchronizer stages before local full/empty comparison. The chosen synchronizer depth, registered-flag convention, RAM read mode, and metastability/MTBF target remain open design decisions; no physical MTBF claim is made here.

## Handshake and flow-control contracts to approve

- Host submission: one 64-bit flit and a VC identity are presented with `host_tx_valid`; the accepting event is `host_tx_valid && host_tx_ready`. Only that event writes the selected Host-to-router queue.
- Router consumption: the HostBridge selects a non-empty VC queue only when the router Local input contract permits the selected VC. The read pointer advances only on the router's acceptance event.
- Router ejection: a Local output flit is written only on the router's qualified transmit event. The selected VC determines which Router-to-host queue receives the flit. The router sees that queue's available capacity as the matching VC credit.
- Host consumption: a VC arbiter selects one non-empty egress queue; `host_rx_valid && host_rx_ready` advances exactly that queue. Per-VC ordering is preserved. Cross-VC ordering is not promised unless the system-level protocol requires it.
- No multi-bit pointer or credit vector may be independently synchronized bit-by-bit. Pointer crossing uses the selected Gray-code FIFO method; unrelated status/control crossings need their own handshake or synchronizer contract.

The current source models do not expose all of these endpoints. In particular, the existing NoC input data port has no explicit transfer-valid/accept event and the current AFIFO top has no read/write enable or reset/clock ports. Do not claim this proposed interface matches existing RTL.

## Placement intent

- Place HostBridge adjacent to the Local router port, on the host-facing edge of the router domain.
- Keep each VC pair visually adjacent but separate the two directional CDC crossings. Gray-pointer synchronizers sit at the receiving side of each boundary; dual-clock memory is placed at the boundary and treated as a macro only after port and technology assumptions are fixed.
- Keep N/E datapaths on the router-domain sides of the floorplan. Local congestion must not force their main data paths through the CDC corridor.
- Physical dimensions, CDC MTBF, actual SRAM implementation, wire delay, and floorplan coordinates are unknown. No drawing coordinate or pixel distance is a physical distance.
