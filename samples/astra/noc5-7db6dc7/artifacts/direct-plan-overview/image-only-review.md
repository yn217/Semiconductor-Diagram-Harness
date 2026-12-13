# Independent image-only review: NoC5

Date: 2026-12-13. The reviewer inspected only the two PNGs; no Circuit IR, Plan, or sidecar was used to infer what the pixels show. The views have different abstraction scopes and are not a same-scope quality comparison.

## Direct Plan overview

Verdict: **PASS as an architecture overview**.

N/E/S/W/L ingress to matching InputUnit, shared 5×5 Crossbar, matching OutputUnit, and egress are easy to follow as five ordered rows. The crosspoint mark and note communicate selectable switch elements, not fixed electrical joins. The lower panel gives a readable role-level summary of coordinate, VC allocation, switch allocation, and credit relations.

The image does not expose each selectable crossbar connection, exact arbitration choices, or per-VC/credit signal paths. Column-side crossbar port names and individual selection wires are absent. The control summary therefore cannot replace a control-detail view. The annotation beneath the top shared-control group sits close to its dashed boundary, though no major overlap was observed. Image review cannot prove RTL, protocol, timing, or electrical correctness.

Reviewed PNG SHA-256: `6BDBFA8008BD8DBC18CACA6472FF4D8E715752743FDD66430E82F39613954D40`.

## Existing production Engine preview

Verdict: **CONDITIONAL as a detail view**.

The five 64-bit input and output port paths and corresponding units are readable. Input buffer, VC-state, credit-counter, and link-register labels add implementation-stage detail. However, the Crossbar remains a black box and the VA/SA/coordinate resources are visually disconnected from data paths because control wires are hidden. Credit return and per-VC/per-port relationships are not visually traceable. The image is very wide with substantial blank space and the allocator group sits away from the main data plane.

Reviewed PNG SHA-256: `ABE9E2962C8D2E2950A6AB6A3D6CC427523B509CE4A3A9F5DE23F923A1C7E8A4`.

## Comparison limit

The direct view is a representation-first architecture overview; the Engine view is an expanded resource/stage view. These verdicts do not establish that direct drawing is generally better, nor that either is a complete router design. Neither image alone proves the concrete credit-return sequence or the arbitration policy.
