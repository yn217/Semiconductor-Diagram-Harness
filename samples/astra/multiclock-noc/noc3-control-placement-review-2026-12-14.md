# NOC3 control placement and operation-view review

Date: 2026-12-14  
Scope: user-provided NOC3 base diagram, current MCS1 Circuit IR and the checked-in harness source at this worktree. This is a root-cause review and implementation request, not a protocol sign-off or an accepted drawing.

## Finding

The user image's control-resource header is produced by an explicit layout policy, not merely by a bad router result. In `harness/model.js`, `visible()` returns true only for `data` and `address` nets. The placement graph in `harness/placer.js` (`edgesOf`) and ordering in `harness/auto.js` (`chains`, `star`, and other topology helpers) filter through `visible()`. The placer documentation explicitly says isolated control-only resources go to a header row. Thus hidden control connections are absent from placement affinity; their source and sink resources appear isolated even though Circuit IR connects them.

This confirms the user's key concern: hiding control wires currently changes more than rendering. It changes the topology used to place control resources. Drawing the controls as a header and then emitting their connections as long footer prose is the predictable consequence.

The screenshot also shows a very wide, sparse NOC3 view; extended functional labels and the footer consume substantial width and height. Those are independent visual issues. They should not be “fixed” by deleting real control resources or their Circuit IR connections.

## Evidence and provenance boundary

- Inspected Circuit IR: `samples/astra/multiclock-noc/circuit.json`, SHA-256 `49f6e354aa6c2da24ec9bd01ea94526eea23aa9d103f548327c7376f1f9e3515`.
- NOC3 definition: 24 instances and 96 Nets. It contains separate per-port VC demuxes, FIFOs, input selectors, route decoders, output arbiters, credit banks, crossbar, Local output logic, grant merge and reset qualification.
- Inspected NOC3 structural map: `samples/astra/multiclock-noc/noc3-internal-map.json`, SHA-256 `25fd9462a8cd2b1bb059a6c29fcf658ca6dd74d258f51277977d7e88ccbd6ced`. The map labels arbitration, route decode, credit and crossbar behavior as abstract and not independently protocol-reviewed.
- Matching CLI candidate image: `samples/astra/multiclock-noc/artifacts/candidate-35fe122-noc3-recheck/modules/m-4e4f4333.png`. The module PNG visibly matches the user's image, including the top row of control resources and verbose control-only footer. The run manifest reports validation `FAIL` and unresolved MUST coverage. It identifies the circuit hash above but does not record the harness Git commit; do not treat its generation as reproducible across commits.
- That run's `operations.json` is empty (SHA-256 `ca3d163bab055381827226140568f3bef7eaac187cebd76878e0b63e9e442356`). This is not an executable Operation IR or a valid operation-overlay input.
- The source-mapped OP08 renderer exists, but it selects a manually curated set of Instance/Net aliases and logs, and identifies itself as a candidate synthetic-model-to-IR crosswalk. It is not evidence that the standard generator consumes structured operation events.
- Follow-up experiment: [`op08-operation-ir.json`](op08-operation-ir.json) now records three observed states (30 ns credit wait/return; 31 ns update/resume; 72–74 ns Local VC0 full while VC1 advances North), with explicit provenance and `manual_review_proposed` bindings. Its builder checks event values against the saved log, verifies mapped IR IDs/endpoints, and confirms the selected data Nets exist in the saved NOC3 layout.
- A standard CLI operation input was prepared in [`op08-native-operations.json`](op08-native-operations.json), but `node harness/cli.js overlay ...` re-runs placement and exits before rendering because the full MCS1 base has no feasible placement. The output under `artifacts/op08-native-overlay-on-noc3-recheck/` contains only FAIL validation evidence and no overlay SVGs. The event-to-IR mappings and geometry reuse therefore remain unproven visually.

## Root cause by layer

| Layer | Confirmed state | Consequence |
|---|---|---|
| Circuit IR | Control resources and 1-bit control Nets exist in the NOC3 module. | The needed topology has not been deleted from the source circuit. Protocol equivalence is still open. |
| View / placement graph | `visible()` excludes control Nets; placement helpers consume only visible Nets. | Controllers and state elements lose affinity to their data-path endpoints during placement. |
| Layout policy | `placer.js` documents that isolated control-only resources are placed in a header row. | The user screenshot's top row is an intended fallback, not an accidental line-routing defect. |
| Renderer / validator | Hidden control resources are listed in footer text; validator warns that their role must be visually checked. | Long prose substitutes for spatial relationships. Current candidate is not accepted: it has MUST failures and incomplete checks. |
| Operation data | CLI run's operation file is empty; source-mapped view uses a separate candidate crosswalk. | The fixed-base overlay goal has not been demonstrated through the standard harness. |

## Requested implementation (for the harness owner)

1. Keep `Circuit IR` complete. Add a separate placement-affinity graph that includes hidden control Nets without routing them as visible wires. Keep renderer visibility, placement affinity, and verification connectivity as separate decisions.
2. Give a hidden control Net's endpoint resources a local placement affinity. Preserve per-port/VC groupings (North, East and Local) and the real relationship between each FIFO/selector, its credit/ready state, its egress arbiter, and the crossbar. Keep truly common reset qualification in a compact shared control region near the reset boundary rather than forcing it to one arbitrary port.
3. Do not promote every control Net to a visible route in the base view. The base drawing should show the real arbiter/counter/FIFO resources in their functional neighborhood while retaining the selected “control wires hidden” policy.
4. Replace the footer's full connection dump with a compact legend/notice. Put exhaustive control endpoint correspondences in a machine-readable sidecar or detail view, retaining stable Instance ID, Net ID and Port ID references.
5. Let Operation View selectively reveal the specific control Nets used by an operation. It must reuse the base geometry and bind trace events to stable IDs, not saved pixel coordinates.
6. Keep visual review separate from Hard Gate. A structurally valid picture that places all control resources in a header, has unusable prose, or cannot be read at useful scale remains a visual reject.

## NOC3 placement acceptance

- All existing Circuit IR Instance IDs, Net IDs, endpoint directions and widths remain unchanged by view planning.
- With control wires hidden, North/East ingress credit-return registers sit near their matching ingress FIFO/selector group; North/East output credit banks sit near the matching output arbiter; Local ready/VC-demux logic sits near the Local output; each output arbiter is near its crossbar output interface; shared grant acceptance is near the participating grant/crossbar resources; common reset logic remains identifiable and compact.
- Port groups are recognizable and repeated N/E structures use consistent order and dimensions. No single header row of unrelated controls and no full-width control-connection paragraph is needed to understand placement.
- Reviewer can follow North, East and Local data paths, VC0/VC1 selection, output arbitration, credit gating, and Local ready/valid behavior from the image plus a concise legend. Do not claim protocol correctness from this visual gate.
- Operation states retain identical base Instance geometry. A saved operation definition resolves every highlight to Circuit IR IDs, distinguishes concurrent from sequential states, and exposes only relevant control edges.
- Output candidate is tied to exact harness commit, circuit hash, command, and operation input hash. Hard Gate and MUST coverage are reported independently from the visual verdict.

## Operation-view status and next work

Existing model evidence in `model-logs` includes the OP08 credit wait/update/resume and Local VC0 backpressure / VC1 forwarding events. [`build-op08-operation-ir.mjs`](build-op08-operation-ir.mjs) produces a structured proposal from them and checks references, but the event model is synthetic and does not load Circuit IR. Its event-to-Net mappings are analyst-proposed and its states must not be presented as RTL simulation. The current renderer cannot highlight hidden control Nets or draw a no-transfer/stall state, and the standard CLI rerun cannot render this candidate. The earlier manual SVG remains only a candidate presentation experiment.

Next implementation/evaluation steps: (a) connect event production to Circuit IR IDs rather than a manual crosswalk; (b) make operation overlays represent state-only events and selectively visible control Nets; (c) generate multiple states from one reproducible base run and compare geometry hashes; (d) visually review fixed-base overlays; (e) rerun against a post-improvement NOC3 base without custom coordinates. Current standard CLI generation is already documented as failing for the complete MCS1 and NOC3; this blocks visual overlay acceptance and must not be obscured by a hand-composed OP08 sheet.

## Saved-layout renderer experiment (2026-12-14)

To separate the overlay renderer from the current placement failure, `render-op08-saved-layout-overlay.mjs` calls the existing exported production `render()` and `overlay()` functions against the saved NOC3 `layout.json`. It generated a base plus two data-transfer states without changing node coordinates. This is an API-level diagnostic replay, not a successful standard CLI run and not an accepted drawing.

- Reproduction: `node samples/astra/multiclock-noc/render-op08-saved-layout-overlay.mjs`.
- Artifacts: [`artifacts/op08-saved-layout-renderer-overlay/`](artifacts/op08-saved-layout-renderer-overlay/) (SVG/PNG, manifest, hashes).
- The replayed base differs from the historical candidate SVG. Current renderer viewBox is `-23.5 -421 2344.5 466`; saved SVG is `-23.5 -421 2344.5 598`, with 132 extra vertical units reserved for the historical control-only footer. The manifest records both hashes and this mismatch; do not claim byte-exact historical reproduction.
- Visual review of the generated 31 ns state confirms that non-target nets are dimmed and the selected two-stage path is highlighted on unchanged saved coordinates. However, the path is a long horizontal run, the design remains extremely wide and sparse, and controllers remain isolated in a top row. The highlight does not show the credit-update control relationship. Visual quality: **REJECTED**.
- The 74 ns state is likewise a candidate-only overlay. The 30 ns credit-wait/no-transfer state still cannot be represented by the current overlay input schema. Operation event-to-IR aliases remain analyst-proposed from a synthetic model, not RTL-sourced IDs.
- The saved base's validation remains `FAIL`; neither the renderer replay nor the overlay changes this verdict.

This experiment confirms the lower-level renderer can apply a data-path overlay to a saved layout without rerunning placement. It does not establish that the CLI can reuse the run, that Operation IR is generated from the trace, or that hidden control nets can be overlaid. The saved SVG mismatch also exposes renderer-version provenance that must be explicit in future comparisons.

## Verdict

**Base diagram: REJECTED visually. Operation Overlay: API-level data-path replay demonstrated, standard-harness demonstration still BLOCKED, visual quality REJECTED.** The primary root cause for controller isolation is confirmed in placement topology filtering. The proposed MCS1/NOC3 protocol remains synthetic and not independently approved. This note does not claim a corrected diagram or completed NOC3 fixture.
