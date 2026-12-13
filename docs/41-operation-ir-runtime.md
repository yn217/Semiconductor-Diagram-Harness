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

The existing DMA2 examples include bounded executable reference models: v2 models shared AW arbitration and W-order FIFO behavior; the earlier fixture models the documented two-beat write-grant lock. These are reference models, not RTL simulations, and do not model the complete DMA. An end-to-end replay is saved at `samples/dma2/operation-overlays/write-pair/`; its earlier fixture base currently validates `BLOCKED`, so the overlay proves replay behavior only, not drawing acceptance. Reproduce a selected state with:

```text
node harness/cli.js generate examples/dma2 RUN_DIR
node examples/dma2/model/run-reference-model.mjs examples/dma2/model/trace.json
node harness/cli.js operation-ir RUN_DIR examples/dma2/model/trace.json examples/dma2/model/bindings.json examples/dma2/model/operation-ir.json
node harness/cli.js overlay RUN_DIR STATE_DIR examples/dma2/model/operation-ir.json --event cycle_2
```

The v2 reference model currently has no renderable base candidate in this checkout: default auto generation and the saved c1 plan are rejected by nested Chan routing failures. The other saved plans were not tested in this pass. It remains available for trace-model experiments, not as an end-to-end image result.

## Agent Core

After `validate` in an `agent` session, the Designer may call the `operation_overlay` tool with an `id`, a trace JSON path, and a bindings JSON path relative to the circuit input directory. An optional `event_id` creates one state image. The Coordinator writes the Operation IR and overlay below the current rendered candidate and returns the PNG path and base-layout hash. The tool is unavailable until a rendered candidate exists and refuses paths outside the circuit input directory. Traces remain optional: without simulator/model evidence, the Designer must not invent event states.

## Current limits

The generic trace compiler and frozen renderer do not infer a simulator's signal mapping. A project must provide a bindings crosswalk. A requested hidden control net must be routable against the saved geometry or the overlay fails explicitly; hidden controls on module boundary ports without saved route anchors are not yet supported. The current code proves fixed-layout top- and child-module rendering, selectable event views, and the Agent Core tool path on a small FIFO fixture. The older DMA2 reference model compiles and renders against a base with `BLOCKED` validation; this is a second-circuit replay but not a passing complex-design demonstration. NoC's prior synthetic trace conversion is not yet committed as a reproducible standard-run artifact, and DMA2 Agent Core execution remains unverified.

