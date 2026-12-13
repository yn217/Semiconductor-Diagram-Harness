# MCS1 P1 recheck against upstream main

## Provenance and reproduction

- Renderer/harness source: upstream `main` commit `8a59010b66d24c9a681e4c7a4c39b48729492add`, checked out in an isolated detached worktree.
- Input: Astra evaluation branch `samples/astra/multiclock-noc/circuit.json`, revision `mcs1-hierarchical-proposal-0.1`, SHA-256 `49f6e354aa6c2da24ec9bd01ea94526eea23aa9d103f548327c7376f1f9e3515`.
- Command: `node harness/cli.js generate 'C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\multiclock-noc' runs/astra-mcs1-current-main-8a59010 --auto`
- Runtime: Node `v24.18.0`; runtime dependencies installed with `npm ci --omit=dev` in the isolated main worktree. No source or lockfile edits.
- Saved CLI validation output: [`validation.json`](validation.json).

## Diagram generation result

**FAIL: no feasible placement.** The CLI wrote only `validation.json`; no SVG, PNG, layout, view, or manifest was produced. All 186 rule results are `NOT_CHECKED`, so this run provides no visual-quality evidence and no hard-gate pass.

The 21 candidate failures exactly reproduce the previously observed distribution:

| Failure | Candidates |
|---|---:|
| No route for hierarchical `host_rx_data` | 15 |
| No route for `local_in_vc1_data` | 4 |
| No route for `local_out_vc0_data` | 1 |
| Overlap `HostBridge` / `host_if` | 1 |

The identical failure distribution on a newer main commit shows this gap remains open. The first obstacle is crossing the nested HostBridge `host_rx_data` boundary; the internal NOC3 VC1 Local path and output path also fail in their respective placement variants. Merely increasing layout-candidate count is not a resolution.

## Structural and behavioral evidence

- The same assembled IR has 7 module definitions and 239 Nets, with nested endpoint binding inspection previously passing. This proves structural assembly only, not protocol correctness or routability.
- The synthetic contract explicitly composes asynchronous HostBridge FIFOs with a 3-port, 2-VC router; this is a meaningful P1 system case containing queues, credit flow, backpressure, reset release and hierarchy.
- Re-ran `node samples/astra/multiclock-noc/event-model.mjs` on evaluation commit `2f21399d41c3b1d9960ac7e157f7d8b3ec34524d`. All eleven reported scenarios passed: OP01–04, common reset, OP05–10. OP09 enumerates 5,488 one-cycle request/availability combinations and six negative guards; OP07 composes the Local loopback with VC backpressure; OP08 composes Local stall with directional N/E forwarding.
- Model source SHA-256: `133fa9a0ea76e43a6d30ebffa2c63df135a9c435b64540af315253bf6672ddde`; contract SHA-256: `9dfd0635e364c4f5ac8b284b02b906c9e91a8cb7e0d880795fddad235b76fece`.

The model evidence is partial. OP09 router-cycle arbitration and OP10 ingress-credit behavior remain abstractions separate from the asynchronous FIFO model. Fairness under long/changing contention, stopped-clock reset-busy behavior, and full-subsystem conservation are not yet proven. The adapter, arbiter, route decode, and credit logic are proposed behaviors without independent protocol approval. Therefore, the model passing does not establish an approved NoC design.

## Visual and feature status

- A complete hierarchical system image still cannot be reviewed because no full placement is produced.
- HostBridge-only detail is not a substitute: prior review found data paths visible but handshake, clock, reset and substantial rule coverage absent.
- NOC3 isolated auto placement previously failed as well; this current recheck again confirms no full system route.
- Indexed Bundle, operation views, and geometry-fixed overlays cannot yet be meaningfully compared for the complete system.
- `BLOCKED/FAIL` is the correct result. Do not simplify away per-VC queues, credit paths, reset, or hierarchy to make the system render.

## Next acceptance evidence

1. Fix hierarchical planning/routing for `host_rx_data` and the internal Local VC paths in the standard engine, preserving the same IR hash and all endpoint identities.
2. Generate full-system Detail and Indexed Bundle views, including all host/router clock and reset boundaries, then save SVG/PNG/layout/manifest and rule report.
3. Show no omitted, shorted, or duplicated Nets and validate explicit per-VC Bundle index-to-bank/queue mapping.
4. Add a true composed router+ingress FIFO+CDC model for OP09/OP10, multi-cycle fairness and changing backpressure, reset with stopped-clock negative cases, and subsystem-level transfer/credit conservation; obtain independent review of the synthetic adapter/arbiter semantics.
5. Compare standard detail and bundle/corridor views on the exact IR; require topology and visual review in addition to metrics and hard gates.
6. Repeat the general routing/floorplan improvements on DMA, NoC, and Vector MAC before generalizing success.

## Decision

MCS1 remains a strong, explicitly synthetic system-level P1 probe. It is not a completed diagram sample, protocol reference, or golden. The latest-main rerun confirms the original layout blocker persists; the reference model provides useful partial behavioral evidence, while meaningful visual review still awaits feasible hierarchical placement.
