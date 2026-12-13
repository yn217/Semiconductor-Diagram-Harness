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

## Isolated module diagnosis

The assembled Circuit IR was re-rooted at each child module (all definitions retained) to separate parent routing from child placement:

| Top module | Derived input SHA-256 | CLI result | Candidate result |
|---|---|---|---|
| HostBridge | `ab5562cd5bd63e3249482e37d22e1ff880698c19ba572e45489c2d343d3c94a5` | BLOCKED; diagram produced, harness commit `fce24d7b36ce1d4617d3b313121c8728094f5403` | 34 PASS, 30 NOT_APPLICABLE, 122 NOT_CHECKED; see [visual review](hostbridge-visual-review-2026-12-13.md) |
| NOC3 | `480b1d0f985ba726b1e594de96f289931c39c8b318c7e437851ac2c6038452e` | FAIL; no diagram, harness commit `fce24d7b36ce1d4617d3b313121c8728094f5403` | 15 `local_input_selected_data`, 3 `east_input_selected_data`, 1 `north_input_selected_data`, 1 `n_vc1_fifo_w_data` route failures; 1 overlap (`crossbar_3x3` / `north_route_decode`) |

Recreate either isolated input by copying the full IR and changing only its top module. For example:

```sh
node -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync('samples/astra/multiclock-noc/circuit.json','utf8'));c.top_module_id='HostBridge';fs.mkdirSync('runs/mcs1-isolation-HostBridge',{recursive:true});fs.writeFileSync('runs/mcs1-isolation-HostBridge/circuit.json',JSON.stringify(c,null,2)+'\\n')"
node harness/cli.js generate runs/mcs1-isolation-HostBridge runs/mcs1-isolation-HostBridge-output --auto
```

Replace `HostBridge` with `NOC3` and both run-directory names with `mcs1-isolation-NOC3` to reproduce the NOC3 result.

These results narrow the issue: parent-boundary routing is one failure, but NOC3 internals also exceed the current automatic placement/routing path. HostBridge renders as a data-only overview, yet remains blocked because 122 validator rules are unchecked and the view hides handshake, clock and reset paths. Neither isolated result is a full MCS1 acceptance.

## Scope and next acceptance evidence

The IR is a synthetic proposal assembled from typed parent/child maps. HostBridge adapters and NOC3 arbiters, route decode, credit banks, and crossbar are behavioral abstractions; independent protocol review is still required. The CLI failure therefore reveals a harness capability gap, not a validated circuit implementation defect.

To close this finding, regenerate from the same IR hash after the hierarchy-routing change, produce SVG/PNG and base layout, record Hard Gate results, and independently review the rendered image. If routing still fails, retain the candidate diagnostics and revise floorplanning/hierarchy handling before claiming a generated diagram. Keep protocol correctness, structural completeness, rule coverage, and visual quality as separate results.
