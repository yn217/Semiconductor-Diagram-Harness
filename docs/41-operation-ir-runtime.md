# Operation IR runtime (v0.2)

Operation IR stores behavior events separately from a rendered base diagram. It is tied to a Circuit revision/hash and module, but is not tied to a layout hash. A revised base layout can therefore use the same event IR as long as the Circuit IR remains the same.

## Compile a model trace

```text
node harness/cli.js operation-ir RUN_DIR TRACE.json BINDINGS.json OUT.json
```

The trace is tool-neutral JSON with `id`, optional `timebase`, and `events`. Each event has a unique `id`, `kind`, optional `time`, `instances`, `signals`, `ports`, `states`, `predecessors`, `concurrent_group`, and `label`. Bindings contain `module_id` and explicit source-ID maps named `instances`, `nets`, and `ports`. Circuit references that cannot be resolved are rejected; names are never guessed. `states` can carry FIFO occupancy/full, credit values/wait/return, arbiter grant, stall, or backpressure values supplied by the model.

## Render on a frozen base

```text
node harness/cli.js overlay RUN_DIR OUT_DIR OPERATION_IR.json
```

This path reuses the saved `circuit.json`, `placement.json`, `layout.json`, and `diagram.svg`. It reconstructs the SVG using the saved layout and requires a byte-identical base rendering before adding an overlay. It does not rerun placement or visible-net routing. Only control nets referenced by the Operation IR are routed as a temporary overlay layer against the frozen blocks and visible routes; these paths are not written into or used to modify the saved base layout. The output records hashes for the actual base used. Event instance references receive a numbered marker; event time and state values appear in the overlay caption. State-only events are supported.

The legacy `operations.json` / overlay path remains compatible.

## Current limits

The generic trace compiler and frozen renderer do not infer a simulator's signal mapping. A project must provide a bindings crosswalk. A requested hidden control net must be routable against the saved geometry or the overlay fails explicitly. The current v0.2 milestone proves the trace-to-IR and fixed-layout path, not complete NoC/DMA operation overlays or Agent Core integration.
