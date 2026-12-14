# Isolated router rejection diagnostic

This experiment copies the harness source into a fresh work directory, instruments only the copied `harness/router.js`, and reruns automatic placement for the pruned 2-slice and 8-slice SIMD inputs. Production harness files are not changed by the diagnostic. The input is the synthetic `gate-simd8-v1` fixture, not an RTL-verified design.

Reproduction (each work directory must be new):

```powershell
node samples/astra/gate-simd8/probe-pruned-slices.mjs samples/astra/gate-simd8/artifacts/slice-scale-probe-final-994c93f
node samples/astra/gate-simd8/diagnose-router-rejections.mjs samples/astra/gate-simd8/artifacts/slice-scale-probe-final-994c93f/2-slice/input samples/astra/gate-simd8/artifacts/router-diagnostic-2slice-994c93f-retry2 a_q0,b_in0,b_in1,b_q0
node samples/astra/gate-simd8/diagnose-router-rejections.mjs samples/astra/gate-simd8/artifacts/slice-scale-probe-final-994c93f/8-slice/input samples/astra/gate-simd8/artifacts/router-diagnostic-8slice-994c93f a_q0,b_in0,b_in1,b_q0
```

Both runs used source revision `e802bd146c3c9f42f04b52c09c14bdc632bd18d0`. Full instrumentation JSON is `2-slice.json` and `8-slice.json`.

Input Circuit IR SHA-256: 2-slice `dfc509b9ec279d857632d5bc4283aab67c915662f129d0a0180a2b02fd7bd060`; 8-slice `01631f335b794fd44e3b3f757b8c5f8225af7ca9bbc56d47f624719cc949d79c`.

## Findings

| Slice count | Failed route search calls | Candidate paths rejected | Obstacle collisions | Wire crossing clearance | Parallel wire overlap | Too-short segments | Max obstacles / occupancy wire entries |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 2 | 18 | 16,400 | 11,286 (68.8%) | 2,469 (15.1%) | 1,405 (8.6%) | 1,099 (6.7%) | 30 / 53 |
| 8 | 20 | 20,795 | 16,067 (77.3%) | 2,150 (10.3%) | 1,420 (6.8%) | 1,136 (5.5%) | 114 / 80 |

Counts aggregate the instrumented failed searches for `a_q0`, `b_in0`, and `b_in1`; the run's auto-placement summary also reports `b_q0` bus-label placement failures. Each tested candidate path falls into one counted rejection category. These totals are across all tested automatic candidates, not one selected layout. `occupancy wire entries` includes group-border reservations as well as previously routed wires.

Obstacle rejection dominates both sizes and increases from 68.8% to 77.3% of candidates. The source-level review shows that `structuredPlan()` lays out grouped resources and pin alignment first, while `layout()` later invokes `findRoute()`; the router searches a finite set of elbows/tracks around obstacles and accepts only paths that avoid padded boxes and already routed wire corridors. This supports a **placement/routing-coordination failure**: the selected placements do not leave a feasible channel for the tested connections, and the finite router search cannot recover them. It does not prove that placement alone or router alone is the cause.

This is a causal probe of one synthetic bit-sliced fixture only. Repeat the same instrumentation on L2/VMAC or RTL-backed examples before generalizing the percentages or concluding the generic engine root cause.
