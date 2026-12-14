# NoC5 v2-r2 on current main

Date: 2026-12-15  
Engine source: `bc7a0df27989780fc5cdf819390259f1b1c584b4`.  
Fixture source: `f956f409599e3a92c3ce2277abfef2a6a12e9a66`, revision `noc5v2-2`.  
Circuit IR SHA-256: `C10A0D479978F83AB2C7BA59B143A5DC6EC7808A393DD36A4B107FF2BBE3166A`. The circuit has 122 top-level Nets, five ports (N/E/S/W/L), and expands to 167 leaf resources / 522 Nets.

## Reproduction

```powershell
node samples/astra/noc5-v2-r2-target/verify-control-relations.mjs
node harness/cli.js generate samples/astra/noc5-v2-r2-target/source samples/astra/noc5-v2-r2-target/artifacts/current-main-bc7a0df --auto
```

The control endpoint fixture check passes for its 40 declared control Nets. Its own stated limits remain: no circuit-understanding approval, operation/timing verification, RTL equivalence, or visual acceptance.

The standard main CLI command exits `1` with **FAIL: no feasible placement** after 21 candidates. Routing failures include `xoE`, `xinE`, `xoN`, and `xinS`; nearly all structured variants fail `group overlap g_xbar va`. No SVG, PNG, layout, or manifest was produced. [`validation.json`](validation.json), SHA-256 `e2afc7ef479925ea3d290cc442af44a3865b35ebc38504262a5fa758236a3249`, leaves all 194 checks `NOT_CHECKED`.

## Interpretation and acceptance

This is an exact fixture replay on the stated main engine, not a reproduction of the user image. The source's known data/control structure and its control endpoint check are preserved. Since the run fails before rendering, there is no current-main visual-quality verdict. Earlier v0.12 candidate images and hand-authored candidate views remain separate evidence and cannot substitute for the production CLI run.

Current main therefore **FAILS the NoC5 generation gate**. The engine needs to fit the shared VA and crossbar groups without overlap and route the indexed per-port paths, then produce a render that preserves all source instances and Net endpoints. After that, image review must check input/output VC resources, crossbar paths, credit direction, and control-resource proximity. Keep the user-provided unprovenanced diagram's source-match status separate; its additional output-side FIFO symbols remain incompatible with this fixture if it claims to represent it.
