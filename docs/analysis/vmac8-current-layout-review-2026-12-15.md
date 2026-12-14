# Vector MAC 8-lane current auto-layout review

Date: 2026-12-15  
Artifact: `samples/astra/complex-vector-mac/artifacts/candidate-0f66f076-auto/`  
Artifact hash: `e889e2823f70191e7042da9715f1b6a69ceb135584f2e00f711423494d742be6`  
Preview SHA-256: `05ddbdab7f49d650b9f1a2950a0960e49bb78597cdcf948db6035b20155b1c67`  
Source provenance: directory name suggests `0f66f076`, but the manifest does not record source commit or reproduction command. Treat the association as **unverified**.

## Result

**FAIL for visual quality; no electrical connection defect reproduced.** This review used the saved PNG, `layout.json`, `circuit.json`, and `validation.json`. It is a fixture/artifact review, not RTL validation.

The generated diagram displays eight repeated lanes across most of a 4,940 × 2,658 preview. The 8-lane structure and per-lane accumulator feedback are recognizable, but the figure is sparse (reported fill 0.08), dominated by long horizontal feedback paths and a shared weight broadcast that spans lane rows. The scheduler is detached at the top-left; its control relationships are relegated to a footer instead of appearing as a local control group. Reduction, scale/saturate, and result queue occupy the far-right tail, making the total aspect ratio nearly 2:1 and leaving substantial unused canvas.

Saved measurements: 17 crossings, 83 bends, 14,079 route units, 2,957,262 area units, 0.08 fill, 4 repeated-structure mismatches, 3 missing arrows, 2 detours. These are diagnostics, not proof that a reader can understand the circuit.

## Reproduced route finding

The circuit has one `weight_broadcast` Net from `coeff.q` to `mul0.weight` … `mul7.weight`. The saved layout routes the `mul1.weight` sink from a junction on the `mul0` branch through these points (px):

```text
(711.5, -499) → (727.5, -499) → (727.5, -444)
→ (711.5, -444) → (711.5, -389) → (727.5, -389)
```

This route is 158 px against 126 px Manhattan distance. LAY-002 allows at most `126 + max(24, 31.5) = 157.5 px`, so the saved validator reports a 0.5 px threshold failure. The route contains an unnecessary-looking 16 px jog/reversal immediately before entering `mul1.weight`; in the image it contributes to the broadcast clutter.

The IR endpoint and width match the route sink (`mul1.weight`, 16-bit). This does **not** reproduce an electrical misconnection, extra sink, or short: all eight sinks belong to the same declared Net, and the polylines terminate at their listed sinks. The reproduced defect is geometric detour/poor presentation. Do not describe this finding as a circuit connectivity error.

## Design-level findings

| Severity | Finding | Evidence | Expected direction |
|---|---|---|---|
| High | The repeated lane rows dominate the canvas, while the scheduler/control role is detached. | Preview; `scheduler` node at x=0,y=-664, above all lane groups; `fill=0.08`. | Make lane array, shared control, reduction tree and result path deliberate regions; retain all resources. |
| High | Accumulator feedback spans each lane width and creates repeated long return wiring. | Per-lane `acc_feedback*` paths; 83 bends and 17 crossings. | Revisit accumulator placement and return-port sides together; do not solve only by recoloring. |
| High | Weight broadcast branches are visually irregular; `mul1` has an avoidable-looking dogleg and LAY-002 fail. | Exact `weight_broadcast` polyline above. | Plan a shared coefficient bus/branch topology that aligns with multiplier pins; preserve one Net ID and all eight sinks. |
| Medium | The `mul1` input area is visually ambiguous where weight broadcast approaches the operand path. | Preview around `mul1`; geometry metrics list 17 crossings, but do not identify which pair intersects. | Inspect the exact SVG geometry and junction markers; ensure the weight net cannot be mistaken for a join with `operand1`. |
| Medium | Missing arrowheads make transfer direction less explicit on some nets. | `missingArrows=3`; validator FAIL/SHOULD entries. | Preserve direction cues while reducing duplicate width labels. |
| Medium | Repetition is not perfectly aligned despite identical lane modules. | `repeatMismatch=4`, `asymmetry=4`; repeated coefficient routes differ. | Repeated lanes should have matching symbols, pins and local route geometry where the circuit is symmetric. |

The image suggests the 16-bit weight and operand lines approach or cross near `mul1`; a visual crossing is not a junction by itself. The current evidence does not establish a short, and the route data alone does not identify an intersection with `operand1`.

## Reproduction / limitations

No generation command was stored in the artifact manifest, and `source_commit` is null. The artifact files reproduce the validator result and route geometry, but cannot independently reproduce the original run. The validator JSON is status `FAIL` with one MUST failure (LAY-002), two SHOULD failures, 30 manual checks, 75 unimplemented checks and 21 missing-input checks; this is not an overall correctness approval.

No engine or sample changes were made. A meaningful next review needs a newly generated candidate with a recorded source commit and command, followed by independent visual review and exact net/junction endpoint inspection. Retrying the same placement parameters without a new hypothesis is not justified.
