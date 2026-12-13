# L2 concept Plan through current-main drawing Engine

Date: 2026-12-14
Repository base: `8a59010` (`origin/main`; evaluation branch merge-base)
Canonical input: `samples/astra/l2c-v2-r4/circuit.json`, SHA-256 `851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a` (L2C2, 24 instances, 110 Nets).

## Reproduction

```powershell
node --check samples/astra/l2c-v2-r4/prepare-current-engine-plan-probe.mjs
node samples/astra/l2c-v2-r4/prepare-current-engine-plan-probe.mjs
node harness/cli.js generate samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/repro-input samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/current-main-repro-r3
```

The output path must be new because the CLI preserves run artifacts and refuses overwrite. Expected result on main `8a59010`: `FAIL`, `no automatic route t_b2fill`, with no SVG/PNG. The captured deterministic CLI result is [`current-main-repro-r2/validation.json`](current-main-repro-r2/validation.json).

## What this probe passed into the Engine

The starting floorplan intent came from `layout-plan-c1.json`: vertical four-Bank column, upper refill ingress, left requester admission, right memory resources, lower response egress. The probe made a derived view input without editing the accepted source file:

- Removed 86 optional per-instance `detail` strings from the render input; retained their full values in `repro-input/metadata-sidecar.json`.
- Preserved Circuit IR electrical topology and logical group membership. The preparer computes the same topology SHA-256 before/after: `898ba00c49181053646f9cdbcd76cd844ccece086f1348babdfa39f6a465147d`.
- Hid only the rectangular frame for `g_lower` (Memory side), because its members lie on both sides of the central Bank column. The logical members remain in the Circuit IR.
- Kept all 32 concept coordinates (24 resources plus 8 visible boundary ports), assigned 82 visible port sides/orders from C1, and enabled the current Engine's orthogonal auto-router.
- Moved response egress south by 700 px and shifted Fill demux west to test channels around the repeated Bank obstacles. Full detail prose remains in the sidecar.

The CLI accepts this placement and begins layout, but fails on `t_b2fill`. It emits no image, so there is no visual-quality verdict and no blind image review for this arm. This result does not prove that a different floorplan cannot route; it proves this concrete concept-to-placement attempt remains route-infeasible on this Engine.

## Interpretation

The probe isolates multiple handoff gaps rather than one “bad router” cause. The raw accepted IR's long prose in `detail` expands display boxes and causes overlaps before routing; the placement schema itself has no view-level label/detail override. The display-only derivative clears those early overlaps without changing Net/port topology. The one enclosing `g_lower` rectangle also conflicts with the desired geometry around the Bank array, requiring the view to suppress or split a logical group frame. After those issues are bypassed, independent Bank refill routes still exceed the current routing feasibility for this candidate. The Diagram Plan's indexed interface bundling cannot be sent to production Engine as an abstract bundle trunk; the engine still receives individual Nets.

These findings support a Diagram Architect → Visual Planner → Executor boundary, but they do not demonstrate autonomous Agent planning. The C1 coordinates were hand-authored and this probe uses targeted view transforms. They also do not justify replacing the source Circuit IR or hiding logical groups globally.

Next required work: a general view adapter that separates concise visible labels from engineering metadata; allows group frames to be split/omitted per view while retaining group membership; passes ordered array and bundle-member maps to an Engine that can reserve shared trunks/taps; and returns routing-capacity diagnostics to the Visual Planner for structural replanning. Compare the resulting PNG to direct R7 and require independent image readback plus endpoint/width checks.


## Targeted router diagnosis: two refill routes

A four-waypoint explicit route was added for `t_b2fill` while leaving all other Nets to the current auto-router. The Engine accepted that path and proceeded to fail later at `t_b3fill`. A second four-waypoint route was then placed on a separate channel for `t_b3fill`; the Engine accepted both and proceeded to fail later at `t_b1req`. Reproduce the two-route probe from a fresh copy with:

```powershell
node samples/astra/l2c-v2-r4/prepare-current-engine-plan-probe.mjs
node samples/astra/l2c-v2-r4/add-explicit-fill-route-probes.mjs
node harness/cli.js generate samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/repro-input samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/current-main-explicit-fills-r2
```

The exact endpoint anchors and independent waypoints are in [`explicit-fill-route-probe.json`](explicit-fill-route-probe.json); the captured run is [`current-main-explicit-fills-r2/validation.json`](current-main-explicit-fills-r2/validation.json). `findRoute` in `harness/router.js` enumerates candidates with at most three intermediate waypoints. These accepted refill paths each have four intermediate waypoints (four orthogonal bends). This establishes that the selected candidate geometry needs route complexity outside the current search shape for those two refill Nets, while the Engine accepts explicit paths that fit around the Bank obstacles and preserve Net separation. The next automatic failure (`t_b1req`) means this diagnostic did not yield a complete image.

The two source corridors cannot be drawn as an overlapping common electrical segment: the route validator treats the separate Net IDs independently, and would reject overlapping same-direction wires. A visual indexed-bundle spine therefore needs an explicit non-electrical grouping/expansion model; simply drawing one line and branching it would misstate the circuit. No SVG/PNG or visual verdict is claimed for this partial-route experiment.
