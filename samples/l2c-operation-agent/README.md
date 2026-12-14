# L2C Operation IR through Agent Core

This proof runs one cached Operation IR against a saved four-bank L2C base. Agent Core adopts the standard-renderer snapshot using `adopt_frozen_base`, verifies that the SVG can be replayed byte-for-byte from its saved Circuit IR, layout and placement, then emits six event overlays. It does not run placement or visible-net routing during adoption or overlay rendering.

The base snapshot under `base-run/` is the existing L2C-1 top-level view from `samples/l2c/after-comb.svg` (source commit `33b63453ada111bab003654e9980930ec90d3e7d`). Its placement centers are reconstructed from the saved `layout.json` rectangles because the original automatic placement did not retain input centers; exact SVG replay verifies the snapshot before it is adopted. It shows the four-bank boundary architecture; each Bank is a module instance. It does not expose the internal tag/data arrays or MSHR implementation. This is a frozen historical base, not a newly quality-approved L2C drawing.

`trace.jsonl` is the generic `operation-trace/0.1` JSONL form of the authored bounded scenario, mapped explicitly through `bindings.json`; it is not a cache simulator or RTL simulation. It illustrates a client-0 Bank 0 hit and a client-1 Bank 2 miss, memory command, refill arrival and completion. Values describe the scenario, not measured execution. `trace.json` is retained as the equivalent human-readable source record; the Agent Core reproduction uses JSONL.

## Reproduce

```powershell
node harness/cli.js agent samples/l2c-operation-agent samples/l2c-operation-agent/agent-run-new --method plan --model fixture --script samples/l2c-operation-agent/agent-operation-script.json --max 1 --max-calls 20
```

The fixture run exits `BLOCKED` by design: the imported historical base has not received a fresh full hard-gate validation, the base needs its own independent review, and the designer model is a fixture. All six `operation_overlay` calls return `OK`. The checked-in output is `agent-run-4/candidates/001-l2c-read-refill-overlay/operation-overlays/`.

Six image-only reviews were performed without Circuit IR, trace or design context and are stored beside the PNGs with each PNG's SHA-256. All six were approved. `miss-command` initially needed a shorter annotation panel; the final compact image was re-reviewed and approved. Full-size review notes that the legacy four-bank base has central route crossings, which remain visible as context but are not obscured by the active path.

The same Operation IR (`l2c-read-refill.operation-ir.json`) is reused for all events. Each manifest has the same base layout and diagram hashes and records `geometry_modified: false`, `placement_recomputed: false`, `routing_recomputed: false`, and an empty `temporary_control_routes` list. No per-event coordinates or one-off drawing scripts are used.
