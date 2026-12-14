# Softmax 4-lane candidate review

Status: **placement blocked; no diagram or visual-quality judgment**. The fixture is synthetic and not a golden design.

## Provenance and reproduction

- Engine: detached snapshot `245352ee2d22ec7e49dfdb8d91809942fcfbdb34` (`feat: per-module plans in Layout Plan`), from Claude branch `harness-v0.12-view`.
- Input revision: `smx4x64-v1`; 65 instances, 102 Nets, 12 top-level ports; 4 functional groups.
- Circuit IR SHA-256: `C2487D834FD61C685DFB4882AE11AE288534EA9A2EC0E9BC00A2BDF7C2626D74`.
- Operations SHA-256: `587CFE6FF1CE2E79E098DEE00B455B6B3E9CC040FA50AF1AB2F48FA5842426DE`.
- Targeted independent topology check: `node samples/astra/softmax-4lane/check.mjs` → `PASS_TOPOLOGY_ONLY` (300 endpoint declarations covered, widths/directions/member mappings checked).
- Engine command:

```powershell
node harness/cli.js generate `
  C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\softmax-4lane `
  C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\softmax-4lane\artifacts\candidate-245352e `
  --auto
```

- CLI result: exit 1, `FAIL: no feasible placement`; elapsed wall time was approximately 4 min 10 sec on the evaluation host.
- Only `validation.json` was emitted. There is no layout, SVG, PNG, manifest, operation overlay, or image review. All 206 rules are `NOT_CHECKED` because no candidate was rendered; 179 are MUST. This is not a validator pass and does not establish a circuit logic defect.

## Placement diagnostics

The CLI tried five basic variants and three structured candidates. The rejected routes were:

| Variant | Diagnostic |
|---|---|
| center | no automatic route `selected_score2` |
| right | no automatic route `exp_value3` |
| fold | no automatic route `sum_pair_1` |
| grid | no automatic route `rowmax_previous` |
| columns | no automatic route `selected_score0` |
| structured, spread false | no automatic route `exp_read_a1` |
| structured, spread true | no automatic route `exp_read_a1` |
| structured, pitch 48 | no automatic route `exp_read_a1` |

The error identifies the Net whose route could not be completed, but does not expose the exact obstructing object or a placement-versus-routing conflict explanation. Repeated failure at `exp_read_a1` across all three structured candidates is a useful reproduction point. Since there is no rendered image or independent connectivity readback from the engine, this result is a **feasibility failure only**.

## Circuit topology represented

The fixture has four parallel score/exp/normalize lanes; two banks of four striped score SRAMs and two banks of four striped exponent SRAMs; a four-input max tree and banked row-maximum feedback; four score-difference and piecewise-linear exponential lanes; a balanced sum tree and 22-bit accumulator with banked completed denominators; four divider lanes; held probability outputs; and separate capture/max, exponent/sum, and normalize/retire controllers. The row is 64 values, accepted four at a time for 16 beats. The proposal models overlapping stages only across distinct row banks.

This is substantially more than a list of processing stages, but the full design remains a synthetic proposal. In particular, PWL table coefficients/error, exact controller state, divider latency and cycle-accurate bank ownership remain unresolved in [`spec.md`](../../spec.md). The topology checker proves the authored graph is internally connected; it does not prove the graph is a correct implementation of a Softmax RTL design.

## Follow-up request to the harness

Severity: **High — complex-circuit generation blocker**.

1. Reproduce this exact IR and report the first blocking obstacle for failed routes, including the conflicting block/route segment and which candidate/phase owns it.
2. Generate at least one fully routed candidate without sample-specific coordinates while preserving all 65 resources and 102 Nets; the current topology check must still pass.
3. Emit the standard base PNG and the four operation overlays (`CaptureMaximum`, `ExponentiateAccumulate`, `NormalizeRetire`, `ConcurrentRows`) with unchanged base geometry.
4. Validate the image against the same IR for every endpoint, width and buffer-bank mapping; visually review the PNG for row-bank ownership, shared max/denominator state, reduction structure and lane ordering.
5. Record generation time and compare it on the same host against the current ~4m10 blocked baseline. Do not trade away information or relax Hard Gates to get a render.
6. Re-run the same sample on at least one different repeated/shared topology (L2, DMA, NoC or Vector MAC) before treating the fix as generic.

This request belongs with root-cause tracking in [Issue #32](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/32). No engine code was changed by this evaluation.
