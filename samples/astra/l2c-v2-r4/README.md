# L2C v2 r4 evaluation input and method comparison checkpoint

## Source provenance

This fixture was copied byte-for-byte from `examples/l2c-v2-r4` on the Claude development snapshot `origin/harness-v0.12-view` at commit `7bbc388`, alongside its independent static review from `docs/circuit-review-r4-l2c.md`. The copied `circuit.json` SHA-256 is `851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a`. The review accepted r4 at the modeled-IR level; it is not simulation or RTL equivalence.

The top module has 24 instances and 110 Nets. The hierarchy has 86 instances and 303 Nets across seven modules. See [the source review](circuit-review-r4-l2c.md), [understanding](understanding.md), and [diagram concept](diagram-concept.md).

## Coordinate-free Diagram Plan

Reproduce:

```powershell
node samples/astra/l2c-v2-r4/build-overview-plan.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/l2c-v2-r4/overview-plan.json
```

`overview-plan.json` declares the top view purpose, four Bank2 instances as an ordered array, three other homogeneous arrays, nine indexed interface families, 66 hidden control Nets, and 14 singleton data/state Nets. `plan-validation.json` records 24/24 resource roles and 110/110 source Net coverage. This is a schema/source mapping pass only; the coordinate-free Diagram Plan is not accepted by production `plan-apply`.

## Method A — production automatic placement baseline

In the read-only linked worktree at `C:\Users\yuuna\.codex\worktrees\l2c-r4-baseline\Semiconductor-Diagram-Harness` (HEAD `7bbc388`), after `npm ci`:

```powershell
node harness/cli.js generate examples/l2c-v2-r4 runs/astra-l2c-r4-auto --auto
```

Outcome: **FAIL, no SVG/PNG**. The 53 search attempts primarily failed `no automatic route t_memwr`; other recorded failures included `t_b1rsp` and `t_b0mrq`, and the `comb` candidate family raised `Cannot read properties of null (reading 'pins')`. Full `validation.json` is copied to [`auto-validation.json`](artifacts/engine-baseline-7bbc388/auto-validation.json). This is one bounded baseline run, not an exhaustive route-algorithm comparison.

## Method C — one concept-led Layout Plan probe

`layout-plan-c1.json` is a manually translated coordinate plan based on the concept's vertical Bank-array intention. Reproduce in the linked worktree:

```powershell
node harness/cli.js plan-apply examples/l2c-v2-r4 examples/l2c-v2-r4/codex-layout-plan-c1.json runs/astra-l2c-r4-plan-c1-r2
```

Outcome: **REJECTED before routing/rendering**, with 37 geometry errors (12 block overlaps and 25 group-frame overlaps/intersections). Full `plan-result.json` and `diagnostic.svg` are in this directory. The Plan hash is recorded in the result. An initial attempt before placing visible boundary-port nodes was also rejected for eight missing boundary positions; that failed draft was not retained as a candidate.

A targeted read of the production `boxSize` function in `harness/layout.js` plus the same function called by `planapi.js` showed that width includes `width(n.detail || '', 11)`. On this exact source, measured boxes were:

| Resource | Measured box | Direct cause |
|---|---:|---|
| `issue` / Bank dispatch | 1784 × 34 px | Long behavioral prose in `detail` |
| `reply` / Response arb | 599 × 34 px | Long policy detail |
| `rs0`, `rs1` / response FIFOs | 903 × 34 px each | Long queue contract detail |
| `rp_issue` / RR pointer | 563 × 34 px | Long state description |

`docs/38-diagram-architect.md` §4 and §5.6 say long behavior explanation must not enlarge the box and should move to notes/metadata, but the examined `boxSize` implementation still sizes from raw `detail`. This creates the C1 overlaps before any route is attempted and is a concrete cross-layer mismatch. Do not shorten or mutate the accepted source IR to make this candidate pass; the display/model contract should separate concise visible text from behavioral detail while retaining the full detail outside the symbol.

The automatic baseline and C1 fail at different layers: A reaches routing and fails on `t_memwr`; C is rejected at symbol/group geometry because of oversized detail-driven boxes. This supports investigating resource-to-diagram text/dimension modeling alongside routing, rather than treating both failures as Router defects.

## Method B — direct SVG overview without the production placement Engine

`render-direct-overview.mjs` consumes the accepted r4 Circuit IR and the coordinate-free Diagram Plan, but authors SVG primitives and coordinates directly with no production layout/router. Reproduce with `node samples/astra/l2c-v2-r4/render-direct-overview.mjs`; the image, source Net map and limited geometry validation are under [`direct-overview-r1`](artifacts/direct-overview-r1/README.md).

The script represents 24/24 top-level resources and partitions 110/110 source Nets (30 indexed-family members, 14 singleton data/state Nets, 66 hidden controls). Those checks do **not** prove visible paths reach the correct endpoint pins. Independent blind image-only review **rejected** R1: the dispatch family stops at the array boundary, bank-select relations are not drawn, response direction is ambiguous, output routes are unclear, and long crossings/labels plus excess whitespace reduce readability. R2 reduced legend/label clutter and corrected its bank names, but the second blind review still rejected it because array-boundary bundles hide the individual bank mapping and admission branches remain difficult to trace. R2's exact blind findings are in [`review.json`](artifacts/direct-overview-r2/review.json). Neither SVG is a net-accurate schematic. Method B shows that bypassing the Engine alone does not solve the problem; it does not isolate whether the remaining cause is understanding, Diagram Planning, geometry implementation, or review iteration.

## Comparison status and remaining work

- Method C needs a compact symbol display contract, a fresh complete coordinate plan, successful `plan-apply`, and exact IR/endpoint/width geometry checks.
- Method A and C emitted no image, so the three methods still do not form a visual side-by-side comparison. Direct overview R1 and R2 failed blind readback; R4 passed as a macro-level architecture overview, and the later R7 direct-SVG overview also passed an independent blind image review. These reviews do not constitute user approval or a pin-expanded signoff schematic.
- The six focused interface detail sheets have blind visual passes; together with R7 they form an overview-plus-detail evidence set, but not a fully expanded control and implementation view.
- Compare representation variants (Bank Array macro, four Bank cards with indexed bundles, expanded per-Net detail) separately from geometry variants. Keep overview and implementation detail as a complementary view set, not a single ranking.
- For any next candidate, require exact source endpoint geometry checks and blind readback. Net partition coverage alone must not be reported as connectivity correctness.

## Focused detail view — Bank Request family

[`bank-request-detail-r1`](artifacts/bank-request-detail-r1/README.md) expands all four `issue.req[i] → b[i].req` Nets from this same IR. Targeted validation checks source/sink port definitions and directions, data kind, 200-bit width, exact endpoint anchors, resource-box overlap and orthogonal wire crossings. An independent blind image review passed the four matching Bank connections with no visible crossings. The same Bank geometry has now been used for Refill, Ack, Memory Read, Writeback and Bank Response detail sheets; all six focused interface views passed endpoint checks and blind image review.

## Indexed Bank interface detail set

Six focused views show Bank Request, Refill, Ack, Memory Read, Writeback and Bank Response with the same ordered Bank row geometry. Across the set they render 24 indexed Bank-facing Nets plus eight boundary/queue data Nets (32 displayed data Nets total). Each view records exact source Net IDs, endpoints, port directions and widths, route anchors, crossings, symbol overlap checks, and blind review tied to the PNG hash. They do not show the complete requester/control topology; the separate architecture overview remains rejected and must be corrected before the set can be treated as an accepted full diagram package.

The reproducible `plan-apply` path also requires staging the candidate file into the development worktree input directory:

```powershell
Copy-Item -LiteralPath C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\l2c-v2-r4\layout-plan-c1.json -Destination examples\l2c-v2-r4\codex-layout-plan-c1.json
node harness/cli.js plan-apply examples/l2c-v2-r4 examples/l2c-v2-r4/codex-layout-plan-c1.json runs/astra-l2c-r4-plan-c1-r2
```

The evaluation copy was downloaded from the Git blob with LF bytes (Git-blob SHA-256 `851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a`). The Windows development checkout is CRLF (SHA-256 `d8ea25ec0e457afb080f58da6c3f153adeb54c816b978d4c8ddeb051d3ca42a7`); `git ls-files --eol` reports `i/lf w/crlf`. The `plan-apply` result records the working-tree byte hash. This is line-ending conversion on checkout, not an IR-content change; source provenance should record both Git commit and byte policy.


`box-size-measurements.json` is produced by `measure-production-box-sizes.mjs`, which imports the exact `boxSize` and `project` functions from the development checkout, records its current commit's Circuit JSON bytes hash, and measures the five named resource boxes. Reproduce from the repository root with `node samples/astra/l2c-v2-r4/measure-production-box-sizes.mjs <path-to-development-worktree>` after its locked dependencies are installed.

## Latest independent-reviewed overview and control inventory

R2 and R3 overview candidates were rejected by independent blind image review. R4 was the first macro-level architecture overview to pass review. R7 is the latest reviewed direct-SVG overview: it shows the four-Bank array and six indexed interface families, resolves all family members against the exact source Net, endpoint ports and widths, and checks ten additional displayed data edges. It also checks the two rendered Bank-select routes for orthogonality and contact with their declared box edges. See [`direct-overview-r7`](artifacts/direct-overview-r7/README.md) for the image, hashes, validation and blind review. R7 is still a fixture-specific, hand-authored presentation; it is not the production placer/router, a generic Plan executor, a pin-expanded schematic, or a user-approved golden figure. Its reviewer passed the image specifically as a macro-level overview.

The 66 control Nets are inventoried in [`control-topology.json`](control-topology.json), reproducible with `node samples/astra/l2c-v2-r4/build-control-topology.mjs`. R7 draws only the two Bank-select control Nets; the remaining 64 are inventoried but not visualized. The inventory classifies every control Net exactly once and verifies endpoint ports, directions, kinds and widths. It does not draw or visually validate a complete control view. Readiness/backpressure, pointer feedback, most arbitration grants and Bank internals remain outside the overview/detail set. Hand-authored Plan-overview experiments also exist for DMA2 and NoC5, but this fixture's view contract has not been consumed by a shared executor on them. Production Engine/Router code remains unchanged.

## Operation-view coverage audit (r4)

The current operation narratives resolve uniquely to the r4 hierarchy but are not complete views. Reproduce with:

```powershell
node samples/astra/l2c-v2-r4/audit-operation-view-coverage.mjs
```

The audit found 97/97 Net IDs uniquely mapped across seven modules. Each scenario has only 0–8 of its steps visible in the R7 top-level overview; the remaining 2–14 steps are in child modules, and some scenarios require hidden control Nets. See [`operation-view-audit`](artifacts/operation-view-audit/README.md). It does not claim operation-image acceptance or validate ordered causality/timing. R4 still needs a machine-checked cross-hierarchy operation-view Plan and fixed-base overlays on relevant overview/detail sheets; older L2C-1 overlays use a different Circuit IR and do not satisfy this requirement.

## Current production CLI result (8a59010)

The accepted r4 source was also run through the current checkout's production CLI, from this branch whose merge base is main `8a59010`:

```powershell
node harness/cli.js generate samples/astra/l2c-v2-r4 samples/astra/l2c-v2-r4/artifacts/engine-auto-8a59010 --auto
```

Outcome: **FAIL, no SVG/PNG**. The preserved report is `artifacts/engine-auto-8a59010/validation.json`. Center/right/fold/grid candidates fail `t_b3mwb`; columns fails `t_memwr`; structured candidates reject on `g_front`/`rsv0` group overlap or `issue`/`bs0` node overlap. This current-main run confirms the r4 operation-overlay gap is not solved by the production automatic path: there is no newly emitted stable geometry to overlay. The direct R7 overview and direct Bank2 sheets remain separate artifacts, not production CLI output.
