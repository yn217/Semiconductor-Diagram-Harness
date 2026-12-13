# L2 2×2 layout: new user image review

## Provenance

- Evidence: user-provided 1625×1397 PNG, saved as [l2-layout-review-2026-12-13-r2.png](l2-layout-review-2026-12-13-r2.png), SHA-256 `F71CC786375A9BFA8438668291516089CC469D4DC285435C411ED398687F4BDE`.
- This differs from the earlier stored 2×2 screenshot [l2-layout-review-2026-12-13.jpg](l2-layout-review-2026-12-13.jpg), SHA-256 `047DA19FED8AF182EC48D39B6E3B7131C4920160352B10E4B13FB6C3F761C699`.
- No Circuit IR, Layout IR, SVG, render command, or run manifest accompanied this image. Treat findings below as visual review only; connectivity and exact metrics are unverified.

## Decision

**Visual FAIL.** Bank numbering and repeated block geometry are orderly, and the Dispatch/Demux/Arbiter glyphs are more circuit-like. The overall floorplan remains hard to read because four transfer families occupy the same central corridor and the composition leaves large corner regions unused. Improving individual block dimensions or the canvas aspect ratio has not resolved the path-tracing problem.

## Observed defects

- **Critical — central route concentration:** Request, refill, memory-command, and response paths cross or run adjacent to one another in the narrow area between the four Banks. White knockout gaps make some paths appear interrupted. Color is doing too much work to disambiguate continuity.
- **Critical — ambiguous path tracing:** Bank 0/2 memory-command paths and several return/refill paths make lateral/vertical detours through the center. Width labels (`200`, `520`, `560`, `144`) sit near multiple lines, so the association is not always immediate.
- **Critical — poor space/channel use:** The cross-shaped layout puts the Banks in a compact central island but places shared resources far above, below, left, and right. Broad corner areas are empty while the central crossing channels are crowded. Aspect ratio alone does not measure this waste.
- **High — split functional boundary:** The dashed BANK ARRAY enclosure is rendered as separate top-row and bottom-row boxes instead of one continuous group around all four Banks.
- **High — missing design information:** Each Bank is labeled `32 KiB`; its `8 MSHR` detail shown in other L2 artifacts is absent here. If this is an interface-only view, label its scope and provide the detail in a linked view rather than silently losing it.
- **High — symbol direction needs checking:** Dispatch, Fill demux, Memory arb, and Response use trapezoid-like symbols, but the image does not make every input/output face obvious at a glance. Check symbol orientation against the port directions in the exact IR.
- **Medium — repeated annotations and visual weight:** The legend and repeated per-route width labels duplicate information. The colored, heavier paths dominate the smaller Bank symbols. Reduce redundancy without removing width exceptions or making buses depend on color.

The pasted analysis reports a crossing increase from 12 to 20, standard CLI failures, and only one of six operation views generated. I did not independently reproduce those measurements for this screenshot; they remain user-reported claims until tied to its exact run artifacts.

## Topology implication

The visible connectivity has four shared resources (Dispatch, Fill demux, Memory arb, Response) each connected to all four Banks. If the exact Circuit IR confirms these 16 hub-to-Bank links, the contracted graph is (K_{4,4}), which is non-planar. Repositioning the same eight vertices cannot yield a zero-crossing single-layer drawing with all 16 independent connections retained. The layout system must handle unavoidable crossings explicitly or select a different representation; simply generating more coordinates is insufficient.

Compare these renderings on the same full L2 IR:

1. Individual Nets with reserved corridors and deliberate crossing placement.
2. Indexed bundles that retain every member Net, Bank index, direction, and width.
3. A connection-matrix or channel view that makes the 4×4 mapping explicit while retaining drill-down to individual Net routes.

Each representation must decode bijectively to the same IR connections. No common trunk may imply an electrical join. Keep crossing distribution and local density, largest empty region, group continuity, label association, and readability in the comparison; total crossings or aspect ratio alone cannot select a winner.

## Reproduction and acceptance for the next generated candidate

The exact screenshot cannot be regenerated from the attached evidence alone. When a new candidate is submitted, include its Circuit IR hash, Layout IR, SVG/PNG, generation command, per-Net route table, and operation-view artifacts.

- Confirm all 22 L2 data Nets, endpoint ports and widths against the IR; check the bundle/matrix expansion for exact Net/member bijection.
- Detect the central density hotspot and measure hotspot extent, peak width-weighted density, crossing concentration, and largest empty region.
- Keep the BANK ARRAY group continuous; preserve capacity/MSHR and other declared design information across overview/detail views.
- Check selector/arbitration symbol direction against port faces and attach each width label to an unambiguous segment.
- Generate all required operation views from the same base geometry; retain base block positions and routes.
- Compare with at least one non-L2 repeated structure before calling topology-driven representation generic.

This new image adds evidence to the existing L2 visual failure; it does not replace the separate same-IR Indexed overview review or establish a connectivity defect.
