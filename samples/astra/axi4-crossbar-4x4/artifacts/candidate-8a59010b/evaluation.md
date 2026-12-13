# AXI4 4×4 crossbar evaluation

Status: **BLOCKED at placement; no SVG/PNG produced, therefore no image-quality review.** Synthetic proposal only, not an RTL golden.

## Provenance and reproduction

- Engine/main commit: `8a59010b66d24c9a681e4c7a4c39b48729492add`.
- Evaluation branch before this fixture: `2a2b826` (`astra/complex-evaluation`).
- Build IR: `node samples/astra/axi4-crossbar-4x4/build.mjs` → 78 resources, 181 Nets, 40 top-level payload ports, nine repeated functional groups, four operation views.
- Reference vectors: `node samples/astra/axi4-crossbar-4x4/reference.mjs`.
- Targeted checker: `node samples/astra/axi4-crossbar-4x4/check.mjs` → `PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY`.
- CLI: `node harness/cli.js generate samples/astra/axi4-crossbar-4x4 runs/astra-axi4x4-8a59010b --auto` → exit 1, no feasible placement across 21 candidates.
- Main observed failures: automatic route failures for `m0_w_to_s1`, `m0_w_to_s0`, `m0_w_in`, `m2_w_in`; one spread candidate overlaps `m0_ar_decode` and `m0_aw_decode`.
- Exact output: adjacent `validation.json`.

## What the checks establish

The structural checker audits unique endpoints, directions, widths, all manager-target channel paths, extended-ID return mapping, grouped membership, and all referenced operation Nets. Reference vectors check four address-window boundaries plus >32-bit DECERR, manager ID extension/stripping, and AW-ordered W routing including a two-beat burst followed by another target.

The fixture deliberately marks handshake details abstract: explicit VALID/READY wires are not present in this payload-only IR. It does not prove AXI assertions, cycle-level arbitration, ID reuse/order, width conversion on unaligned/narrow bursts, or throughput/latency. The checker is not protocol or RTL-equivalence evidence.

## Failure classification

The engine fails before rendering. Multiple W-router outputs from each manager and the broad 4×4 channel graph exceed candidate routing capacity; some candidate topology also overlaps decoder blocks. No visual claim can be made from this run. This is an engine/layout planning failure for the current fixture, not a diagram pass or fail.

## Re-evaluation acceptance

1. Render base and all operation views from the same IR; provide a readback of five-channel independence, target arbitration, AW/W ownership, width adapters, ID routing, and DECERR.
2. Preserve every manager-target member mapping and independent Net. No silent channel bundling or electrical joins.
3. Independently review actual PNGs; report topology, protocol assumptions, hard-rule status, and visual readability separately.
4. Add a full handshake/reference model before treating the fixture as protocol checked; keep width-adapter edge cases explicit.

## Later representation-first overview (2026-12-13)

A separate coordinate-free Plan and hand-authored overview were evaluated on the same fixed top Circuit IR. See [`direct-plan-overview`](../direct-plan-overview/README.md). The image-only architecture-overview verdict is PASS, but this does not change the production auto-placement result above: its CLI still generated no PNG. The direct matrix is a separate abstraction experiment, not proof that the production Engine can place or route this fixture, and it does not satisfy the detailed-operation acceptance items listed here.
