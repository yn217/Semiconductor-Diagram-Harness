# L2C r4 direct overview candidate R1 — rejected

Method B direct SVG from accepted evaluation source 851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a. The production placement/router was bypassed.

- 24/24 top-level resources are represented; four Bank2 instances appear as indexed rows in the Bank Array glyph.
- 110/110 source Nets are partitioned once: 30 indexed family members, 14 singleton data/state Nets, and 66 hidden control Nets retained in the sidecar.
- `validation.json` checks source partition and resource-box non-overlap only; this is not connectivity geometry validation.
- `net-map.json` preserves every member Net ID, index, width and endpoint. The indexed-bundle line is an overview abstraction; individual member pin routes are not geometrically displayed.
- Independent blind image-only review: **REJECTED**. The groups and repeated banks read as hardware architecture, but the dispatch bundle terminates at the Bank Array boundary without showing indexed destinations; bank-select connections are absent; Response arb → Rsp FIFO appears bidirectional; FIFO → output ports are not visibly connected. Crossings/labels clutter the memory and response areas, and large unused top whitespace compresses the drawing.
- The visible family paths are conceptual glyphs and several are not routed endpoint-to-endpoint. Do not interpret the SVG as a net-accurate schematic or a validated design view.
- Conclusion: bypassing the production Engine alone did not yield a usable diagram. This single direct-authoring attempt does not isolate whether the remaining limitation is circuit understanding, diagram planning, geometry implementation, or review-driven iteration.
- Not RTL-verified and not an implementation detail schematic.

Reproduce with `node samples/astra/l2c-v2-r4/render-direct-overview.mjs`.

Image hashes:

- SVG: `1df62513e3e343f276fb57a9440197b22785cb92234028582d9f33a986b30e49`
- PNG: `04b6ad635bb25843c771c39bd611ad632b65341150ad8f778c82ffa33f85ecaf`
