# P0 visual review: Vector MAC and gate-level figure

Date: 2026-12-15  
Source revision: `bc7a0df27989780fc5cdf819390259f1b1c584b4`  
Evaluation checkout: `0caa88281e28545fe3af497b57bbe689dac5f0d2` (rendering and examples match latest main).  
Review type: source-aware visual review of CLI-generated SVGs. The PNGs below are 4× rasterizations of those SVGs for inspection; they are not CLI-native deliverables and do not modify the SVG geometry.

## Artifacts

| Example | SVG SHA-256 | Review PNG | PNG SHA-256 |
|---|---|---|---|
| Vector MAC (`detail`) | `c3bf28e3a294f6cbdd8014655fc94a50a5fb31e9a304d36d5800fe4a495c8f11` | [4× review image](../../samples/astra/p0-current-main/run/detail/visual-review-4x.png) (1168×600) | `4523137e51f5b00625baf109f3a176bf9f959c00d9abc1d25969f05d30eeef64` |
| Mask combine (`gates`) | `847006c78ae8ce99e202ecdd6293960f5a0360eac6e4f8221fde2255a6bce592` | [4× review image](../../samples/astra/p0-current-main/run/gates/visual-review-4x.png) (1164×600) | `b5bbcdc601e7d4dde3c9c43a0e5c12b7565e24c9ccf59bee040b3e9a4427661c` |

The rendering command is reproducible with `node samples/astra/p0-current-main/render-review-pngs.mjs` and uses the repository's `@resvg/resvg-js` dependency.

## Findings

### Vector MAC — visually clear, with a control-visibility gap

- Four parallel lanes and the A/B SRAM feeds are visually distinguishable. Per-lane mux, multiplier, product register, adder, accumulator register, and accumulator feedback are readable.
- The two-level pairwise reduction and final scale/saturate path can be followed without apparent wire or text collisions at the 4× review scale.
- Circuit IR confirms `mode.qmode` drives `sel0.sel` through `sel3.sel`; the standard view omits this control connection, leaving the “Bank bit” source visually isolated from the four muxes. This is a view/visibility gap, not evidence of a wrong data path.
- The source SVG viewport is only 292×150 CSS pixels. The review raster makes details inspectable; the native-size output should be judged in its intended viewer/zoom context.

### Gate-level figure — readable, select polarity agrees with IR

- Four repeated Boolean lanes, their NOT gates and three pipeline registers per lane, the pair-combine gates, SEL, complement, and result path are visually distinguishable. No obvious overlap or clipping was found in the rendered image.
- The 28 visible gate symbols match the 28 gate-bearing Circuit IR instances by count and gate type (`AND`, `NOT`, `DFF`, `OR`, `XOR`, `SEL`, `NAND`, `NOR`).
- `choose.select` declares `one: upper` and `zero: lower`; the displayed `1` upper / `0` lower labels agree with that declaration. This observation is separate from the prior negative replay, where deliberately inverted labels still passed Hard Gate.
- `Launch.q8 -> choose.sel` is present in Circuit IR but omitted from the standard diagram under the hidden clock/control-wire policy. The control source is therefore not traceable from the image alone.
- The source SVG viewport is only 291×150 CSS pixels; the attached 4× raster is a review aid, not proof of legibility at every output scale.

## Disposition

Both figures pass this limited visual review for data-path structure and visible symbol readability. Neither is fully self-explanatory because the base view suppresses the control net that determines mux selection. Keep the control connection available to layout and provide an optional control view or concise, source-linked annotation. Do not infer a control path from labels alone.

This review does not replace electrical/netlist validation, does not establish correctness of unshown internal behavior, and does not imply overall harness acceptance. The Hard Gate coverage findings and targeted negative replay remain documented in [the P0 Hard Gate replay](p0-hardgate-replay-latest-main.md).
