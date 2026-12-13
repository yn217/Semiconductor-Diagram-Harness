# MCS-OP08 source-mapped operation view

Status: **REJECTED / superseded as an Operation View**. The user clarified that this presentation-style, directly authored SVG does not satisfy the intended method: preserve an actual accepted base circuit diagram and overlay operation state on it. Do not treat its earlier independent image-review PASS as acceptance. It is retained only as a rejected historical experiment.

![MCS-OP08 candidate](diagram.png)

## Reproduce

```powershell
node samples/astra/multiclock-noc/render-op08-source-mapped-view.mjs
```

The script asserts the saved sequence for `RT-4-vc1`: held at 30 ns for E/VC1; a credit for E/VC1 returns at 30 ns; counter update makes one credit available at 31 ns; the same head resumes at 31 ns. It also verifies Local VC0 egress becomes full before 85 ns, a VC1 N/E head advances while full, and Local VC0 reads again after 85 ns. Exact hashes and Circuit IR endpoint/width maps are in `view-plan.json`.

## Why rejected

- It redraws a simplified presentation diagram instead of using the production-generated base SVG and Layout.
- Control resources are described in panels instead of shown as circuit resources with operation state.
- Its geometry cannot serve as the fixed base for revised NOC3 drawings.

## Interpretation limits

- The event model is hand-authored and does not read Circuit IR; `operations.json` in the production candidate is empty. The image's event-to-Net correspondence is therefore a proposed crosswalk, not simulator-emitted Net provenance.
- Endpoint and width data are read from hierarchical Circuit IR. Data arrows summarize resource connectivity; the control panels are semantic references, not drawn physical routes.
- The candidate MCS1 diagram is itself not accepted for design use, and production full-hierarchy routing remains blocked. This sheet tests representation and source mapping; it does not resolve production layout.
- The image is not an accepted base; subsequent overlays must use a separately accepted base diagram and preserve its resource coordinates.
