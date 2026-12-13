# Vector MAC direct overview R2

Reproduce from repository root:

```powershell
node samples/astra/complex-vector-mac/render-direct-plan-overview-r2.mjs
node samples/astra/complex-vector-mac/check.mjs
```

R2 is separate from the prior overview. It replaces the dangling downward `weight_in` arrow with a 16-bit boundary arrow entering the Weight FF, and adds a lane-local accumulator feedback glyph in each of the eight lane cards. The mapping sidecar keeps the distinction between semantic feedback glyphs and pin-level routes. The renderer checks all 70 source Nets exactly once; explicitly checks `weight_input: @.weight_in → coeff.d` (16-bit), and all eight `acc_feedback[i]` relations (40-bit) to the local accumulator adder and the matching reduction input. The targeted fixture checker verifies 67 instances, endpoints, widths, lane feedback, and reduction topology.

Image-only blind review: **CONDITIONAL**. The weight input now visibly enters the Weight FF, and local feedback is indicated in all lanes. The reviewer notes the loop is a symbolic summary, not a pin-level connection between separately drawn FF and adder symbols. The diagram remains an architecture overview and omits detailed lane circuitry and controls.

PNG SHA-256: `68AC08CF78B63C7C812E1846E533996E47E9A9ECBBA5077ECA96E25B977C7C17`.

The patch improves relation clarity, not overall detailed-design readiness. Synthetic fixture; not RTL-verified.
