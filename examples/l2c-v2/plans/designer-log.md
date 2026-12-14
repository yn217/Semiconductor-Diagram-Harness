# Designer log: l2c-v2 (docs/35 designer role)

Candidates: plans/c1.json (columns: banks as a vertical column, request left, memory right), c2.json (2x2 grid, memory below), c3.json (row of banks, request above, memory below, units staggered in y and offset in x). All cold; coordinates and ports only in plan JSON.

## Results with the real IR (examples/l2c-v2)
- c1: UNROUTABLE (t_memwr, then t_b2fill, t_b2fill, t_b1ack across 4 geometry/pin-side rounds).
- c2: UNROUTABLE t_b3req.
- c3: top level routed and labelled after offsetting the memory units from the bank columns (wires to far units crossed neighbours' pin approaches) and staggering unit y; then REJECTED: `module Bank2: no feasible placement (no automatic route bk_hit)`.
- Root cause for no RENDERED result: Bank2 cannot be auto-placed even standalone (`generate --auto` on a scratch copy with top_module_id=Bank2 fails the same way in all variants). plan-apply plans only the top module.

## Top-only diagnostic (scratch IR copy, banks turned into leaf blocks; NOT a valid deliverable)
- c3 RENDERED, MUST fail CMP-001 only. Preview = samples/l2c-v2/best-designer.png. Weak: long 552/520-bit buses cross, fill demux wires wrap around.
- c1, c2 remain unroutable on the scratch IR.

## Missing APIs
1. Layout plan for sub-modules (Bank2 internals); without it no candidate reaches RENDERED.
2. plan `view` is ignored by plan-apply (cannot collapse banks).
3. No per-net channel control (`channels` advisory only); router lets far-unit wires cross neighbour pin approaches.
4. REJECTED results give no diagnostic drawing.

Status: BLOCKED. Best partial: c3 (top-only).
