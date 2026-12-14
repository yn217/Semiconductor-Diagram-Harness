# MCS1 multi-clock NoC recheck on main-derived evaluator

Date: 2026-12-13
Evaluator commit: `65fc3ea` (main-derived from `8a59010b66d24c9a681e4c7a4c39b48729492add`)
Harness CLI version: `0.10.0`; Node `v24.18.0`
Circuit revision: `mcs1-hierarchical-proposal-0.1`
Circuit SHA-256: `49f6e354aa6c2da24ec9bd01ea94526eea23aa9d103f548327c7376f1f9e3515`

## Result

**FAIL before rendering: no feasible placement. No current-main image is available for visual approval.** This is a recheck of the same circuit hash that rendered under candidate `7db6dc7` (previous review at `samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/`). The older image is not an output of the current CLI and cannot be used to claim current rendering success.

The CLI failed all 21 candidates. Initial candidates report no route for `local_in_vc1_data` or `local_out_vc0_data`; structured variants repeatedly fail on `host_rx_data`, with one `node overlap HostBridge host_if` attempt. The only new output is this run's `validation.json`; no SVG, PNG, layout, or manifest was emitted.

## Reproduction

```sh
node harness/cli.js generate samples/astra/multiclock-noc samples/astra/multiclock-noc/artifacts/candidate-main-65fc3ea --auto
```

Expected result: nonzero exit, `no feasible placement`, and no diagram image. The run's full candidate diagnostics are in [`validation.json`](validation.json).

## Comparison to the earlier rendered run

The previous `7db6dc7` render had one MUST boundary detour (`host_rx_data > host_if.rx_data`, 306 px versus 210 px direct), three SHOULD findings, and severe visual issues in the root, HostBridge, and NOC3 views. It also lacked operation views and was not protocol-approved. Current main-derived code no longer emits an image for this same IR, so this is a placement feasibility regression relative to that prior run, not a visual quality comparison.

The exact mechanism is unresolved. Current diagnostics expose failed Nets and attempted variants, but not the obstacle/terminal constraint that eliminated each route. Existing top-level NoC scope and contract limitations remain: the proposal is synthetic, N/E ingress and crossbar contention are incompletely exercised, and protocol assumptions are not approved. Do not call this a verified NoC or a golden sample.

## Follow-up acceptance

- Identify the blocking pin/obstacle/route constraints for `local_in_vc1_data`, `local_out_vc0_data`, and `host_rx_data` without modifying connectivity.
- Emit a current-main hierarchy overview and detailed HostBridge/NOC3 views, with an explicit overview/detail scope distinction.
- Independently read resource sharing, N/E/Local parallel paths, FIFO/credit flow control, clock-domain boundaries, and signal endpoints from the images, then reconcile with the IR.
- Preserve protocol limitations and add operation views only after the synthetic transaction contract is independently approved.
- Reproduce on another shared/repeated structure without per-sample coordinates; no route-weight-only or sample-specific coordinate patch counts as generic completion.
