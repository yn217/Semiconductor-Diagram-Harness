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
