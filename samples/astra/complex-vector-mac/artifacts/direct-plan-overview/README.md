# VMAC8 direct-authored architecture overview

Status: experiment artifact for the synthetic `vmac8-v1` fixture; not RTL-verified and not a golden design.

## Purpose

This view tests a different representation from the production engine's fully expanded 67-instance detail diagram. It treats the eight MAC lanes as a repeated architecture array, groups each lane's local resources into one lane tile, keeps shared Weight and Scheduler resources visible, and draws the balanced reduction tree as pair, group, and final add stages. It is intended for architecture-level understanding, not pin-level implementation review.

The source is the coordinate-free Plan `samples/astra/diagram-planning-contract/vmac8-overview.json` and its source Circuit IR `samples/astra/complex-vector-mac/circuit.json`. No Circuit IR endpoint is modified. The companion `net-mapping.json` retains exact Net IDs, widths, source/sinks, indexed-family membership, endpoint-specific array indices, and the three hidden control Nets. Indexed bundles are display groups; they do not join electrical Nets.

## Evidence and limits

The rendering script checks exact once-only coverage of all 70 source Nets: 56 indexed-family members, 11 singleton Nets, and 3 hidden control Nets. `node samples/astra/complex-vector-mac/check.mjs` independently checks the fixture's 67 instances, 70 Nets, endpoint widths, lane feedback, and reduction membership. `node samples/astra/diagram-planning-contract/validate-plans.mjs` validates the coordinate-free Plan against its source.

The image cannot show every pin-level endpoint. A viewer should be able to understand lane replication, common coefficient broadcast, per-lane feedback, pair membership, reduction width growth, quantization, and output buffering. Exact endpoints require the sidecar and detailed view. This direct SVG is a manually authored probe; it is not a production Diagram Plan renderer and does not establish general visual quality.

## Paired comparison

[`engine-detail-preview.png`](engine-detail-preview.png) is the production-engine full detail image from engine snapshot `245352ee2d22ec7e49dfdb8d91809942fcfbdb34`; its full evaluation is in [`engine-detail-review.md`](engine-detail-review.md). The engine output exposes all 67 instances but has a large canvas, repeated long lane rows, and a reduction region that takes effort to trace. Machine summary: 41/206 pass, one MUST failure (`LAY-002`), two SHOULD failures (`RT-010`, `LC-001`), 17 crossings, 83 bends, and 14,079 px wire length. The review of both images is in [`image-only-review.md`](image-only-review.md). The two images intentionally have different abstraction levels, so this is not an equal-detail quality comparison.

The direct overview PNG SHA-256 is `e013301ce659b455d4250d25a3369697ba398eeab3a05e6f4219c4f4b0951d88`; the engine detail PNG SHA-256 is `05ddbdbab7f49d650b9f1a2950a0960e49bb78597cdcf948db6035b20155b1c67`. The source Circuit IR hash and Plan hash are recorded in `net-mapping.json`; the compact production validator summary is `engine-validation-summary.json`.

The direct overview should be reviewed independently from the image alone. Do not use the sidecar to claim that the image itself proves individual Net endpoints. Record the reviewed image hash and separate the overview verdict from detailed-schematic acceptance.

## Reproduce

From the repository root:

```powershell
node samples/astra/complex-vector-mac/render-direct-plan-overview.mjs
node samples/astra/complex-vector-mac/check.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/diagram-planning-contract/vmac8-overview.json
```

The selected Plan validation command writes the shared `relative-plan-validation.json`; rerun the no-argument matrix command afterward to restore the four-fixture matrix record.
