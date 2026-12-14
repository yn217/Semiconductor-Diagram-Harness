NOC5 top-level concept.

Structure: 5 symmetric port groups (N,E,S,W,L), each = InputUnit(iu) + OutputUnit(ou) + crossbar-select register(sxr) + grant register(gvr), plus per-group boundary ports (rx,rx_v in; tx,tx_v out; cin in; cout,ovf out). Shared hubs: coord register (+ its boundary_coord_in), VcAlloc(va), SwAlloc(sa), 5x5 crossbar(xbar), each a single instance connecting to all 5 groups.

Layout idea: a 9-column pipeline, 5 rows (one row per port group N,E,S,W,L, top to bottom), to mirror the real per-flit dataflow left-to-right while keeping the shared hubs (va, sa, xbar) as single centred boxes spanning the row stack:
Columns left->right:
 A: boundary inputs feeding/leaving iu (rx, rx_v in; cout, ovf out)
 B: iu{P}
 C: va (shared, vertically centred on the row stack)
 D: sa (shared, vertically centred)
 E: sxr{P} (per-row select register, sources from sa, feeds xbar)
 F: xbar (shared, vertically centred)
 G: gvr{P} (per-row grant register, sources from sa, feeds ou.grant)
 H: ou{P}
 I: boundary outputs/inputs around ou (tx, tx_v out; cin in)

coord + boundary_coord_in sit above column B, feeding down into every iu.coord pin (one register broadcast to 5 units).

Rows are spaced generously (320 px pitch) so that each row's 4-wide boundary stack (col A) and 3-wide boundary stack (col I) never collide with the neighbouring row's stacks, and so the long horizontal control/data wires (iu.xin -> xbar, va/sa <-> iu and ou) have free channels to route through. Column gaps are sized from the measured box widths (coord 146, va 130, sa 131, xbar 129, sxr 239, gvr 224, iu ~72-74, ou 86, boundary ports ~58-90) plus >=40px gap and extra margin for wire tracks.

This groups same-type repeated blocks into clean rows (readability goal from understanding.md: emphasise the 5 identical input/output units) while keeping the two allocators and the crossbar as single, clearly separate shared hubs in the middle of the picture.