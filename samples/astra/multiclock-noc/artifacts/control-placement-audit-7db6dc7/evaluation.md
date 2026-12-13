# NOC3 control-resource placement audit

Status: source-and-layout evidence audit; no harness implementation changed.

## Reproduce

Run from the repository root:

```powershell
node samples/astra/multiclock-noc/artifacts/control-placement-audit-7db6dc7/audit.mjs
```

The script reads the saved proposal IR and NOC3 `layout.json`, then writes `audit.json`. It reports input hashes and each resource with no incident visible `data`, `address`, or `bundle` net, together with its hidden control-net relations and placed rectangle.

## Finding

The saved IR declares 20 data Nets, 72 control Nets, 1 clock Net, and 3 reset Nets in NOC3. The layout has 23 route entries for 20 unique Net IDs. Ten resources have no visible datapath incidence, but each is connected to 3–13 control Nets. All ten have the exact same top-row `y = -363 px` in the saved placement.

This behavior matches the candidate source at commit `7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8`: `model.js::visible` permits data/address/bundle only; `placer.js::edgesOf` builds its graph from `top.nets.filter(visible)`; `structuredPlan` derives `connected` and `isolated` from that reduced graph and places `isolated` nodes in the header row. The hidden control graph therefore cannot pull an arbiter near its request/grant logic, a credit counter near its arbiter, or an ingress credit-return block near its FIFO. This is a direct implementation cause for the isolated control strip in this NOC3 output, not merely a stylistic hypothesis.

The renderer also emits long hidden-control relationships in footer text; hiding wires is not currently equivalent to retaining control relations as placement-only constraints. Separately, the candidate's saved operations file is empty, so this finding does not establish any simulation-to-IR binding.

## Generalizable implementation request

Preserve all typed Circuit IR relations for planning. Give the planner a separate relation graph or typed placement constraints, distinct from visible routed nets. Use local control dependencies to cluster/tether control resources with their affected FIFO, selector, credit state, grant logic, and data-path endpoint. Model truly global clock/reset/fanout nets as shared/global constraints so they do not collapse the layout into a hairball. The normal datapath renderer may still suppress control wires; a Control View or Operation Overlay can reveal selected relations without changing base coordinates. Add a layout regression on this NOC3 fixture and at least one non-NoC fixture (Cache/DMA/AXI) that checks placement relations independently from rendered route presence.

Acceptance must show a rendered base image with control resources adjacent to their actual datapath targets, bounded width/whitespace, no overlap, and unchanged Circuit IR endpoint sets. A hidden-wire/placement-only relation must never become an electrical connection or be counted as a visible route.

## Scope limits

This audit proves how one saved candidate layout was formed and verifies its coordinates against that fixture's IR. It does not claim the synthetic design is protocol/RTL correct, that a better visual result has already been generated, or that all harness versions behave identically.
