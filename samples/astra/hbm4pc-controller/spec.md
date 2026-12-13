# Synthetic HBM2 four-pseudo-channel controller tile

Status: **proposed evaluation contract**. This is a block-level architecture case for harness evaluation, not RTL or a vendor-specific controller. All assumptions below must remain visible in generated metadata and are not interchangeable with a JEDEC timing or device configuration.

## 1. Objective and scope

Evaluate whether the harness can represent and render a realistic memory-controller subsystem containing repeated pseudo-channel resources, shared command scheduling, request/data association, bank-state dependencies, refresh, reordering, and multiple operation views. The target size is 80–150 resources across at least four hierarchy levels. Do not reduce this to a linear flow of address-decode, scheduler, and memory boxes; preserve shared resources, command feedback, independent data channels, and repeated channel structure.

The proposed top contains two 2-PC controller slices (four pseudo-channels total), attached to two requesters. Each requester can issue single BL4 reads and writes. Pseudo-channels can progress independently for data, while each controller slice arbitrates its shared command/address/control path. The diagram must distinguish this sharing from a shared data bus.

Out of scope: PHY training, ECC implementation, calibration, power-down modes, multi-beat host bursts, atomics, partial-line write read/modify/write, exact device bank count, exact JEDEC command timing, RTL signoff, physical pin placement, and sustained utilization under a real workload. These are not to be implied by decorative blocks.

## 2. Sourced facts and selected evaluation assumptions

| Item | Contract for this case | Evidence / limitation |
|---|---|---|
| Data interface | 64 data bits per pseudo-channel | AMD PG313 and Intel HBM2 guide describe 64-bit pseudo-channels. |
| Pair topology | Two mostly independent 64-bit pseudo-channels share one command/address/control path | Product-level HBM2 topology, not a universal representation of every PHY wrapper. |
| Burst | One HBM2 BL4 access transfers 4 × 64 = 256 data bits (32 bytes) | Intel HBM2 guide describes BL4 and 256-bit transfer per pseudo-channel. |
| Pseudo-channels | Four, modeled as two controller pairs | Synthetic tile assembled from two paired controller slices. |
| Requesters | Two requesters, each issuing one 96-bit command and optional 256-bit write line | Synthetic internal request protocol; not AXI. |
| Queues | 8 request entries and 8 write-line entries per pseudo-channel; 16 response tags per requester | Chosen for the evaluation, not vendor IP capacities. |
| Scheduler | Per-PC bank-aware issue; pair-level CAC arbitration; round-robin tie-break for equal-priority eligible commands | Proposed behavior to be checked against the executable transaction model before claiming correctness. |
| Address map | Configurable stack/controller/PC/bank/row/column fields; this case uses an abstract bank-state table, not a fixed bank count | Device and IP configuration dependent. |
| Clock and bandwidth example | 1.0 GHz controller clock, DDR transfer at 2.0 GT/s per 64-bit PC: 16 GB/s theoretical per PC and 64 GB/s across four PCs | Arithmetic upper bound only; excludes command bubbles, refresh, turnaround, queueing, and PHY efficiency. Not a sustained-throughput claim. |
| Command latency | Parameterized; no numeric cycle values selected | Exact timing depends on device speed bin, temperature, command history, and controller policy. |

The public documentation used is listed in [references.md](references.md). In particular, HBM generations and vendor wrappers differ; the name “HBM2 four-PC tile” identifies the chosen model boundary, not an assertion that every HBM2 device exposes this exact top-level interface.

## 3. Request and response contract

### Requester-side request

Each client has an independent request input and write-data input:

| Field | Width | Meaning |
|---|---:|---|
| Address | 48 | Byte address; only aligned 32-byte transfers are accepted. |
| Opcode | 2 | Read, write, or reserved; reserved encoding is rejected. |
| Transaction tag | 8 | Per-client tag, unique among outstanding requests for that client. |
| Byte enable | 32 | One bit per byte in the 256-bit BL4 line; partial writes are out of scope and must be rejected or explicitly marked unsupported. |
| Reserved | 6 | Must be zero. |
| **Total request** | **96** | Request payload excluding valid/ready handshake. |

Each accepted write request consumes exactly one 256-bit write line from the same requester in request order. Reads do not consume a write line. The adapter must preserve this association under backpressure. Response returns the tag and one 256-bit data line for reads, or a 2-bit completion status for writes. A client may have up to 16 outstanding tags. The evaluation does not define AXI channels or AXI ID semantics.

Responses are tagged and may complete in a different order from request acceptance. The client ID plus 8-bit tag identifies the outstanding request. No internal reorder-to-acceptance-order guarantee is assumed; clients that need in-order retirement must provide/use their own tag reorder policy. The controller tracks tag uniqueness and the 16-entry per-client limit, allocates only on request valid/ready, and frees a tag only when that client's response valid/ready handshake completes.

For deterministic model vectors only, the synthetic address map is: `addr[4:0]=0` (32-byte alignment), `addr[6:5]=PC index`, `addr[10:7]=bank slot` (16 slots in this evaluation only), `addr[22:11]=column`, `addr[38:23]=row`, `addr[47:39]=0` (single-stack restricted range). These field positions and the 16-slot table are evaluation choices, not HBM2 address-map requirements. A future vendor/device case must replace them with its selected configuration.

The internal response envelope is 272 bits: `{reserved[3:0], status[1:0], kind, requester_id, tag[7:0], read_line[255:0]}`. `kind=read` carries `read_line`; `kind=write-completion` carries status and leaves the line field zero. The reserved field is zero. The one-bit requester identity is appended to each queued request internally, making the per-PC request envelope 97 bits. These packed widths are evaluation-IR conventions, not external interface standards.

### Controller / pseudo-channel side

Each pseudo-channel has a request queue, write-line queue, return tag queue, read-return queue, bank-state lookup/update path, timing eligibility state, refresh state, command queue, BL4 serializer/deserializer, and status path. Each two-PC controller slice has one shared CAC arbiter/encoder and independent per-PC DQ paths. A grant on the CAC path must identify the selected pseudo-channel; it must not electrically merge the two PC command streams.

## 4. Required structural resources

The final Circuit IR must include the following resources as real blocks or explicitly typed arrays/modules, with IDs retained in the ledger:

### Shared requester/front-end resources

- Two command queues and two write-line queues, one pair per requester.
- Requester arbitration with a documented fairness policy.
- Command/write-line association and tag ownership tracking.
- Address decode and 1-to-4 pseudo-channel distribution.
- Four independent per-PC request paths and four independent write-line paths.
- Response collection, per-client outstanding-tag scoreboard (including the 16-tag limit and response-handshake retirement), and two requester response outputs.
- Common reset qualification and controller clock/reset distribution (fanout may be summarized but not omitted from Circuit IR).

### Per pseudo-channel resources (four replicated instances)

- Request FIFO and write-line FIFO.
- Address-field mapper and bank-state table.
- Open-row comparator/state, timing counters, and command eligibility logic.
- Refresh timer, refresh-due detector, and refresh command request.
- Per-PC command selection/queue and grant/retire feedback.
- Write BL4 serializer (256-bit input to a sequence of 64-bit DQ beats).
- Read beat capture/deserializer (four 64-bit beats to a 256-bit return line).
- Return-tag queue and read-response assembly/queue.
- Write completion path.

### Per two-PC controller slice (two replicated instances)

- Pair-level command arbitration for the shared CAC path.
- Selected-PC identity/command encoding and one CAC output.
- Independent DQ input, DQ output, output-enable, and read-valid handling for each PC.
- Grant and accepted-command feedback to the selected PC only.

Resource count is measured across elaborated leaf instances. A generic “HBM Controller” rectangle cannot replace the listed internals in the detailed view. Repeated identical channels must have consistent dimensions/order; overview views may collapse a replicated PC array while retaining exact member-to-Net mapping for expanded detail.

## 5. Connection invariants and expected behavior

The exact `Net ID` list will be generated with the Circuit IR. At minimum, the structural checker must prove:

1. Each requester command reaches exactly one selected PC request queue; the PC selection is derived from the decoded address and is preserved in the hierarchy.
2. Each write payload remains associated with its accepted write command and tag; a read cannot consume or reorder a write payload.
3. Each PC request feeds that PC's bank lookup, timing/row-hit decision, command queue, and return-tag accounting. A command grant pops only the granted PC's queue.
4. Each controller pair's CAC arbiter selects one eligible command per issue opportunity and records the selected PC; the two PC DQ data paths remain independent.
5. Read data is assembled from four 64-bit beats into one 256-bit response and joins the matching requester/tag. The two clients cannot exchange tags or data; out-of-order completion preserves the returned tag, and this contract does not require an internal in-order reorder buffer.
6. Refresh activity is visible as a command-eligibility constraint and cannot be mistaken for a normal data transaction. Refresh state must not be represented only as prose.
7. State feedback is explicit: open-row/bank state, timing state, refresh interval, queue ownership, outstanding tags, and command acceptance each have read/update paths.
8. All data/control/clock/reset connections are width- and direction-consistent. Crossings, fanout and shared buses are distinct from electrical joins.

The executable contract checker must include positive cases for row hit, row conflict, independent PC progress, and tagged read return; negative cases for duplicate outstanding tag, reserved opcode, misaligned address, tag/data mismatch, queue-full request acceptance, and refresh conflicting with a prohibited command. The checker is a reference model only until compared with RTL or a vendor specification.

## 6. Operation views

Produce one base diagram and separate operation overlays using the same base layout hash and unchanged geometry:

1. **Row hit read** — show request enqueue, open-row match, read command on selected shared CAC, four DQ read beats, BL4 assembly, and tag-correct response.
2. **Row conflict write** — show write-line association, required close/open sequence as an abstract command policy (exact timing left parameterized), per-PC serializer, selected CAC arbitration, and completion status.
3. **Pair contention and independent DQ** — two ready PCs in one pair contend for CAC while a different PC pair proceeds; visualize shared command arbitration separately from independent data.
4. **Refresh deferral** — show the refresh-due condition blocking only the selected PC's prohibited command, while an eligible peer PC can still be considered subject to the shared CAC grant.

Do not invent cycle timestamps, counter values, or exact HBM timing constants. The operation events must come from the reference model and bind to stable Instance/Net/Port/state identifiers. If the base does not render or fails visual review, retain the operation scenario/model and report the overlay as blocked; do not produce a misleading standalone flowchart.

## 7. Diagram review criteria

- Show two requester groups, two shared-CAC controller slices, four repeated PC datapaths, and independent DQ paths without a single left-to-right processing chain.
- Put pair CAC arbiters close to their two PC command queues. Put bank/timing/refresh state near the PC scheduler it constrains. Use visible placement-affinity metadata even when control wires are hidden from the standard data-path view.
- Use the same PC ordering and symbols in all four channels. Distinguish FIFO, state table/register, comparator, scheduler/arbiter, serializer/deserializer, and command encoder; do not render every resource as an identical rectangle.
- Preserve exact Net membership in collapsed 4-member interfaces. Expand individual PC connections at the array boundary or in the selected-PC detail view. Do not merge independent PC Nets into one electrical junction.
- Avoid repeated 256/64-bit labels where a bundle legend can state the member widths once, but keep endpoint identity and width accessible and unambiguous.
- Review real PNGs at both full-page scale and readable detail scale. Report topology correctness, rule compliance, and visual quality separately. A route-count or validator PASS is not a visual pass.

## 8. Unknowns and acceptance

Unknown pending external IP/device selection: actual stack/channel count, density, bank organization, bank-group behavior, address mapping, speed bin, all timing values, ECC mode, refresh policy and interval, PHY latency, command encoding, reset sequence, and performance under a defined workload. These must remain explicit unknowns; they must not be inferred from the generic HBM2 label.

This case is accepted as an evaluation fixture only after: (a) the resource inventory reaches the specified scale without decorative duplication; (b) the exact endpoint checker and expected behavior vectors pass; (c) the standard harness emits a base PNG and all requested operation PNGs, or records precise failure evidence without simplifying the spec; (d) an independent reviewer can follow shared CAC versus independent DQ, bank scheduling, refresh, and tagged responses; and (e) connection and view checks prove that array collapse/expansion preserves exact Net IDs. Nothing here authorizes calling the diagram a signoff or Golden.
