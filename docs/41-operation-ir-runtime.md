# Operation IR runtime (v0.2)

Operation IR stores behavior events separately from a rendered base diagram. It is tied to a Circuit revision/hash and module, but is not tied to a layout hash. A revised base layout can therefore use the same event IR as long as the Circuit IR remains the same.

## Compile a model trace

```text
node harness/cli.js operation-ir RUN_DIR TRACE.json BINDINGS.json OUT.json
```

The trace is tool-neutral JSON with `id`, optional `timebase`, and `events`. Each event has a unique `id`, `kind`, optional `time`, `instances`, `signals`, `ports`, `states`, `resource_states`, `predecessors`, `concurrent_group`, and `label`. Bindings contain `module_id` and explicit source-ID maps named `instances`, `nets`, and `ports`. Circuit references that cannot be resolved are rejected; names are never guessed. `states` carries event-wide values; `resource_states` is an array of `{instance, values}` records for values tied to a specific hardware instance, such as FIFO occupancy/full, credit count/wait/return, arbiter grant, stall, or backpressure. These values must come from the model or simulator trace.

## Render on a frozen base

```text
node harness/cli.js overlay RUN_DIR OUT_DIR OPERATION_IR.json
```

This path reuses the saved `circuit.json`, `placement.json`, `layout.json`, and `diagram.svg` for the top module. For a child `module_id`, it reuses that module's saved `modules/m-<hex>.layout.json` and `.svg`. It reconstructs the selected base with the saved geometry and requires byte-identical SVG output before adding an overlay. It does not rerun placement or visible-net routing. Only control nets referenced by the Operation IR are routed as a temporary overlay layer against the frozen blocks and visible routes; these paths are not written into or used to modify the saved base layout. The output records hashes for the actual base used. Event instance references receive a numbered marker; event time and state values appear in the overlay caption. State-only events are supported.

The legacy `operations.json` / overlay path remains compatible.

## Agent Core

After `validate` in an `agent` session, the Designer may call the `operation_overlay` tool with an `id`, a trace JSON path, and a bindings JSON path relative to the circuit input directory. The Coordinator writes the Operation IR and overlay below the current rendered candidate and returns the PNG path and base-layout hash. The tool is unavailable until a rendered candidate exists and refuses paths outside the circuit input directory. Traces remain optional: without simulator/model evidence, the Designer must not invent event states.

## Current limits

The generic trace compiler and frozen renderer do not infer a simulator's signal mapping. A project must provide a bindings crosswalk. A requested hidden control net must be routable against the saved geometry or the overlay fails explicitly; hidden controls on module boundary ports without saved route anchors are not yet supported. The current milestone proves trace-to-IR compilation, fixed-layout top- and child-module rendering, and the Agent Core tool path. NoC/DMA model-trace mapping and an end-to-end second-complex-circuit demonstration remain outstanding.

