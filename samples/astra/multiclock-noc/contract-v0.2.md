# MCS1 synthetic integration contract proposal v0.2

**Status: proposed design assumptions; independent protocol review and Circuit IR still required.** This contract resolves interface ambiguities for a new synthetic evaluation case. It does not describe existing RTL, the current NOC5 fixture unchanged, or a production implementation.

## 1. Clock and data model

- `host_clk`: nominal 500 MHz. `router_clk`: nominal 1 GHz. Their phase and jitter are unconstrained; the frequency ratio is an analysis point, not a phase relationship.
- Router coordinate is `(0,0)` with N and E neighbors. The 64-bit single-flit format is an MCS1 assumption: `VC[63]`, `dst_x[62:59]`, `dst_y[58:55]`, `type[54:48]`, `payload[47:0]`. A destination `(0,0)` ejects Local; `dst_x > 0` routes E; otherwise `dst_y > 0` routes N. Out-of-range and unsupported destinations are protocol errors, not silently remapped.
- The HostBridge has four independent 16×64 queues: `h2r_vc0`, `h2r_vc1`, `r2h_vc0`, and `r2h_vc1`. A queue's index is its VC; the embedded VC bit must agree with that index. No cross-VC ordering guarantee is made.
- The 16×64 storage is a logical dual-clock, dual-port memory with one synchronous write port and a fall-through head read. The small evaluation fixture may map it to registers; no SRAM macro, area, timing, or physical dimensions are claimed. A later macro substitution must preserve the external transaction contract and independently revise latency assumptions.

## 2. FIFO interface and pointer contract

For each queue:

- Write acceptance is `w_take = w_valid && w_ready` on the rising edge of its write clock. `w_ready = !full && !write_reset_busy`; rejected writes change neither memory nor pointer.
- Read presentation is `r_valid = !empty && !read_reset_busy`; `r_data` is the word at the current read address. Read acceptance is `r_take = r_valid && r_ready` on the rising edge of the read clock. If `r_valid && !r_ready`, data and pointer remain stable.
- Binary pointers are 5 bits for 16 entries (4 address bits plus one wrap bit). Each domain registers its Gray pointer as `bin ^ (bin >> 1)` and sends that Gray pointer through two destination-clock synchronizer stages. Data bits cross only through the dual-clock storage.
- Full is generated in the write domain by comparing the next write Gray pointer with the synchronized read Gray pointer with its two most-significant bits inverted. Empty is generated in the read domain by comparing the next read Gray pointer with the synchronized write Gray pointer. The exact implementation must still be checked in the event model and netlist.
- Full/empty deassertion is pessimistic while the remote pointer traverses its synchronizer. No fixed host-to-router or router-to-host latency is promised. This is consistent with standard asynchronous-FIFO pointer synchronization guidance and with vendor FIFO documentation that flag/data latency depends on configuration.

## 3. Router/bridge boundary

The reduced N/E/Local router has an explicit Local ready/valid adapter; it does not reuse the ambiguous implicit-valid Local boundary from NOC5.

- Host→router: each `h2r_vcN.r_valid/r_data` feeds Local input VC N. A router-domain round-robin selector may assert `r_ready` for at most one eligible VC per router cycle. The selected flit is accepted only on that VC's `r_valid && r_ready` event. A blocked or empty VC cannot pop.
- Router→host: the Local output arbiter may emit at most one flit per router cycle. `local_out_valid[vc]` and data feed `r2h_vcN.w_valid/w_data`; `w_ready` for each VC comes from that queue's router-domain full state. A full VC cannot accept or consume the flit; another VC remains eligible.
- Host egress: the host-domain adapter presents one `host_rx_data`, `host_rx_vc`, and scalar `host_rx_valid`; `host_rx_ready[vc]` advertises whether that VC may transfer. A round-robin selector chooses one nonempty, ready VC. Transfer is `host_rx_valid && host_rx_ready[host_rx_vc]`, and advances exactly the selected queue. At most one flit is offered per host cycle; cross-VC order is unspecified.
- N/E router links retain the repository NOC5 credit-event contract: four downstream slots per output/VC at reset, one credit consumed per launch, and a returned credit advances through its one-stage Credit FF. Their credit state is separate from Local's ready/valid queues. MCS-OP08 supplies a deterministic sink-return stimulus after 16 router edges so a zero-credit hold and recovery are observable; this delay is not a system latency guarantee.
- MCS1 makes N/E input flit validity explicit with `rx_valid` at its synthetic subsystem boundary; NOC5's implicit-valid external-link convention is not copied. N/E output credit-return pulses are per VC. Each N/E ingress FIFO is depth 4 × 64 per VC and returns one upstream credit only when that VC's FIFO entry is popped, through the specified one-stage return register.
- Each N/E input VC starts with four upstream credits when common reset-busy deasserts. The neighbor consumes one credit per `rx_valid` flit and must hold the next flit until credit returns. MCS1 has no separate `rx_ready` input handshake: a valid flit with no corresponding upstream credit is a protocol violation. The ingress pop creates the matching per-VC credit-return pulse after one router-clock register; VC0 and VC1 accounting are independent.
- Router ingress comprises N, E, and Local. N/E each have two synchronous depth-4 input queues; Local consumes the two HostBridge `h2r` asynchronous FIFO outputs. Three per-input VC arbiters feed route decode and a 3 × 3 crossbar. Each output arbitrates independently; any input or output may be used by at most one grant in a router cycle. OP09 now covers a deterministic router-cycle vector with all three inputs, but the model is not yet integrated with the asynchronous FIFO/clock state.
- For the proposed cycle model, each input VC arbiter scans the two VCs round-robin, and each output arbiter scans physical inputs N→E→Local cyclically from the input after its last winner. Output priority state is per output (not shared across outputs); the output may grant at most one eligible input per cycle, with N/E grants additionally requiring positive credit for the request VC. This arbitration policy is a synthetic MCS1 assumption and remains pending independent protocol review.

## 4. Reset contract

- MCS1 has a common active-low `subsystem_reset_n`. Assertion resets all four FIFO pointer/flag domains and the router. Separate two-stage release synchronizers run on host and router clocks; a stopped clock keeps its domain in reset-busy.
- Either host or router reset request asserts the common subsystem reset. Independent unilateral reset of one side of a live FIFO is unsupported in this evaluation design because it could leave its remote pointer/occupancy view inconsistent.
- Traffic is disabled until both ends of each queue and the router report reset released. Reset flushes queued flits; software must replay transactions from the new reset epoch. No in-flight transaction preservation is claimed across reset.
- Reset-skew scenarios vary which clock starts/releases first. They do not assert a one-sided FIFO reset while preserving the other side's contents.

## 5. Invariants and required event cases

For each FIFO independently, `accepted_writes - accepted_reads = occupancy`, with `0 ≤ occupancy ≤ 16`. The accepted read sequence must equal the accepted write sequence for that VC. In addition:

1. Fill VC1 while VC0 drains; VC0 progress and data ordering remain unaffected.
2. Fill VC0 while VC1 drains; VC1 progress and data ordering remain unaffected.
3. Exercise pointer wrap, simultaneous read/write on separate clocks, and empty/full boundary stalls.
4. Stall both Local egress VCs while N↔E traffic continues when it has independent router resources and credit.
5. Start host and router clocks in either order after common reset. No transfer occurs until both domains are ready; resumption delivers only post-reset traffic.
6. Exercise same-output N/E arbitration, no-credit hold, and return-credit VC isolation using the unchanged NOC5 credit rules.

The 500 MHz host-side theoretical maximum is `64/8 × 500 MHz = 4 GB/s` per direction. The 1 GHz router Local interface has an 8 GB/s per-direction service ceiling. These are width×frequency bounds, not measured sustained throughput; CDC, arbitration, and backpressure can reduce achieved rates.

## 6. Evidence and remaining review

The two-stage Gray-pointer synchronizer, local full/empty generation, and accepted-enable gating follow the classic asynchronous FIFO design method; AMD's current FIFO guide also documents enable gating, reset-busy behavior, and configuration-dependent latency. See [references.md](references.md).

This contract resolves the proposed interface/data/reset choices only. Remaining work before Circuit IR:

- independently review the stated Local ready/valid adapter against the NOC5 credit boundary, the new per-output RR policy, and the reduced-router behavior;
- expand OP09 beyond its fixed vector to cover changing contention/backpressure, reset, and full credit-count trajectories, then compose it with the FIFO/CDC state in [`event-model.mjs`](event-model.mjs);
- expand the complete resource and per-Net inventory, then verify the planned leaf count rather than relying on the old ~129 estimate;
- generate bridge-detail, N/E/Local-router-detail, top-level subsystem, and combined operation views with the standard CLI; report validator coverage and visual review separately;
- keep CDC MTBF, RAM macro choice, physical dimensions, and timing closure explicitly outside this synthetic result until implementation-specific parameters exist.

Do not call the contract approved or the circuit complete until those checks have been recorded.
