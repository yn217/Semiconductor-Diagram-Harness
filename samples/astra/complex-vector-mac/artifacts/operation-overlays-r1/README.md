# VMAC fixed-base operation overlays R1

Generated from the coordinate-free direct-plan overview, keeping its underlying 1800×1180 base geometry fixed (base PNG SHA-256 `68ac08cf78b63c7c812e1846e533996e47e9a9ecbba5077eca96e25b977c7c17`). The selected operation Net IDs resolve to the top-level Circuit IR and are listed with exact endpoints, kinds, and widths in `operation-map.json`.

Regenerate from the repository root:

```powershell
node --check samples/astra/complex-vector-mac/render-operation-overlays-r1.mjs
node samples/astra/complex-vector-mac/render-operation-overlays-r1.mjs
node samples/astra/complex-vector-mac/check.mjs
```

| Overlay | Net IDs | Image SHA-256 | Independent image-only review |
|---|---:|---|---|
| `IssueOperands.png` | 25 | `016ab564c8483e73263874164a6049fc1943e424592569095383386439d433a9` | CONDITIONAL: SRAM paths and shared coefficient broadcast read clearly; heavy blue outlines compete, and indexed 8×16-bit annotations are clipped at the lane-array edge. |
| `MultiplyAccumulate.png` | 32 | `e55eae1d1e675c2f69dc3fc8ed900a25a89c3a96623a848482f0a358d9e2a531` | PASS: eight parallel lanes and phase are clear after removing markers that obscured lane labels. Borders remain strong. |
| `ReduceRetire.png` | 17 | `fb8c6ce59fb9cf41b26d4a1626d26b5ae8b79c961101c40a8744f1dae8cdb0a4` | CONDITIONAL: topology remains readable; the orange region outlines overlap some source-to-pair paths and may be mistaken for hardware group blocks. |

The blind reviewer saw only the three PNGs, not the IR or this README. A first review found lane markers/strong arrows obstructive; the revised MultiplyAccumulate view removed markers and reduced arrows. Current review found that view PASS, while IssueOperands and ReduceRetire remain conditional as recorded above.

## Scope and limitations

- This is a fixture-authored explanatory overlay, not production Engine output. It does not prove the layout engine can produce these views.
- The base is a fixed PNG underlay, so resource positions/dimensions do not change; overlays do not produce a reusable operation planner.
- The shared coefficient and indexed SRAM family are grouped visually. Member Net IDs and endpoints stay independent in the sidecar; grouped strokes do not represent every individual route.
- Operation narratives resolve to listed Nets but are not cycle-accurate, causality-checked, or RTL-verified traces.
- ReduceRetire highlights regions rather than synthesizing separate physical routes; its underlying base already shows the reduction/retire sequence.
