# L2 compact floorplan review: CMP recheck 4

- Base: branch \`astra/complex-evaluation\`; source commit \`86dce69\`.
- Reproduction:
  - \`node samples/astra/visual/compact-floorplan.mjs\`
  - \`node samples/astra/visual/floorplan-gate.mjs runs/cmp-recheck-4 --compact\`
- Scope: same L2 circuit IR and transfer classification; layout prototypes only.

## Changes evaluated

- Compute symbol width from the text actually rendered (15 px primary, 13 px detail, 10 px combined side padding; FIFO receives 8 px extra).
- Compute height from the actual two-line rendering or one-line minimum, then expand only for the selected pin pitch and edge pin count.
- Enclose all four banks in one Bank Array group for a 2×2 placement rather than creating one dashed group per row.

For the selected grid candidate, each Bank changed from 67×44 to 57×39 px; Bank dispatch changed from 115×84 to 105×70 px; Response changed from 88×44 to 78×39 px. Four bank centers remain in a regular 2×2 array. The generated \`grid.png\` is the visual evidence for this candidate.

## Results and remaining defects

- Endpoint errors: 0.
- Candidate-local geometry check: no node overlap; grid has 20 crossings, 42 bends, and aspect ratio 1.16.
- \`grid-circuitGroups\` and \`channels-circuitGroups\` CLI results: both FAIL with one HG-008 violation (down from 3 and 4 before annotation adjustment). The operation overlay checks still report insufficient clearance for several paths; see \`runs/cmp-recheck-4/grid-circuitGroups/cli/validation.json\` and the channels counterpart (run outputs are local/ignored).
- The Bank Array heading cannot be placed without intersecting routes for the grid candidate (\`labelsMissing: BANK ARRAY\`).
- The 2×2 drawing is more compact and the bank array is represented as one group, but the central channels remain crowded. This is an intermediate evaluation image, not a golden reference.

## Acceptance conditions for follow-up

1. Keep the 2×2 Bank array regular and preserve all endpoints and bus widths.
2. Find a clear heading location for the single Bank Array frame.
3. Reduce crossings/congestion in the central channels without moving the memory/response groups into unrelated locations.
4. Pass both base and operation-overlay CLI checks; report per-operation results and compare against this commit.

No full test suite was run. The candidate generation and two targeted layout CLI evaluations above were run.
