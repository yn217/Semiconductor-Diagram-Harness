# AXI4 4×4 current-main baseline

Date: 2026-12-15  
Engine source: `bc7a0df27989780fc5cdf819390259f1b1c584b4` (`harness`, CLI, and example source match this evaluation checkout).  
Circuit IR SHA-256: `741661acfe086ba0dee9cb371b4d15a3ac982ad9fad655cf471ca310c95ead3d`.  
Fixture: synthetic 4-manager × 4-subordinate AXI architecture proposal; 78 resources, 181 Nets, 362 ports, 9 groups.

## Commands and outcomes

```powershell
node samples/astra/axi4-crossbar-4x4/check.mjs
node harness/cli.js generate samples/astra/axi4-crossbar-4x4 samples/astra/axi4-crossbar-4x4/artifacts/current-main-bc7a0df --auto
node harness/cli.js analyze samples/astra/axi4-crossbar-4x4 samples/astra/axi4-crossbar-4x4/artifacts/current-main-bc7a0df-analysis
```

- Topology/reference-model checker: `PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY` for its four declared operation views. This is not RTL or AXI assertion evidence; the checker itself lists omitted READY/VALID connectivity and unspecified width-conversion corner cases.
- Standard CLI `generate --auto`: **FAIL before rendering**, exit code 1. It explored 21 candidates; none was feasible. Most failed routing `m0_w_in`; some failed `m0_w_to_s0`, `m0_w_to_s1`, or `m2_w_in`. A spread candidate overlapped `m0_ar_decode` with `m0_aw_decode`. No SVG, PNG, layout, or manifest was produced. Machine validation therefore marks all 194 registry rules `NOT_CHECKED`.
- Standard CLI `analyze`: **unavailable** on this main revision; the CLI returned its usage list (`generate`, `validate`, `overlay`, `check-layout`, `registry`). The analyzer evidence from candidate `harness-v0.12-view` is not current-main behavior.

The exact current-main failure output is [`validation.json`](validation.json), SHA-256 `36fa7c6a1be52fc102569836568dbf981c89f9e34ddba0b3710ec8148c3b7ea6`.

## Comparison with existing artifacts

The fixture's direct-Plan architecture overview and blind image-only review are preserved under [`direct-plan-overview`](../direct-plan-overview/). That overview uses 20 1D bundle families to express five 4×4 AW/AR/W/B/R matrices and keeps 80 manager-target Net IDs in a sidecar. Its separate review found the image readable as an architecture overview. This does **not** demonstrate standard CLI generation, a production Plan execution path, or a detailed schematic.

The earlier candidate engine run on `harness-v0.12-view` (`35fe122`) also failed before rendering on W routing. Its wiring analyzer emitted 181 individual units as 181 interface units and no indexed-bundle candidates. That result is candidate-specific. The current-main CLI has no analyzer command, and its generator still cannot render this unchanged fixture. See [`Issue #46`](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/46) for the 2D bundle contract and acceptance criteria.

## Disposition

**Circuit/reference fixture: limited PASS. Standard layout/rendering: FAIL. 2D Interface Bundle in production: NOT IMPLEMENTED / NOT CHECKED on current main. Golden approval: NOT APPROVED.**

Next acceptance requires a current standard-CLI render for this unchanged IR, exact reversible mapping of the 80 matrix members to `(manager_index, subordinate_index)` cells, collision-free and correct endpoint/width validation, and an independent reviewer able to distinguish each channel direction and shared resource from the rendered image. A direct-authored overview cannot substitute for the production render. No router, renderer, or bundle implementation was changed in this evaluation.
