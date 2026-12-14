# axi-xbar r2: changes against r1 (docs/36 section 3)

Review: docs/circuit-review-axi-noc5.md. Builder: `examples/build-axi-xbar-r2.js`. Inner nets are in module `Demux` (dm0, dm1) or `Mux` (mx0..mx2).

| Finding | Change | Nets / instances | Status |
|---|---|---|---|
| AX-1 select/stall misaligned with spill | Decode before the spill register, but the select is registered with AW (`awsp` gets `dsel`/`qsel`). The ID table, demux and FIFO read post-spill nets, so stall and select belong to the same beat as the data. Same for AR. | Demux: `awsel`, `awselq`, `awq`, `arsel`, `arselq`, `arq`; `awsp`, `arsp` | Fixed |
| AX-2 ID table has no target input | `idw`/`idr` get `sel` (target) and `fire` (counter +1 on the AW/AR handshake, after the stall); `aw`/`ar` taken from the post-spill net. | Demux: `idw.sel/fire`, `idr.sel/fire`; nets `awselq`, `awfire`, `arselq`, `arfire` | Fixed |
| AX-3 W FIFOs lack pop/empty; manager push at decode | Both W FIFOs have push, pop, head, empty, full. Manager side: push on the AW handshake (`awfire`), pop on the WLAST handshake (`wdone`). Subordinate side: push on the arbiter grant (`awfire`), pop on `wdone`. AW is blocked when the FIFO is full (`wfull`). | Demux: `wfifo`, `awfire`, `wdone`, `wfull`; Mux: `wfifo`, `awfire`, `wdone`, `wfull` | Fixed |
| AX-4 W cannot wait for AW | `wdemux` and `wmux` take `empty`, expose `done` (WLAST handshake); the mux also returns per-manager readiness `w_g` so a non-head manager's W is held. | Demux `wempty`, `wdone`; Mux `wempty`, `wdone`; top `w_g_s{s}_m{m}` | Fixed |
| AX-5 no VALID/READY | Not modelled per channel. The events that matter are explicit nets (fire, g/rdy, done, stall/full/empty), all active high. The limit is stated in assumptions and the spec. | assumptions; spec "r2 additions" | Not fixed on purpose: per-channel handshakes add no state the checks need and would double the control-net count |
| AX-6 join atomicity | Not changed. No read source states whether an R burst holds the join grant until RLAST. Instance detail marks it unspecified. The join `gnt` now feeds a pointer register. | Demux `rjoin`, `rgnt`, `rrr`, `rptr` | Not fixed: unknown (b), would be an invented rule |
| AX-7 RR pointer state | Pointer registers beside every arbiter and join, with the pointer fed back to the arbiter. Arbiters now return a per-requester grant (loser holds). | Mux: `awrr`, `arrr`, `awptr`, `arptr`, `awidx`, `aridx`, `aw_g{m}`, `ar_g{m}`; Demux: `brr`, `rrr`, `bptr`, `rptr`, `bgnt`, `rgnt` | Fixed |
| AX-8 flat module | Two sub-modules: `Demux` (x2) and `Mux` (x3), plus top `amap`. | top: `dm0`, `dm1`, `mx0`..`mx2`; groups `g_dm`, `g_mx` | Fixed |
| AX-9 hidden control nets | DRAWING item, not changed here. The W order nets (`w_g_s*`, `wsel`) exist as visible-capable control nets. | - | Not an IR issue |
| AX-10 spec text | No contradiction found by the reviewer; spec gets an "r2 additions" section. | specs/axi-xbar-r2.md | Done |

CSC status: CSC-001 FIFOs have push, pop, full, empty, all connected (script check). CSC-002 arbiters return per-requester grants and losers hold (`aw_g`, `ar_g`, `w_g`). CSC-003 no storage element has two writers without a select. CSC-004 ID table +1 on `fire`, -1 on `done`. CSC-005 stall and `wfull` act at the demux before the target accepts. CSC-006 select registered with AW. CSC-007 polarity in assumptions and instance details. CSC-008 each prose claim has a net (see traces in understanding.md section 2a). No automatic CSC validator exists in harness/; these are checked by hand and by a script outside the repo.

Counts: top 6 inst / 74 nets / 25 ports; Demux 15 / 53 / 30; Mux 12 / 34 / 21 (r1: 57 / 101 flat).
