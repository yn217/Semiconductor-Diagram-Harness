# Gate-SIMD8 direct schematic probe

This diagnostic draws the exact `gate-simd8-v1` Circuit IR without the production placer/router. The view uses eight repeated bit-slice rows. Each row shows A/B input FFs, same-bit operand fanout, parallel AND/OR/XOR/NOT gates, four candidate FFs, two SEL levels, and an output FF. It keeps all 114 resources and all 130 source Nets represented.

## Reproduce

```powershell
node samples/astra/gate-simd8/render-direct-schematic.mjs
node samples/astra/gate-simd8/check.mjs
```

The direct renderer outputs `diagram.svg`, `diagram.png`, `net-map.json`, and `validation.json`. Its narrow coverage check records 128 routed data Nets and two shared control Nets expressed by same-name selector aliases. The existing structural checker independently checks all endpoint directions/widths, bit-slice isolation, gate/MUX topology, shared-control fanout, pipeline boundaries, and selector truth table.

## Image-only review

`independent-review.md` records a blind PNG-only review (PNG SHA-256 `7CE5B4375FE40ABF4055A5DF8828E4925F786117B6C8CE2CBC9DE78F5F602AE9`). Verdict: **PASS for visual readability as an 8-bit repeated Boolean pipeline schematic**. The reviewer could follow all eight slices and distinguish gate, FF and MUX stages. Minor issues: shared-control labels and compact notes are small; the NOT gate's A operand takes closer inspection.

## What this experiment does and does not show

The production CLI on engine `7db6dc7` fails the exact 8-slice fixture before producing an image; the 1/2/4/8 slice scale probes likewise failed the automated route/quality path for two or more slices. This direct diagram shows that a readable expanded view of the authored fixture can be composed outside that Engine path. It does not prove the topology is RTL-correct, does not repair the production engine, and uses a fixture-specific fixed layout. No operation overlays are emitted yet. The control wiring uses standard same-name Net aliases; the sidecar retains the exact two source control Nets and 24 selector sinks.
