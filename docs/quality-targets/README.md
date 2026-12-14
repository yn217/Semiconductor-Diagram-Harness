# Quality target candidates — DMA2 and NoC5

Status: **concept comparison, not a circuit approval**. These drawings are layout studies for the existing synthetic fixtures. They are not RTL/signoff diagrams, and no connection is intended to be removed. The source of truth remains `examples/{dma2-v2-r2,noc5-v2-r2}/circuit.json` plus each fixture's `understanding.md`.

The three candidates per circuit vary the *representation and functional grouping*, not just coordinates. Repeated internals are shown as expandable instance arrays; their full circuit contents remain in the source IR. Data interfaces are solid; control relationships are summarized as dashed control bands in these studies so their placement influence remains visible. Widths/timing are omitted where not proven by the source.

These are block level layout hypotheses. A drawn arrow summarizes a subsystem relationship and is not a substitute for a Net ID level connectivity rendering. In particular, DMA2's five AXI channels and ID-based return paths must be expanded and traced before any candidate can be treated as an electrically exact golden.

## DMA2

- [A — mirrored channel lanes](dma2-a-mirrored.svg): channel 0/1 each keep the fetch/read/write/retire relationship; shared AXI arbitration is a distinct center column.
- [B — read, write, completion planes](dma2-b-planes.svg): read and write paths occupy separate bands and rendezvous at shared slot/retire resources.
- [C — shared AXI fabric center](dma2-c-fabric.svg): channel subsystems flank the shared AR/AW/W fabric, with R/B return demuxes adjacent to consumers.

![DMA2 mirrored lanes](dma2-a-mirrored.png)
![DMA2 traffic planes](dma2-b-planes.png)
![DMA2 shared fabric](dma2-c-fabric.png)

| DMA2 candidate | What it makes easiest to read | Main risk to resolve |
|---|---|---|
| A | Two parallel Chan hierarchies and shared arbitration | R/B return demuxes and all AXI channels need explicit, correctly directed paths |
| B | Read, write, and completion relations | Keep AW grant metadata/control distinct from AW data; distinguish R and B return demuxes |
| C | Shared-resource contention and channel symmetry | Shared-fabric region can become dense; preserve separate R/B consumers and descriptor/status muxes |

## NoC5

- [A — compass fabric](noc5-a-compass.svg): five per-port input/output units surround a central 5×5 switch; VA and SA remain distinct resources.
- [B — five port columns](noc5-b-port-columns.svg): repeated port-local VC queues/state/RC and output credit/state are grouped by port; shared allocators connect to the central crossbar.
- [C — input/switch/output planes](noc5-c-planes.svg): VC input storage, allocation, crossbar, output credit/state, and links occupy separate architectural planes.

![NoC5 compass fabric](noc5-a-compass.png)
![NoC5 port columns](noc5-b-port-columns.png)
![NoC5 architectural planes](noc5-c-planes.png)

| NoC5 candidate | What it makes easiest to read | Main risk to resolve |
|---|---|---|
| A | Physical port directions and central shared fabric | Five-port data connections and control dependencies need exact endpoints when expanded |
| B | Repeated per-port structure and visual symmetry | Crossbar connectivity can be obscured by the port columns; show port index mapping |
| C | BW/RC → VA → SA → ST → LT and credit gating | Plane summary must retain per-port VC ownership and distinct allocator stages |

### Image-only comparative review (Codex, 2026-12-15; revised)

This is a qualitative review of the six rendered PNGs, separate from the source-net audit and not an independent reviewer result.

| Candidate | What reads well | Visible weakness / risk | Current assessment |
|---|---|---|---|
| DMA2 A — mirrored channel lanes | Ch0/Ch1 and shared AR/AW/W-ordering resources are intended to be visible. | **Reject current rendering:** Channel 0 and Channel 1 group rectangles overlap. `ROB + WrGen` is drawn as one node although they are two distinct `Chan` module instances. R/B return paths are not drawn. | No longer recommended in its present form. Fix group bounds and separate all real module boundaries before reconsidering. |
| DMA2 B — traffic planes | Read, Write and Completion responsibilities are separated into regions. | The long bands emphasize operation order over resource ownership. `Fetch + Issue`, `ROB × 2`, and `Retire × 2` are not clearly rendered as separate repeated module instances; cross-plane relations remain ambiguous. | Not acceptable as the primary target without a resource-centered redraw and explicit instance multiplicity. |
| DMA2 C — shared AXI center | Shared arbiters and W-order resource are visually central; channel regions flank them. | The channel regions merge `Fetch + Issue` and `ROB + WrGen` into single boxes despite separate modules. R/B demultiplexers and per-channel return consumers are absent or summarized. | No longer recommended as drawn. Preserve the shared-center idea, but split actual resources and add explicit return paths. |
| NoC5 A — compass fabric | The physical N/E/S/W/Local relationship to the central crossbar is immediately apparent; VA and SA remain separate. | Allocators and pipeline registers sit outside the compass; the dashed relationships are planning cues, not detailed control connectivity. | Best starting point for an architecture overview, with per-port VC state and exact SA/VA mappings preserved in an expanded view. |
| NoC5 B — repeated port columns | The repeated per-port InputUnit/OutputUnit structure and symmetry are prominent. | A crossbar spanning the columns obscures the detailed per-port port-to-port mapping; it is less effective at showing the physical compass topology. | Useful as a repeated-instance comparison, but weaker as the main router topology view. |
| NoC5 C — input/allocation/output planes | BW/RC, allocation, switch and credit/output responsibilities are grouped by stage. | The three sequential planes read like a processing flow; aggregated boxes hide the repeated input/output resource pairing. | Do not use as the primary overview; retain only as a pipeline-focused companion view if needed. |

**Corrected assessment:** no DMA2 candidate is currently suitable for selection: A has overlapping groups and A/C merge distinct resources; B and C also summarize critical return paths. NoC5 A still has the clearest visible physical topology, but none of the NoC5 candidates has been expanded enough for a final target choice. The earlier provisional recommendation for DMA2 A/C is withdrawn. No diagram approval or harness implementation is implied.

### Actual hierarchy size behind the sketches

Counts are from the r2 Circuit IR. Module-definition counts are per definition; total occurrence counts recursively expand repeated module instances.

| Fixture | Definition-level inventory | Recursive occurrences |
|---|---|---:|
| DMA2 r2 | `DMA2V2` 9 instances / 44 Nets; `Chan` 19 / 64; `Csr` 7 / 22; `Fetch` 8 / 19; `Issue` 8 / 27; `Rob` 8 / 23; `WrGen` 6 / 23; `Retire` 9 / 35. | 132 instance occurrences |
| NoC5 r2 | `NOC5` 24 instances / 122 Nets; `InputUnit` 18 / 42; `OutputUnit` 5 / 10; `VcAlloc` 20 / 70; `SwAlloc` 20 / 70. | 179 instance occurrences |

This is why one architecture overview cannot be mistaken for the complete detailed design. The overview may collapse hierarchy only when the actual repeated instances remain expandable and the omitted structure is explicitly assigned to a detail view. In particular, two module instances must not be presented as one physical resource merely to make a sketch fit.

## Top-level Circuit IR trace behind the summaries

The candidates use an architectural grouping. The following top-level mapping names the exact IR relationships summarized by that grouping; it does not claim that every internal leaf net is drawn. `P ∈ {N,E,S,W,L}` and the NoC port index is `N=0, E=1, S=2, W=3, L=4`. The source checked is the corresponding r2 `circuit.json`; module internals remain expandable from their module definitions.

### DMA2 r2 (top module `DMA2V2`, 44 top-level Nets)

| Relationship represented in the candidates | Net IDs | Exact endpoints / interpretation |
|---|---|---|
| CSR boundary and per-channel kick/head/completion/busy | `csr_req`, `csr_rsp`, `irq`, `hd0`, `k0`, `hd1`, `k1`, `dn0`, `dn1`, `bz0`, `bz1` | CSR request/response/IRQ boundary; `hdN` and `kN` feed `chN`; `dnN` and `bzN` return from `chN` to CSR. These are control/status relationships, not an AXI data path. |
| Shared AR request/grant and external address channel | `ar0`, `ar1`, `arv0`, `arv1`, `arg0`, `arg1`, `m_ar` | `chN → ar_arb.iN/vN`; `ar_arb.gN → chN.argnt`; `ar_arb.o → boundary.m_ar`. |
| R response and channel-ID demultiplexing | `m_r`, `r0`, `r1` | `boundary.m_r → r_dmx.r`; `r_dmx.oN → chN.r`. |
| Shared AW request/grant and external address channel | `aw0`, `aw1`, `awv0`, `awv1`, `awg0`, `awg1`, `m_aw` | `chN → aw_arb.iN/vN`; `aw_arb.gN → chN.awgnt`; `aw_arb.o → boundary.m_aw`. |
| AW winner ordering for the ID-less W channel | `awpush`, `gch`, `awhold`, `wsel`, `wemp`, `wlast` | `aw_arb.push/gch → w_ord`; `w_ord.full → aw_arb.hold`; `w_ord.out/empty → w_mux.sel/emp`; `w_mux.wlast → w_ord.pop`. These are distinct from AW and W payload wires. |
| Shared W payload/accept and external channel | `w0`, `w1`, `wv0`, `wv1`, `wa0`, `wa1`, `m_w` | `chN.w/wv → w_mux.iN/vN`; `w_mux.aN → chN.wacc`; `w_mux.o → boundary.m_w`. |
| B response and channel-ID demultiplexing | `m_b`, `b0`, `b1` | `boundary.m_b → b_dmx.b`; `b_dmx.oN → chN.b`. |

The net groups above account for all 44 top-level DMA2 r2 Nets. The architectural sketches summarize internals such as descriptor fetch, issue/burst split, reorder/data buffering, and retire only at the expandable `Chan` hierarchy level; they must not be interpreted as deleting those resources.

### NoC5 r2 (top module `NOC5`, 122 top-level Nets)

For each port `P`, the four solid data-path links are `rxP: boundary → iuP.rx`, `xinP: iuP.xin → xbar.in[port(P)]`, `xoP: xbar.out[port(P)] → ouP.flit`, and `txP: ouP.tx → boundary`. The sketches group the repeated InputUnit and OutputUnit instances; they do not replace the port-indexed crossbar connections.

The control/flow relationships retained for every `P` are:

| Function | Net IDs / endpoint rule |
|---|---|
| Link sideband, credit return, overflow | `rxvP: boundary → iuP.rx_v`; `txvP: ouP.tx_v → boundary`; `cinP: boundary → ouP.credit_in`; `coutP: iuP.credit_out → boundary`; `ovfP: iuP.ovf → boundary`. |
| Packet-level VC allocation (two VCs) | `vareqP_0/1: iuP.va_req0/1 → va.rq[port(P)]_0/1`; `vagntP_0/1: va.gnt[port(P)]_0/1 → iuP.va_gnt0/1`; `vfreeP: ouP.vc_free → va.free[port(P)]`; `vallocP: va.alloc[port(P)] → ouP.alloc`. |
| Per-flit switch allocation and credit gating | `sareqP_0/1: iuP.sa_req0/1 → sa.rq[port(P)]_0/1`; `crokP: ouP.cred_ok → sa.cr[port(P)]`; `sagntP: sa.gnt[port(P)] → iuP.sa_gnt`; `sadecP: sa.dec[port(P)] → ouP.dec_vc`. |
| Registered crossbar select and output grant | `xselP: sa.xsel[port(P)] → sxrP.d`; `xselrP: sxrP.q → xbar.s[port(P)]`; `gvP: sa.gv[port(P)] → gvrP.d`; `gvrP: gvrP.q → ouP.grant`. |

`coord_in → coord.q → iuP.coord` is a shared route-computation dependency. It is not a flit-data link. Across all five ports, the rules above cover 120 port-related Nets plus `coord_in` and `coord` (122 total). The grouped diagrams intentionally omit individual control wires for legibility, but retain their resource relationships in this trace. Per-port mappings must remain distinct when a group is expanded.

Run `node docs/quality-targets/verify-top-level-trace.js` to recheck the complete top-level Net inventory/endpoints, definition-level module counts, and recursively expanded Instance counts. This source audit verifies the inventory and mapping table against the Circuit IR; it does not prove that the six SVG sketches individually render every listed Net or that either fixture matches production RTL.

## What this comparison does and does not decide

Candidate diagrams are not golden references. They preserve the documented top-level resources and interface relationships at architectural-view abstraction, but they do not expand every leaf-level register and control net. Review them for target grouping, aspect ratio, and conceptual traceability. If a candidate's abstraction is not acceptable, request a different view before treating it as the target. A selected target still needs a complete Net/Port/Instance trace against the fixture before implementation work begins.

No candidate is marked user-approved. Existing harness outputs remain the baseline; this comparison does not change them.

## Baseline provenance and current generation check (2026-12-15)

The old `runs/full-dma2` and `runs/full-noc5` previews are **not same-fixture baselines** for the candidates above:

| Artifact | Circuit revision in `circuit.json` | Declared source |
|---|---|---|
| `runs/full-dma2/preview.png` | `DMA2-1` | `samples/results/DMA2/spec.md` |
| `runs/full-noc5/preview.png` | `NOC5-1` | `samples/results/NOC5/spec.md` |
| Candidate source for DMA2 | `dma2v2-r2` | `examples/dma2-v2-r2/understanding.md`, `r2-changes.md` |
| Candidate source for NoC5 | `noc5v2-2` | `examples/noc5-v2-r2/understanding.md`, `r2-changes.md` |

Do not use `full-*` to claim a before/after improvement for the r2 candidates. The source fixtures are different, even though the circuit names are similar.

Targeted baseline generation was attempted from the actual r2 inputs on engine commit `0f66f0763101ee199330cd49f62bf0daeebfc707`, without running the full test suite. Captured outputs are in [`evidence/`](evidence/):

- `node harness/cli.js generate examples/dma2-v2-r2 runs/phase0-dma2-v2-r2-base` — **FAIL**: no feasible automatic placement. The engine reports no route for `hd0` and several `aw*` paths; lane-grid candidates overlap `ch0` and `ch1`. No preview was produced. See [`dma2-r2-validation.json`](evidence/dma2-r2-validation.json). This establishes that the current auto-layout cannot yet provide a drawable DMA2 r2 baseline; it does not establish a circuit defect.
- `node harness/cli.js generate examples/noc5-v2-r2 runs/phase0-noc5-v2-r2-base` — **BLOCKED**: a preview was produced from the r2 fixture, but the validator leaves 30 manual and 75 unimplemented checks, plus 2 SHOULD failures (`GRP-003`, `LC-001`). See [preview](evidence/noc5-r2-preview.png), [review](evidence/noc5-r2-review.md), and [validation output](evidence/noc5-r2-validation.json). This is a reproducible same-fixture preview, not a quality approval.

### Phase 1 gate

The six images above remain concept/layout studies, not the requested finished targets: their subsystem arrows are not mapped exhaustively to source Net IDs, endpoint Ports, and Instance IDs. Before asking for a target-layout approval, produce for each candidate a source trace that states which relationships are direct nets, which are indexed bundles or hierarchy summaries, and which are control-only dependencies. Preserve per-channel/per-port distinctions and identify every intentionally summarized relation. Then compare the best candidates against a same-revision baseline; where the harness cannot render that baseline (DMA2 r2 currently), record the failure rather than substituting the older fixture.

No router, overlay, symbol, or Circuit IR implementation was changed during this check. New benchmark circuits remain paused while Phase 1 targets are established. A target candidate is still **not approved** until the user has reviewed the images and accepted its abstraction and grouping.
