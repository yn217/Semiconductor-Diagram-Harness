# dma2-v2-r2: response to the circuit review

Source: docs/circuit-review-dma2-l2c.md section 1.3. r1 (`examples/dma2-v2`, `examples/build-dma2-v2.js`) is unchanged. r2 is not independently reviewed yet; status below is "fixed in the IR by the author", not "verified".

Conventions added to the IR (CSC-001, CSC-007): every FIFO has `push`, `pop`, `full`, `empty`; full=1 means no space, empty=1 means no data, gnt/v/strobes active-high. External AXI READY and R/B ready are not modelled (R/B space reserved at issue; memory accepts granted AW/AR/W); this is stated in the circuit assumptions.

| Finding | Change in r2 | Ids | Status |
|---|---|---|---|
| D-1 | Burst-complete bit gets a clear: drain pop strobe plus slot clear it. | `Rob:valid` ports `clr`,`clv`; nets `Rob:rslot` (to `rob.rslot` and `valid.clr`), `Rob:pop` (to `order.pop` and `valid.clv`) | fixed |
| D-2 | Chosen option: Issue stops after the last burst of a descriptor and resumes only on status done. No data AW/W of the channel is outstanding while the status AW/W flips `wbsel`; W-follows-AW holds via top w_ord. Status AW/W also get grant return and accept strobes. `acc` therefore only holds one descriptor. Throughput cost documented (no descriptor overlap per channel). | `Issue:ictl` input `dne`; nets `Retire:dne`, `Chan:dne`, `Chan:ags`, `Retire:sgnt`, `Chan:was`, `Retire:swadv`, `Retire:awreq`, `Retire:wreq`, `Retire:wbsel`, `Chan:awsel` | fixed (with throughput cost) |
| D-3 | `w_ord` gets an input (granted channel `gch`), `full` into `aw_arb.hold`, depth 16 = max outstanding AW (8 per channel, status only when none outstanding). | `DMA2V2:gch`, `awpush`, `awhold`, `wsel`, `wemp`, `wlast` | fixed |
| D-4 | `dq` pop from Issue (`ld`), empty to Issue (`ce`); `pick.stall` into `ictl` which gates `go`/`en` (ctx, pack, slot alloc, AR FF); ctx has load select `sel`=`ld`; Fetch `run` has `got` from the assembler and `full` from `dq`; ticket queue full OR (`hor`) into Issue hold; AR FF busy blocks go; skid/dbuf full chain to `drain`. | `Issue:ld`,`stall`,`go`,`en`,`ce`,`hold`; `Chan:dqe`,`ldp`,`dfull`,`dv`,`hold`; `Fetch:dvn`; `Rob:sfull`,`se`,`spop`,`bv`; `Chan:stall` | fixed |
| D-5 | Arbiters return grants (`ar_arb.g0/g1`, `aw_arb.g0/g1`), take request valids; loser's AR FF/ticket stays until grant. Channel-level `arpri` (descriptor over data) drives `armux.sel`; `awpri` (status over data) drives `awmux.sel`; `ardec`/`awdec` route the grant to the selected source; W mux has per-channel valid and accept strobes. | `DMA2V2:arv0/1`,`arg0/1`,`awv0/1`,`awg0/1`,`wv0/1`,`wa0/1`; `Chan:arsel`,`awsel`,`dgnt`,`rgnt`,`agd`,`ags`,`wad`,`was` | fixed |
| D-6 | `split` computes first/last strobes (`strb`, 32 b), carried in `wtick` (now 96 b) via `tq`/`wq` to `wgen`. Alignment of src vs dst mod 16 B remains an assumption (no shifter). | `Issue:strb`,`wtick`; `WrGen:cnt`; assumption 3 | fixed |
| D-7 | Channel id is an instance parameter `chan_id` (0/1) on ch0/ch1 and a `cid` instance in Chan feeding fetch (AR ID), issue (AR ID), wr (AW ID), ret (status ID isDesc=1). | `Chan:cid`,`cidn`; `parameters` of ch0/ch1 | fixed |
| D-8 | `busy` from fetch/dq/retire into Csr `dec`; busy doorbell ignored and flagged (`ign` -> `sts`). `done` and `rdone/bd` layouts documented in assumptions. | `Chan:busy`,`bz`; `DMA2V2:bz0/1`; `Csr:busy0/1`,`ign` | fixed |
| D-9 | Slot buses carry strobes: `free` (set `av`, clear `rv`), `seen` clear `clv`, `valid` clear `clv`. `rdone`/`bd` carry a valid bit in the field. | `Issue:go`,`rv`; `Retire:rv`; `Rob:pop` | fixed |
| D-10 | Label now matches a net: priority implemented by `arpri`. | `Chan:arpri`, `arsel` | fixed |
| D-11 | Handshakes now exist in the IR for FIFOs; drawing legend note is a drawing task, not changed here. | - | not in scope (DRAWING) |

Source classification: see `understanding.md` (reviewer's (a)/(b)/(c) table). Unresolved/assumed: AXI READY not modelled; zero-length descriptors; error abort; the throughput cost of D-2.
