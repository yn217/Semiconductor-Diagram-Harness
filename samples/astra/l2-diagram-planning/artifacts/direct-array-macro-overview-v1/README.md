# L2 Bank Array macro overview candidate

This is a second, intentionally more abstract architecture-view representation of the same L2C-1 top-level Circuit IR used by `direct-plan-overview`. The four generated Bank instances are drawn as one repeated-resource macro with indexed rows, rather than four separate Bank cards. The four repeated interface families are shown as indexed bundle glyphs, while six singleton Nets remain explicit.

## Reproduce

From the repository root:

```powershell
node samples/astra/l2-diagram-planning/render-bank-array-macro-overview.mjs
```

The generator checks the source hash at runtime, verifies every member's Bank index, and requires exact once-only coverage of the 22 top-level Nets. `net-mapping.json` retains each Net ID, source/sinks, width and family index. `validation.json` records only mapping and index checks; it does not claim circuit correctness or visual quality.

## Candidate scope and review

- `diagram.png` / `diagram.svg`: Bank Array macro architecture overview.
- `net-mapping.json`: 16 independent family-member Nets plus six explicit singleton Nets.
- `validation.json`: 22/22 unique source Net mapping and Bank-index status.
- `image-only-review.md`: blind image-only review, **conditional pass for an architecture overview**.

Reviewer readback identified the four Banks and the surrounding dispatch, refill, memory-arbitration and response resources. Major direction is readable and there is no obvious overlap. Individual Bank ports and individual route-to-Net identity are not recoverable from the image alone; the sidecar is required. Internal Tag/Data structures and arbitration implementation are omitted. This is not a detailed schematic and not an equal-detail visual win over the four-card overview.

## Representation comparison boundary

Both this candidate and `artifacts/direct-plan-overview` use the same 22-Net source and overview purpose. The prior diagram shows four separate Bank cards and family lanes ending at the Bank Array boundary; this candidate uses one macro glyph with four indexed rows and compact family labels. The two therefore test a representation change, not merely a coordinate change. Only this candidate has the blind image-only review recorded here; no side-by-side image ranking has been performed. The production Engine still has no equivalent Plan-guided rendering path, so this does not demonstrate generic Diagram Planning support.

The fixture is synthetic and is not RTL- or protocol-verified. Bundle strokes are visual grouping only and never electrically join distinct Nets.
