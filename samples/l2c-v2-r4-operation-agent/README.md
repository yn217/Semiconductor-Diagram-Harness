# L2C r4 Operation IR import path

This sample proves that the standard Agent Core can freeze Claude's current
three-sheet L2C r4 drawing and render the same generic Operation IR overlay
format used by the existing NoC and DMA2 flows.

The trace in `examples/l2c-v2-r4/model/read-hit-trace.json` is an authored
read-hit scenario, not RTL simulation evidence. Its bindings target the actual
`L2C2` Circuit IR. The integration run uses Agent Core's fixture model to make
the tool sequence deterministic; it does not count as an independent visual
review or a real-model run.

Reproduce the focused integration:

```powershell
node harness/cli.js agent examples/l2c-v2-r4 samples/l2c-v2-r4-operation-agent/agent-core-cli-run --method direct --model fixture --script examples/l2c-v2-r4/model/agent-operation-script.json --max 1 --max-calls 10
```

The run imports `overview`, `front`, and `mem` with the bundle-aware direct
checker, writes the frozen source sheets unchanged, compiles Operation IR, and
creates per-sheet SVG/PNG overlays. The checked-in run under
`agent-core-cli-run/` records the actual generated artifacts and hashes. The
focused test runs the same script through the Agent Core API.

The saved run returns `BLOCKED` by design. A real Claude image-review attempt
was made, but the CLI rejected it because the current session limit had been
reached. The integration artifacts remain useful for checking import,
Operation IR compilation, bundle-member selection, and frozen geometry; they
do not carry an independent visual approval. The failed review command and
its model error are preserved under `agent-core-independent-review/`.

For indexed xbus rendering, the trunk is a view-only bundle guide; the overlay
highlights only the tap matching the referenced Net ID and index. Repeated
logical instance IDs on summary/detail sheets are not blindly painted onto
every child box. Their state remains in the event header; a unique instance
representation may also receive a local state marker.

The example is intentionally limited to the L2 top-level data path. It does
not claim cycle-accurate cache internals, simulation-derived state, or an
independent image-review pass.
