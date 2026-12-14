# Async FIFO smoke-fixture assessment

## Scope and provenance

- Harness checkout under evaluation: `harness-v0.12-view`, commit `14133fb`.
- Reproduction: `node harness/cli.js generate examples/afifo runs/codex-afifo-14133fb --auto`
- Result: **FAIL**. This is an existing illustrative smoke fixture, not an approved production design or a complex multi-clock subsystem benchmark.
- Fixture assumptions explicitly call 16 entries × 64 bits and 800/500 MHz placeholders; the clock rates are not measured requirements.
- The drawing and its source Circuit IR are preserved alongside this report. No connection has been intentionally altered.

## Automated result

Validation summary: 206 rules; 40 pass, 1 MUST failure, 2 SHOULD failures, 35 not applicable, 30 manual, 76 unimplemented, 21 input missing, 1 partial, 0 validator errors. A PASS on the available subset would not constitute design or visual approval.

- **LAY-002 MUST:** detour checks fail for `wnext > wptr.next` (211 vs direct 165), `rnext > rptr.next` (211 vs 165), and `rsa > ws2.d` (231 vs 165).
- **RT-010 SHOULD:** `rg > ws1.d` has 3 bends; `raddr > ram.raddr` has 4.
- **LC-001 SHOULD:** write/read domain group and child geometry checks report offsets and sizes that differ from their expected group geometry.
- The candidate placement search reports score 18.02/35. This value is only a candidate-engine score, not a calibrated visual quality score.

## Independent visual assessment

The generated schematic communicates two clock domains, the dual-port FIFO RAM, binary/Gray pointer logic, and two-stage pointer synchronizers. However, the canvas has substantial unused upper and side regions, the domain bands consume most of the width, and long return/cross-domain paths compete with the data paths. It is readable as a smoke schematic at this scale, but it is not compact or signoff-ready. This matches the machine-detected detours; the next remedy should revisit floorplan and pin assignment, not just recolor or reroute the same fixed placement.

## Design completeness: unresolved before treating as a design benchmark

The fixture declares two-flop synchronizers, but does not establish or verify:

- actual clock relationship, frequency/tolerance requirements, or CDC MTBF target;
- reset assertion/deassertion behavior per domain, simultaneous reset behavior, and reset-release synchronization;
- exact full/empty pointer comparison convention and boundary expectations;
- RAM read latency and same-address read/write collision semantics;
- push/pop behavior at full/empty boundaries and simultaneous operations;
- executable assertions or a reference model for data ordering and loss/duplication.

The five-bit pointer for a 16-entry FIFO is structurally plausible, but this assessment does not validate the implementation or its Gray-code boundary logic. The missing items must be resolved as explicit requirements or marked as assumptions before using this as a golden reference.

## Required follow-up

1. Keep this fixture as a bounded CDC/layout smoke case; include the FIFO in a realistic DMA, NoC, or multi-clock subsystem case for complex-circuit evaluation.
2. Complete a design-first spec, resource/net/width table, reset/CDC contract, cycle scenarios and expected results, and an independent design review.
3. Compare candidate floorplans with the same Circuit IR and connectivity. Report routing congestion, detours, crossings, bends, whitespace, and a human-readable image review.
4. Fix the generic placement/port-assignment feedback path so a detected MUST detour triggers placement reconsideration while preserving all nets; do not weaken LAY-002 thresholds or add sample-specific coordinates.
5. Re-run the exact reproduction command after an engine change and compare evidence against this baseline.

## Evidence files

- `preview.png`, `diagram.svg`: rendered output
- `circuit.json`, `hierarchy.json`, `operations.json`: fixture/model inputs
- `layout.json`, `manifest.json`: generated placement metadata
- `validation.json`, `quality.json`, `review.md`: automated evidence

