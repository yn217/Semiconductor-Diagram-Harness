# NoC5 direct Plan-authored architecture overview

Date: 2026-12-13. This is a direct-authored SVG experiment outside the production layout/router path. It tests whether a representation-first architecture view transfers beyond the L2 and VMAC examples; it is not a replacement for a detailed router view.

## Reproduction

From the repository root:

```sh
node samples/astra/noc5-7db6dc7/render-direct-plan-overview.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/diagram-planning-contract/noc5-overview.json
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

The last command restores the four-fixture matrix artifact after the targeted Plan check. The first renderer command regenerates this directory's SVG, PNG, and `net-mapping.json`.

## Input and evidence scope

Plan: `samples/astra/diagram-planning-contract/noc5-overview.json`, ID `noc5-router-overview`. It references the generated artifact `samples/astra/noc5-7db6dc7/artifacts/top/circuit.json`, module `NOC5`, revision `noc5v2-1`, SHA-256 `cd9678652e8e1cab4a0a776da37aabb57f76ee87c38eb022f8ec0f54572dc921` (14 instances, 92 top-level Nets). The prior CLI review records its original input as `examples/noc5-v2/circuit.json`, SHA-256 `719c383f302660d200b7f7845566d9720344e663432379f103739533752ea600`; that source file is not present in this checkout. The direct drawing is therefore explicitly tied to the preserved generated Circuit IR artifact, not represented as a fresh reproduction from the missing original input.

The renderer validates every one of the 92 top-level Nets exactly once in its sidecar: 20 data Nets grouped into four independent indexed families of five 64-bit flits, and 72 control Nets retained as individual endpoint records. Direction/index maps and each data source/sink are checked. This checks the Plan against the artifact Circuit IR, not against RTL or protocol behavior.

The input was AI-authored and synthetic. The 2-VC, 4-flit input-buffer, coordinate-strap, and allocator policy details are assumptions recorded in the source artifact; no RTL, protocol, timing, deadlock, or physical sign-off is claimed.

## Views and review

- `direct-plan-overview.png` / `.svg`: representation-first overview with five ordered ingress/InputUnit/Crossbar/OutputUnit/egress rows. The 5×5 crosspoints denote selectable switch elements, not permanent electrical joins. Control relations are summarized by role in a separate panel; individual control wires are not drawn.
- `engine-detail-preview.png`: preserved production Engine preview from candidate `7db6dc7`. This is a detail-oriented output with more implementation-stage labels, not an equal-scope comparison. Its original validator status is BLOCKED (206 rules: 43 pass, 2 SHOULD failures, 75 unimplemented, 30 manual, 30 input missing, 25 N/A, 1 partial).
- `engine-detail-review.md`: prior independent review of Engine images and operations.
- Independent image-only review of both PNGs: `image-only-review.md` (reviewed hashes recorded there). The direct overview was accepted as an overview; the Engine view was conditional as detail. Neither proves RTL correctness or fully exposes switch arbitration/credit paths.

## Interpretation

This experiment shows that the same preserved top-level Circuit IR can be represented as an ordered repeated-port architecture view with a shared selectable crossbar, instead of only as individually routed rectangles. It does not establish that a generic Plan-guided renderer can produce this representation, that the overview is electrically complete, or that it improves detailed drawing quality. A production Diagram Plan executor, explicit switch/control detail view, and same-scope independent review remain necessary.
