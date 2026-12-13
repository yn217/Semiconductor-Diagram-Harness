# MCS1 combined operation scenarios

These are expected-behavior vectors for the synthetic integration contract in [contract-v0.2.md](contract-v0.2.md), not RTL results. Implemented reference-model evidence and its scope are listed in [model-results.md](model-results.md); unmodeled portions remain requirements only.

## MCS-OP01 — interleaved VC ingress and independent routing

1. Host submits VC0 flits A0, A1, A2 and VC1 flits B0, B1, B2 in alternating order at the 500 MHz interface.
2. The HostBridge writes each flit only to its selected VC queue. The router-clock selector reads only a nonempty VC permitted by the Local input ready/valid contract.
3. Route A0/A1/A2 to E and B0/B1/B2 to N. N and E are distinct outputs, so grants may proceed in parallel when each head is available and its output VC has credit.
4. Expected: each VC's accepted/emitted sequence is preserved; no flit is duplicated or lost; one VC's full/blocked state does not alter the other VC's occupancy or credit.

## MCS-OP02 — VC0 host egress blocked while VC1 progresses

1. Host deasserts `host_rx_ready[0]` and keeps `host_rx_ready[1]` asserted.
2. Fill `r2h_vc0` to its 16-entry boundary while keeping `r2h_vc1` below capacity.
3. Expected: the router never writes a 17th VC0 flit; the VC0 head remains pending. VC1 may be selected and accepted independently, with at most one host output flit per host cycle. The router-domain VC0 write-ready state changes only after the synchronized VC0 read pointer reflects host consumption.
4. Reassert `host_rx_ready[0]`. VC0 resumes in order; no VC1 activity changes VC0's FIFO state.

## MCS-OP03 — independent clocks and pointer visibility

1. Run host and router domains at nominal 500 MHz and 1 GHz with several unconstrained phase offsets; include intervals where either clock starts late.
2. Write entries, then stop host writes while router reads. Separately, stop router reads while host writes.
3. Expected: local full/empty status remains conservative while remote Gray pointers synchronize. Stalls change occupancy and latency, but not per-VC sequence. Do not infer a fixed latency from the frequency ratio.

## MCS-OP04 — pointer wrap and common reset with release skew

1. Exercise same-FIFO read and write acceptance on concurrent clock edges near pointer wrap.
2. Assert the common subsystem reset from a host reset request while both clocks continue; repeat with a router reset request. Start/release host and router clocks in either order after reset assertion.
3. Expected: all four FIFOs and the router reset as one subsystem. No transaction is accepted until both sides of the relevant FIFO and the router leave reset-busy. Queued pre-reset flits are flushed; only explicitly replayed post-reset traffic may appear. Independent unilateral reset with the other side retaining FIFO state is unsupported.

## MCS-OP05 — local egress backpressure does not stop unrelated outputs

1. Block both HostBridge egress VCs while sending N→E and E→N traffic with sufficient N/E credits.
2. Expected: Local-bound traffic stalls at the Local output adapter. Independent N/E grants continue if they do not contend for the same router resources; Local full state does not consume N/E credits or pop unrelated inputs.

## MCS-OP06 — same-output conflict and N/E credit isolation

1. Use the NOC5 contract vector: W/VC0 and Local/VC0 request E; E/VC0 has one credit and E/VC1 has four; W has priority.
2. Expected: one launch/pop, E/VC0 decrements once, the losing Local request holds, and E/VC1 state is unchanged. A VC1 return cannot re-enable VC0.

## MCS-OP07 — composed local loopback with VC-specific host backpressure

1. Host submits 24 Local-destination flits per VC through one alternating 64-bit host stream. The HostBridge demultiplexes by the flit's VC bit into the two `h2r` queues.
2. The router Local-input selector serves at most one VC per router edge and forwards the flit to that VC's `r2h` queue. Hold `host_rx_ready[0]` low until 85 ns; keep VC1 ready.
3. Expected: VC0's `r2h` queue fills and holds its head. The router stops consuming VC0 ingress when its egress queue is full, while VC1 can continue through the Local path. After VC0 becomes ready, both queues drain.
4. Acceptance: for each VC, all 24 input flits appear exactly once and in order at host output; no host or router interface accepts more than one flit per cycle; per-VC FIFO occupancy stays in [0,16].

This is a composed fixed-Local-path evaluation. It does not model N/E route traversal, physical crossbar conflicts, or the production router implementation.

## MCS-OP08 — N/E credit forwarding continues during Local VC0 backpressure

1. Host submits 24 VC0 flits addressed to Local and 24 VC1 flits on the same alternating host stream. VC1's first 12 flits target E and its next 12 target N.
2. Hold `host_rx_ready[0]` low until 85 ns. VC0's Local egress queue should fill. The router's Local ingress selector must bypass a blocked Local VC0 head when VC1 is eligible for E or N.
3. Each N/E output VC starts with four credits. This vector schedules its downstream sink to return each used credit 16 router edges after launch; the existing one-edge credit counter register adds its stated delay. This timing is test stimulus only, not a system latency guarantee.
4. Expected: each N/E launch consumes exactly its own output/VC credit; a zero-credit request holds its head; a return updates only the matching output/VC; VC0 Local delivery resumes when host ready returns.
5. Acceptance: all input flits are accounted for exactly once in route-specific outputs; N/E credit + downstream occupancy + registered returns equals four for each output/VC; no-credit heads later grant without changing identity or order.

The vector uses only the HostBridge Local input and has no competing W/N/E router input queues. It tests routing and credit behavior on the composed Local-origin path, not multi-input crossbar conflict resolution.

## MCS-OP09 — competing physical inputs and disjoint crossbar grants

1. Present simultaneous eligible flits on N, E, and Local inputs. Include two requests for the same output/VC and requests to distinct outputs.
2. Keep the competing same-output request pending; allow disjoint input/output pairs to transfer concurrently, subject to output VC credit and Local FIFO readiness.
3. Pop N/E ingress entries only for granted inputs; return exactly one credit for each popped VC through the one-stage registered return path.
4. Expected: at most one grant per physical input and output in a cycle; no input is consumed twice; same-output arbitration is deterministic and losers retain their head flit; disjoint grants may proceed together; all per-VC credit and queue conservation invariants hold.
5. Add negative vectors for duplicate grants, wrong-VC credit return, credit underflow/overflow, and a pop without a grant.

Status: a router-cycle abstraction is implemented and reported in [`model-results.md`](model-results.md), including exhaustive one-cycle request/credit-availability combinations, negative guards, and a simple persistent-contender RR sequence. It is not yet integrated with the async FIFO clock model, and it does not replace independent review or the missing full hierarchy/Net inventory.

## MCS-OP10 — N/E ingress credit exhaustion and VC isolation

1. After common reset-busy deasserts, each N/E input VC has four upstream credits. Present four VC0 flits and a fifth pending flit; also present a VC1 flit on the same physical input.
2. Accept no more than four VC0 flits. Keep the fifth pending while VC0 has zero credits, while allowing VC1 to accept and advance independently.
3. Pop one VC0 entry. Return exactly one VC0 credit after the one-stage register, then accept the fifth VC0 flit without changing VC1 credit or ordering.
4. Negative case: an `rx_valid` flit arriving while that VC has zero upstream credits is a protocol violation and must not be silently enqueued or dropped.
5. Acceptance: for each VC, accepted arrivals minus accepted pops equals queue occupancy; source credits + queued entries + registered returns = four; the returned credit matches the popped flit's VC.

Status: a separate ingress-credit abstraction passes and is listed in [`model-results.md`](model-results.md). It is not yet coupled to OP09 arbitration/queue state.

## Required event-model log

Bind FIFO/CDC scenarios to host/router edge schedules, with 5-bit binary/Gray pointers, two synchronizer stages, explicit full/empty updates, fall-through memory reads, and common-reset release. OP09 uses a router-edge cycle abstraction. Record each accepted read/write, occupancy, binary/Gray and synchronized pointers, full/empty/busy, per-VC credit, route, grant, and emitted flit. The reference model must include positive and negative cases for simultaneous edges, wrap, full/empty stalls, reset release skew, VC isolation, and N/E parallelism.

`event-model.mjs` exercises FIFO/CDC cases, a composed Local-origin route/credit path, two isolated router-credit vectors, a three-input router-cycle abstraction for OP09, and an isolated N/E ingress-credit case for OP10. [`model-results.md`](model-results.md) records what passed and the limits. OP05/OP06 remain isolated vectors; OP08 does not include N/E ingress or cross-input arbitration. OP09 checks one deterministic multi-cycle vector plus exhaustive one-cycle request patterns; OP10 checks credit/backpressure separately. Neither is the full CDC-integrated subsystem.
