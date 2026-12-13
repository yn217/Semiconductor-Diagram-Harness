# MCS1 proposed architecture

`contract-v0.2.md` is the source of truth for interface, FIFO, reset, clock, and transaction semantics. This document summarizes the hierarchy and floorplan intent only. MCS1 remains a synthetic design proposal pending a two-clock event model and independent protocol review.

## Hierarchy

```text
MCS1 host-connected NoC subsystem
├─ HostBridge (host_clk 500 MHz ↔ router_clk 1 GHz)
│  ├─ Host flit/VC decode and h2r VC0/VC1 asynchronous queues
│  ├─ Router-domain one-of-two Local input adapter
│  ├─ Router-to-host r2h VC0/VC1 asynchronous queues
│  └─ Host-domain one-of-two VC output adapter
└─ NOC3 corner router (router_clk 1 GHz)
   ├─ N/E/Local ingress, each with two VC queues and route decode
   ├─ N/E credit-based egress and Local ready/valid egress
   └─ 3 × 3 64-bit crossbar
```

NOC3 narrows the repository's synthetic NOC5 topology to N/E/Local so Local CDC behavior can be evaluated while N/E demonstrate independent output concurrency. NOC5 is source material; the reduction and changed Local adapter require their own behavioral checks.

## CDC and placement intent

- Place HostBridge adjacent to the Local router interface. Keep host-domain controls on the host side and router-domain read/write pointers on their owning sides.
- Draw each of the four asynchronous queues as storage with explicit write/read domains. Show Gray pointer synchronizers at the destination sides. Do not draw 64 independent data-bit synchronizers.
- Keep N/E datapaths out of the Local CDC corridor so local backpressure does not visually imply global router stall.
- Keep VC0 and VC1 queue paths distinguishable without relying on color; retain a drill-down to each queue's pointer and memory structure.
- Treat dimensions and locations as schematic floorplan intent only. No coordinate is a physical distance, and no macro, MTBF, area, or timing claim is available.

## Evidence boundary

The 4×16×64 storage requirement accounts for 4096 data bits, excluding pointer, synchronizer, reset, and router storage. The previous 129-leaf estimate is unverified and predates the v0.2 adapter/reset choices. Recount the expanded Circuit IR before reporting complexity or generating the full hierarchical views.
