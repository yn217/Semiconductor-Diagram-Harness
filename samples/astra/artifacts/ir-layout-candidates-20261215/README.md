# Source-mapped DMA2 / NoC5 target-view layout candidates

Status: review artifacts; **no candidate is user-approved or independently blind-reviewed**.  
Generator: `node samples/astra/render-ir-layout-candidates.mjs` from the repository root.  
Method: Graphviz WASM direct layout over the saved top-module Circuit IR, rasterized through Resvg. This does not call or modify the production placement/router. It is a layout probe, not a sign-off drawing.

## Source and checks

| Circuit | Source | Top resources | Source Nets | Checked endpoint references |
|---|---|---:|---:|---:|
| DMA2V2 | `samples/astra/dma2-7db6dc7/input/circuit.json` | 9 | 27 | 54 |
| NOC5 | `samples/astra/noc5-pr15-35fe122/circuit.json` | 12 | 51 | 102 |

The generator verifies each source Net ID is unique and resolves every source/sink to its declared port, direction, kind and width before rendering. Every candidate has a `.net-map.json` containing **all** source Nets and endpoint references, plus drawn and omitted Net ID lists in `manifest.json`. Omitting a wire from an overview is a display decision; it does not remove or electrically join the source Nets.

DMA2 overview images draw 22 of 27 Nets. They omit only the CSR `irq`, `k0`, `k1`, `dn0` and `dn1` wires. NoC5 overview images draw the 20 data Nets and the `select` control Net (21 of 51), retaining every request/accept, permit/grant, credit and backpressure Net in the source maps.

These source files are synthetic fixtures. The images do not establish RTL equivalence, protocol sign-off, or full design completeness.

## DMA2 candidates

### `dma2-lr` — channels at the core, shared fabrics across the top

![DMA2 left-to-right candidate](dma2-lr.png)

**Visual result:** strongest of the three DMA2 trials. The two channel modules and shared arbitration/steering resources can be distinguished; the AW-grant → W-order queue → W-mux relationship is visible. The fit-to-page image remains very wide, and the CSR relation paths extend across the composition. Candidate for human direction review, not acceptance.

### `dma2-tb` — shared-fabric column arrangement

![DMA2 top-to-bottom candidate](dma2-tb.png)

**Visual result: reject.** Return paths, channel request edges and shared-write paths cross through the same central area. Several labels sit on long routes and are difficult to associate at page-fit scale.

### `dma2-fabric-split` — separate read and write shared-resource groups

![DMA2 separated fabrics candidate](dma2-fabric-split.png)

**Visual result:** better functional grouping than `dma2-tb`, but still a broad diagram with long shared links. Read and write responsibilities are separated; channel connections remain dense around the middle. Candidate for comparison only.

## NoC5 candidates

### `noc5-lr` — five aligned ingress/data/egress lanes

![NoC5 left-to-right candidate](noc5-lr.png)

**Visual result:** clearest basic architecture view in this batch. It exposes five ingress units, the shared 5×5 crossbar, five egress units, 64-bit data paths and the registered `select` control. Control allocation details are intentionally outside this overview; the full 51-Net map remains available. The lane order is not a physical compass placement.

### `noc5-tb` — ingress/fabric/egress by vertical stage

![NoC5 top-to-bottom candidate](noc5-tb.png)

**Visual result:** readable as a stage-oriented overview, but it emphasizes serial stages and not the router's physical port arrangement. Keep only as a comparison candidate.

### `noc5-port-tiles` — paired ingress/egress groups

![NoC5 port tile candidate](noc5-port-tiles.png)

**Visual result: reject.** The inferred clusters overlap their node content and route labels; the drawing does not produce a clean physical compass layout. This confirms that automatically clustering input/output pairs is insufficient for a useful router floorplan.

## Current conclusion

The views demonstrate that a direct IR graph can preserve and display exact top-level wiring, but direct rendering of every control relation or a mechanically inferred circular/cluster layout produces poor images. The `dma2-lr` and `noc5-lr` images are the best starting directions in this batch; neither is a golden target. No implementation changes were made to the production engine, renderer or Operation IR. An independent blind review and the user's visual approval remain outstanding.
