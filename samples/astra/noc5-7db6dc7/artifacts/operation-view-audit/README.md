# NoC5 operation-view source coverage audit

This is a read-only audit of the preserved NoC5 candidate from development snapshot `7db6dc7`, not a fresh production-main run. It checks operation Net references against the preserved top Circuit IR and generated top-level Layout.

Reproduce:

```powershell
node --check samples/astra/noc5-7db6dc7/audit-operation-view-coverage.mjs
node samples/astra/noc5-7db6dc7/audit-operation-view-coverage.mjs
```

## Findings

- Source Circuit IR SHA-256: `cd9678652e8e1cab4a0a776da37aabb57f76ee87c38eb022f8ec0f54572dc921`; module `NOC5`, 14 instances, 92 Nets (20 data and 72 control).
- The preserved Layout renders 20 distinct data Net IDs.
- `HeadFlitWtoE`, `ParallelNtoSWtoE`, and `ContendNWforE` reference 4, 8, and 5 unique Net IDs respectively. Every reference resolves to exactly one top-level Net and has a rendered route.
- None of those operations references a control Net. Fifteen control Nets match the credit/VC-credit-state name family, but zero appear in the operations. No credit-return/resume scenario exists.

The independent image review already found that the crossbar and allocator control topology remain hidden and that the scenarios are weak evidence for credit behavior. This audit confirms the gap at the source-map level: current operations cannot demonstrate credit gating, return, or resume by tracing Net IDs. It does not claim the synthetic Circuit IR's protocol semantics are correct.

## Limitation and next requirement

The current Engine Layout has no routes for the hidden control Nets, so adding `cinE` or `crokE` to the current operation JSON alone cannot draw a faithful control overlay. A control-aware semantic-relation view must retain those dependencies for Diagram Planning, bind them to exact module/port/VC indexes, and render them in an operation view without declaring a false electrical route or moving the base resources. The review task should model “no credit → head flit held → credit return → eligible grant/transmit” across the necessary hierarchy and independently read back the rendered image. Until then, do not treat the existing three operation diagrams as a credit-path evaluation.

Exact maps and hashes are in `coverage.json`; original image review and scope limitations remain in `../direct-plan-overview/image-only-review.md` and `../../independent-review.md`.
