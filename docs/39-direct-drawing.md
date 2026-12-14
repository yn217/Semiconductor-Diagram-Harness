# 39 Direct drawing route of the Agent Core (drawing-spec)

Status: implemented on branch `harness-v0.12-view`-derived worktree, not yet run with a real model. Evidence: tests/draw.test.js, tests/draw-model.test.js.

## Why
The engine route (`plan_apply`) lets the engine decide pins, routes and symbols. Hand-placed drawings (examples/l2c-v2-r4/direct, examples/dma2-v2-r2/direct) are clearly better. Real runs 1 and 2 (samples/agent-runs) ended BLOCKED without a picture. `cli agent --method direct` gives the designer the direct route; `--method plan` (default) is unchanged.

## drawing-spec/0.1 (schemas/drawing-spec.schema.json)
`{schema, module, candidate_id, styles, sheets:[{id, size, title, sheetref, legend, groups, blocks, pins, wires, bundles, xbuses, stubs, labels, notes, omitted}]}`.
The author gives positions only. Taken from circuit.json by id and never typed: net endpoints, widths, kind (data/control), direction of pins and bundle members, `data-*` attributes.
- block: `{id, inst?, rect, symbol, text}`; several blocks may show one instance (inst).
- pin: `{id:"inst.port"|"top.port", side, offset}` (offset along the edge from the block top/left) or `{at:[x,y]}` for boundary pins. Port circles are not visible.
- wire: `{net, via?, routes?, sinks?, label_at?, style?}`. No via = straight pin to pin; a misaligned pair gives a diagonal wire that is drawn and reported. `sinks` draws a subset (rest on another sheet).
- bundle: ribbon of indexed per-bank nets (`index`, `end_a:"b{k}"`, `end_b`, members `{name, net:"t_b{k}x"}`); the straight wires, direction (a2b solid, b2a dashed), width labels and `data-member` declarations are generated.
- xbus: trunk with indexed taps (`lines[{role, trunk, members, taps[{end,index,join,via}]}]`), payload stronger than companion.
- `rep:{n,dx,dy,doff}` on any item makes n copies (`{k}`, `{k+1}` in strings; dx/dy shift coordinates; doff shifts a pin offset).
Size of a real sheet: the mem sheet of l2c-v2-r4 (tests/fixtures/l2c-mem.drawing.json) is 8.4 KB compact JSON (about 2.6k to 3.2k tokens); the generator script it replaces is 10.4 KB, the SVG 72.5 KB.

## harness/draw
`spec.js` (rep expansion, patch semantics), `symbols.js` (shared symbols, slim mux/demux <= 48 px, rectangular arbiters), `render.js` (spec to SVG; never places/routes/repairs), `index.js` (`drawApply`: SVG+PNG per sheet, stacked `preview.png`, both checkers as subprocesses, errors with ids/position/kind of fix, `draw-result.json`).
Error kinds returned: ids, pins, blocks, wire, labels, coverage, sheetref, bundles, symbol, schema. Fix levels for the designer: wire < pins < blocks < grouping/sheets < concept.

## Registry tools (method direct)
`draw_patch` (upsert/merge/remove by id; `reset`, `from:<candidate>` for rollback/branch; ids checked against circuit.json before anything is applied, the reply lists the accepted ids), `draw_apply`, `draw_view` (the PNG goes only into the next designer call: sandbox with `view.png` only, `--tools Read --allowedTools Read --permission-mode dontAsk`, removed after the call; counted as a model call), plus read_circuit, read_understanding, analyze, write_concept, validate, read_diagnostic, finish. `measure`, `plan_*` are not offered.
Coordinator: draw_apply with checker errors moves to DIAGNOSE (no review of a broken picture); validate of a drawn candidate returns FAIL with must_fail DRAW-SVG / DRAW-BUNDLES / DRAW-RENDER; PASS needs 0 errors of both checkers AND the independent review matching the preview sha. Direct default budget: max_iterations 8 (plan default 5 unchanged).
The call budget counts every CLI attempt (adapter retry after malformed output).

## Structured output
`--json-schema` was tested live (2 calls, claude CLI 2.1.215, sonnet, effort low): a one-tool request, and a view call (Read tool + schema together). Both returned valid JSON in 1 attempt; the CLI read the attached image. It is now the default in scripts/model-claude.mjs (`HARNESS_CLAUDE_JSON_SCHEMA=0` turns it off). Not shown: whether it reduces missing braces in long replies (two calls cannot show that).

## Not covered / needs a decision
- Interface bundles `data-ifbundle` (overview level, checkIf) are not generated; xbus and bundle are.
- The rule registry MUST rules (rules/registry.json) are not evaluated for drawings; PASS means checkers + independent review only (manifest.method = direct).
- Needed checker changes (scripts/check-direct-*.mjs, not edited): see the final report of the task (first-box pin test with repeated instances, per-sheet sink completeness vs union coverage, omitted control nets vs bundle coverage).
