# L2 compact floorplan review: CMP recheck 11

- Branch: `astra/complex-evaluation`; parent experiment: `9a91451`.
- Scope: same `samples/results/L2C/circuit.json` (22 nets, same endpoints and widths), compared across nine placement/pin plans. This is an Astra visual assessment and local prototype comparison, not a Golden Reference.
- Reproduce: `node samples/astra/visual/compact-floorplan.mjs` then `node samples/astra/visual/floorplan-gate.mjs runs/cmp-recheck-11 --compact`.
- Inputs/results: [`compact-intent.json`](../../compact-intent.json), [`comparison.json`](comparison.json), [`grid.png`](grid.png), [`grid-mono.png`](grid-mono.png).

## Decision

Reject the selected 2×2 grid for visual quality. It is candidate-local legal (zero endpoint errors and no local layout violations), but its four transfer families still crowd the central bank-array channels. Routing legality is not evidence that a designer can trace the paths comfortably. The attached latest user image shows a similar failure mode: color separation helps identify families, while geometry remains congested and the center is difficult to read.

No alternative plan is accepted as a replacement. The current evaluation chooses one best route per plan using mostly numeric route/area terms; it does not produce or compare an Indexed Interface Bundle representation. The `rotated-pins` plan has the best listed machine score (535.39), length 4,368, 20 crossings, 42 bends and 1 crowded tile, but the rendered paths still cross the bank-array center and the metric does not capture ambiguity. Do not treat that score as a visual pass.

## Same-IR candidate summary

The nine candidates vary bank topology, hub position, channel spacing, or pin preference while retaining individual-net drawing. The set does **not** complete the requested comparison matrix: a true function-group floorplan, indexed Bundle view, and full/partial individual expansion were not compared in this same run.

| Plan | Local legal | Length | Crossings | Bends | Area | Peak density | Crowded tiles | Review |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Horizontal row | no | 6,738 | 14 | 54 | 932,466 | 3 | 0 | title/label violations; too wide |
| Vertical column | no | 6,378 | 14 | 54 | 942,840 | 4 | 1 | missing BANK ARRAY heading; too tall |
| 2×2 grid | yes | 4,549 | 20 | 42 | 750,178 | 5 | 3 | reject: central congestion, repeated labels |
| Central arbiter | no | 5,331 | 17 | 50 | 793,904 | 4 | 2 | layout violations and overlaps |
| Peripheral ports | no | 5,810 | 17 | 58 | 667,184 | 5 | 2 | layout violations and outer detour |
| Separated corridors | yes | 4,717 | 20 | 42 | 718,060 | 5 | 4 | reject: congestion and HG-008 collisions |
| Alternate pin sides | yes | 4,368 | 20 | 42 | 683,566 | 4 | 1 | shortest but central crossings persist |
| Local pin sides | yes | 4,422 | 20 | 42 | 701,012 | 5 | 3 | reject: central congestion persists |
| Vertical pin preference | yes | 4,422 | 20 | 42 | 701,012 | 5 | 3 | same metrics as local pin plan |

“Local legal” is the compact prototype's candidate check, not the repository-wide hard gate. For grid, the targeted external-layout evaluation remains **BLOCKED**: no MUST failures, one SHOULD failure (`RT-010 cmd2>mem.cmd2`, four bends), with substantial unimplemented/manual/missing-input checks. Do not report PASS.

## Visual findings

- Four routes per transfer family pass through overlapping channels around the Bank array. Bank spacing is consumed by routing; crossings and white knockout strokes do not make those paths easier to follow.
- `520`, `560`, `200`, and `144` are repeated beside each route despite the family legend already specifying widths. Some labels sit among neighboring paths, so association is not immediate.
- Refill and command strokes remain visually heavy relative to request/response. Color improves category recognition but grayscale paths are still hard to follow.
- Bank symbols remain small relative to their 4-sided connectivity. Fill demux is high above the array and Response is far below it, leaving a vertical composition with unused side regions.
- MUX/demux/arbiter are rendered as generic beveled blocks; no proof was found that their intended circuit symbols are selected by semantic type in this path.
- The current metric “peakDensity” is a coarse occupancy estimate (fixed tile sampling), not an image-space wire-density heatmap. It does not locate/visualize the congested region or trigger a placement retry.
- A route connectivity/error count exists, but a designer-facing per-net path-trace score and label-to-net ambiguity detector are absent. Layout selection does not feed congestion back into floorplanning.
- Indexed Interface Bundle has not been compared. A valid experiment must preserve each indexed Net as a distinct channel/tap and prove the exact source/destination mapping; bundle appearance must not imply electrical joining or silently omit wires.

## Incremental queue-gap experiment

This run increased the request/command queue gaps to 84 units. It allows two of six operation overlays (Writeback, Eviction) to render, versus zero of six in the previous run, but four overlays still fail to find clearance (`ReadHit rsp0`, `ReadMiss cmd2`, `Refill fill2`, `Conflict rsp0`). The grid area rises to 750,178 from 701,012 in the previous report. This is evidence of a trade-off, not a fix; discard the tweak if the generic placement feedback loop replaces it.

## Required generic harness improvements

1. Add image-space congestion maps with reported hotspot coordinates/extent and family/channel attribution. Acceptance: deliberately congested fixtures identify the hotspot; a clean fixture does not produce false hotspots.
2. Add per-Net path tracing from source to destination, including crossings, bends, detours, labels and ambiguous associations. Acceptance: report every one of the 22 L2 nets, retain endpoint mapping, and detect seeded missing/ambiguous-label defects.
3. Add a placement feedback loop: estimate channel demand and pin-side capacity before detailed routing; when congestion or path ambiguity exceeds configured limits, generate another placement/pin assignment and reroute. Acceptance: same IR connectivity is preserved, a retry is recorded, and the selected candidate improves declared congestion/path-tracing metrics without degrading legality.
4. Compare horizontal, vertical, 2×2, function-oriented, indexed-bundle and individual-net modes from the same Circuit IR. Bundle acceptance: all indexed endpoints map bijectively to distinct Nets and a rendering communicates indices without repeated ambiguous width labels.
5. Record per-plan metrics and render all candidates in the report. Selection requires machine metrics plus independent visual review; local legality or lowest weighted score cannot alone pass.
6. Make widths/labels configurable: keep family width in the legend, label a representative route or exceptional widths, and maintain unambiguous leader/route association. Limit visual stroke spread without encoding bus width only by thickness.

## Targeted verification

- Ran the L2 compact candidate generation and targeted floorplan-gate command above; no full test suite was run.
- A subsequent independent audit, `node samples/astra/visual/audit-layout-candidates.mjs samples/results/L2C visual/compact`, checked all nine saved candidates against the same `L2C` data-net set. Each candidate's route JSON and SVG contain the same 22 distinct Net IDs, source/sink ports, payload and physical widths, and route-endpoint coordinates (`PASS`, 9/9); every SVG polyline point also matches its route JSON.
- This verifies the saved route data and SVG vectors, not PNG rasterization, circuit behavior, or Bundle mapping. This nine-plan experiment did not include a Bundle view. A later same-module (`L2C-1`) individual-versus-Indexed comparison and independent image review are recorded in [l2-indexed-review-a566242.md](../../../../astra/l2-indexed-review-a566242.md) from PR #15; that comparison does not turn this earlier 2×2 result into a visual pass.
- Status of this run: visual **FAIL**, compact candidate legality mixed, repository gate **BLOCKED**. The later Indexed overview is a significant improvement but the full L2 package remains **FAIL/BLOCKED**.
