# Direct drawing log (method B), l2c-v2-r4

Tools: `direct/lib.mjs` (SVG helper, mine; includes a small grid router used for the memory-side nets of top and for all wires of Bank2), `gen-top.mjs`, `gen-bank.mjs`. No harness engine output was used or viewed. Boxes and ports are hand-placed; the router only draws orthogonal wires between those ports. Checker: `scripts/check-direct-svg.mjs` (origin/harness-v0.12-view). I had written my own geometric checker first; it was deleted when the origin one arrived.

## Round 1 (concept C2, trapezoid MUX, hand lanes)
All 4 banks in a row, dispatch/reply as trapezoids, memory arbiters as wide trapezoids with 12 terminals. Own checker: 16 missing width labels, one collinear overlap (a bank port x equalled a block terminal x). Image: front side readable; memory side was a 40-wire spaghetti; terminal labels collided with box text. After channel colours and ribbon lanes: still 370 crossings. Evidence: `evidence/top-round2-trapezoid-crossbar.png`.

## Round 2 (docs/38 section 7, router, RR registers)
Trapezoids removed (arbiters rectangles, fill/ack demux slim vertical, fixed width 36 px); white port circles hidden (data-port kept for the checker); memory nets routed by an obstacle-aware grid router; the 12 pointer nets drawn with 4 small RR registers (origin's checker requires them: non-control kind in the IR); bank pitch 324 so ports sit on the 6 px grid.
Checker: top 0 errors, 110/110 nets, 24 boxes; Bank2 0 errors, 64/64 nets, 15 boxes. Router failures (blocked port stubs) fixed by reserving all stubs first.
Control nets: drawn from the IR net list, endpoints and width taken from the IR and verified by the checker (source, sinks, width, label, direction). That a net means what its id suggests (e.g. t_b1full = bank busy to dispatch) is not verified by any script.

## Round 3 (Bank2 only)
Boxes enlarged so vertical pin labels miss the name text; hazard boxes enlarged; groups resized. Three rounds used; no concept switch for top within the budget.

## Self-review against the absolute bar (honest)
- Bank2: hit path, miss path (to mrq), write-back (to mwb) and refill (from fill) are traceable by colour. Control (grey) is not: Admission has 14 pins and its wires circle the picture; a few pin labels still touch box text (Arrays lruv/pending, Response Q pop). Bar not met for control tracing.
- Top: request and response are traceable per bank. The memory side is still a 4x4 crossbar; following one bank's fill or write-back wire needs colour plus a long path. Bar not met for the memory side. Next step per diagram-concept section 5: C5 (split) or C1, not more tweaking.
- Fonts at least 12 px (checker enforces); box text follows 5.6.

## Transferable lessons (structure -> representation -> why)
1. N identical banks x M shared resources (crossbar) -> colour per resource plus ribbons of adjacent pins -> otherwise 40 crossing nets are untraceable. Colour is not enough alone; consider splitting the view.
2. Shared arbiter with N indexed inputs -> rectangle with pins in index order, RR pointer as a tiny register beside it -> trapezoids invite width growth; pointer nets are required nets, so the register must exist.
3. Demux with 12 outputs -> slim symbol, fixed width, height follows pin count -> avoids the fat-trapezoid ban, keeps terminals aligned to indexes.
4. Hand placement + routing tool: ports on a common grid and all port stubs reserved before routing -> otherwise later nets block earlier ports.
5. A checker requiring a width label on every net (1-bit too) creates clutter; put the label next to the source pin so parallel wires have labels in a row.
6. A control hub (Admission, 14 pins fed from five sub-blocks) is its own drawing problem; consider an admission sub-view or credits as a bundle.
