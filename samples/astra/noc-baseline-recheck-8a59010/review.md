# P2 NoC baseline review against upstream main

## Provenance and reproduction

- Harness: upstream `main` commit `8a59010b66d24c9a681e4c7a4c39b48729492add`.
- Input: `examples/noc/circuit.json`, revision `demo1`, SHA-256 `9d41fbb21022114ea0106284138665cff7ad3f12e5eee810cacaa776f25d71f4`.
- Command: `node harness/cli.js generate examples/noc runs/astra-p2-noc-current-main-8a59010 --auto`
- Runtime: Node `v24.18.0` in an isolated checkout; `npm ci --omit=dev` installed runtime dependencies.
- Generated PNG/SVG/layout/quality/validation/review/manifest and the exact IR are archived beside this report.

## Structural scope

This fixture has one top module, 9 instances, and 8 Nets. It shows four directional receive interfaces feeding four depth-4 FIFOs and then a `4 × 4 switch` input. Each shown Net is a 128-bit data Net. The switch instance has only four declared input data ports; it declares no output ports. The two operation entries cover only west/north ingress. The design has no TX links, output queues, VC state, route decode, arbitration, credit loop, ready/valid control, reset, hierarchy, or defined flit fields.

Despite the title “NoC router / Four directional inputs,” this is an ingress-only sketch, not a complete router and not a complex NoC evaluation. Keep it as a simple visual fixture; do not count it as evidence that the harness can draw the requested NoC Router scope.

## Generation and visual result

- CLI status: `BLOCKED`, not PASS.
- Rule report: 186 total; 40 PASS, 71 unimplemented, 21 input missing, 30 manual, 23 not applicable, one partial; no rule failure was reported.
- Geometry-only partial score improved from 26.97/35 to 27.38/35; length 587.5 to 487.5, area 298,762.5 to 247,243.5, crossings 0, bends 0, fill 0.06→0.07.
- The rendered figure is easy to scan because it has four short linear ingress paths and almost no routing complexity. It cannot validate the hard cases: independent inputs/outputs, multiple VCs, crossbar selection, output credit exhaustion, arbitration contention, ejection, or backpressure loops.
- The visually clean result is therefore not evidence of the complex-diagram goal. The hard gate remains BLOCKED because mandatory checks are unimplemented/missing/manual.

## Required NoC evaluation design

Use a complete, explicitly synthetic router contract before creating a golden: five ports (N/E/S/W/Local), at least two VCs, independent per-input/VC queues, route decode, per-output arbitration, crossbar or equivalent switching network, per-output/VC credits, credit return, local ejection, clock/reset, and backpressure. Include explicit flit field definitions, queue depths, handshake/credit timing, fairness policy, and throughput/latency assumptions. Preserve individual indexed Net identities in Circuit IR and bundle views.

Acceptance should cover concurrent disjoint transfers, same-output contention, no-credit hold, per-VC isolation, Local stall without blocking unrelated traffic, credit conservation/overflow guards, and reset. Generate a full hierarchy-aware SVG/PNG and operation overlays with fixed block/route geometry, run connectivity comparison and Hard Gate, and obtain independent image review. MCS1 provides a useful 3-port/2-VC partial system model, but its complete CLI layout still fails; this baseline does not supersede that evidence.
