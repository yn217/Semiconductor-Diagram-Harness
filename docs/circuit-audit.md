# Evaluation circuit audit: NOC5, DMA2, L2C

Scope: do the three Astra evaluation circuits reflect how such circuits are really built, or were they modelled from bullet lists and connectivity? Standard applied: docs/35-ai-layout-plan.md section 0.5 (survey the real circuit first; write `understanding.md`; map every IR resource to it; an IR written without that survey is a fixture, not evidence).

Inputs. These files are not on this branch. They were read from branch `harness-v0.12-view` (commit 1c23cd3): `examples/{noc5,dma2,l2c}/circuit.json`, `specs/dma2.md`, `examples/l2c/README.md`, `samples/l2c/full/review.md`, `docs/35-ai-layout-plan.md`. Each IR's `source` field points to `samples/results/<NAME>/spec.md` (present only on `astra/complex-evaluation`, not re-read here) and says "Synthetic design". No `understanding.md` exists for any of the three (checked in the `harness-v0.12-view` tree). By section 0.5 all three are therefore fixtures. `specs/dma2.md` is a 3-line stub; L2C's README only says the IR was copied unchanged.

Research limits. Search returned course handouts, papers and vendor docs, not the Dally & Towles book text or the OpenPiton RTL. Statements below marked (general) are textbook-level knowledge that I did not verify against a fetched page. Findings that rest on the IR alone are marked (IR).

## Cross-cutting findings

1. The IR kinds (`switch, fifo, register, compute, control, memory, module`) are structural only. `control` and `switch` boxes carry just a label and a `detail` string (e.g. NOC5/Ingress `pick` = "Input RR"). The arbitration, allocation and state-machine content that defines these circuits is not representable, so it is collapsed into one `control` box each. (major, all three)
2. DMA2 and L2C top modules have `ports: []`. Their external interfaces (AXI, upstream requesters, memory side) are absent; FIFOs stand in as dead ends (details below). A designer cannot read the interface from the diagram. (major)
3. There is no field for pipeline stage, packet/transaction lifetime, per-entry state, or protocol. Widths and kinds are modelled well; behaviour is not.

---

## 1. NOC5 (5-port, 2-VC mesh router)

### 1.1 What a designer expects
Canonical input-queued VC router (Dally and Towles; MIT 6.5900 handout; Peh and Dally speculative router):
- Per input port: input buffers per VC with per-VC state (idle / routing / waiting-for-VC / active, assigned output port, output VC, credits).
- Route computation (RC) on head flits only; VC allocation (VA) per packet; switch allocation (SA) per flit; crossbar; credit return upstream; credit counters per output VC; 5-stage pipeline BW/RC, VA, SA, ST, LT, with VA and SA possibly speculative in parallel.
- Head/body/tail flit type handling: the output VC and crossbar path are held from head to tail.
Sources: https://csg.csail.mit.edu/6.5900/StudyMaterials/quiz2/handout16-router_architecture.pdf ; https://people.eecs.berkeley.edu/~kubitron/cs258/handouts/papers/dally-specmodel.pdf ; https://www.cl.cam.ac.uk/~swm11/research/papers/isca2004.pdf ; https://people.eecs.berkeley.edu/~kubitron/courses/cs258-S08/handouts/papers/express-vcs.pdf

### 1.2 Modelled well (IR)
- Module hierarchy NOC5 -> Ingress/Egress x5 (`iN..iL`, `oN..oL`) -> crossbar `x` (5x5, ports `headN..outL`, 64 b) and `sa`.
- Ingress: `ff` -> `demux` (VC) -> `q0/q1` FIFOs (4 x 64) -> per-VC XY compute `xy0/xy1` (target 5 b) -> `pick` -> `mux` -> `head`. Per-VC lanes grouped (`lane0`, `lane1`).
- Credit loop is real: `pop0/pop1` -> `ret` -> `backN` (2 b) upstream, and `creditN` (2 b) -> Egress `split`/`add0..cnt1..nz1` per-VC counters -> `ready` -> `permitN` -> `sa`. Counter update `delta = return - grant` is a faithful detail.
- Control nets `requestN` (10 b = 5 outputs x 2 VC, plausible), `acceptN`, `grantN`, `select` (15 b = 5 x 3 b) exist with widths.

### 1.3 Missing, collapsed, wrong
| # | Item | Where | Severity | Why it matters |
|---|---|---|---|---|
| N1 | VC allocation and switch allocation collapsed into one box `sa` ("Output RR"); no separable input-first/output-first allocator, no per-output arbiters, no output-VC-busy table | `sa`, nets `requestX`/`grantX`/`select` | major | The allocators are the hard part of a router and the thing a designer checks (fairness, critical path). A 5x5 crossbar with a single control box hides all of it. |
| N2 | No per-packet VC state or head/body/tail handling: no flit-type field, no "output VC owned by input VC until tail" lock | Ingress (all), `sa`, `grantX` | major | Wormhole/VC correctness depends on holding the route and output VC across body flits; IR implies per-flit arbitration only. |
| N3 | RC computes target from `peek` but there is no router coordinate/config source and no lookahead/route register; RC and VA/SA are not distinguished as stages | `xy0`,`xy1`, `target0/1` | minor | A designer cannot see where X/Y position comes from or the RC->VA dependency. |
| N4 | No pipeline-stage annotation (BW, RC, VA, SA, ST, LT) and `ff`/`pipe` are the only registers; crossbar traversal timing unknown | `ff`, `pipe`, `x` | major for a "complex circuit" benchmark | The pipeline is the first thing in the standard router figure. |
| N5 | Only one crossbar input per port (`headN`) fed by a 2:1 `mux`; input speedup/VC-per-crossbar-port tradeoff not shown; `x` is one `switch` with 11 ports | `mux`, `x` | minor | Acceptable design choice, but it should be explicit (it is an assumption). |
| N6 | Only 4 ports are mesh; `L` local port is identical to the others. Fine, but no injection/ejection difference | `iL`,`oL` | minor | |

### 1.4 Fit as benchmark
Best of the three: real credit-based flow control with per-VC counters and arbitration loops, 5x replication and VC lanes. But the allocators are a single box, so it tests layout of a regular fabric, not the difficult content of a router. To make it fit: (a) expand `sa` into VA (per output-VC arbiters) and SA (input then output arbiter stages) with a VC-state table; (b) add flit type and a packet-lock path; (c) allow instances to carry `pipeline_stage`; (d) add a `crossbar` instance with explicit select bus structure; (e) write `examples/noc5/understanding.md`.

---

## 2. DMA2 (2-channel scatter/gather DMA, 16 outstanding reads)

### 2.1 What a designer expects
Sources: PULP iDMA architecture (frontend / midend / backend, read-write decoupled transport engine, burst reshaper, write address only after read data when coupled) https://danielkellerm.github.io/iDMA/architecture/backend/ ; https://danielkellerm.github.io/iDMA/architecture/frontend/descriptor/ ; https://arxiv.org/pdf/2305.05240v2 ; Xilinx AXI DMA PG021 (descriptor chains, scatter/gather engine, MM2S/S2MM channels) https://docs.amd.com/r/en-US/pg021_axi_dma/Core-Overview .
- Control interface: CSR/doorbell, descriptor ring or chain, interrupt/completion.
- Descriptor fetch engine (AXI read of descriptors) and write-back of status.
- Per-channel address generation split into AXI bursts (4 KB boundary, max length), channel arbiter, read engine (AR channel, R channel with ID), write engine (AW, W, B), data buffer between read and write, outstanding-transaction tracking (ID allocation, reorder/completion), error handling.
- External AXI master ports with their five channels.

### 2.2 Modelled well (IR)
- Per-channel Issue/Stream/Retire modules (`a0,s0,c0` and `a1,s1,c1`): address loop `ctx/inc/left`, free-ID bitmap `free` + priority `pick` (8 slots), ticket queue `meta`, reorder buffer `rob` (8 x 264) with in-order drain `order/valid`, 256-to-128 downsizer (`pair/sel/phase`), skid buffer, completion scoreboard `seen/both/order/head` with slot release back to Issue (`release0` 3 b). This is a genuinely thought-through ID/slot lifecycle loop.
- Shared read arbiter `ar` (2 to 1), response demux by ID `rd`, `bd`; write arbiter `wa` ("lock pair", i.e. AW+W kept together).

### 2.3 Missing, collapsed, wrong
| # | Item | Where | Severity | Why it matters |
|---|---|---|---|---|
| D1 | No external interface: `DMA2.ports` is empty. `rq` (Read cmd) has only an input (`issue`), `r` (R beats) has only an output (`returned`), `wq` input only, `b` output only. The AXI master AR/R/AW/W/B channels do not exist; the loop through memory is cut | DMA2: `rq,r,wq,b`, nets `issue,returned,send,status` | major | The design is an AXI DMA but no AXI is drawn; a designer cannot check channel widths, handshakes, or ordering rules. FIFOs act as boundary stand-ins. |
| D2 | No descriptor fetch: `desc0/desc1` FIFOs are sourceless (output only). No descriptor fetch engine, no AXI read path for descriptors, no CSR/doorbell/interrupt. `done0/done1` have no sink | `desc0,desc1,done0,done1` | major | "Scatter/gather" is the headline feature; its engine is missing. Also no completion status write-back. |
| D3 | Read and write engines are merged into single switch+FIFO pairs; AR/AW burst splitting (4 KB boundary, max burst) is not present, `inc` is "+32 B" only | `ar,rq,wa,wq`, `Issue.inc` | major | Burst reshaping is a core DMA block (iDMA burst reshaper). |
| D4 | AW and W are one net `send` (176 b = packet) so W-before-AW / AW-before-W ordering and W data buffering cannot be seen; "lock pair" is only a label | `wa`, net `send`, `beat0/1` | minor | The spec's AW/W ordering is part of what designers verify. |
| D5 | No error/response path (RRESP/BRESP), no 4 KB or alignment check, no clock/reset or CDC | whole | minor | |
| D6 | Per-channel arbitration policy and outstanding limit (16) are not visible as a counter; limit arises from `free` 8 slots x 2 channels, which is implicit | `Issue.free` | minor | |

### 2.4 Fit as benchmark
Medium. The inner per-channel ID/slot/ROB loop is the best content found in any of the three, and a good feedback-loop test. The outer shell is missing: no ports, no descriptor engine, no AXI. To fit: add AXI channel ports and master-side instances (AR/R/AW/W/B), a descriptor-fetch engine with CSR, burst splitter, and give `rq/r/wq/b` real two-sided connections; add `understanding.md`. IR change: allow module ports to carry a `protocol` (AXI4 + channel) tag so the diagram can group channel bundles.

---

## 3. L2C (4-bank, 2-requester, 128 KiB, 2-way non-blocking L2)

### 3.1 What a designer expects
Sources: OpenPiton L2 (64 KB/slice, 4-way, 8 MSHR, 64 B lines; directory integrated; inclusive) https://personales.unican.es/vallejoe/Publications/Leyva%20-%20OpenPiton4HPC,%20Optimizing%20OpenPiton%20Towards%20High%20PerformanceManycores%20%20JETCAS'24%20(banner).pdf ; https://arxiv.org/pdf/2505.00962 (BlackParrot-BedRock coherence); RSIM cache manual (MSHR allocation stalls when write-back buffer is full) https://ditec.um.es/gacop/tools/rsim-x86/manuals/html/node106.html ; Kroft lockup-free caches and Hennessy and Patterson (general).
- Per bank: tag array, data array, state bits (valid/dirty/coherence), replacement state, lookup pipeline with SRAM latency, MSHR file with CAM and secondary-miss merge, write-back (victim) buffer, refill path with install into arrays, fill/lookup port arbitration, stall/backpressure when MSHR or WB buffer is full, hazard check of miss against pending writeback, bank selection from address bits, upper-level request/response, lower memory interface, coherence (snoop/invalidate/directory) hooks if shared.

### 3.2 Modelled well (IR)
- Bank structure is strong: `Arrays` has 2 ways of tag (256 x 26) + data (256 x 512) with set decode `split`, write steer, request align register `delay` (SRAM latency match); `Lookup` has `cmp0/cmp1`, way select, word mux, byte merge, victim PA; `Miss` has Line CAM, Allocator, Waiters table (8 x 416), read pack/queue; `Evict` victim hold + WB FIFO; `Install` has fill queue, ID decode, store merge, replay mux, wake. `update` arbitrates store vs refill writes (`store`/`refill` -> `commit`). MSHR free loop `release`/`done` and `slot` are present.
- Top: 2 requester FIFOs, `issue` 2 x 4 dispatch, `reply` 4 x 2, `mem` 4 to 1, `fill` 1 to 4, Mem Q and Return Q.

### 3.3 Missing, collapsed, wrong
| # | Item | Where | Severity | Why it matters |
|---|---|---|---|---|
| L1 | Top module has no ports: requesters `req0/req1` have no source, `out0/out1` no sink, `cmd` and `ret` no memory side. Bank ports `cmd`/`fill`/`rsp` exist but top boundary is cut | L2C | major | Upstream/downstream interfaces and protocols invisible. |
| L2 | No full/backpressure path: `reserve` (MSHR Allocator) has no "full" output, `Miss` has no stall to `probe`/`launch`/`issue`; WB FIFO full does not stall allocation (the known WB-buffer-exhaustion stall) | `Miss.reserve`, `Evict.fifo`, `Bank` nets | major | Non-blocking behaviour is defined by when it blocks; the IR can only show happy path. |
| L3 | Replacement and state: `Lookup.choose` "RR victim" has no replacement-state storage; dirty bit comes out of `choose` as `dirty` (1 b) but no dirty/valid array or bits stored in Arrays (tag is 26 b); no coherence state | `choose`, `Arrays.tag0/1` | major | Dirty/valid/LRU arrays are standard blocks; as drawn dirty appears from nowhere. |
| L4 | No miss-vs-writeback hazard check: new miss `read` and `writeback` arbitrated by `lower` "WB priority" but a miss to a line in the WB FIFO is not looked up | `Bank.lower`, `Evict.fifo`, `Miss.match` | major | Correctness-critical in real caches. |
| L5 | No coherence hooks (snoop/invalidate/recall/directory) and no L1 inclusion interface | whole | minor if the L2 is private, major for shared | Spec says "L2" but not which; unstated assumption. |
| L6 | Address bit inconsistency (IR only): `Arrays.split` "PA 15:8" selects 256 sets, but data is 512 b = 64 B lines, so line offset occupies PA[5:0] and the index should be PA[13:6]; bank select bits are not drawn as a compute | `Arrays.split`, `issue` | minor (likely wrong label) | Mislabelled bit ranges mislead designers. The spec was not re-read to confirm. |
| L7 | `retry` instance in Lookup is labelled "Miss record" and produces `miss` (208 b); no actual retry/replay of rejected requests exists | `Lookup.retry` | minor | Name/function mismatch. |

### 3.4 Fit as benchmark
Good structurally (deep hierarchy, 4x bank replication, many cross-module feedback nets) and the closest to a real design inside a bank. Weak at the boundary and on control: no stalls, no replacement or dirty storage, no coherence. Prior review (`samples/l2c/full/review.md`) lists 5 MUST fails and 76 unimplemented validators, so it is also not yet a clean visual benchmark. IR changes: add module port boundaries, a `stall/full` control convention on allocators, a `state` array kind (replacement/dirty/valid), and `understanding.md`.

---

## Top findings (summary)
- NOC5: (1) VA/SA collapsed into `sa`; (2) no head/body/tail packet lock or VC state; (3) no pipeline stage representation.
- DMA2: (1) empty ports, `rq/r/wq/b` dead ends so AXI is absent; (2) descriptor fetch/CSR/done are sourceless or sinkless; (3) no burst splitter, AW and W merged.
- L2C: (1) no top-level ports; (2) no MSHR/WB-full backpressure; (3) replacement/dirty state and WB-hazard check missing.

## Unimplemented validators / unresolved assumptions
- I did not re-read the `samples/results/*/spec.md` files (not on the branches I read). Where this audit says "spec says", it relies on the IR `assumptions` strings only.
- Research did not reach primary D&T or OpenPiton RTL; items marked (general) rest on textbook knowledge.
