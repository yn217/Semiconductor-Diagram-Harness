# Direct Bank detail v2 evaluation

Input: `samples/results/L2C/circuit.json`, revision `L2C-1`, SHA-256 `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3`. Scope is the real `Bank` module, with 9 instances and 19 Nets. This is an engine-free direct SVG experiment, not a production output or a sample-specific fix proposal for the harness.

## Changes from v1

- Moved the external `@fill` route to a dedicated right-side corridor and connected it to a visible boundary point on `Refill`.
- Added visible external endpoint dots and names for `@req`, `@fill`, `@rsp`, and `@cmd`.
- Re-generated the base and three operation overlays with unchanged instance geometry across overlays.

## Validation and image review

The renderer reports `PASS_ENDPOINT_ID_COVERAGE_ONLY`: 19/19 Net IDs, endpoint IDs matching Circuit IR, orthogonal route segments, and endpoints on their declared instance boundary. See `source-audit.json`.

The independent image-only reviewer gave **Conditional PASS**. It confirmed visible external endpoints and that the former fill/return trunk crossing is gone. It still flags dense routing around Miss/Refill/Eviction. Review: `image-only-review.md`; reviewed PNG SHA-256 `F8872574CD69F1C1A5CB3E4C95C00ACBB071DFA5A963AD9BD281EFAF4E36E64C`.

A separate centerline diagnostic then found **14 cross-Net geometric intersections** in 38 orthogonal route segments: `evict` and `dirty` each intersect `read`, `line`, `slot`, `pending`, `release`, and `refilled`; `line` intersects `read`; and `read` intersects `refilled`. Thus the independent visual review did not expose all crossings. The visual Conditional PASS is retained as the reviewer’s result, but this artifact fails a zero-crossing connection-readability gate. Detailed coordinates/pairs: `geometry-audit.json`.

| Direct detail candidate | Segments | Bends | Manhattan length | Cross-Net intersections |
|---|---:|---:|---:|---:|
| v1 | 38 | 20 | 6,076 | 15 |
| v2 | 38 | 19 | 6,036 | 14 |

The changed numbers do not prove a meaningful routing improvement; geometry was hand edited to move the fill trunk and expose endpoints. The route lengths and bends are fixed-coordinate artifact metrics, not layout engine scores.

## Reproduce

```powershell
node samples/astra/l2-diagram-planning/render-bank-detail-direct-v2.mjs
node samples/astra/l2-diagram-planning/audit-direct-routes.mjs samples/astra/l2-diagram-planning/artifacts/direct-bank-detail-v2/source-audit.json
```

The audit counts cross-Net intersections of route centerlines. It does not determine whether a crossing is a junction, nor detect block/text clearance, wire width, or pin access. In this one-sink-per-Net Bank view, none of these intersections is an intended shared endpoint. Do not treat this small diagnostic as a replacement for production hard gates.

## Harness finding

Endpoint bijection and orthogonality pass while 14 geometric intersections remain, and an image-only review undercounts them. The current manual report does not automatically fail this artifact. A generic quality path must expose route intersection coordinates and pair identities to both the visual planner and reviewer, reject unintended cross-Net intersections/clearance violations, and feed congestion back into placement before rendering. A reviewer should not be the only mechanism for detecting machine-measurable intersections.
