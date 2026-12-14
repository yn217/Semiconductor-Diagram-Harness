# MCS1: dual-clock NoC local-port subsystem

**Status: SYNTHETIC CONTRACT PROPOSED / Circuit IR pending.** This is a system-level evaluation case, not another standalone FIFO fixture. It combines a 3-port, 2-VC corner router, per-VC local-port ingress and egress queues, credit arbitration, and a host clock boundary. The selected interface and reset assumptions are documented in [contract-v0.2.md](contract-v0.2.md). The contract is not yet independently behavior-checked, so no final diagram or golden has been generated.

The candidate is informed by the repository's synthetic NOC5 design and the AFIFO smoke fixture. Source evidence and the original blockers are in [`design-review.json`](design-review.json). `contract-v0.2.md` explicitly selects new assumptions for a synthetic MCS1 case; it does not retrofit those assumptions into NOC5 or AFIFO. Build an event-level reference model and have the Local ready/valid adapter independently reviewed before treating those assumptions as accepted behavior.

## Target configuration

- Host domain: nominal 500 MHz; single 64-bit flit stream in each direction.
- Router domain: nominal 1 GHz; N/E/Local corner router, two virtual channels, 64-bit flits, single-flit packets.
- N and E links stay in the router domain in this evaluation case. Only the Local host interface crosses clock domains.
- Local bridge: two 16-entry × 64-bit asynchronous FIFOs in each direction, one queue per VC. The router-facing Local adapter uses explicit per-VC ready/valid; N/E retain their independent credit-event protocol.
- Earlier estimated logical size was about 129 leaves. It predates the explicit Local ready/valid and reset logic and is not a verified count; replace it after the IR is built.
- Host-link peak is 64/8 × 500 MHz = 4 GB/s in each direction. Router local-link peak is 8 GB/s at 1 GHz. Host link is the bottleneck; do not label the router rate as host throughput.

## Files

- [`requirements.md`](requirements.md): user-visible correctness and acceptance conditions.
- [`requirements-traceability.md`](requirements-traceability.md): requirement-by-requirement evidence and unverified gaps.
- [`design-review.json`](design-review.json): current blockers, partial resolutions, and explicit independent-review status.
- [`architecture.md`](architecture.md): hierarchy and placement intent; detailed interface semantics are superseded by the contract below.
- [`contract-v0.2.md`](contract-v0.2.md): selected synthetic interfaces, FIFO, reset and routing assumptions.
- [`resource-table.json`](resource-table.json): planned inventory and unverified counts.
- [`connectivity.json`](connectivity.json): interface-level nets; full internal hierarchy is still pending.
- [`hierarchy-boundary-map.json`](hierarchy-boundary-map.json): audited MCS1 external/child boundary map. It covers 40 parent nets and all 86 parent instance ports; separate files hold partial FIFO and HostBridge internal maps.
- [`build-boundary-map.mjs`](build-boundary-map.mjs): regenerate and check the parent boundary map with `node samples/astra/multiclock-noc/build-boundary-map.mjs`.
- [`fifo-module-maps.json`](fifo-module-maps.json): audited internal endpoint maps for reusable asynchronous and synchronous FIFOs (31 internal Nets, 70 endpoints).
- [`hostbridge-internal-map.json`](hostbridge-internal-map.json): binds four async FIFO instances into the HostBridge boundary through 56 typed Nets (128 endpoints). The selector/adapter components are behavioral abstractions, not RTL or independently approved protocol.
- [`build-hostbridge-internal-map.mjs`](build-hostbridge-internal-map.mjs): regenerate and structurally validate that child map with `node samples/astra/multiclock-noc/build-hostbridge-internal-map.mjs`.
- [`reset-controller-map.json`](reset-controller-map.json): structural map of reset-request aggregation and independent host/router reset-release synchronizers. The behavior remains proposed and not independently reviewed.
- [`build-reset-controller-map.mjs`](build-reset-controller-map.mjs): regenerate and structurally validate that map with `node samples/astra/multiclock-noc/build-reset-controller-map.mjs`.
- [`noc3-internal-map.json`](noc3-internal-map.json): component-level structural map for N/E per-VC ingress, Local VC path, RR arbitration, route decode, 3×3 crossbar, output credits and ingress credit-return pipes. Arbitration/credit blocks are behavioral abstractions and remain unreviewed.
- [`build-noc3-module-map.mjs`](build-noc3-module-map.mjs): regenerate and structurally validate it with `node samples/astra/multiclock-noc/build-noc3-module-map.mjs`.
- [`circuit.json`](circuit.json): assembled hierarchical MCS1 Circuit IR; its structural inspector passes, but standard CLI generation currently fails.
- [`build-mcs1-circuit.mjs`](build-mcs1-circuit.mjs): assembles the parent and child maps, then validates the hierarchy and endpoint bindings.
- [`generation-review-2026-12-13.md`](generation-review-2026-12-13.md): exact CLI reproduction, input hash, and the 21 candidate route failures.
- [`hostbridge-visual-review-2026-12-13.md`](hostbridge-visual-review-2026-12-13.md): isolated rendered data-path view, validator coverage, and visual review.
- [`noc3-control-placement-review-2026-12-14.md`](noc3-control-placement-review-2026-12-14.md): confirms why hidden control-only resources are placed in the header and defines base-diagram and Operation View acceptance criteria.
- [`op08-operation-ir.json`](op08-operation-ir.json): trace-backed OP08 state record with proposed Instance/Net crosswalks, observed values, base-layout provenance, and explicit unsupported/blocked states.
- [`build-op08-operation-ir.mjs`](build-op08-operation-ir.mjs): regenerates the OP08 operation record and checks referenced Circuit IR IDs, endpoint selections, visible data routes, and saved log events.
- [`op08-native-operations.json`](op08-native-operations.json): standard CLI overlay-format input for two observed data-transfer states. Credit-wait is omitted because the current overlay schema cannot represent it.
- [`render-op08-saved-layout-overlay.mjs`](render-op08-saved-layout-overlay.mjs): replay the exported production renderer/overlay APIs from a saved module layout, bypassing placement. This is a diagnostic experiment, not a standard CLI pass.
- [`artifacts/op08-saved-layout-renderer-overlay/`](artifacts/op08-saved-layout-renderer-overlay/): base and two operation-state SVG/PNG snapshots plus hashes and limitations. The base candidate is still rejected; see the visual review in `noc3-control-placement-review-2026-12-14.md`.
- [`operation-scenarios.md`](operation-scenarios.md): required combined traffic and backpressure cases.
- [`event-model.mjs`](event-model.mjs): executable reference model for the selected logical FIFO/CDC contract, a composed Local loopback with VC backpressure, and limited router-credit vectors.
- [`model-results.md`](model-results.md): scope, reproduction command, observed results, and coverage gaps.
- [`assumptions.json`](assumptions.json): selected proposal values and remaining evidence gaps.
- [`references.md`](references.md): repository sources and external design references.
- [`design-review.json`](design-review.json): structural/protocol blockers and diagram-generation results.

## Reproduction state

Regenerate the parent boundary and child maps with `build-boundary-map.mjs`, `build-hostbridge-internal-map.mjs`, `build-reset-controller-map.mjs` and `build-noc3-module-map.mjs`, then assemble and inspect with `node samples/astra/multiclock-noc/build-mcs1-circuit.mjs`. The recorded CLI reproduction currently fails: `node harness/cli.js generate samples/astra/multiclock-noc runs/mcs1-structural-01 --auto`. The 21-candidate failure report is in `generation-review-2026-12-13.md`. Re-run the scoped reference model with `node samples/astra/multiclock-noc/event-model.mjs --log-dir=samples/astra/multiclock-noc/model-logs`; results are summarized in `model-results.md`. The model covers FIFO/CDC transactions, a Local-origin route/credit path, an abstract three-input crossbar vector, and a separate N/E ingress-credit case. Router/ingress-credit behavior is not yet integrated with async FIFO clock state. Independent protocol review and exact-IR diagram generation/review remain pending. Any later generated artifact must record the then-current harness commit, exact input hash, and separate correctness, rule-coverage and visual judgments.

OP08 crosswalk reproduction: `node samples/astra/multiclock-noc/build-op08-operation-ir.mjs`. This checks observations at 30/31 ns and 72/74 ns and labels event-to-IR links as analyst-proposed. The native overlay attempt is `node harness/cli.js overlay samples/astra/multiclock-noc/artifacts/candidate-35fe122-noc3-recheck samples/astra/multiclock-noc/artifacts/op08-native-overlay-on-noc3-recheck samples/astra/multiclock-noc/op08-native-operations.json`; it currently fails before writing overlay images because regenerating the base finds no feasible full-MCS1 placement. The referenced base candidate itself has validation `FAIL` and remains unsuitable for design use.

Saved-layout renderer experiment: `node samples/astra/multiclock-noc/render-op08-saved-layout-overlay.mjs`. It uses the production `render`/`overlay` functions with the saved NOC3 layout JSON; it does not rerun placement and is not equivalent to successful CLI operation. The current renderer output differs from the historical SVG snapshot (viewBox height 466 vs 598; historical footer reserves an additional 132 units). The generated images preserve that layout's sparse, wide base and show very long highlighted paths; visual quality remains rejected. It also cannot depict the 30 ns no-transfer credit-wait state or reveal hidden control edges.
