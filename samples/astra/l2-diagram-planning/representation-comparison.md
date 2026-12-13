# L2 representation comparison: individual routes, Bank cards, Bank Array macro

All three candidates use L2C-1 top-level source IR SHA-256 `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3` and the same 22 top-level Nets. The table compares what each representation makes visible; it does not rank different abstraction levels as if they had identical information scope.

| Candidate | Representation | Evidence | Image-only readback | Remaining limit |
|---|---|---|---|---|
| Individual-Net grid | Four Bank instances and individual routes | `samples/results/L2C/visual/L2C/candidate-grid.png`; source `samples/results/L2C/manifest.json`; exact top module is in 22-Net fixture | Conditional pass for structural overview. Major resources/directions understood. | Individual Net identity is ambiguous near crossings, close parallel routes, and labels. Not approved as detailed implementation diagram. |
| Indexed bundle + four Bank cards | Four Bank cards inside an ordered array; 16 Nets shown as four indexed family glyphs; six singleton links | `artifacts/direct-plan-overview/`; exact 22/22 member mapping | Conditional pass for top-level overview. The repeated structure and transfer families read cleanly. | Family edges end at the array boundary; per-Bank Request/Refill ports are in the map, not locally traceable from image. |
| Indexed bundle + one macro glyph | One Bank Array resource glyph with four indexed rows; same four family glyphs and six singleton Nets | `artifacts/direct-array-macro-overview-v1/`; exact 22/22 map and member-index check | Conditional pass for architecture overview. Array compactness improves; bank order and surrounding roles remain readable. | Individual port/Net endpoint readback requires sidecar. No detailed Tag/Data/internal arbitration. |

The first image is a detailed top-level connectivity view; the latter two are architecture overview abstractions. All three are compared on the same top-level Net set, but they intentionally differ in what the image exposes. Width/count labels and family member maps are retained in sidecars. No layout score from the individual-route candidate is treated as a quality score for an overview. The individual candidate's independent review is blind to its source context; overview reviewers each saw one image only. A true matched bake-off with a common review rubric and Plan-guided production Engine path remains outstanding.

## Reproduction and checks

```powershell
node samples/astra/l2-diagram-planning/render-bank-array-macro-overview.mjs
```

The new renderer confirms 22 unique source Nets, 16 indexed family members, six singleton Nets and Bank index alignment. The previous four-card renderer's evidence is in its artifact directory. The production Engine still fails this top-level L2 case before rendering, so neither overview candidate is a production Engine result.
