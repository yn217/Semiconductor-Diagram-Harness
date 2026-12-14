# Operation IR runtime (v0.2)

Operation IR stores behavior events separately from a rendered base diagram. It is tied to a Circuit revision/hash and module, but is not tied to a layout hash. A revised base layout can therefore use the same event IR as long as the Circuit IR remains the same.

## Compile a model trace

```text
node harness/cli.js operation-ir RUN_DIR TRACE.json BINDINGS.json OUT.json
```

The trace is tool-neutral JSON with `id`, optional `timebase`, optional `provenance`, and `events`. Each event has a unique `id`, `kind`, optional `time`, `instances`, `signals`, `ports`, `states`, `resource_states`, `predecessors`, `concurrent_group`, and `label`. Bindings contain `module_id` and explicit source-ID maps named `instances`, `nets`, and `ports`. Circuit references that cannot be resolved are rejected; names are never guessed. `states` carries event-wide values; `resource_states` is an array of `{instance, values}` records for values tied to a specific hardware instance, such as FIFO occupancy/full, credit count/wait/return, arbiter grant, stall, or backpressure. These values must come from the model or simulator trace.

`provenance` identifies the evidence as `rtl_simulation`, `behavioral_model`, `reference_model`, or `authored`, and may name its tool, version, scenario, and tool source hash. The compiler retains that classification and adds a SHA-256 digest of the canonical trace artifact. A reference model is not an RTL simulation and must be described with its modeled assumptions.

## Render on a frozen base

```text
node harness/cli.js overlay RUN_DIR OUT_DIR OPERATION_IR.json
node harness/cli.js overlay RUN_DIR STATE_DIR OPERATION_IR.json --event EVENT_ID
```

This path reuses the saved `circuit.json`, `placement.json`, `layout.json`, and `diagram.svg` for the top module. For a child `module_id`, it reuses that module's saved `modules/m-<hex>.layout.json` and `.svg`. It reconstructs the selected base with the saved geometry and requires byte-identical SVG output before adding an overlay. It does not rerun placement or visible-net routing. Only control nets referenced by the Operation IR are routed as a temporary overlay layer against the frozen blocks and visible routes; these paths are not written into or used to modify the saved base layout. The output records hashes for the actual base used. Event instance references receive a numbered marker; event time and state values appear in the overlay caption. State-only events are supported.

Selecting `--event` renders one time point/state while retaining its original sequence number. It uses the same saved base hashes and placement as the full overlay, so a sequence of state images can share one Operation IR without recomputing the circuit layout. In Agent Core, `operation_overlay` accepts optional `event_id` for the same behavior.

The legacy `operations.json` / overlay path remains compatible.

The existing DMA2 examples include bounded executable reference models: v2 models shared AW arbitration and W-order FIFO behavior; the earlier fixture models the documented two-beat write-grant lock. These are reference models, not RTL simulations, and do not model the complete DMA. A CLI replay is saved at `samples/dma2/operation-overlays/write-pair/`; that earlier generated base validates `BLOCKED`, so it proves replay behavior only, not drawing acceptance. Reproduce a selected state with:

```text
node harness/cli.js generate examples/dma2 RUN_DIR
node examples/dma2/model/run-reference-model.mjs examples/dma2/model/trace.json
node harness/cli.js operation-ir RUN_DIR examples/dma2/model/trace.json examples/dma2/model/bindings.json examples/dma2/model/operation-ir.json
node harness/cli.js overlay RUN_DIR STATE_DIR examples/dma2/model/operation-ir.json --event cycle_2
```

The v2 reference model currently has no renderable base candidate in this checkout: default auto generation and the saved c1 plan are rejected by nested Chan routing failures. The other saved plans were not tested in this pass. It remains available for trace-model experiments, not as an end-to-end image result.

## Agent Core

After `validate` in an `agent` session, the Designer may call the `operation_overlay` tool with an `id`, a trace JSON path, and a bindings JSON path relative to the circuit input directory. An optional `event_id` creates one state image. The Coordinator writes the Operation IR and overlay below the current rendered candidate and returns the PNG path and base-layout hash. The tool is unavailable until a rendered candidate exists and refuses paths outside the circuit input directory. Traces remain optional: without simulator/model evidence, the Designer must not invent event states.

The DMA2 fixture now exercises the standard Agent Core CLI end to end, not only the registry helper:

```powershell
$root = Join-Path $env:TEMP ('dma2-agent-overlay-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$run = Join-Path $root 'run'
node harness/cli.js agent examples/dma2 $run --model fixture --script examples/dma2/model/agent-operation-script.json --max 3 --max-calls 10
```

The fixture emits an Agent Core candidate and a `cycle_0` overlay. The overlay step is `OK` with `placement_recomputed: false`. The CLI's final verdict is `BLOCKED`: validation has zero MUST failures and `LAY-002` passes, but checks remain unimplemented and no independent review was supplied. The execution and image are preserved in `samples/dma2/operation-overlays/agent-core/`. The plan replays saved block centers and 38 port-side/order assignments; plan execution performs routing again, so it is a new candidate rather than a byte-identical frozen-base reload. A center-only replay previously produced `LAY-002` on `ack1>c1.ack` (577 px vs. 431 px Manhattan distance), showing that pin assignment must be preserved along with block centers.

The same Operation IR was applied to two different generated bases: the earlier auto layout (`cf1e...` / `e4c0...` for layout/diagram) and this Agent Core plan (`4f45...` / `2e5d...`). The Operation IR SHA-256 is identical (`05f422...`). This confirms layout-independent IR reuse across candidates; it does not establish that either base is visually accepted. An independent image-only review has not been run for this fixture.

## Current limits

The generic trace compiler and frozen renderer do not infer a simulator's signal mapping. A project must provide a bindings crosswalk. A requested hidden control net must be routable against the saved geometry or the overlay fails explicitly; hidden controls on module boundary ports without saved route anchors are not yet supported. The DMA2 Agent Core run demonstrates event-time and resource-state mapping for an arbiter grant/lock/wait state and FIFO occupancy on a complex Circuit IR. Its base has zero MUST failures but remains `BLOCKED` on unimplemented checks, and has no independent image-only review. The same generic compiler and frozen renderer also map the authored NoC `Transit` path; that source has no simulation time or runtime state. NoC credit, stall, and backpressure still lack a committed, reproducible simulator/model trace through Agent Core. Cross-circuit compatibility is demonstrated, but stateful NoC integration and independent visual acceptance remain outstanding.

