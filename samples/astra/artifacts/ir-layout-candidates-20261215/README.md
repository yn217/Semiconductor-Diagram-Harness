# Source-mapped DMA2 / NoC5 target-view layout candidates

Status: review artifacts; **no candidate is user-approved**. Independent blind image-only results are recorded in [`blind-review.json`](blind-review.json).
Generator: `node samples/astra/render-ir-layout-candidates.mjs` from the repository root.  
Method: Graphviz WASM direct layout over the saved top-module Circuit IR, rasterized through Resvg. This does not call or modify the production placement/router. It is a layout probe, not a sign-off drawing.

## Source and checks

| Circuit | Source | Top resources | Source Nets | Checked endpoint references |
|---|---|---:|---:|---:|
| DMA2V2 | `samples/astra/dma2-7db6dc7/input/circuit.json` | 9 | 27 | 54 |
| NOC5 | `samples/astra/noc5-pr15-35fe122/circuit.json` | 12 | 51 | 102 |

The generator verifies each source Net ID is unique and resolves every source/sink to its declared port, direction, kind and width before rendering. Every candidate has a `.net-map.json` containing **all** source Nets and endpoint references, plus drawn and omitted Net ID lists in `manifest.json`. Omitting a wire from an overview is a display decision; it does not remove or electrically join the source Nets.

The Graphviz DMA2 overview images draw 22 of 27 Nets. The hand-authored DMA2 target also draws 22, omitting only `irq`, `k0`, `k1`, `dn0` and `dn1`. The original Graphviz NoC5 overviews draw the 20 data Nets and `select` (21 of 51). The hand-authored NoC5 target draws 31 Nets individually and summarizes the other 20 control Nets in four indexed display bundles: request (5 × 10b), accept (5 × 1b), permit (5 × 2b), and grant (5 × 2b). All 51 distinct Net IDs and endpoints remain in its source map; bundled display does not electrically join them.

A second manually composed NoC5 option, `noc5-array-target`, groups repeated port instances and represents all 50 port Nets as ten indexed bundles plus the individual 15-bit `select` Net. Its source map retains the exact five Net IDs and endpoints in every bundle. This is an architecture-level view with lower per-instance detail than `noc5-architecture-target`.

These source files are synthetic fixtures. The images do not establish RTL equivalence, protocol sign-off, or full design completeness.

## Circuit-version and understanding gate

Do not compare the NoC5 candidate images below as alternate layouts for the user's attached five-port diagram. The attached PNG is recorded in [`docs/analysis/noc5-circuit-understanding-audit-2026-12-14.md`](../../../../docs/analysis/noc5-circuit-understanding-audit-2026-12-14.md) as an exact pixel match to the saved `noc5-v2-r2` after image and is linked there to its `NOC5-v2-r2` Circuit IR. The candidates below instead use `samples/astra/noc5-pr15-35fe122/circuit.json` (51 Nets), a separate fixture/version. Similar port counts and block names do not make their topology or behavior interchangeable.

The screenshot's version has a prior structural/semantic audit, but no RTL or simulation evidence. Its audit also found no enforced independent approval of circuit understanding before View/Plan. Therefore these images remain comparison artifacts, not an approved or formal NoC5 target. A future like-for-like comparison must use the audited source IR and preserve the audit's UNKNOWNs; it must not import assumptions from `samples/results/NOC5`, `noc5-router-v0.1`, or the 51-Net PR15 fixture without an explicit equivalence review.

## DMA2 candidates

### `dma2-architecture-target` — protocol resources grouped by function

![Hand-authored DMA2 architecture target](dma2-architecture-target.png)

This target sketch uses a manually composed architecture view rather than the production placer or Graphviz layout. The shared AR/AW arbiters are visually distinct from the R/B demultiplexers and W mux; width labels are consolidated in a legend. It displays 22 of 27 top-level Nets; `irq`, `k0`, `k1`, `dn0`, and `dn1` are omitted from the image and retained in [`dma2-architecture-target.net-map.json`](dma2-architecture-target.net-map.json). Run `node samples/astra/render-dma2-architecture-target.mjs` to verify all 27 Net endpoint declarations (54 endpoint references), confirm the 22 displayed Net IDs appear in the SVG, and regenerate the PNG and mapping file.

**Status: review candidate only.** The checker validates every source endpoint declaration and, for all 22 displayed Nets, verifies the mapped Circuit IR source/sink IDs and the SVG path start/end coordinates against the target's declared visual anchors. The map retains all 27 Nets and their endpoints. This does not establish that the selected anchors represent real RTL pins or prove crossing/label clarity in the raster. The view has not been independently reviewed or approved by the user; its long channel links and local label spacing still need review.

### `dma2-lr` — channels at the core, shared fabrics across the top

![DMA2 left-to-right candidate](dma2-lr.png)

**Independent blind review: CONDITIONAL.** The shared arbitration and steering group is clear and it reads as hardware architecture. Long horizontal traces cross or run close together, and labels are tiny at fit-to-page scale. Candidate for human direction review, not acceptance.

### `dma2-fabric-split` — separate read and write shared-resource groups

![DMA2 separated fabrics candidate](dma2-fabric-split.png)

**Independent blind review: CONDITIONAL.** Read and write groups are easy to distinguish and page use is good. Several long traces pass through the open center, labels are small at fit-to-page scale, and the channel/group boundary is crowded. Candidate for comparison only.

### `dma2-tb` — vertical stage arrangement

![DMA2 top-to-bottom candidate](dma2-tb.png)

**Author visual review: reject.** The central area is congested and route labels overlap. This image was not part of the independent blind-review set.

## NoC5 candidates

### `noc5-array-target` — indexed Ingress/Egress arrays

![NoC5 indexed array target](noc5-array-target.png)

This alternative emphasizes the repeated port structure and the shared fabric. The five Ingress and five Egress resources remain individually named, while each repeated interface family is drawn as an indexed stroke: RX, backpressure, head, crossbar output, TX, credit, request, accept, permit and grant. The output RR annotations carry control widths. The symbolic Crossbar matrix does not assert internal cells. Run `node samples/astra/render-noc5-array-target.mjs` to validate all 51 source Nets and 102 endpoint declarations and regenerate the image and map. The generator checks that each of the ten bundles contains exactly the five expected independent Net IDs with matching source/sink endpoints.

**Status: unreviewed comparison candidate.** This view is more compact but intentionally hides per-port wire lanes inside each array boundary; confirm that this abstraction remains sufficiently explicit for the intended specification use. It has not been independently reviewed or approved by the user.

### `noc5-architecture-target` — port resources flanking the switch fabric

![Hand-authored NoC5 architecture target](noc5-architecture-target.png)

This manually composed view places the repeated Ingress and Egress modules around the shared 5×5 Crossbar, with the shared Output RR adjacent to the fabric. Before rendering, the script checks the child IR entries used in the Ingress/Egress summaries (VC FIFOs, XY compares, Input RR, VC MUX, Credit FF, credit counters, delta/permit logic, TX FF). The crosspoint matrix is a symbolic depiction of the 5×5 function; the IR does not assert the internal implementation cells. The image draws each port's `rx`, `head`, `out`, `tx`, `back` and `credit` Net plus the shared `select` Net. It also groups the 20 independent request/accept/permit/grant Nets into four labeled indexed strokes, with every constituent Net ID and source/sink preserved in the map. Run `node samples/astra/render-noc5-architecture-target.mjs` to check child-resource summaries, all 51 source Nets and 102 endpoint references, the 31 individual links, and all four 5-Net bundles, then regenerate the SVG/PNG/map.

**Status: review candidate only.** The source checker validates every Net endpoint declaration and, for each of the 31 individual links, checks the mapped source/sink IDs and SVG path endpoint anchors. It also checks each control bundle's five Net IDs, source/sink correspondence, widths, and direction before drawing its indexed stroke. The map retains all 51 Nets and endpoints. These checks do not prove the visual anchors correspond to actual pin locations or that the diagram is readable at specification scale. The image has not received independent visual review or user approval.

### `noc5-lr` — five aligned ingress/data/egress lanes

![NoC5 left-to-right candidate](noc5-lr.png)

**Independent blind review: PASS.** The path from inputs through the crossbar to outputs is easy to follow at normal screen scale. The allocator's dashed `select` line is distinct; the reviewer noted the figure is somewhat wide and that the select line spans open space. The diagram exposes five ingress units, the shared 5×5 crossbar, five egress units, 64-bit data paths and the registered `select` control. Control allocation details are intentionally outside this overview; the full 51-Net map remains available. The lane order is not a physical compass placement.

### `noc5-tb` — ingress/fabric/egress by vertical stage

![NoC5 top-to-bottom candidate](noc5-tb.png)

**Independent blind review: CONDITIONAL.** Port alignment and the central crossbar are orderly, but long routes and labels take substantial space; the tall aspect reads more like a flow than the left-to-right view.

### `noc5-port-tiles` — paired ingress/egress groups

![NoC5 port tile candidate](noc5-port-tiles.png)

**Author visual review: reject.** The inferred clusters overlap node content and route labels; this is not a clean physical compass layout. It was not part of the independent blind-review set.

## Current conclusion

The views demonstrate that a direct IR graph can preserve and display exact top-level wiring, but direct rendering of every control relation or mechanically inferred layouts can produce poor images. `noc5-lr` is the only candidate with an independent image-only PASS; it is still only a basic architecture view, not a control-complete/sign-off schematic or user-approved target. Both reviewed DMA2 candidates remain CONDITIONAL. No implementation changes were made to the production engine, renderer or Operation IR. User approval remains outstanding.
