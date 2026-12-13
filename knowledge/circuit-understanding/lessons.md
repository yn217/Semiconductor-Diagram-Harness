# Circuit-understanding lessons

Generated from lessons.json (edit that file, not this one). One entry per generalisable lesson; evidence ids refer to the review documents.

## LES-01  FIFO or queue without pop / full / empty on nets

- **Applies to:** queues, order FIFOs, W-route FIFOs, skid/response/fill queues
- **Symptom:** A scenario trace cannot advance the head (second burst never selected), cannot show back-pressure, or the consumer cannot tell a real head from garbage.
- **Check (IR):** For every fifo instance list ports push, pop, full, empty, in, out. Each must be on a net with a sink (pop must have a driver, full a consumer if depth is finite, empty a consumer that gates the output use).
- **System-level check:** Trace producer(s) feeding push and the consumer(s) draining pop; follow full from the FIFO to the stage that stops producing (does it reach before allocation?) and empty to the consumer gate. Check push+pop in the same cycle (depth unchanged, head advances, no write to a full slot), and that the head data is held stable until pop. Overflow shows as push with full=1 reachable (producers outnumber depth, LES-12); underflow as consumer use with empty=1; deadlock as full whose only pop depends on the blocked producer; throughput loss as full asserted below real capacity (threshold credit).
- **Fix pattern:** Add pop driven by the event that consumes the head (e.g. WLAST handshake), empty to the consumer, full to the producer or arbiter hold. Push from the handshake-qualified net, not the decode.
- **Limits:** A fifo that is only an abstract boundary stand-in may omit handshakes if the scope limit is declared. A connected pop with the wrong driver also fails.
- **Evidence:** AX-3 @ docs/circuit-review-axi-noc5.md; AX-4 @ docs/circuit-review-axi-noc5.md; D-3 @ docs/circuit-review-dma2-l2c.md; D-4 @ docs/circuit-review-dma2-l2c.md; NOC-1 @ docs/circuit-review-axi-noc5.md; L-7 @ docs/circuit-review-dma2-l2c.md; L-9 @ docs/circuit-review-dma2-l2c.md; CSC-001 row @ docs/circuit-review-r2-dma2-l2c.md
- **Related CSC:** CSC-001

## LES-02  Arbiter without grant return to the losers

- **Applies to:** arbiters, merge muxes, round-robin joins, memory/AXI port sharing
- **Symptom:** Contention cannot be traced: the loser's hold, retained request FF and select of the shared mux are invisible; a store or response is silently dropped when the loser is a datapath writer.
- **Check (IR):** For each switch/arbiter with N requesters, check each requester has a grant (or ready) net back to its producer and the producer holds on no-grant. For datapath arbiters (write port, reply port) check the loser has a retry path.
- **System-level check:** For each requester follow request -> arbiter -> shared resource -> response/ack, and the grant back to the requester FF. Check what the loser does that cycle (hold request, retain data, not pop its FIFO), that the winner's grant and the mux select are the same cycle, and that two arbiters in series (AW and W) agree on the winner. Starvation shows as a fixed priority with no pointer (LES-14); lost data as a loser without hold; deadlock as hold waiting for the resource the winner needs.
- **Fix pattern:** Per-requester grant nets to the requesting FF/stage; request stays asserted until grant; for datapath losers add commit_ack/replay or make one side the only loser (and let it wait).
- **Limits:** A join returning one index (not per-input grant) is acceptable when the response side is declared abstract; state it.
- **Evidence:** D-5 @ docs/circuit-review-dma2-l2c.md; D-10 @ docs/circuit-review-dma2-l2c.md; L-4 @ docs/circuit-review-dma2-l2c.md; AXN-1 @ docs/circuit-review-r2-axi-noc5.md; AX-7 @ docs/circuit-review-axi-noc5.md
- **Related CSC:** CSC-002

## LES-03  Select or decode computed before the register slice, data taken after

- **Applies to:** spill registers, pipelined demux/mux, decoders ahead of FIFOs, SRAM read latency (delay stages)
- **Symptom:** Select/stall refers to the beat one cycle ahead of the data; ID-table compare, W-route push and mux select act on different beats.
- **Check (IR):** For each select/stall net find the beat it was computed from and the stage of the data it steers. Look for a register/spill instance between the decoder tap and the consumer.
- **System-level check:** Trace one beat from decoder through every register to every consumer of its select (demux, ID table, order FIFO push, stall) and record the cycle index at each tap; all consumers of one beat must see the same cycle. Also trace a stall cycle: the select must stay with the held beat. Misalignment shows as wrong-target routing or a stall computed for the following beat; no deadlock, but ordering errors downstream.
- **Fix pattern:** Carry the select as extra payload through the slice, or decode on the post-slice net. Align SRAM-latency side data (pending bits) with a delay stage.
- **Limits:** Pure combinational paths need no alignment. Check that delay and array are one stage, not two.
- **Evidence:** AX-1 @ docs/circuit-review-axi-noc5.md; AX-2 @ docs/circuit-review-axi-noc5.md; L-13 @ docs/circuit-review-dma2-l2c.md; CSC-006 row @ docs/circuit-review-r2-axi-noc5.md
- **Related CSC:** CSC-006

## LES-04  Stall only at the first stage; resource found full after allocation (no reservation)

- **Applies to:** pipelined caches, MSHR/WB/response-queue credit, DMA issue with ROB/slot, any multi-stage admission
- **Symptom:** Requests already in later stages reach a full MSHR/WB/queue; a stall net holds S0 only; full is discovered after allocation.
- **Check (IR):** List every finite resource allocated at stage k. Trace its full/free net to the stage that admits work; require free > in-flight count computed at admission, or a hold in every stage before allocation.
- **System-level check:** Follow one request from admission to its last resource use and list resources taken at each stage; compare the number of requests possibly in stages between admission and last use with free entries at admission. Check the stall path reaches the requester boundary (ready/full) and that hits/other traffic are or are not stalled (throughput). Failure shows as full discovered late (overflow or drop), or as over-conservative credit idling the bank (throughput loss, e.g. hits stalled at 5 of 8 entries).
- **Fix pattern:** Credit/reservation at admission: free_resource > count(in-flight requests that may still need it). Reserve R/B space and slots at issue (DMA).
- **Limits:** Conservative: also stalls hits and secondaries. Single push per cycle assumption must be stated (response-queue credit). Draw as admission control, not as a global pipeline stall.
- **Evidence:** L-1 @ docs/circuit-review-dma2-l2c.md; L-15 @ docs/circuit-review-dma2-l2c.md; N-L7 @ docs/circuit-review-r2-dma2-l2c.md; N-L5 @ docs/circuit-review-r2-dma2-l2c.md; D-4 @ docs/circuit-review-dma2-l2c.md
- **Related CSC:** CSC-005

## LES-05  State bit or per-entry flag without a clear path (or set path without matching clear)

- **Applies to:** ROB complete bits, pending/reserved way bits, scoreboards (seen/valid), wait tags, free bitmaps
- **Symptom:** Stale flag after slot reuse lets a later reader consume data that has not arrived; a bit set from two sources is cleared for only one.
- **Check (IR):** For each per-entry state memory list set ports and clear ports and their drivers; require a 1:1 pairing between the set condition and the clear condition (same entry index, same event class).
- **System-level check:** Follow the entry lifecycle: allocate/set, use, release/clear, re-allocate, and check the bit state at re-allocation and at every reader (drain, compare, choose). Check the set and clear events cannot coincide on one entry, and that a reader sees the bit only after the data it guards is valid. Failure shows as a reader consuming stale data after slot reuse, a permanently reserved entry (capacity shrinks, then npend-type deadlock), or a bit cleared early.
- **Fix pattern:** Add clr driven by the drain/release event with the entry index; add a valid strobe on set/clear buses.
- **Limits:** Counters with inc/dec strobes fall under LES-08. A clear that can target the wrong entry (index from the wrong waiter) is the same bug.
- **Evidence:** D-1 @ docs/circuit-review-dma2-l2c.md; L-2 @ docs/circuit-review-dma2-l2c.md; R3-1 @ docs/circuit-review-r3-l2c.md; CSC-004 row @ docs/circuit-review-r2-dma2-l2c.md; R4-3 @ docs/circuit-review-r4-l2c.md
- **Related CSC:** CSC-004

## LES-06  Secondary miss reserves a second resource (victim way, WB push, LRU touch)

- **Applies to:** lockup-free caches, MSHR merge, any primary/secondary request split
- **Symptom:** A request merging into an in-flight miss still sets a pending bit or evicts a victim; the clear path covers only the primary, so the set degrades and WB entries are wasted.
- **Check (IR):** Trace a second request to a line already in the MSHR. Every side effect (reserve, victim valid/evict, touch push) must be gated by primary-miss (merge=0). Look for a merge output fed back to the lookup stage.
- **System-level check:** Run primary then secondary request to one line through lookup, MSHR CAM, reservation, WB push, LRU touch, refill and release; count each resource taken and released per request. Resources taken minus released must be zero per line, and exactly one reservation per line. Failure shows as leaked pending bits (set shrinks to fewer ways, then stall), wasted WB credits, or a double fetch.
- **Fix pattern:** Export the MSHR merge signal (sec) to the lookup stage; derive pm = miss AND NOT sec and use it for reservation, eviction and LRU touch push.
- **Limits:** The merge-to-choose path creates an instance-level cycle although signal paths are acyclic (LES-22). Gating stated only in detail text is LES-21.
- **Evidence:** R3-1 @ docs/circuit-review-r3-l2c.md; R4 section 2.1 @ docs/circuit-review-r4-l2c.md; L-5 @ docs/circuit-review-dma2-l2c.md; L-6 @ docs/circuit-review-dma2-l2c.md
- **Related CSC:** CSC-004

## LES-07  Resource chosen at miss time is neither reserved nor invalidated (victim way)

- **Applies to:** set-associative caches, replacement logic, write-back buffers
- **Symptom:** A store hit to the victim line after the WB push is overwritten at refill (lost update); a third miss in the set picks the way of an in-flight miss.
- **Check (IR):** Check that the chosen victim way has a per-way pending bit set at S3, read by compare and by choose, cleared on the refill write.
- **System-level check:** Trace a victim line from choose through the WB push, to the in-flight window until refill: ask what a store/hit/third miss to that set or line sees in each cycle (compare, pending, choose). Failure shows as lost update (store overwritten by refill), evicting a line that is still being fetched, or both ways pending with no release (deadlock, LES-09).
- **Fix pattern:** Per-set per-way pending bit; compare treats pending way as no match; choose skips pending ways and stalls (npend) if none.
- **Limits:** Both ways pending stalls S0; release must not depend on the stalled request (LES-09).
- **Evidence:** L-2 @ docs/circuit-review-dma2-l2c.md; N-L1 @ docs/circuit-review-r2-dma2-l2c.md; R3 CSC-004 row @ docs/circuit-review-r3-l2c.md
- **Related CSC:** CSC-004

## LES-08  Storage with two or more writers and no select / separate port

- **Applies to:** LRU arrays, ctx registers, credit counters, ID tables, waiter-count tables
- **Symptom:** Two sources into one write port with no priority; a simultaneous write is lost or undefined.
- **Check (IR):** For each memory/register list the writer nets. Need a select/arbitration net, a distinct port per writer, or (counters) per-entry strobes with a stated simultaneous-update rule.
- **System-level check:** For every writer list the cycle(s) at which it can fire and the entries it addresses; build the pairwise table of same-cycle same-entry and different-entry combinations and check each is excluded, prioritised or served by separate ports. For counters add the net-zero case. Failure shows as lost update on one writer, starvation of the lower-priority writer (queued touches never drained), or double allocation.
- **Fix pattern:** Single writer through one arbiter (queued LRU touches wait behind array writes); or enumerate write ports and state that different-entry writes may share a cycle.
- **Limits:** Up/down counters with one-hot strobes are exempt if inc+dec same cycle is defined (net zero). Same-entry exclusivity may rest on assumptions (LES-23).
- **Evidence:** N-L3 @ docs/circuit-review-r2-dma2-l2c.md; D-5 @ docs/circuit-review-dma2-l2c.md; CSC-003 row @ docs/circuit-review-r2-axi-noc5.md; R3-4 @ docs/circuit-review-r3-l2c.md; R4-4 @ docs/circuit-review-r4-l2c.md
- **Related CSC:** CSC-003

## LES-09  Stall released only by an event that the stalled request itself blocks (wait-for cycle, including via the environment)

- **Applies to:** admission stalls, refill vs in-flight set blocking, requester/response coupling, resource wait chains
- **Symptom:** A stalled request holds a lock that blocks the one event (refill, ack, drain) that would clear its stall: deadlock or starvation.
- **Check (IR):** For each stall cause in the admission block list the event that clears it and check that event's own enable cannot depend on the stalled request (block compares range over admitted entries only). Include environment edges (requester must drain responses).
- **System-level check:** Build a wait-for graph: node per blocked entity (stalled request, queue, refill, ack, environment requester), edge to the entity whose event clears the stall; include edges via resource credits and via the environment. Any cycle is a deadlock candidate unless one edge is broken by a bound (age counter) or an environment contract; then confirm the cycle is signal-level, not only instance-level (LES-22). Starvation (not deadlock) shows as an edge whose event loses an arbiter forever.
- **Fix pattern:** Define blocking sets over admitted (inserted) entries only; add an age counter bounding refill starvation; state environment contracts as assumptions of kind environment.
- **Limits:** An instance-graph cycle can be a false alarm (LES-22). A contract on the environment cannot be proven in the IR.
- **Evidence:** N-L1 @ docs/circuit-review-r2-dma2-l2c.md; N-L4 @ docs/circuit-review-r2-dma2-l2c.md; R3 section 3 @ docs/circuit-review-r3-l2c.md; R3-5 @ docs/circuit-review-r3-l2c.md; R4 section 3 @ docs/circuit-review-r4-l2c.md
- **Related CSC:** CSC-005

## LES-10  Policy condition implemented as one combinational bit instead of per-entry state

- **Applies to:** write-back hazard hold, wait tags, read queue gating
- **Symptom:** The hold drops when the compare input changes while the hazard persists, or an unrelated older request is blocked.
- **Check (IR):** For each hold/stall driven by a compare (CAM hit) check whether the compare input is stable until the hazard clears; look for a per-entry set/clear pair.
- **System-level check:** Follow the hazard from the event that creates it (WB push) through the compare to the request that must wait, then to the event that clears it (ack, free). Check the wait state survives between those events independent of compare inputs, that unrelated entries still flow (head-of-line), and that the clear event always occurs. Failure shows as an early release (stale read), blocked unrelated reads (throughput), or a tag that never clears (deadlock).
- **Fix pattern:** Per-entry wait tag set at enqueue by the compare and cleared by the entry-free event; empty/sendable means no sendable entry.
- **Limits:** A secondary request must not set a tag (gate with new). empty must mean no sendable entry.
- **Evidence:** L-3 @ docs/circuit-review-dma2-l2c.md; N-L6 @ docs/circuit-review-r2-dma2-l2c.md; R4-3 @ docs/circuit-review-r4-l2c.md
- **Related CSC:** CSC-004, CSC-008

## LES-11  Two producers share one mux/channel; interleaving breaks order

- **Applies to:** AXI W after AW order, status/data write sharing a master, shared select for AW and W
- **Symptom:** A side-band write (status) flips the shared select while earlier data bursts are still outstanding; W maps to the wrong AW.
- **Check (IR):** Find muxes whose select is shared between address and data channels; check that every producer entering the channel is recorded in the order FIFO and that none can enter while another's data is pending.
- **System-level check:** Trace every producer that can put a request on the shared channel and the cycle at which its address and data portions take the channel; the order FIFO must contain each address in grant order and the data mux must follow its head. Check outstanding data of producer A while producer B issues, and the last/pop event of each burst. Failure shows as data on the wrong address, order FIFO never popped (all producers stall), or accumulators mixing descriptors.
- **Fix pattern:** Quiesce the channel (stop issue until status B) or add a per-channel order queue and per-descriptor accumulators; push the status AW into the same order FIFO; status W carries WLAST.
- **Limits:** Quiescence costs throughput; state it as a trade-off, not as a performance model.
- **Evidence:** D-2 @ docs/circuit-review-dma2-l2c.md; N-D2 @ docs/circuit-review-r2-dma2-l2c.md; D9 row @ docs/circuit-review-r2-dma2-l2c.md
- **Related CSC:** CSC-002, CSC-006

## LES-12  Queue depth smaller than maximum outstanding producers

- **Applies to:** order FIFOs, fill queues, read queues, response queues
- **Symptom:** Overflow or deadlock at saturation: 16 AWs vs depth 8, 8 MSHRs vs 4 queue entries, 8 fills vs 2-deep fill queue.
- **Check (IR):** For each finite queue compute the maximum pushes before any pop (slots x channels, MSHR entries) and compare with depth or with a full-gated producer.
- **System-level check:** Compute producer count x per-producer outstanding limit (slots, MSHR entries, channels) and compare with the queue depth and the full-to-producer path; also compute the drain rate when the consumer is blocked. Failure shows as overflow (drop), full that stops an arbiter which blocks the pop (deadlock), or an oversized queue hiding the missing back-pressure.
- **Fix pattern:** Size to the bound, or wire full back to a producer hold.
- **Limits:** Depth values are author choices; only the inequality is checkable.
- **Evidence:** D-3 @ docs/circuit-review-dma2-l2c.md; L-7 @ docs/circuit-review-dma2-l2c.md; L-9 @ docs/circuit-review-dma2-l2c.md; N-L5 @ docs/circuit-review-r2-dma2-l2c.md
- **Related CSC:** CSC-001

## LES-13  Credit decrement / return timing inconsistent with pipeline stages

- **Applies to:** credit-based links, NoC routers, valid/ready credit loops
- **Symptom:** Decrement at ST while SA and ST are separate stages allows a double grant on the last credit; credit returned at grant frees the slot before the flit crosses.
- **Check (IR):** Locate the cred.dec and cred.inc drivers. The decrement must be at or before the grant that makes the credit visible to the next grant. The credit-return stage must be stated.
- **System-level check:** Trace one credit around the loop: initial count, decrement (which stage), flit traversal, buffer free, credit return (which stage), increment; verify count + in-flight flits + free buffer slots = depth in every cycle, including last-credit and same-cycle inc/dec. Failure shows as double grant on the last credit (overflow of the downstream buffer), credit loss (throughput decay to zero), or credit return before the slot is free.
- **Fix pattern:** Decrement at SA (grant registered), expose ok from the updated count; document credit return stage; define same-cycle inc+dec.
- **Limits:** Single-cycle SA+ST makes both consistent. Credit overflow is unchecked without a max guard.
- **Evidence:** NOC-5 @ docs/circuit-review-axi-noc5.md; NOC5N-1 @ docs/circuit-review-r2-axi-noc5.md; NOC5N-2 @ docs/circuit-review-r2-axi-noc5.md; T7 @ docs/circuit-review-r2-axi-noc5.md; NOC-8 @ docs/circuit-review-axi-noc5.md
- **Related CSC:** CSC-003, CSC-005

## LES-14  State pointer (round-robin) loaded every cycle without enable

- **Applies to:** arbiters, RR joins, VC and switch allocators
- **Symptom:** The pointer follows a meaningless index in idle cycles; fairness is lost.
- **Check (IR):** For each pointer register check en is driven by fire/valid and that d/q loop back to the arbiter ptr.
- **System-level check:** Trace pointer update across one idle cycle and one multi-requester cycle: check the pointer moves only on a fire, and that the winner has lowest priority next. Failure shows as unfairness or starvation of one requester under sustained contention, never as deadlock.
- **Fix pattern:** Gate with the grant/fire strobe.
- **Limits:** A documented design decision can be accepted if idx is held when idle.
- **Evidence:** AXN-3 @ docs/circuit-review-r2-axi-noc5.md; NOC5N-3 @ docs/circuit-review-r2-axi-noc5.md; AX-7 @ docs/circuit-review-axi-noc5.md; NOC-7 @ docs/circuit-review-axi-noc5.md
- **Related CSC:** CSC-009

## LES-15  Shared vector across entries cannot express pairing

- **Applies to:** VC allocators, separable allocators, per-input arbiter outputs
- **Symptom:** With both input VCs requesting or both output VCs free, the winning in-VC/out-VC pair cannot be encoded.
- **Check (IR):** Compare vector widths with entities: candidates should be per input VC, grants per output VC. Per-port widths are a smell.
- **System-level check:** Run the worst case for the allocator: all input VCs request one output, then both output VCs free with two requesting input VCs; follow each request to its pair grant and the resulting state update. Failure shows as one VC permanently losing (starvation) or a double-allocated output VC (state corruption).
- **Fix pattern:** One candidate vector per input VC (v:1) then pv:1 per output VC; pair by bit position.
- **Limits:** Acceptable if only one entity per port participates per cycle (state it).
- **Evidence:** NOC-2 @ docs/circuit-review-axi-noc5.md; T5 @ docs/circuit-review-r2-axi-noc5.md
- **Related CSC:** none (candidate new rule)

## LES-16  N waiters but one response path, or response from merged state

- **Applies to:** MSHR replay, refill install, store merge
- **Symptom:** The secondary waiter is never answered; a load that precedes a store to the same word returns the later store's data.
- **Check (IR):** Count waiters per entry versus response outputs/sequencer; check at which point (before or after store k) the response word is taken.
- **System-level check:** Follow a line with two waiters from allocate to free: list the waiters in order, the data point of each response, the response path/credit used per waiter, and the cycle the entry frees. Failure shows as a waiter never answered (requester hangs), wrong data, or an entry freed before the last waiter (use after free).
- **Fix pattern:** Replay sequencer (counter, one beat per waiter); free entry after the last waiter; waiter k answered from the line after stores 0..k only.
- **Limits:** Assumes waiter order in the table equals program order.
- **Evidence:** L-6 @ docs/circuit-review-dma2-l2c.md; N-L2 @ docs/circuit-review-r2-dma2-l2c.md; R3 scenarios A/B @ docs/circuit-review-r3-l2c.md
- **Related CSC:** CSC-008

## LES-17  Lookup races with install; same-set serialisation

- **Applies to:** caches with refill write ports, S1..S3 lookup stages
- **Symptom:** A request reads the array before the refill write but checks the CAM after slot release: duplicate fetch, line in both ways.
- **Check (IR):** Look for per-set blocking nets between in-flight lookups and the refill write (set compare, refill block) and a window check at S0.
- **System-level check:** Trace a request through S0..S3 relative to a refill write to its set and to the CAM check: enumerate the orderings (refill before S1 read, between S1 and S3, after S3) and check each is blocked or consistent. Failure shows as duplicate fetch, a line in both ways, or a stalled S0 request blocking the refill (LES-09); refill starvation shows as refill losing the write port forever.
- **Fix pattern:** Block the refill while a request of the same set is admitted; delay S0 by one cycle when refill fires in its set; bound refill starvation with an age counter.
- **Limits:** The block set must exclude non-admitted S0 requests (LES-09).
- **Evidence:** L-8 @ docs/circuit-review-dma2-l2c.md; N-L1 @ docs/circuit-review-r2-dma2-l2c.md; R3 trace 5 @ docs/circuit-review-r3-l2c.md
- **Related CSC:** CSC-006

## LES-18  Control-signal polarity or name inverted/ambiguous

- **Applies to:** ready/full/empty/busy nets, active-low strobes
- **Symptom:** A port named ready is wired to full; a reader cannot tell whether 1 means empty.
- **Check (IR):** For each 1-bit control port compare the port name with the source net semantics; polarity must be in the detail.
- **System-level check:** Follow each 1-bit control net from source to every sink and compare the semantic at each end; then check the top-level boundary port. Failure shows as an inverted stall (accepts when full: overflow, or never accepts: deadlock) that is invisible in net-level connectivity.
- **Fix pattern:** Rename (req_full) or add an inverter; state polarity in details and assumptions.
- **Limits:** None.
- **Evidence:** L-11 @ docs/circuit-review-dma2-l2c.md; L-14 @ docs/circuit-review-dma2-l2c.md; R3-3 @ docs/circuit-review-r3-l2c.md
- **Related CSC:** CSC-007

## LES-19  Index/event bus without valid strobe or entry index

- **Applies to:** slot-release buses, ack channels, done buses, write-back acks
- **Symptom:** No event cannot be told from slot 0; an ack without index frees the oldest entry (needs in-order acks).
- **Check (IR):** For every bus carrying a slot/entry id check a valid bit or one-hot, and the id format (bank/entry) in assumptions.
- **System-level check:** Follow an event bus from its source to every consumer and check what a consumer does for no event, for slot 0, and for two events in one cycle; for acks check whether out-of-order acks occur. Failure shows as a phantom release of slot 0, the wrong entry freed, or an unmatched ack (leaked entry).
- **Fix pattern:** Add a valid strobe; carry the entry index in the ack; document ID formats.
- **Limits:** In-order acks are acceptable only if documented.
- **Evidence:** D-9 @ docs/circuit-review-dma2-l2c.md; L-10 @ docs/circuit-review-dma2-l2c.md; AXN-5 @ docs/circuit-review-r2-axi-noc5.md
- **Related CSC:** CSC-004, CSC-008

## LES-20  Special target (error slave) lacks the grant/ready return of normal targets

- **Applies to:** demux with error slave, reserved targets
- **Symptom:** fire, FIFO push and W consumption for the error target cannot be traced.
- **Check (IR):** Check that each demux target index, error slave included, has a grant net.
- **System-level check:** Run an error-targeted transaction through address, data and response paths: each hop must handshake like a normal target (grant, FIFO push, W consume, response join). Failure shows as the AW held forever (deadlock of that master) or a W beat with no consumer blocking the shared order FIFO.
- **Fix pattern:** Add an always-ready grant net for the error slave.
- **Limits:** May be declared out of scope (then record as unmodelled).
- **Evidence:** AXN-2 @ docs/circuit-review-r2-axi-noc5.md
- **Related CSC:** CSC-002

## LES-21  Claim exists only in prose (detail text), not in a net

- **Applies to:** any IR with detail strings
- **Symptom:** A label asserts priority, gating or saturation but no net implements it; stale top-half understanding text contradicts the revised section.
- **Check (IR):** For each claim in detail/understanding/spec search for a net or state; list detail-only claims.
- **System-level check:** List claims from understanding/spec/detail and bind each to a net, instance or assumption id; then re-run the main scenarios using only nets. Failure shows as a design that is correct in the text and wrong in the IR (the claim cannot be exercised), or a stale statement misleading later revisions.
- **Fix pattern:** Add the net (AND gate, select) or move the claim to an assumption (kind unmodelled or timing) with relied_on_by.
- **Limits:** Behaviour inside an abstract instance cannot be verified.
- **Evidence:** D-10 @ docs/circuit-review-dma2-l2c.md; R4-2 @ docs/circuit-review-r4-l2c.md; R4-3 @ docs/circuit-review-r4-l2c.md; AXN-4 @ docs/circuit-review-r2-axi-noc5.md; NOC5N-4 @ docs/circuit-review-r2-axi-noc5.md; cross-cutting 1 @ docs/circuit-audit.md
- **Related CSC:** CSC-008

## LES-22  Instance-level cycle where signal paths are acyclic

- **Applies to:** choose/probe/miss blocks, multi-function control instances
- **Symptom:** Static loop checks give false positives; placement/routing struggles.
- **Check (IR):** Look for an instance with an input that depends on its own output through other instances; check signal-level independence from the detail.
- **System-level check:** Build the instance graph and the signal-dependency graph (from detail) and compare cycles; every instance-graph-only cycle needs a note. A real combinational loop shows as a cycle in both and as oscillation or undefined values in a net trace.
- **Fix pattern:** Split the instance into way-select and gate parts.
- **Limits:** May be accepted with a declared note.
- **Evidence:** R4-1 @ docs/circuit-review-r4-l2c.md
- **Related CSC:** none (candidate new rule)

## LES-23  Same-cycle event ordering: strobe timing, free+reallocate, inc+dec

- **Applies to:** done/last strobes, slot allocators, counters, admitted-entry windows
- **Symptom:** A strobe fires before the beat is accepted; a freed slot is reallocated in the same cycle; an entry leaves the window a cycle early or late.
- **Check (IR):** For each exclusivity argument list the same-cycle assumption it relies on (see assumptions.json) and look for the net that enforces it.
- **System-level check:** For every exclusivity claim write the two events, the cycle each occurs relative to a common clock, and the enabling assumption; run a scenario at the boundary cycle (t-1, t, t+1). Failure shows as a same-entry double write, early done, or double allocation only in the corner cycle, so simple scenario traces pass.
- **Fix pattern:** State timing in the detail; make the assumption machine-readable and add a scenario check.
- **Limits:** Not provable by static IR reading.
- **Evidence:** P1..P3 @ docs/circuit-review-r4-l2c.md; R4-2 @ docs/circuit-review-r4-l2c.md; R4-4 @ docs/circuit-review-r4-l2c.md; NOC-8 @ docs/circuit-review-axi-noc5.md
- **Related CSC:** CSC-003
