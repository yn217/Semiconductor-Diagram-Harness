# Gate-SIMD8 direct schematic probe

This diagnostic draws the exact `gate-simd8-v1` Circuit IR without the production placer/router. The view uses eight repeated bit-slice rows. Each row shows A/B input FFs, same-bit operand fanout, parallel AND/OR/XOR/NOT gates, four candidate FFs, two SEL levels, and an output FF. It keeps all 114 resources and all 130 source Nets represented.

## Reproduce

```powershell
node samples/astra/gate-simd8/render-direct-schematic.mjs
node samples/astra/gate-simd8/render-direct-overlays.mjs
node samples/astra/gate-simd8/check.mjs
```

The direct renderer outputs `diagram.svg`, `diagram.png`, `net-map.json`, and `validation.json`. Its narrow coverage check records 128 routed data Nets and two shared control Nets expressed by same-name selector aliases. The existing structural checker independently checks all endpoint directions/widths, bit-slice isolation, gate/MUX topology, shared-control fanout, pipeline boundaries, and selector truth table. The overlay renderer reads the exact route map and `operations.json`, then emits a fixed-base SVG/PNG pair for each phase plus `overlay-index.json` with source hashes and selected Net IDs.

## Image-only review

`independent-review.md` records a blind PNG-only review (PNG SHA-256 `491A410ECB97D63D69AF175DC2C78041E9D0847FFC31272E49DD70F251B8F13C`). Verdict: **PASS for visual readability as an 8-bit repeated Boolean pipeline schematic**. The reviewer could follow all eight slices and distinguish gate, FF and MUX stages. Small gate/control labels benefit from zooming in; no accidental join, clipping, or misleading connection was observed.

`overlay-review.md` records an independent blind review of all five phase PNGs. Overall **PASS**: path highlights read clearly and each view preserves the base layout. The selection overlay explicitly indicates that all candidate paths are shown and no single operation is selected.

| Phase view | Image | Selected Net count |
|---|---|---:|
| Capture inputs | [01-capture-inputs.png](01-capture-inputs.png) | 16 |
| Evaluate bit slices | [02-evaluate-bit-slices.png](02-evaluate-bit-slices.png) | 16 |
| Register logic candidates | [03-register-logic-candidates.png](03-register-logic-candidates.png) | 32 |
| MUX selection topology | [04-select-operation.png](04-select-operation.png) | 48 |
| Capture outputs | [05-capture-outputs.png](05-capture-outputs.png) | 16 |

## What this experiment does and does not show

The production CLI on engine `7db6dc7` fails the exact 8-slice fixture before producing an image; the 1/2/4/8 slice scale probes likewise failed the automated route/quality path for two or more slices. This direct diagram shows that a readable expanded view of the authored fixture can be composed outside that Engine path. It does not prove the topology is RTL-correct, does not repair the production engine, and uses a fixture-specific fixed layout. Five fixed-geometry phase overlays are generated from `operations.json`: Capture inputs (16 Nets), Evaluate bit slices (16), Register logic candidates (32), Select operation (48), and Capture outputs (16). The overlay selector verifies each listed Net ID exists, records all selected IDs and uses the same base SVG hash for each phase. They do not specify operand values or prove RTL behavior. The control wiring uses standard same-name Net aliases; the sidecar retains the exact two source control Nets and 24 selector sinks.
