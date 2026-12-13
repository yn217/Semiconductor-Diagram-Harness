# L2C r4 Diagram Concept — top-level architecture overview

## Source and status

- Source: `circuit.json`, revision `l2cv2-r4`, top module `L2C2` (24 instances, 110 Nets; 4 child `Bank2` instances).
- Source review: `circuit-review-r4-l2c.md` from development snapshot `origin/harness-v0.12-view` at `7bbc388` accepted the IR revision. That review is static IR reasoning, not simulation or RTL equivalence.
- Understanding: `understanding.md`; assumptions: `assumptions.json`; all quantitative widths and interface claims remain fixture claims unless independently measured.
- This is the designer's top-level architecture view. It must not imply Bank internals are expanded here; Bank2 is a separate detail view.

## Purpose and audience

Help cache and interconnect designers inspect the top-level placement of two requesters, four indexed banks, shared dispatch/response/read/write arbiters, fill/ack return paths, and external interfaces. The main readback questions are: which resources are repeated, which resources are shared, how each bank index reaches the memory-side and requester-side resources, and where the round-robin state belongs.

## View set

1. **Architecture overview (this concept):** show all top-level resources, four Bank2 instances as an indexed array, independent payload bundles with reversible member-to-Net mapping, and the four round-robin state registers. Keep control Nets out of the visible data path but preserve their semantic relation in the Plan/sidecar.
2. **Bank2 detail:** expand one representative Bank2 with S0–S3 pipeline resources, arrays, MSHR, writeback buffer, refill, and local queues. Indicate that four top-level instances share this module definition; do not duplicate internals in the overview.
3. **Operation overlays:** hold the detail base geometry fixed while highlighting Read Hit, Primary Miss/Refill, Secondary Miss merge, Eviction/Writeback, and response backpressure. These are different operation views, not extra static wires in the overview.

## Resource semantics and symbols

- `b0..b3` are four instances of the same `Bank2` module, not four unrelated pipeline steps.
- `issue` is shared bank dispatch/selection; `reply`, `mrd`, and `mwr` are separate arbiters. They are not interchangeable with MUX symbols. `fdemux` and `akdemux` route indexed refill and acknowledgement traffic; use compact DEMUX marks with explicit labels. Do not infer that an arbiter is a MUX based only on input/output count.
- `rq0/1` and `rs0/1` are requester-local FIFOs. `rp_issue`, `rp_reply`, `rp_mrd`, and `rp_mwr` are four real, distinct round-robin state registers and should be drawn adjacent to the corresponding selector.
- No synthetic resource is to be introduced for decoration. Any internal function not proven by the source remains a labeled abstraction or an explicit unknown.

## Candidate representation families

Compare these under the same `L2C2` IR and overview purpose. Geometry-only candidates are a separate subcomparison.

- **R1 — indexed Bank Array macro:** one repeated-resource glyph for `4 × Bank2`; nine indexed interface families use compact bundle notation and a sidecar maps every family member to its exact Net ID, source, sink, width, and index. Four unrelated RR state registers remain visible individually.
- **R2 — four Bank cards:** four ordered Bank2 cards with the same indexed bundle notation and same external resources. This tests whether showing individual members improves index readback without expanding all payload strokes.
- **R3 — per-Net detail:** four cards with every payload Net separately routed. Use as a detail-density control, not as a target aesthetic; keep control Nets hidden in this view as required by the standard-view contract.

For R1/R2/R3, separately compare horizontal, vertical, 2×2, and staggered Bank geometry. Do not choose a winner from line length alone; use exact mapping checks plus blind readback and local density/label attachment review.

## Bundle contract

The selected Plan bundles are requester ingress (2 × 200), request FIFO heads (2 × 200), Bank requests (4 × 200), Bank responses (4 × 144), requester egress (2 × 144), Bank memory-read requests (4 × 48), Bank writebacks (4 × 560), Bank refill data (4 × 520), and Bank acknowledgements (4 × 8). Each is an indexed display group, never an electrical join. Fourteen remaining payload/control-state Nets stay explicit singletons. All 66 top-level control Nets are hidden in this view but remain in the source/semantic sidecar; their endpoints are not deleted.

## Diagram Plan and evidence status

`overview-plan.json` expresses the coordinate-free view intent. Its builder and the shared Plan validator must confirm all 24 resources and 110 top-module Nets. This Plan is not currently accepted by the production `plan-apply` CLI (`layout-plan/0.1`); a versioned adapter is a separate requirement. Until the adapter exists, direct SVG is method B only and must provide geometry-to-endpoint checks, not just Net ID presence.

## Risks and rejection conditions

Reject an overview if bank index order is ambiguous; a bundle seems electrically joined; external memory interfaces or round-robin state disappear; labels cannot be attached to one family; banks are represented as a pipeline sequence; an arbiter is drawn as a data MUX without evidence; unrelated traffic crosses the Bank group; or any overview/detail pair changes its base geometry during an operation overlay. Machine PASS does not override an image-only readback failure.

## Not yet done

This concept is a planning artifact, not a generated diagram, not an A/B/C result, and not an RTL-verified design. The accepted revision's production auto image and an independent image-only review for each candidate still need to be captured. The current evaluation branch does not contain the production `plan-apply` implementation, so method C remains blocked pending a matched execution path/adapter.
