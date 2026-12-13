# Gate SIMD8 slice scaling diagnostic

Status: **diagnostic only; 8-slice design not placed/rendered**. Source is the synthetic `gate-simd8-v1` fixture, not RTL-verified.

## Reproduction

```powershell
node samples/astra/gate-simd8/probe-pruned-slices.mjs samples/astra/gate-simd8/artifacts/slice-scale-probe-final-994c93f
```

The run used engine revision `994c93f12e1119fbffc6cfd47d02c25c71ddde2b`. The generator prunes slices above N and resizes the external Launch/Sink ports so each generated Circuit IR is internally well-formed. The script now rejects an existing output root, accepts an explicit output root, records the current Git revision, and avoids reading stale validation files after an output collision.

## Results

| Slices | Instances | Nets | Rendered | Result |
|---:|---:|---:|---|---|
| 1 | 16 | 18 | SVG/PNG | FAIL: RT-006 MUST; 102 checks remain manual, unimplemented, input-missing, or otherwise unresolved. |
| 2 | 30 | 34 | No | FAIL: automatic placement cannot route `a_q0` / `b_in0`; one route-label-space failure also appears. |
| 4 | 58 | 66 | No | FAIL: same class of automatic route failures (`a_q0`, `b_in0`). |
| 8 | 114 | 130 | No | FAIL: same class of automatic route failures (`a_q0`, `b_in0`). |

The exact per-case input hashes, unresolved data, and automatic candidate errors are in `summary.json`. The 8-slice view therefore remains unreviewable: the harness did not emit a drawing.

## Image-only review of the 1-slice output

The independent reviewer could read the one-bit gates, registers, MUXes, and approximate stage order. Conditional pass for a **single-slice datapath view**. Remaining issues: the final register is labeled `FF?`, and omitted control routes prevent reading MUX select conditions from the image. The output is not evidence that the full 8-bit ALU is correct or visually acceptable.

See `one-slice-review.md` and `one-slice.png`. The adjacent SVG is the exact source of that PNG.
