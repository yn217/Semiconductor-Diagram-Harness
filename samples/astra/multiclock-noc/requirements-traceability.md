# MCS1 requirement-to-evidence matrix

**Status: proposal / partial reference-model evidence.** PASS below means only that the named scoped model assertion ran successfully. It does not imply RTL correctness, an accepted microarchitecture, or complete subsystem coverage.

| Requirement | Evidence | Current result | Remaining gap |
|---|---|---|---|
| MCS-R01 ordered delivery, reset epoch flush | OP01, OP03, common reset, OP07 | Partial pass in logical FIFO/Local loopback model | No full router integration; no stopped-clock reset-busy case; no N/E end-to-end transfer-order proof |
| MCS-R02 two VCs and per-VC capacity/isolation | OP02, OP07, OP09, OP10 | Partial pass in FIFO, crossbar, and separate ingress-credit abstractions | OP09 and OP10 are separate from the CDC/FIFO model; no complete queue hierarchy |
| MCS-R03 Local input selection and blocked-VC bypass | OP07, OP08 | Partial pass for HostBridge Local ingress | Multi-input router contention remains only in OP09’s separate abstraction |
| MCS-R04 Local output arbiter and `r2h` full isolation | OP02, OP07 | Pass for modeled HostBridge egress queue behavior | No composed arbitration with the full N/E/Local crossbar |
| MCS-R05 asynchronous clocks and Gray pointer synchronizers | OP01, OP03, OP04 | Pass for the logical FIFO model under deterministic edge schedules | No metastability/analog behavior; synchronizer implementation has not received independent review |
| MCS-R06 accepted read/write semantics and stable blocked head | OP01–04, OP07 | Partial pass for modeled queues | No selected physical memory macro or full N/E synchronous FIFO edge behavior |
| MCS-R07 common reset and synchronized release | common reset, OP03, OP04 | Partial pass | No stopped-clock release-busy negative case; reset not composed with OP09/OP10 router state |
| MCS-R08 unrelated N/E progress during Local stall | OP05, OP08, OP09 | Partial pass across separate vectors | No single run combines Local backpressure, N/E ingress queues, and complete multi-input arbitration |
| MCS-R09 blocked Local VC retains head while other VC progresses | OP02, OP07, OP08 | Pass for the modeled Local FIFO path | Does not establish the behavior of a production router adapter |
| MCS-R10 geometry-fixed operation overlays | None | NOT CHECKED | No Circuit IR, generated base layout, or operation overlay exists |
| MCS-R11 N/E ingress queues, credit return, 3×3 crossbar constraints | OP09 | Partial pass: 5,488 one-cycle request/availability combinations plus one multi-cycle contention vector | Not integrated with the HostBridge async queues; reset, queue push timing, and full credit trajectories remain open |
| MCS-R12 N/E input source credits and no-credit behavior | OP10 | Partial pass in isolated N-input, two-VC model | Not coupled to OP09 arbitration or all N/E ingress instances |

## Acceptance evidence status

| Acceptance item | Result | Evidence/gap |
|---|---|---|
| Independent protocol review | NOT CHECKED | No independent reviewer has accepted the Local adapter, N/E credit boundary, or selected output RR policy. |
| Router/VC boundary mapping | PARTIAL | `contract-v0.2.md` defines Local ready/valid and N/E credit semantics; complete parent/child port bindings are absent. |
| Full resource and Net inventory | PARTIAL | `hierarchy-boundary-map.json` maps 40 parent nets/86 endpoints. FIFO, HostBridge and ResetController child maps are audited; `noc3-internal-map.json` covers 24 instances/96 Nets/247 endpoints. Protocol behavior remains abstracted and the separate modules are not yet elaborated into one complete subsystem Circuit IR. |
| Combined event/cycle model | PARTIAL | OP01–10 cover selected isolated and composed paths; OP09/OP10 are not composed with the async FIFO model. |
| Invariants | PARTIAL | Local FIFO and selected N/E credit invariants are checked; full subsystem conservation is not. |
| Circuit IR and standard CLI views | FAIL | `circuit.json` passes nested module/endpoint inspection; standard auto generation fails with no feasible placement. No SVG/PNG/layout exists and all 186 rule results are NOT_CHECKED. See `generation-review-2026-12-13.md`. |
| Independent visual review | NOT CHECKED | There is no MCS1 rendered diagram to review. |

## Decision

MCS1 remains a useful synthetic design contract and model-development target, but it is not a complete complex-diagram sample yet. Do not report a generated diagram, Hard Gate pass, visual pass, or protocol acceptance. The assembled `circuit.json` passes nested structural inspection, but the standard auto placer/autorouter fails on hierarchical routes. Fix hierarchy-aware route planning, verify module-to-module behavior and resource counts, integrate protocol checks, then rerun the exact IR through the standard CLI and independent image review.
