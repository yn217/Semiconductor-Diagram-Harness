# 39 Direct drawing route: usage note

`node harness/cli.js agent CIRCUIT_DIR OUT --method direct ...` (default `--method plan` is unchanged). The designer decides every position, pin and wire waypoint; tools only render and check. Not a specification: the format is schemas/drawing-spec.schema.json and the `draw_patch` tool description.

- Spec: sheets with groups, blocks, pins (side + offset), wires (net id + optional via), bundles (ribbon with indexed members), xbuses (trunk + taps), stubs, labels, notes, legend, omitted. Endpoints, widths, directions come from circuit.json by id. `rep:{n,dx,dy,doff}` repeats items.
- Tools: `draw_patch` (by-id upsert/merge/remove, `from:<candidate>` rollback; unknown ids refused with accepted ids), `draw_apply` (render + check-direct-svg + check-direct-bundles, errors with ids/position/kind of fix), `draw_view` (PNG only into the next designer call; Read-only sandbox holding view.png).
- Verdict: PASS needs 0 errors of both checkers and an independent review of the same preview. Rule-registry MUST rules are not evaluated for drawings. Direct default max_iterations 8.
- `--json-schema` is on by default in scripts/model-claude.mjs (`HARNESS_CLAUDE_JSON_SCHEMA=0` disables). The call budget counts adapter retries.
- Known checker conflicts (checkers not edited): pin test uses the first box of a repeated instance id; per-sheet sink completeness vs union coverage; omitted control nets vs bundle coverage; interface bundles (`data-ifbundle`) not generated.
