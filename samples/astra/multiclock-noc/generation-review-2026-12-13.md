# MCS1 automatic-layout attempt

## Input and reproduction

- Circuit IR: [`circuit.json`](circuit.json), revision `mcs1-hierarchical-proposal-0.1`
- SHA-256: `49f6e354aa6c2da24ec9bd01ea94526eea23aa9d103f548327c7376f1f9e3515`
- Harness commit: `4b78624f8c058b384d4658f2d7ace33dc222daf8`
- Command: `node harness/cli.js generate samples/astra/multiclock-noc runs/mcs1-structural-01 --auto`
- Structural assembly: `node samples/astra/multiclock-noc/build-mcs1-circuit.mjs` — schema and nested module/port/net inspection PASS.

## Result

**Generation FAIL — no feasible placement.** No SVG, PNG, operation view, or layout manifest was produced. The CLI wrote `runs/mcs1-structural-01/validation.json`; all 186 rule results are `NOT_CHECKED` because no layout exists. This is not a Hard Gate pass and not a visual judgment.

The placer/autorouter tried 21 candidates:

| Failure | Count |
|---|---:|
| No automatic route for top-level `host_rx_data` | 15 |
| No automatic route for `local_in_vc1_data` | 4 |
| No automatic route for `local_out_vc0_data` | 1 |
| Node overlap: `HostBridge` / `host_if` | 1 |

The leading failure is a 64-bit hierarchical host receive path. This points to a hierarchy-boundary / route-planning limitation on this multi-module case; the exact root cause needs layout-engine investigation. Retrying with more placement candidates alone is not accepted as a resolution. Before another generation attempt, inspect how a parent-boundary Net is routed through a module instance and how the path is reserved across hierarchy.

## Scope and next acceptance evidence

The IR is a synthetic proposal assembled from typed parent/child maps. HostBridge adapters and NOC3 arbiters, route decode, credit banks, and crossbar are behavioral abstractions; independent protocol review is still required. The CLI failure therefore reveals a harness capability gap, not a validated circuit implementation defect.

To close this finding, regenerate from the same IR hash after the hierarchy-routing change, produce SVG/PNG and base layout, record Hard Gate results, and independently review the rendered image. If routing still fails, retain the candidate diagnostics and revise floorplanning/hierarchy handling before claiming a generated diagram. Keep protocol correctness, structural completeness, rule coverage, and visual quality as separate results.
