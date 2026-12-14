# Operation IR runtime (v0.2)

## Concurrent signal path groups

Source JSON/JSONL events may carry `path_groups: [{id, label, signals}]` when one timestamp contains multiple independent flows. Group signals must uniquely and completely partition the event's signal IDs. The compiler resolves each source ID through the explicit bindings and retains separate Circuit `net_refs` and `control_net_refs`; grouping is a visual annotation and never merges or changes electrical Net identity. Direct-SVG and standard-layout frozen overlays assign colors from a deterministic palette by semantic group ID, so selecting one event does not change the path's color. The palette avoids the red, amber, purple, and green used for state annotations. Ungrouped Nets use a stable Net-ID-derived color. When one physical Net belongs to multiple semantic groups across a multi-event rendering, it uses a neutral shared-Net color and retains all group IDs in SVG metadata. `waiting`, `blocked`, and `held` states use a dashed stroke and state metadata without replacing the path hue; control Nets retain their control style. Events without `path_groups` retain their prior event-level rendering semantics, with stable per-Net hues.

The DMA2 AW/W reference model demonstrates this for cycles where address arbitration and write-data transfer occur concurrently. Both flows are members of the same timestamped event, while the AW and W Net identities remain separate. Regenerate the JSONL trace with `node examples/dma2-v2-r2/model/run-reference-model.mjs examples/dma2-v2-r2/model/aw-w-trace.jsonl`. The saved Claude-authored direct base is `samples/dma2-v2-r2-operation-agent/candidates/001-dma2-v2-r2-claude-base/`; standard Agent Core overlay generation can consume the JSONL trace through that frozen base. Functional tests cover trace compilation and frozen rendering. The DMA2 layout remains visually crowded around shared arbiters, queue, and mux, so path grouping is not a visual-quality acceptance or RTL correctness result.

Operation IR stores behavior events separately from a rendered base diagram. It is tied to a Circuit revision/hash and module, but is not tied to a layout hash. A revised base layout can therefore use the same event IR as long as the Circuit IR remains the same.

## Compile a model trace

```text
node harness/cli.js operation-ir RUN_DIR TRACE.json BINDINGS.json OUT.json
node harness/cli.js operation-ir RUN_DIR TRACE.jsonl BINDINGS.json OUT.json
```

The trace is tool-neutral JSON with `id`, optional `timebase`, optional `provenance`, and `events`. Each event has a unique `id`, `kind`, optional `time`, `instances`, `signals`, `ports`, `states`, `resource_states`, `predecessors`, `concurrent_group`, and `label`. Bindings contain `module_id` and explicit source-ID maps named `instances`, `nets`, and `ports`. Circuit references that cannot be resolved are rejected; names are never guessed. A Port listed in an event must be an endpoint of one of that event's `signals`; the compiler rejects mismatches. JSON and JSONL readers reject unsupported trace/event/resource-state fields rather than silently dropping them. `states` carries event-wide scalar values; `resource_states` is an array of `{instance, values, status, status_detail}` records. `values` holds measured or modeled scalar resource values such as FIFO occupancy or credit count. Optional typed `status` (`stall`, `backpressure`, `credit-return`, `resumed`, `selected`, `full`, or `ready`) adds a small status marker to the referenced instance; `status_detail` carries its short qualifier. These values must come from the model or simulator trace.

`provenance` identifies the evidence as `rtl_simulation`, `behavioral_model`, `reference_model`, or `authored`, and may name its tool, version, scenario, and tool source hash. The compiler retains that classification and adds a SHA-256 digest of the canonical trace artifact. Before writing the IR, it rejects duplicate event IDs, unknown/self predecessor references, and cyclic event causality. A reference model is not an RTL simulation and must be described with its modeled assumptions. `ports` maps through the same explicit bindings crosswalk as instances and Nets. Standard-layout and direct-SVG Operation Overlays mark the exact saved port coordinate; for a hidden standard-layout control endpoint, the marker follows the corresponding temporary route stub. They fail explicitly when a referenced port is not represented in the frozen view.

JSON Lines input (`.jsonl` or `.ndjson`) uses one required header followed by one event per line. The first record is `{"record":"trace","schema_version":"operation-trace/0.1","id":"run-42","timebase":"cycle","provenance":{"kind":"rtl_simulation","tool":"simulator-name","version":"1","scenario":"scenario-name"}}`. `id`, `timebase`, and `provenance.kind` are required; the kind classifies the evidence as `rtl_simulation`, `behavioral_model`, `reference_model`, or `authored`. Each following record is `{"record":"event","id":"cycle_0","time":0,"kind":"transfer","instances":["bank0"],"signals":["bank0_rsp"],"states":{"stall":false},"resource_states":[{"instance":"bank0","values":{"fifo_occupancy":1}}]}`. The header accepts only `id`, `timebase`, and `provenance` in addition to its two required discriminator fields; event and nested resource-state records also reject unsupported fields. Blank lines are ignored, but an empty file, header-only file, malformed JSON, missing header, unknown record type, unsupported field, or non-scalar state value fails with a line-specific diagnostic. Stable IDs must be declared in the separate bindings crosswalk and resolve against the selected module; labels or signal names are never guessed. Exporters must include only observed/model-produced values and identify the evidence kind accurately.

Reference/behavioral model writers can emit this format directly with `writeOperationTraceJsonl(trace, outPath)` from `harness/operation-ir.js`; it validates the header and event field set before writing. The DMA2 AW/W reference-model CLI writes JSONL when its output path ends in `.jsonl` or `.ndjson`. The NoC5 credit model emits both its compatible JSON trace and a JSONL trace. These traces remain explicitly model evidence, not RTL observations.

## Render on a frozen base

```text
node harness/cli.js overlay RUN_DIR OUT_DIR OPERATION_IR.json
node harness/cli.js overlay RUN_DIR STATE_DIR OPERATION_IR.json --event EVENT_ID
```

This path reuses the saved `circuit.json`, `placement.json`, `layout.json`, and `diagram.svg` for the top module. For a child `module_id`, it reuses that module's saved `modules/m-<hex>.layout.json` and `.svg`. It reconstructs the selected base with the saved geometry and requires byte-identical SVG output before adding an overlay. It does not rerun placement or visible-net routing. When automatic placement saved no input centers, final centers are recovered from the frozen layout. Only control nets referenced by the Operation IR are routed as a temporary overlay layer; they avoid block rectangles, may cross base wires under the no-join convention, and are not written into or used to modify the saved base layout. A control-only top-level boundary port without a visible boundary symbol is rendered as a stub beside its connected resource, not attached to a data-port symbol. The output records hashes for the actual base used. Event instance references receive a numbered marker; a compact caption shows event order, time, and a bounded set of state values while the complete values and references remain in Operation IR. State-only events are supported.

Selecting `--event` renders one time point/state while retaining its original sequence number. It uses the same saved base hashes and placement as the full overlay, so a sequence of state images can share one Operation IR without recomputing the circuit layout. In Agent Core, `operation_overlay` accepts optional `event_id` for the same behavior. Multi-event overlays show `STEP n OF N`; selected-event overlays show the original `STEP n` without incorrectly treating the one rendered event as the whole trace. Typed resource statuses appear as small colored markers directly on their mapped Instance, with concise status and selected values in the caption; long captions are bounded so they do not dominate or push down the circuit image. The complete `status_detail`, values, Net IDs and Port IDs are retained in Operation IR. The marker identifies a resource state and does not imply a data transfer. Both the standard Circuit IR renderer and the imported direct-SVG renderer apply this presentation.

The direct drawing-spec path uses the same Operation IR and Agent Core tool. It reads the candidate's saved `spec.json`, exact Circuit IR snapshot, and rendered sheet SVGs; active Net IDs select the saved orthogonal paths, while instance-only events highlight the referenced resource box. Selected control Nets already drawn in the base are highlighted. A selected control Net omitted from the base can be routed temporarily from its saved instance boxes and `data-port` coordinates; this uses the existing orthogonal router without changing the base SVG, pins, blocks, base routing, or spec. The manifest names these temporary routes. If a required endpoint or box has no saved geometry, Overlay generation fails explicitly. `routing_recomputed: false` refers to the saved base; temporary routes are listed separately. The manifest also writes `geometry_modified: false` and `placement_recomputed: false`. This path adds event state presentation to an existing direct drawing; the tiny direct fixture is a renderer smoke test, not a semiconductor design-quality example.

Agent Core can also import a previously rendered direct SVG with `adopt_direct_svg` when the SVG and matching PNG are inside the current circuit input directory. The SVG is checked against the current Circuit IR with `check-direct-svg`; its `data-net`, `data-inst`, and `data-bbox` annotations are then used by the same frozen Overlay renderer. Temporary routing of omitted control Nets additionally requires `data-port` endpoint coordinates. This imports the exact source SVG geometry and records the source hashes. Geometry from outside the drawing-spec renderer is explicitly listed as not checked. This allows an externally authored direct drawing to enter the normal validate/Operation IR flow without re-running placement or routing; it does not assert that the SVG passed the full drawing-spec check suite.

For Claude's current multi-sheet direct drawings, `adopt_direct_sheets` imports the complete SVG/PNG sheet set and checks it as a unit with `check-direct-bundles`, including coverage of every Circuit IR net across indexed bundles and xbus sheets. The exact per-sheet source SVG hashes are copied to the candidate manifest and again to each overlay manifest; overlays do not rewrite the source sheets or recompute placement/routing. Indexed xbus members retain their Net IDs and indices. An Operation IR reference highlights only the tap for its member index, while the shared trunk is rendered as a dashed view guide so it cannot be mistaken for an electrical join. If a logical instance ID is drawn multiple times to describe separate children, the renderer keeps its state in the event header and avoids marking every child box active; it adds a local marker only where that ID has one unambiguous box.

The first current Claude L2C r4 integration uses the same compiler/renderer through the Agent Core CLI. Reproduce it with the fixture script:

```powershell
node harness/cli.js agent examples/l2c-v2-r4 samples/l2c-v2-r4-operation-agent/agent-core-cli-run --method direct --model fixture --script examples/l2c-v2-r4/model/agent-operation-script.json --max 1 --max-calls 10
```

The checked-in run preserves `overview`, `front`, and `mem`; it applies an authored read-hit event to `L2C2`, highlighting client 0 request, Bank 1 request/response, and client 0 response. It is an Agent Core integration example, not RTL simulation or a live-AI run. Its manifest correctly remains `BLOCKED` because fixture generation and an independent image review do not satisfy production acceptance. A real Claude reviewer attempt was made, but the CLI refused it at the session limit; no independent review is claimed. The run and per-sheet images are stored in `samples/l2c-v2-r4-operation-agent/agent-core-cli-run/`.

`examples/dma2-v2-r2/model/run-reference-model.mjs` generates a bounded AW-grant/W-order trace. AW acceptance highlights both the arbiter grant and the push/channel path into the write-order queue, so the event's queue state is visually connected to the arbitration that created it. It also records `aw_arb.o`, `w_ord.out`, `w_mux.o`, and the shared `m_aw`/`m_w` Circuit ports; overlays mark their saved coordinates without moving the base. Its explicit bindings are checked against the r2 Circuit IR. Reproduce the five frozen-base Operation IR images with:

```sh
node examples/dma2-v2-r2/model/run-reference-model.mjs examples/dma2-v2-r2/model/aw-w-trace.jsonl
node harness/cli.js agent examples/dma2-v2-r2 samples/dma2-v2-r2-operation-agent --method direct --model fixture --script examples/dma2-v2-r2/model/agent-operation-script.json --max 2 --max-calls 20
```

The latest Claude v0.12 direct base was independently reviewed with the same five-event trace after the overlay style update. The output is saved under `samples/dma2-v2-r2-operation-agent/latest-claude-v12-r2-fixed/`. All five manifests report `geometry_modified=false`, `placement_recomputed=false`, and `routing_recomputed=false`; the saved base SVG SHA-256 matches the value recorded in each overlay manifest. Image review approved `cycle_0` and `cycle_3`; `cycle_1`, `cycle_2`, and `cycle_4` still need visual changes. Review findings identify dense same-colored signals in the frozen DMA2 base and annotation ambiguity, so the overlay update does not claim the entire diagram is accepted.

The direct Overlay renderer now distinguishes simultaneous data Nets with a stable per-Net palette and uses purple dashed lines for control references, including temporary control routes. Typed resource statuses are shown as labeled markers instead of data-path-colored box outlines. This resolves the earlier image-review finding that the W-order queue looked like part of the highlighted data path. These styles are shared by direct-SVG overlays and are not DMA2-specific.

An additional generic rendering correction assigns one highlight color per event across all of its referenced data Nets, so a multi-Net path no longer changes color at each logical stage. Each event has one numbered anchor on the first uniquely drawn selected resource (or the first event resource); participating Instances continue to use the separate orange outline and typed status marker. The header pairs `STEP n OF N` with the source event ID. The style key identifies the number as the STEP index and wraps to the sheet width. The fixed base is dimmed at 0.32 opacity, with its original text labels redrawn at 0.78 opacity so resource, Port, and Net names remain legible without changing the source SVG. Targeted direct Overlay tests cover multi-Net color continuity, one event anchor, readable base labels, control/data distinction, and wrapped legend text.

The v2–v7 image runs and independent image-only Codex reviews are recorded in the corresponding `latest-claude-v12-r2-event-anchor-*` folders under [DMA2 Operation Agent](../samples/dma2-v2-r2-operation-agent/). The v7 review approved cycles 2 and 3; cycles 0, 1, and 4 still need visual changes around parallel paths and labels. Its updated raster output keeps base labels legible, and event badges now attach to a selected resource, but this is not complete visual acceptance. Reproduce v7 with:

```powershell
node harness/cli.js agent examples/dma2-v2-r2 samples/dma2-v2-r2-operation-agent/latest-claude-v12-r2-event-anchor-v2 --method direct --model fixture --script examples/dma2-v2-r2/model/agent-operation-script.json --max 2 --max-calls 20
```

The run adopts Claude's committed direct SVG and generates all five cycle images from one Operation IR. All five manifests retain the same base SVG and report `geometry_modified=false`, `placement_recomputed=false`, and `routing_recomputed=false`. The independent image-only review approved cycle 1 and requested changes on cycles 0, 2, 3, and 4: remaining concerns are dense/faint base annotations and uncertain event-index semantics. This run therefore demonstrates generic event rendering and frozen-base reuse, not finished DMA2 visual quality. The CLI remains `BLOCKED` because the run uses a fixture designer and has no configured Agent Core reviewer; these independent visual reviews do not establish RTL correctness.

The CLI uses Claude's committed `direct/top.svg` and PNG without drawing again. This reference model covers only AW contention and W ordering; it is not RTL simulation and says nothing about FIFO pressure or other DMA datapath states. The Agent Core replay remains `BLOCKED` because its reviewer model was not configured. A separate blind image-only review approved all five final event images; per-image results and SHA-256 bindings are retained beside those images under `samples/dma2-v2-r2-operation-agent/`. This visual approval does not override the Agent Core run verdict or establish RTL correctness.

The legacy `operations.json` / overlay path remains compatible.

The existing DMA2 examples include bounded executable reference models: v2 models shared AW arbitration and W-order FIFO behavior; the earlier fixture models the documented two-beat write-grant lock. These are reference models, not RTL simulations, and do not model the complete DMA. A CLI replay is saved at `samples/dma2/operation-overlays/write-pair/`; that earlier generated base validates `BLOCKED`, so it proves replay behavior only, not drawing acceptance. Reproduce a selected state with:

```text
node harness/cli.js generate examples/dma2 RUN_DIR
node examples/dma2/model/run-reference-model.mjs examples/dma2/model/trace.json
node harness/cli.js operation-ir RUN_DIR examples/dma2/model/trace.json examples/dma2/model/bindings.json examples/dma2/model/operation-ir.json
node harness/cli.js overlay RUN_DIR STATE_DIR examples/dma2/model/operation-ir.json --event cycle_2
```

The v2 reference model currently has no renderable base candidate in this checkout: default auto generation and the saved c1 plan are rejected by nested Chan routing failures. The other saved plans were not tested in this pass. It remains available for trace-model experiments, not as an end-to-end image result.

The NOC5 r2 fixture provides a stateful reference-model trace for W/VC0 credit stall, W/VC1 transfer, E/VC0 credit return, and W/VC0 resume. It maps FIFO occupancy, credit counts, allocator choice, data nets, and selected hidden control nets through the same generic compiler. The reference model emits both JSON and JSONL; the standard Agent Core CLI compiles JSONL, adopts a previously generated base, validates it, and emits five event images from one cached Operation IR. The E credit resource is explicitly tagged `credit-wait` while VC0 lacks credit and `credit-return` on arrival. The test verifies unchanged base SVG/Layout and `placement_recomputed: false` for every image. Reproduce the artifacts with the reference model and commands in [the sample README](../samples/noc5-v2-r2/operation-overlays/credit-stall/README.md). The trace is a model with explicit assumptions, not an RTL run; the base remains `BLOCKED`. The refreshed PNGs have a separate image-only review with per-image SHA-256 values; the review checks visual readability only. The model's no-credit stall represents downstream credit backpressure; it does not model upstream backpressure at a full input FIFO.

## Agent Core

After `validate` in an `agent` session, the Designer may call the `operation_overlay` tool with an `id`, a JSON/JSONL/NDJSON trace path, and a bindings JSON path relative to the circuit input directory. An optional `event_id` creates one state image. The Coordinator writes the Operation IR and overlay below the current rendered candidate and returns the overlay directory and frozen geometry hash. The tool is unavailable until the current candidate has been validated and refuses paths outside the circuit input directory. Traces remain optional: without simulator/model evidence, the Designer must not invent event states.

For an already rendered run, `adopt_candidate` can seed the Agent Core execution. It accepts a relative candidate directory inside the circuit input tree only when the candidate's Circuit IR matches the current input and the saved geometry/render/validation files are present. It copies that run into the Agent Core output, where validation and overlays can run without plan execution, placement or visible-net rerouting. The NoC r2 fixture demonstrates this import path from the standard `agent` CLI. Repeated `operation_overlay` calls may use the same operation `id` to render multiple events from one cached Operation IR; the trace and binding file hashes must remain identical for that id.

`adopt_frozen_base` imports a standard-renderer snapshot that has Circuit IR, placement, layout, SVG and PNG but no fresh full-harness validation result. It verifies a byte-identical SVG replay from the saved geometry, then permits `validate` and `operation_overlay` while keeping the candidate verdict `BLOCKED` with full hard gates explicitly unresolved. It never promotes a frozen snapshot to `PASS`. The L2C sample uses this route through Agent Core, with one authored JSONL Operation Trace reused for six read-hit and miss/refill states: [sample README](../samples/l2c-operation-agent/README.md). Its trace is illustrative, not a cache model or simulator result. All six PNGs have separate blind image-only approvals bound to their SHA-256 values; the historical base is not thereby approved.

The direct-drawing frozen-overlay smoke test runs through Agent Core, including a data transfer and a state-only FIFO/Credit event, and checks that the base sheet SVG is byte-identical after both overlays:

```text
node --test tests/operation-direct.test.js
```

When an independent reviewer model is enabled, each successfully generated Operation Overlay is also sent to an image-only review context. That sandbox contains exactly `preview.png` and neutral visual questions; the reviewer receives no Circuit IR, layout, Operation IR, trace, bindings, or designer intent. A missing or non-approved Operation Overlay review prevents an otherwise eligible Agent Core run from returning `PASS`.

The DMA2 fixture now exercises the standard Agent Core CLI end to end, not only the registry helper:

```powershell
$root = Join-Path $env:TEMP ('dma2-agent-overlay-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$run = Join-Path $root 'run'
node harness/cli.js agent examples/dma2 $run --model fixture --script examples/dma2/model/agent-operation-script.json --max 12 --max-calls 20
```

The fixture emits an Agent Core candidate and four `cycle_0`–`cycle_3` overlays from the same cached Operation IR. Every overlay step is `OK` with `placement_recomputed: false`. The CLI's final verdict is `BLOCKED`: validation has zero MUST failures and `LAY-002` passes, but checks remain unimplemented and no independent review was supplied. The execution and images are preserved in `samples/dma2/operation-overlays/agent-core/`. The plan replays saved block centers and 38 port-side/order assignments; plan execution performs routing again, so it is a new candidate rather than a byte-identical frozen-base reload. A center-only replay previously produced `LAY-002` on `ack1>c1.ack` (577 px vs. 431 px Manhattan distance), showing that pin assignment must be preserved along with block centers.

The same Operation IR was applied to two different generated bases: the earlier auto layout (`cf1e...` / `e4c0...` for layout/diagram) and this Agent Core plan (`4f45...` / `2e5d...`). The Operation IR SHA-256 is identical (`05f422...`). This confirms layout-independent IR reuse across candidates; it does not establish that either base is visually accepted. An independent image-only review has not been run for this fixture.

## Current limits

Trace events may include optional `net_states` entries of `{signal, status, status_detail}`. `signal` must map through the explicit bindings file and also appear in that event's `signals`. Status is `active`, `waiting`, `blocked`, or `held`; the frozen overlay styles that net without changing circuit connectivity. This supports generic stall/backpressure and arbitration-wait annotations.

`resource_states[].status` also distinguishes `credit-wait` from `credit-return`. Use the former on the actual credit-tracking resource when an unavailable credit prevents a grant, and the latter when a credit returns. Numeric or symbolic counter values remain in `values`; the status marker adds the visual reason without replacing the recorded state. This is tool-neutral trace data and does not infer a credit condition from a zero value.

The DMA2 pair-lock/backpressure example demonstrates the same path with five selected states through Agent Core. Reproduce the reference trace and frozen-base overlays with:

```powershell
$tag = [guid]::NewGuid().ToString('N')
$input = Join-Path $env:TEMP "dma2-operation-input-$tag"
$out = Join-Path $env:TEMP "dma2-operation-agent-$tag"
Copy-Item examples/dma2 $input -Recurse
Copy-Item samples/dma2/operation-overlays/agent-core-pair-lock-backpressure-compact/candidates/001-dma2-agent-overlay (Join-Path $input 'candidate-base') -Recurse
node examples/dma2/model/run-pair-lock-backpressure-model.mjs (Join-Path $input 'model/pair-lock-backpressure-trace.jsonl')
node harness/cli.js agent $input $out --model fixture --script examples/dma2/model/agent-operation-script-pair-lock-adopt.json --max 12 --max-calls 22
```

This adopts the saved standard candidate before validation and Overlay generation; it does not invoke the plan executor. The output directory is unique for each run. The final CLI code is 2 (`BLOCKED`) because the designer is a fixture and no Agent Core reviewer was configured. This bounded reference scenario assumes channel 0 wins round robin, the sink backpressures for one cycle between the two beats, and the arbiter retains ownership until beat 2 is accepted. It is not RTL evidence. All five saved images use the same layout and diagram hashes and record no geometry, placement, or routing recomputation. See the [saved CLI run](../samples/dma2/operation-overlays/agent-core-pair-lock-backpressure-compact/README.md) for per-run evidence.

The generic trace compiler and frozen renderer do not infer a simulator's signal mapping. A project must provide a bindings crosswalk. A requested hidden control net must be routable against the saved geometry or the overlay fails explicitly. The NoC, DMA2 and L2C Agent Core examples use the same compiler/renderer across distinct Circuit IRs and preserve each chosen base geometry. Independent blind image-only review records are SHA-256 bound to all 16 current PNGs: NoC (5), DMA2 (5), L2C (6). These reviews assess visible readability only; they do not verify circuit connectivity, timing or base quality. The historical NoC and L2C bases and the DMA2 fixture verdict remain `BLOCKED` for their unresolved validation/reviewer conditions. The NoC trace is a bounded reference model, not RTL simulation; upstream full-FIFO backpressure is not demonstrated. A live Claude Designer run and a real RTL simulator exporter remain outstanding.

