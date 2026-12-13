# 38 Appendix: box sizing and the label/detail split

Date 2026-12-13. Status: IMPLEMENTED after the user approved the proposal (message relayed by the coordinator); the IR is unchanged, the derivation is automatic.

## 1. Where a box size comes from (before the change)

harness/layout.js `boxSize(n, pins)`:

- width = (funnel inset 14 for 1:N / N:1 switches) + max(width(label, 12 px), width(detail, 11 px)) + 10 (5 px padding each side) + 8 for fifo and port (layout.js, boxSize)
- height = 34 when the instance has a detail line, else 20
- each planned pin raises the length of its side to 2 x (|offset| + 8): the height for left/right pins, the width for top/bottom pins
- gates use `gateSize` (gates.js), independent of text

The pin count matters only through the offsets of the plan (16 px pitch), so it is usually not the driver. The DETAIL TEXT is: in dma2-v2-r2, 22 of 114 boxes were wider than 300 px, max 882 px (Retire.wbfsm), because `detail` carries the full rationale. The same width feeds the automatic placer (auto.js dx), the plan Executor (planapi.js `size()` for relative gaps), the quality ink check (quality.js) and rule LAY-003/CMP-001 (rules.js).

## 2. The implemented rule

layout.js `boxDetail(n)`, `detailNotes(instances)`, `DETAIL_LIMIT = 36` characters.

- A detail of at most 36 characters is shown whole (no change).
- Otherwise the box shows a stage tag if present (`[BW] `) plus the first clause that fits: split at the first top-level `;`, then `: `, then `, `, then ` (` (not inside brackets), stopping as soon as it is at most 36 characters. A clause that is still longer is kept whole (never cut inside a word, never a smaller font).
- The full text goes to the NOTES block of the drawing: render.js draws "label: full detail" lines above the legend, wrapped at the frame width (the frame is not widened; it grows downwards).
- Box size, placer pitch, Executor gaps, ink checks and rules all use `boxDetail`, so what is measured is what is drawn.

Examples: `[BW] 4 flits x 64 b; write when we=1, ...` shows `[BW] 4 flits x 64 b`; `2 VC x 4 flits; stages BW, RC (...)` shows `2 VC x 4 flits`.

Limits of the heuristic (known): the clause rule picks text, it does not know which part is "the key parameter". A detail with the parameter in the second clause shows the first clause. An IR author can control it by writing the short form first, or by adding a separator.

## 3. Results

dma2-v2-r2 box width without pins (all 114 instances, `boxSize(n, null)`):

| | min | median | mean | max | boxes > 300 px |
|---|---|---|---|---|---|
| before | 51 | 121 | 184 | 882 | 22 |
| after | 42 | 89 | 103 | 277 | 0 |

Largest: Retire.wbfsm 882 -> 96, Issue.ictl 837 -> 83, Fetch.run 649 -> 69, Retire.both 520 -> 171, DMA2V2.w_mux 467 -> 157.

Automatic placement (`generate INPUT OUT --auto`), before / after:

| example | max box w | mean box w | frame w x h (top) | rule FAIL list before | after |
|---|---|---|---|---|---|
| vector | 88 / 88 | 74 / 74 | 593 x 403 / same | none (BLOCKED) | same |
| afifo | 95 / 95 | 68 / 68 | 1096 x 580 / same | LAY-002, LC-001 (SHOULD), RT-010 (SHOULD) | same |
| noc5-v2-r2 (5 layouts, 101 boxes) | 1023 / 308 | 340 / 150 | 1753 x 1050 / 1004 x 1248 | GRP-003 (SHOULD), LC-001 (SHOULD); BLOCKED | same |

vector and afifo are pixel-identical (all details are at most 36 characters). The noc5 frame is 43 percent narrower and 19 percent taller (the top module now carries notes). PNGs: samples/label-split/{vector,afifo,noc5-v2-r2}-{before,after}.png.

## 4. Not covered

- The dma2-v2-r2 plans c1..c3 were not re-run after the change; rtick experiments (docs/rtick-root-cause.md) used the old sizes.
- No new rule was written for the notes block; hard-gate and rule results did not change on the three examples, other examples were not regenerated.
- The pin offset still sets the minimum side length; `node harness/cli.js measure INPUT OUT [PLAN]` reports it.
