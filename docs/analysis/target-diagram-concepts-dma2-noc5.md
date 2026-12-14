# DMA2 / NoC5 target diagram concepts

Status: **proposal for visual direction review; no concept is approved**  
Basis: current saved Circuit IR and source-grounded understanding notes in this branch.  
Purpose: compare different *representations and spatial organizations* before asking the automatic layout engine to imitate one. These are architecture-view concepts, not protocol sign-off schematics. A group box represents its existing child instances and their existing nets; it does not assert that the group is one physical RTL instance.

## Reading and fidelity

- Arrows show data-path direction at the displayed abstraction level. They do not replace the source Circuit IR's individual Net IDs.
- Control resources remain visible and are placed near the datapath they affect. Fine control nets can be shown in a separate control layer.
- Repeated channel/port structures are presented as repeated groups where appropriate; the underlying Circuit IR remains fully expanded.
- These concepts do not add, remove, or electrically merge nets. Before any candidate becomes a golden view, its mapping must be checked against all source Net endpoints and widths.
- None of these has yet been rendered as a candidate schematic or independently reviewed as an image. The diagrams below are intentionally structural thumbnails for choosing a direction.

## DMA2 (2-channel scatter/gather, one shared AXI master)

Source: `samples/astra/dma2-7db6dc7/input/understanding.md`, `input/circuit.json`, and the endpoint-checked `artifacts/direct-plan-overview-r2/net-mapping.json`. The two channel instances are independent; AR/AW arbitration and R/B demultiplexing, AW-order tracking/W selection, and the AXI master port are shared resources.

### D-A — mirrored channel rows, shared-resource spine

Emphasizes channel symmetry and makes arbitration visible at the point where both channels converge.

```mermaid
flowchart LR
  subgraph C0[Channel 0]
    Csr0[Descriptor fetch / queue] --> Split0[Burst issue / slot allocation]
    Split0 --> Rob0[Read reorder buffer]
    Rob0 --> Buf0[Data buffer]
    Buf0 --> Wr0[Write generator]
    Ret0[Retire / completion / status writeback]
  end
  subgraph C1[Channel 1]
    Csr1[Descriptor fetch / queue] --> Split1[Burst issue / slot allocation]
    Split1 --> Rob1[Read reorder buffer]
    Rob1 --> Buf1[Data buffer]
    Buf1 --> Wr1[Write generator]
    Ret1[Retire / completion / status writeback]
  end
  subgraph SH[Shared AXI master resources]
    AR[AR arbiter] --> ARPORT[AR]
    R[R demux by channel / descriptor ID]
    AW[AW arbiter] --> ORD[AW grant order queue]
    ORD --> WMUX[W source mux]
    B[B demux by channel / ID]
  end
  Split0 --> AR
  Split1 --> AR
  ARPORT --> R
  R --> Rob0
  R --> Rob1
  Wr0 --> AW
  Wr1 --> AW
  WMUX --> AXI[Shared AXI port: AR, R, AW, W, B]
  ARPORT --> AXI
  AXI --> R
  AXI --> B
  B --> Ret0
  B --> Ret1
  Ret0 --> Wr0
  Ret1 --> Wr1
```

### D-B — protocol-channel lanes around the shared interface

Emphasizes the five distinct AXI channels. Channel-local request generation and return handling attach to their relevant shared lane; W ordering remains adjacent to AW arbitration.

```mermaid
flowchart LR
  subgraph CHANNELS[Two independent channel engines]
    C0[Channel 0: descriptor → split/issue → ROB → buffer → write generator → retire]
    C1[Channel 1: descriptor → split/issue → ROB → buffer → write generator → retire]
  end
  subgraph FABRIC[Shared AXI channel fabric]
    AR[AR arbiter] --> ARBUS[AR lane]
    RLANE[R lane] --> RDMX[R demux]
    AW[AW arbiter] --> AWBUS[AW lane]
    AW --> ORDER[AW grant-order queue] --> WMUX[W mux] --> WBUS[W lane]
    BLANE[B lane] --> BDMX[B demux]
  end
  C0 --> AR
  C1 --> AR
  ARBUS --> MEM[Memory system / AXI boundary]
  MEM --> RLANE
  C0 --> AW
  C1 --> AW
  WBUS --> MEM
  MEM --> BLANE
  RDMX --> C0
  RDMX --> C1
  BDMX --> C0
  BDMX --> C1
```

### D-C — control/data split with explicit shared-resource hub

Emphasizes why resources are shared and how channel completion feeds descriptor/writeback control, without promoting the processing order to the dominant visual structure.

```mermaid
flowchart TB
  subgraph DATA[Per-channel datapaths]
    D0[CH0: descriptor fetch] --> I0[Burst splitter / ID slot] --> R0[ROB] --> Q0[Data buffer] --> W0[Write generator]
    D1[CH1: descriptor fetch] --> I1[Burst splitter / ID slot] --> R1[ROB] --> Q1[Data buffer] --> W1[Write generator]
  end
  subgraph SHARED[Shared AXI resources]
    AR[AR arbiter] --- AXI[AXI master boundary]
    RDMX[R demux] --- AXI
    AW[AW arbiter] --- AXI
    ORDER[AW order queue] --> WMUX[W mux] --- AXI
    BDMX[B demux] --- AXI
  end
  subgraph CONTROL[Per-channel completion/control]
    T0[CH0 retire / status writeback / done]
    T1[CH1 retire / status writeback / done]
    CSR[CSR: doorbell, status, IRQ]
  end
  I0 --> AR
  I1 --> AR
  RDMX --> R0
  RDMX --> R1
  W0 --> AW
  W1 --> AW
  R0 --> T0
  R1 --> T1
  BDMX --> T0
  BDMX --> T1
  T0 -. release / completion .-> I0
  T1 -. release / completion .-> I1
  CSR -. start / status .-> D0
  CSR -. start / status .-> D1
  T0 -. done .-> CSR
  T1 -. done .-> CSR
```

**Trade-off:** D-A offers the clearest channel comparison; D-B makes AXI protocol structure most explicit; D-C exposes control and completion relationships most clearly but is less compact. In each view, detailed child-module sheets can carry the internal FIFO/register detail.

## NoC5 (five ports, two VCs, credit flow control)

Source: `samples/astra/noc5-pr15-35fe122/circuit.json`, `operations.json`, `operation-binding-audit.json`, and `independent-review.md`. There are five input units and five output units around a 5×5 crossbar. The input units contain per-VC buffering and VA/SA request interfaces; the shared allocators feed per-output select/grant registers; output units hold per-VC credit/output state. The registered select/grant resources are distinct state elements, not a serial pipeline from one port's register to the next.

The child-module IR confirms the available detail for target-view design: each `Ingress` contains RX FF, VC demux, Input RR, VC mux, Credit FF, VC0/VC1 FIFOs, and XY comparators; each `Egress` contains TX FF, per-VC credit counters and update logic, delta/permit logic, and nonzero checks. The shared `Output RR` exposes per-port request/accept/permit/grant plus a 15-bit `select`; the Crossbar consumes that select. These are actual resources and control relationships, so a more detailed target view should place allocator and credit/ready logic beside the port/fabric they govern rather than representing them only in footer prose. The IR does not expose Crossbar internals as child instances, so a target must not invent internal muxes or arbitration cells.

### N-A — directional router core

Places the central switch fabric at the center and aligns the five port groups with their physical directions. The diagram does not imply compass topology for the local port.

```mermaid
flowchart TB
  NIN[N input: VC0/VC1 FIFOs, BW/RC] --> XN
  EIN[E input: VC0/VC1 FIFOs, BW/RC] --> XE
  WIN[W input: VC0/VC1 FIFOs, BW/RC] --> XW
  SIN[S input: VC0/VC1 FIFOs, BW/RC] --> XS
  LIN[Local input: VC0/VC1 FIFOs, BW/RC] --> XL
  subgraph CORE[Switch fabric]
    XN[5×5 crossbar]
  end
  XN --> ON[N output: VC state, credits, LT]
  XN --> OE[E output: VC state, credits, LT]
  XN --> OW[W output: VC state, credits, LT]
  XN --> OS[S output: VC state, credits, LT]
  XN --> OL[Local output: VC state, credits, LT]
  VA[Shared VC allocator] -. per-input VA grants .-> NIN
  VA -.-> EIN
  VA -.-> WIN
  VA -.-> SIN
  VA -.-> LIN
  SA[Shared switch allocator] -. request/grant .-> XN
  SA -. registered selects/grants .-> ON
  SA -.-> OE
  SA -.-> OW
  SA -.-> OS
  SA -.-> OL
  ON --> NTX[North tx]
  OE --> ETX[East tx]
  OW --> WTX[West tx]
  OS --> STX[South tx]
  OL --> LTX[Local tx]
```

### N-B — port tiles around a shared crossbar/allocator island

Groups each ingress and egress as a port tile and makes the allocator's many-to-many role visible. This is the most physically suggestive option, while still displaying the crossbar as a shared resource.

```mermaid
flowchart TB
  subgraph TOP[North port tile]
    NIN[North ingress: 2 VC buffers]
    NOUT[North egress: credits / output VC state]
  end
  subgraph LEFT[West port tile]
    WIN[West ingress: 2 VC buffers]
    WOUT[West egress: credits / output VC state]
  end
  subgraph RIGHT[East port tile]
    EIN[East ingress: 2 VC buffers]
    EOUT[East egress: credits / output VC state]
  end
  subgraph BOTTOM[South + Local port tiles]
    SIN[South ingress: 2 VC buffers]
    SOUT[South egress: credits / output VC state]
    LIN[Local ingress: 2 VC buffers]
    LOUT[Local egress: ready / output VC state]
  end
  XBAR[5×5 crossbar / registered output selects]
  VA[VC allocator]
  SA[Switch allocator / per-output grants]
  NIN --> XBAR
  EIN --> XBAR
  WIN --> XBAR
  SIN --> XBAR
  LIN --> XBAR
  XBAR --> NOUT
  XBAR --> EOUT
  XBAR --> WOUT
  XBAR --> SOUT
  XBAR --> LOUT
  VA -. head-flit VC allocation .-> NIN
  VA -.-> EIN
  VA -.-> WIN
  VA -.-> SIN
  VA -.-> LIN
  SA -. per-flit requests / grants .-> XBAR
  NOUT -. credit availability .-> SA
  EOUT -. credit availability .-> SA
  WOUT -. credit availability .-> SA
  SOUT -. credit availability .-> SA
  LOUT -. ready .-> SA
```

### N-C — per-port tiles with separate data and control layers

Keeps the same port array and switch core, but shows controls in a nearby band rather than as a detached list or as hidden footer prose. Select/grant registers appear as parallel per-output state.

```mermaid
flowchart LR
  subgraph INPUTS[Five ingress tiles]
    NI[N input: 2 VC FIFOs] 
    EI[E input: 2 VC FIFOs]
    SI[S input: 2 VC FIFOs]
    WI[W input: 2 VC FIFOs]
    LI[Local input: 2 VC FIFOs]
  end
  X[5×5 crossbar]
  subgraph OUTPUTS[Five egress tiles]
    NO[N output: credit counters / LT]
    EO[E output: credit counters / LT]
    SO[S output: credit counters / LT]
    WO[W output: credit counters / LT]
    LO[Local output: ready state / LT]
  end
  NI --> X
  EI --> X
  SI --> X
  WI --> X
  LI --> X
  X --> NO
  X --> EO
  X --> SO
  X --> WO
  X --> LO
  subgraph CTRL[Control resources adjacent to the fabric]
    VA[VC allocator]
    SA[Switch allocator]
    SEL[Five parallel crossbar-select registers]
    GNT[Five parallel grant registers]
    RESET[Reset qualification]
  end
  VA -. per-input VA request/grant .-> NI
  VA -.-> EI
  VA -.-> SI
  VA -.-> WI
  VA -.-> LI
  NI -. SA request .-> SA
  EI -.-> SA
  SI -.-> SA
  WI -.-> SA
  LI -.-> SA
  NO -. credit state .-> SA
  EO -. credit state .-> SA
  SO -. credit state .-> SA
  WO -. credit state .-> SA
  LO -. ready state .-> SA
  SA --> SEL --> X
  SA --> GNT
  RESET -. qualifies state/control .-> VA
  RESET -.-> SA
```

**Trade-off:** N-A communicates compass topology best; N-B communicates port-level cohesion and proximity; N-C makes hidden control participation and registered allocation state most legible. N-C must be verified against exact control Net endpoints before acceptance; the dashed links denote categories of relation, not one electrical net.

## Rendered comparison and approval gate

The six concepts above are structural thumbnails. A separate IR-driven render probe now provides actual SVG/PNG candidates, full top-module Net maps and visual findings at [`samples/astra/artifacts/ir-layout-candidates-20261215/README.md`](../../samples/astra/artifacts/ir-layout-candidates-20261215/README.md). Its generator checks the declared source/sink port, direction, kind and width for every top-level Net before rendering. In each overview, omitted control wiring remains in the per-candidate source map and is listed in the manifest.

The rendered probe is not the production harness. DMA2 left-to-right and split-fabric views and NoC5 left-to-right and top-to-bottom views were included in an independent blind image review. `noc5-lr` received an image-only PASS; both reviewed DMA2 views and `noc5-tb` were CONDITIONAL. The mechanically generated DMA2 vertical and NoC5 port-tile layouts were visually rejected by the author and were not blind-reviewed. The manually composed DMA2 and NoC5 targets are separate architecture candidates. The NoC5 target now displays all 51 top-level Nets: 31 individually and 20 in four indexed control bundles whose constituent Net IDs and endpoints remain separate in the source map. These hand-authored candidates have not been independently reviewed or approved by the user. The SVG/PNG drawing still needs target review before its visual conventions become generic harness requirements.
