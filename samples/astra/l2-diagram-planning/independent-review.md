# L2 Diagram Planning: independent review

Date: 2026-12-13
Source repository revision: `8a59010b66d24c9a681e4c7a4c39b48729492add`
Source Circuit IR: `samples/results/L2C/circuit.json`
Experiment: `direct-overview-v1` (Codex-authored fixed view plan and SVG; no production layout engine)

## Result

**Visual FAIL. Topology mapping PASS. Not design-ready.** The experiment changes the representation from a detailed per-Net drawing to a Bank-array architecture overview. This did not by itself produce a legible figure: the rendered image has overlapping route annotations near the title, request dispatch, and Bank Array; the refill bundle’s membership/destination is not visually clear; completion and memory areas compete for attention; several singleton endpoints are only listed in footer text. The exact member table is readable, but the image requires the reader to reconcile the table with confusing bundle marks. This directly demonstrates that selecting a better abstraction is necessary but insufficient without a coordinated visual plan and image-only review.

Image: [`artifacts/direct-overview-v1/diagram.png`](artifacts/direct-overview-v1/diagram.png)

## What was checked

The renderer reads the top-level `L2C` module from `samples/results/L2C/circuit.json`. It verifies a one-to-one mapping of all 22 top-level data Nets: 16 members in four 4-element families (`req`, `fill`, `cmd`, `rsp`) and six singleton Nets (`response`, `memory`, `in0`, `in1`, `out0`, `out1`). Each indexed family member is checked against its actual `b0..b3` endpoint and width (200, 520, 560, and 144 bits respectively). The validation output is deliberately `PASS_TOPOLOGY_ONLY`; this is not an RTL equivalence or protocol proof.

The IR identifies `b0..b3` as generated instances of `Bank` with ascending `generate_index`. It describes `fill` as a one-to-four switch, `issue` and `reply` as round-robin arbitration resources, and `mem` as a four-to-one switch/arbiter abstraction. It does not state the memory arbiter’s internal selector or policy. Therefore this view names the shared resource “Memory arbiter” with policy unspecified and does not claim an internal MUX implementation. These are source facts, not inferences from the symbol drawing.

## Comparison with existing evidence

| Candidate | What differs | Evidence / outcome |
|---|---|---|
| Existing compact engine view | Per-Net geometry and current production representation | Issue #19 records the 22-Net baseline as visually congested and requires explicit visual FAIL until corrected. |
| Fixed-port horizontal, vertical, grid, peripheral sketches | Coordinates and routes change; representation remains individual-Net graph drawing | `samples/results/L2C/visual/L2C/` is exploratory geometry, not production CLI output. Prior recorded metrics do not establish readability; horizontal/peripheral have long routes and horizontal has overlaps. |
| Indexed Bundle view (PR #15 artifact) | Repeated edges are grouped while member identity is retained | Prior audit reports fewer crossings/bends for the reported layout, but it is not a complete L2 hierarchy and still needs route-index/label association review. |
| Direct architecture overview (this experiment) | View purpose, array abstraction, bundle families, and exact member table are explicit | Topology bijection passes; rendered image visually fails as described above. |

These are different experiments and image provenance is not interchangeable. The old fixed-port sketches are not the same as a production engine run; the direct overview is Codex-authored SVG and view data, but it was not run as an autonomous Agent Core session and is not a generic Diagram Planning implementation. No claim is made that all three systems have been fairly benchmarked under identical scope.

## Root-cause implications

1. **Representation planning:** individual Nets are not the only useful view. A repeated Bank array and indexed interfaces are supported by the source IR and preserve member identity through a sidecar map. Diagram purpose must select whether to show an overview, expanded instances, or both linked views.
2. **Visual planning:** bundling reduces drawn detail but does not solve label attachment, channel reservation, hierarchy boundaries, or singleton placement automatically. The current failed image is evidence that a view plan needs geometry/layout constraints before drawing.
3. **Symbol semantics:** the source abstraction supports a DEMUX-like refill mapping and RR arbitration labels for Dispatch/Response. “Memory arbiter” internals are unspecified. Renderer shape heuristics must not be treated as semantic proof or used to invent hardware.
4. **Review and validation:** topology checks can pass while the view is unreadable. A separate image-only readback must be a release gate and report scope, transfer direction, family count/width, bank-index mapping, shared resources, and intentionally omitted detail.

## Requested generic design contract for #32 / #34

Add an explicit Diagram Planning result between circuit understanding and execution. The plan should be reviewable data, not only free-form prose, with:

- view purpose, audience, hierarchy scope, abstraction level, and required companion/detail views;
- source-grounded resource roles and uncertainty (especially arbiter versus mux/switch implementation);
- repeated-instance groups and stable member ordering;
- bundle candidates whose member-to-Net and endpoint mapping is bijective, with explicit “visual grouping, not electrical join” semantics;
- per-family channel reservations, preferred endpoint sides/order, and permissible expansion points;
- symbol choice tied to IR semantics and source evidence;
- a pre-render predicted congestion/label plan and post-render image-only readback;
- candidate comparison across materially different **representations** (overview/array, expanded members, bundles, individual Nets), then across floorplans within those representations.

Diagram Architect decides purpose, scope, abstraction, and what must remain explicit. Visual Planner turns that into groups, ports, channels, and a layout proposal. Executor renders the approved plan without silently changing connectivity or semantics. Circuit Reviewer checks the plan against the IR; Diagram Reviewer reads only the rendered image and returns discrepancies. Learning/Skill updates require a reviewed, reproducible example rather than an unverified styling preference.

Prioritize this planning contract in #34’s real-model end-to-end run and link it to #32’s cross-layer root-cause work. #19 remains the implementation/evaluation home for congestion feedback, per-Net traceability, and indexed-bundle safety. Do not close these items based on this experiment.

## Acceptance criteria for the next comparison

- From the same source IR and documented commit, render: (A) current engine detailed view, (B) direct AI-designed SVG view, and (C) AI-authored Diagram Plan executed by the engine. Keep scope explicit and do not compare a summary image with a detailed schematic as if equivalent.
- Independently read each image without consulting its IR/table first; then reconcile source, destinations, direction, widths, Bank indices, shared arbitration, and omitted internals against the IR.
- Reject any candidate with overlapping blocks/text, ambiguous bundle membership, missing/extra/shorted Nets, or unreadable transfer direction. Record image and topology results separately.
- Preserve at least one overview plus an expandable detailed view if the overview aggregates instances. Bundle edges must carry a validated member map and must never electrically join distinct Nets.
- Reproduce the plan on one non-L2 repeated/shared structure (NoC, DMA, AXI, or vector MAC) without L2-specific coordinates before claiming genericity.

## Reproduction

From repository root:

```powershell
node samples/astra/l2-diagram-planning/render-overview.mjs
```

Expected machine result: `PASS_TOPOLOGY_ONLY`, 22 mapped Nets / 22 source Nets. Visual review remains FAIL for this version.
