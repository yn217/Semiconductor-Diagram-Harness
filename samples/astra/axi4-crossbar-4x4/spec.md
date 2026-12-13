# AXI4 crossbar, 4 managers × 4 subordinates

Status: synthetic architecture evaluation proposal; not RTL verified and not a golden. Fixture revision `axi4x4-v1`.

## Purpose

Exercise a nontrivial shared interconnect with independent AXI channels, per-target arbitration, write-address/data association, ID-based response routing, four subordinate width adapters, and repeated ingress/egress structures. This proposal is intended to expose representation and placement limitations in the diagram harness, not to prescribe a production crossbar microarchitecture.

The protocol is AXI4 (not AXI3): AW, W, B, AR, and R are independent channels; W has no WID. A manager's write data follows its accepted AW order. Responses can complete out of order across different IDs, while same-ID ordering constraints remain. See the Arm protocol references in `references.md`.

## Topology and assumptions

- Four managers, M0–M3, each with 40-bit byte addresses, 8-bit AXI4 LEN, 4-bit original ID, 128-bit W/R data, and 16-bit WSTRB.
- Four subordinates, S0–S3. S0 and S1 are 128-bit; S2 and S3 are 64-bit. A target-side width adapter converts 128-bit internal beats to each target width; 64-bit reads are assembled into 128-bit manager beats. Exact unaligned/narrow transfer behavior is outside this fixture.
- Address decode maps four non-overlapping 1 GiB windows: `0x0000_0000–0x3fff_ffff`→S0, `0x4000_0000–0x7fff_ffff`→S1, `0x8000_0000–0xbfff_ffff`→S2, `0xc000_0000–0xffff_ffff`→S3. Unmapped addresses return DECERR through a separately identified error path; upper address bits [39:32] must be zero. One write-error context drains W through WLAST; one read-error context emits ARLEN+1 zero-data beats. AW and AR error contexts can progress independently; arbitration within each context is serialized.
- Each target has an independent round-robin AW arbiter and AR arbiter. Concurrent requests to different targets may proceed in parallel. Same-target requests serialize at the corresponding address arbiter.
- Each manager has an AW-order route-token FIFO. On each accepted AW, it stores the decoded target (3 bits, including the DECERR path) and AWLEN. Its W stream is directed to the target at the head of this FIFO; a beat counter tracks AWLEN+1 beats and WLAST retires the route token. This enforces AXI4 AW/W association without inventing WID.
- Each target's accepted AW/AR ID is extended with a 2-bit manager tag before egress. B/R responses use this tag to select the originating manager, strip the tag, and return the original 4-bit ID. A concrete ID remapping table, same-ID ordering scheduler, timeout, and error recovery are not specified.
- B and R channels have separate per-manager response queues. Responses remain independent of new address requests and data movement. Backpressure propagates through elastic queues; no combinational ready loop is intended, but exact register-slice placement is unspecified.
- All logic uses one 1 GHz clock and synchronous active-low reset. CDC is explicitly out of scope.

## Expected hardware resources

The IR should model: 4 manager ingress sets; 4 AW and 4 AR address decoders; 4 target AW and 4 target AR arbiters; 4 AW-order route-token FIFOs; W routing and per-target W channel selection; 4 target width adapters; 4 target egress sets; 4 B and 4 R response demultiplexers; per-manager B/R response queues; ID tag/strip logic; and one crossbar controller/error responder. Repeated structures must be grouped as arrays where the selected view permits, while the member map retains every independent interface and endpoint.

An inventory estimate of 60–100 resources is a target, not permission to fabricate redundant arbiters or FIFOs. Internal muxing should not be represented as standalone resources unless the selected abstraction exposes it. A `switch`/crossbar symbol may represent the sparse fabric, but its distinct AW/W/B/AR/R connectivity must remain traceable.

## Performance assumptions to check

At 1 GHz, a 128-bit full-rate channel carries 16 GB/s per direction, and a 64-bit target carries 8 GB/s before protocol overhead. Four managers can offer 64 GB/s aggregate per direction, but each target is independently limited by its width and arbitration. The proposal does not assert all-target sustained throughput because burst schedule, queue depth, adapter policy, and arbitration latency are unspecified. No latency numbers are golden.

## Required operation views

1. Same-target AW conflict from M0 and M2; show target arbiter and the corresponding route-token enqueue order.
2. AW/W association with an earlier AW stalled at a 64-bit target while a later transaction targets another slave. Do not imply W can be reordered independently of accepted AW order on one manager.
3. Parallel reads from different managers to S0 and S3, including width conversion and independent R backpressure.
4. Out-of-order completion across distinct extended IDs and return routing to the correct manager; same-ID response ordering remains constrained.
5. Unmapped-address DECERR path, visibly separate from ordinary subordinate traffic.

All operation overlays must preserve base-view coordinates, dimensions, and routes. If the renderer cannot overlay exact channel subsets safely, report BLOCKED rather than simplify the topology.

## Acceptance and limits

- Endpoint audit proves every declared channel Net is connected once to its intended source/sink, with consistent width, direction, and ID/member mapping.
- AW-order W-token behavior, target arbitration, ID extension/stripping, width adaptation, and error routing are documented as explicit assumptions and tested in the reference model before calling the fixture topology checked.
- Rendered visual quality is reviewed separately from topology and arithmetic checks. A generated image that hides channel independence or route ownership fails even if the validator passes.
- This proposal is not an implementation of AXI4, an assertion suite, RTL-equivalence evidence, or a timing/throughput guarantee.
