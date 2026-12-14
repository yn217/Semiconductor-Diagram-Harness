# DMA2 and NOC5 rendered-image review

## Scope and provenance

Images reviewed directly at native size:

- DMA2 main-base output at `8a59010`: [`base.png`](../results/DMA2/diagnostics/DMA2/base.png), 62 leaf resources in the complete design.
- DMA2 same-placement Contest overlay: [`Contest.png`](../results/DMA2/diagnostics/DMA2/Contest.png).
- NOC5 ELK-tuned diagnostic at `8a59010`: [`base.png`](../results/NOC5/diagnostics/NOC5/elk/base.png), 92 leaf resources in the complete design. It is a diagnostic comparison because standard NOC5 generation cannot route the top-level output.
- NOC5 same-placement Contest overlay: [`Contest.png`](../results/NOC5/diagnostics/NOC5/elk/Contest.png).

This is a visual review, not a connection or protocol sign-off. The design specifications and cycle expectations remain the authority for traffic semantics; the PNGs alone cannot certify that every visible segment maps to the intended Net.

## DMA2

**Visual result: readable top-level summary, requires route and overlay refinement.** The two descriptor channels, shared read/write ports, width-conversion streams, and per-channel retirement paths are distinguishable. The function dashed groups communicate shared issue/command ports.

- The central corridor between AGU 0/1, R ID, the Stream blocks, and the shared read/write path carries many thick 264-bit paths plus 48/64-bit command/ticket paths. Junction dots help, but the vertical trunks and crossovers make it difficult to trace a single channel without following the line end-to-end. Keep both channel connections and compare side-specific routing corridors and port order on the same IR.
- The 8-bit B-status path is visually thin next to wide data. Its `B ID → Retire` correspondence is present, but the separate 8-bit and 48-bit values near AGU/stream connections remain easy to assign to the wrong path. Put each number on an isolated straight segment next to its own endpoint; use a dedicated width table only if the local values remain recoverable.
- The `Contest` overlay highlights both 176-bit stream outputs into `Write RR` and then the shared command output. It says “Both request / Lock for two beats” but does not distinguish the lock winner from the waiting channel on the drawing. Show the selected channel and the held channel with different line treatment or a wait marker, preserving the same base layout.
- This is the 14-resource top-level view of a 62-leaf hierarchical design. The detailed `Issue`, `Stream`, and `Retire` views remain necessary; the overview alone does not establish that the internal address, outstanding-ticket, pair-lock, and response state is understandable.

## NOC5

**Visual result: the switch fabric is identifiable, but the full router is difficult to navigate.** The 5×5 crossbar, input modules, output modules, and two-VC labels are present. The diagnostic ELK image should not be treated as a standard-engine success.

- The five directional inputs are arranged as a tall stack rather than around a compass-oriented router. W, N, E, S, and Local are spread over the page; the physical direction is not apparent from position. Put N/W/E/S at corresponding sides and Local at the core-facing side, then route each input and output adjacent to its side.
- Several 64-bit paths travel around the outer left/bottom boundary before reaching the crossbar. The router occupies a small portion of the canvas and has large vertical whitespace; the image is long and thin despite the central 5×5 structure. Reconsider floorplan and pin assignment before detailed routing.
- The contest overlay identifies the W request, the East output, and the Local contender, but the held Local VC is not visually marked as waiting after W wins. Add a clear wait/retained-head indication and show that a VC0 credit return—not a different VC's credit—enables its later grant. Do not add a fictitious flit or return credit to the image.
- The current operation image tells “West wins, local waits” in step text. A designer should be able to identify that state from the diagram and the existing queue/credit resources without relying on color or prose alone.
- The basic image omits the returned-credit path and backpressure state by design. A dedicated control view is required to explain per-VC credit decrement, delayed return, and the one-cycle resume distinction while keeping the base placement fixed.

## Cross-circuit conclusion

DMA2 and NOC5 are meaningful complex cases, but their current diagrams do not yet make routing congestion and protocol state self-evident. A top-level summary can be readable while lower-level paths or state-dependent arbitration remain unclear. Keep each circuit's base and detail views separate, use overlays tied to the same geometry, and independently compare the PNG against the full IR and operation expectations. These findings join the existing same-IR candidate work; they do not accept the hand-authored target diagrams as engine output.

## Targeted IR-to-layout endpoint audit

The saved automatic/ELK layouts were checked against the same `samples/results/{DMA2,NOC5}/circuit.json` IR. Reproduce from the repository root using [`audit-ir-layout-endpoints.mjs`](visual/audit-ir-layout-endpoints.mjs):

```powershell
node samples/astra/visual/audit-ir-layout-endpoints.mjs samples/results/DMA2/circuit.json samples/results/DMA2/diagnostics/DMA2/layout.json
node samples/astra/visual/audit-ir-layout-endpoints.mjs samples/results/DMA2/circuit.json samples/results/DMA2/diagnostics/Issue/elk/layout.json Issue
node samples/astra/visual/audit-ir-layout-endpoints.mjs samples/results/DMA2/circuit.json samples/results/DMA2/diagnostics/Stream/elk/layout.json Stream
node samples/astra/visual/audit-ir-layout-endpoints.mjs samples/results/DMA2/circuit.json samples/results/DMA2/diagnostics/Retire/layout.json Retire
node samples/astra/visual/audit-ir-layout-endpoints.mjs samples/results/NOC5/circuit.json samples/results/NOC5/diagnostics/NOC5/elk/layout.json
node samples/astra/visual/audit-ir-layout-endpoints.mjs samples/results/NOC5/circuit.json samples/results/NOC5/diagnostics/Ingress/layout.json Ingress
node samples/astra/visual/audit-ir-layout-endpoints.mjs samples/results/NOC5/circuit.json samples/results/NOC5/diagnostics/Egress/layout.json Egress
```

All seven saved views have no unknown or missing data routes, and every declared data source/sink endpoint (including external boundary ports) occurs at a route endpoint. The counts are DMA2 top/Issue/Stream/Retire = 18/12/11/7 data Nets and NOC5 top/Ingress/Egress = 20/7/6. Control Nets are omitted by the standard datapath views. This limited check does not certify SVG-to-layout geometry, widths, unintended shorts, or protocol behavior. NOC5 top-level remains an ELK diagnostic artifact because standard generation is blocked; endpoint coverage does not change that disposition.
