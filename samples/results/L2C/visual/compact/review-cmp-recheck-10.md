# L2 compact floorplan review: CMP recheck 10

- Base commit: `16b8125` on `astra/complex-evaluation`.
- Reproduction:
  - `node samples/astra/visual/compact-floorplan.mjs`
  - `node samples/astra/visual/floorplan-gate.mjs runs/cmp-recheck-10 --compact`
- Scope: unchanged L2 circuit IR, transfer sets, bus widths, and endpoints; placement/renderer prototype only.

## Changes

- Size symbols from 12 px primary text, 11 px detail text, 10 px horizontal padding, 34 px two-line height, and the maximum pin-pitch extent for each edge.
- Reduce mux/demux bevels when the rendered text needs more horizontal room.
- Give the 2×2 Bank Array a single measured title lane on the right when all top-edge locations conflict with refill wiring. The grid plan shifts the Memory arbiter down to preserve spacing beside that lane.
- Keep the existing front group to the left of the lower group, and move lower-group bounds right when needed to avoid the dispatch block.
- Move a group heading along its right header lane when the initial heading position collides with a route; expand the group rectangle so the heading remains inside the group.

## Results

- Grid candidate: 2×2 Bank order; 20 crossings, 42 bends, total routed length 4,456, area 701,012, aspect ratio 1.11. No node overlap, missing labels, endpoint errors, or candidate-local layout violations.
- The rendered image has one complete Bank Array frame and the Fill demux text fits inside the symbol. The memory arbiter is separated from the expanded title lane. Central channels remain dense and are not considered resolved.
- Targeted external-layout CLI: `grid-circuitGroups` has 0 MUST failures and 1 SHOULD failure. Overall status is `BLOCKED` because many rule checks remain unimplemented, manual, or missing input; this is not a full PASS. The remaining reported failure is RT-010 for `cmd2>mem.cmd2` with four bends.
- Operation overlay placement still reports no clear arrow position for several refs (`in0`, `in1`, `fill2`, `memory`). Those behaviors remain unverified for this candidate.
- The `channels-circuitGroups` comparison fails RT-010 for `fill2>b2.fill (4)` and has two HG-008 text/frame collisions. Do not select it as a replacement for the grid candidate.

## Remaining work

1. Reduce central bus crossings and congestion without changing transfer connectivity or bank order.
2. Find valid operation-arrow positions for Read Hit/Miss, Refill, Writeback, Eviction, and Conflict while keeping the base layout fixed.
3. Evaluate the four bank-side assignments against bend count and crossings, including the remaining `cmd2` four-bend path.
4. Complete independent visual review and retain this as an intermediate image, not a Golden Reference.

No full test suite was run. Only the L2 candidate generator and targeted floorplan/CLI evaluation were run.
