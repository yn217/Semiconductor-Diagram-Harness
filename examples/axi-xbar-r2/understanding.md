# Understanding (r2): AXI4 crossbar, 2 managers x 3 subordinates

Written per docs/35 section 0.5 before the IR (`circuit.json`, built by `examples/build-axi-xbar-r2.js (r1 kept in examples/axi-xbar)`). Claims are tagged [S#] with the source list at the end. Items without a tag are my inference and say so.

## 1. Purpose and what the designer wants to check

A crossbar lets several AXI managers reach several subordinates at the same time, as long as they use different subordinates. AXI has five independent channels, each with its own VALID/READY handshake: AW (write address), W (write data), B (write response), AR (read address), R (read data) [S4, S6]. A designer looking at the picture wants to check:

1. Per-channel paths: every manager reaches every subordinate on AW, W and AR (2 x 3 wires per channel); B and R come back the opposite way. The five channels must not be merged into one "bus".
2. Where the target subordinate is chosen (address decode at the manager side) and where managers compete (the subordinate side).
3. How W data follows AW order: W has no address or ID, so a FIFO of AW decisions steers it, on both the manager side and the subordinate side [S1, S2, S3, S5].
4. How responses find their way home: the crossbar prepends the manager index to the ID, and B/R are routed back by those top bits [S1, S3, S6].
5. How same-ID ordering is preserved: a new request whose ID is already in flight to a different subordinate is stalled [S1, S2].
6. Where unmapped addresses end (decode error slave) and where pipeline cuts (spill registers) sit.

## 2. Data flow and processing order

Write: manager issues AW (ID, address, burst attributes) -> manager-side address decoder picks the subordinate; ID table checks ordering (may stall) -> AW demux forwards to that subordinate's AW arbiter -> the arbiter picks one manager (round-robin), the crossbar prepends the manager index to the ID, output to the subordinate. In parallel the W route FIFO (manager side) and the W order FIFO (subordinate side) record the decision. W bursts then travel: manager W -> W demux (target taken from the head of the W route FIFO) -> subordinate W mux (source taken from the head of the W order FIFO) -> subordinate [S2, S3]. The subordinate returns B with the extended ID -> B demux at the subordinate side routes by the top ID bit -> B join at the manager side merges B from the three subordinates (and the error slave) with round-robin arbitration [S2].
Read: same shape with AR and R, without a W path; R returns beats with RLAST, and the ID table entry is released on the last beat [S2].

Parallel: independent paths (M0 to S0 and M1 to S1) run at the same time; read and write paths run independently. Shared resources where requests compete: each subordinate's AW and AR arbiter; each manager's B and R join; each W mux (serialised by AW grant order) [S1, S3, S5].

## 3. Components, why they exist, standard implementation

| Component | Why it exists | Standard implementation |
|---|---|---|
| Address decoder (per manager, AW and AR) | Pick the target subordinate from the address | One shared address map of ranges, `start <= addr < end`; higher rule position wins on overlap; map is a run-time input in PULP [S1]. fabrics uses a user function from address to slave number [S5]. |
| ID / counter table (per manager, write and read) | Keep ordering without reorder buffers: same-direction requests with the same ID must not go to different subordinates at once | Counters indexed by the low ID bits, each with in-flight count and the target port; stall if count > 0 and the target differs; count decremented on B or last R [S1, S2]. |
| AW/AR demux (per manager) | Steer one request stream to one of N targets | Select input held stable while the handshake is pending [S2]. |
| W route FIFO (per manager) | W has no ID or address; W bursts arrive in AW order | Target select pushed on each AW handshake, popped on the last W beat [S2]. fabrics has separate route-info FIFOs of 8 entries [S5]. |
| W demux (per manager) | Send the burst to the target at the FIFO head | Mux controlled by the FIFO head [S2]. |
| Decode error slave (per manager) | Unmapped addresses must still get a response with the right number of beats | PULP: internal error slave per slave port returning an error response (read data 32'hBADCAB1E) [S1]. fabrics: one slave must be designated as error slave and returns DECERR [S5]. Here: one error slave per manager (PULP style). |
| B / R join (per manager) | Merge responses from several subordinates onto one B and one R channel | Round-robin arbitration tree [S2]. |
| AW / AR arbiter mux (per subordinate) | Several managers compete for one subordinate | Round-robin arbiter [S3]; Xilinx PG059 uses a shared-address arbiter, round-robin among equal priority [S7]; fabrics supports fixed and round-robin [S5]. |
| ID prepend (per subordinate, AW and AR) | Responses need to know which manager to go to | Manager index prepended to the ID: width becomes `ID width + clog2(managers)` [S1, S3, S6]. fabrics does not append bits; it keeps route-info FIFOs instead [S5]. |
| W order FIFO and W mux (per subordinate) | W of the winning manager must reach the subordinate in AW grant order | Upper ID bits of each granted AW pushed into a FIFO (depth `MaxWTrans`); head selects the W source; popped at the last beat [S3]. |
| B / R demux by ID top bits (per subordinate) | Route each response to its manager | Response sent to the manager port indicated by the upper ID bits [S3]. The stripped ID goes back to the manager (inference: that is what makes the manager-side width 4 again, per [S6]). |
| Spill registers | Cut long combinational paths | Optional register stage per channel; recommended PULP mode `CUT_ALL_AX` adds them on AW and AR (latency 2 on those) [S1, S2, S3]. |

## 4. What to emphasise, what may be omitted

Emphasise: the five channels as separate paths; the 2 x 3 fan-out and fan-in per channel; the manager-side group (decode, ID table, W route FIFO, demux, join, error slave) and the subordinate-side group (arbiters, ID prepend, W order FIFO, W mux, response demux) as two mirrored sets (repetition); response paths running opposite to request paths; the ID width change 4 -> 5 at the subordinate port; the W steering by FIFO; spill registers as pipeline stages.

May be omitted from the drawing: control wires (select, stall, grant, address-map rules; present in the IR but hidden); VALID/READY pairs (not drawn); clock and reset; QoS, REGION, USER, LOCK, CACHE, PROT sub-signals (folded into the payload width); ATOP support and the atomic-load special case in the ID table [S2].

## 5. Unknowns and guesses

- Internal structure of the PULP round-robin arbiter and the exact B/R arbitration behaviour when responses compete is not detailed on the pages I read [S3]. Modelled as a switch labelled round-robin.
- The PULP docs I could read do not say where the error slave sits relative to the demux other than "internal per slave port" [S1]; the demux page does not describe it [S2]. Putting one error slave per manager next to the demux is my reading.
- The decoder taps the AW/AR before the spill register in my model. This is my guess; PULP's page does not state it.
- ID-table size, FIFO depths, outstanding limits and `FallThrough` are configuration values in PULP [S1]; I give no numbers. Manager ID width 4, 3 address ranges, data width 64 and the AXI4 signal widths (AW/AR = ID + 61, W = 73, B = ID + 2, R = ID + 67; USER omitted) are my parameter choices from the standard signal list [S6]. The 198-bit "rules" width is 3 x (2-bit index + 32 + 32); an illustrative figure, not from a source.
- I read secondary summaries of the AXI spec (Wikipedia, forum answers) and not the ARM specification text itself. "AXI4 has no write interleaving and W follows AW order" is stated by [S4] only as "WID removed in AXI4"; the in-order W rule is supported by PULP's FIFO design [S2, S3], not by a spec quote I verified.
- The AMD PG059 pages I fetched did not cover the decode error slave or register slices [S7].
- Xilinx SmartConnect and ARM CoreLink NIC documents were not read.

## Sources

- [S1] PULP axi_xbar: https://github.com/pulp-platform/axi/blob/master/doc/axi_xbar.md
- [S2] PULP axi_demux: https://github.com/pulp-platform/axi/blob/master/doc/axi_demux.md
- [S3] PULP axi_mux: https://github.com/pulp-platform/axi/blob/master/doc/axi_mux.md
- [S4] Wikipedia, Advanced eXtensible Interface: https://en.wikipedia.org/wiki/Advanced_eXtensible_Interface
- [S5] fabrics AXI4 cross-bar: https://fabrics.readthedocs.io/en/latest/axi4_crossbar.html
- [S6] Search results used for channel and handshake rules and ID ordering: https://en.wikipedia.org/wiki/Advanced_eXtensible_Interface , https://community.arm.com/developer/ip-products/system/f/soc-design-forum/43695/outstanding-transaction-in-axi4-protocol , https://circuitcellar.com/research-design-hub/design-solutions/understanding-the-amba-axi4-spec/ (search snippets only; not opened in full)
- [S7] AMD PG059 AXI Interconnect, N-to-M crossbar (SAMD) mode: https://docs.amd.com/r/en-US/pg059-axi-interconnect/N-to-M-Interconnect-Crossbar-Mode and https://docs.amd.com/r/en-US/pg059-axi-interconnect/Transaction-Arbitration (second is a search snippet)

## IR cross-check

Counts: 57 instances, 101 nets, 5 groups, 25 module ports. m = 0..1 (manager), s = 0..2 (subordinate).

| IR instance(s) | Implements |
|---|---|
| `amap` | Shared address map (section 3, decoder) |
| `m{m}_awdec`, `m{m}_ardec` | Per-manager address decoders, AW and AR |
| `m{m}_idw`, `m{m}_idr` | ID / counter tables, write and read; `done` input = B or R response seen |
| `m{m}_awsp`, `m{m}_arsp` | Spill registers (CUT_ALL_AX on AW and AR), manager side |
| `m{m}_awdemux`, `m{m}_ardemux` | AW and AR demux (ports o0..o2 = S0..S2, oe = error slave) |
| `m{m}_wfifo`, `m{m}_wdemux` | W route FIFO and W demux |
| `m{m}_bjoin`, `m{m}_rjoin` | B and R round-robin joins |
| `m{m}_err` | Decode error slave (one per manager) |
| `s{s}_awarb`, `s{s}_ararb` | AW and AR round-robin arbiter muxes; `gnt` = winner index |
| `s{s}_awid`, `s{s}_arid` | ID prepend (+1 bit manager index) |
| `s{s}_awsp`, `s{s}_arsp` | Spill registers, subordinate side (output of the mux) |
| `s{s}_wfifo`, `s{s}_wmux` | W order FIFO and W mux |
| `s{s}_bdemux`, `s{s}_rdemux` | B and R routing by ID top bit, index stripped |
| Groups `g_m0`, `g_m1`, `g_s0`, `g_s1`, `g_s2` | axi_demux side per manager; axi_mux side per subordinate |

Nets: `m{m}_aw/ar/w` are boundary inputs, `m{m}_b/r` boundary outputs; `m{m}_aw_s{s}`, `m{m}_ar_s{s}`, `m{m}_w_s{s}` are the 3 x 2 fan-out per request channel; `b_s{s}_m{m}`, `r_s{s}_m{m}` the response fan-in; `*_e` the error-slave paths; `s{s}_aw/ar/w` boundary outputs and `s{s}_b/r` boundary inputs; remaining nets are internal stages (`*_awq`, `*_awm`, `*_awx` ...) or control (`*sel`, `*stall`, `*gnt`, `amap`).

Researched but omitted from the IR, and why:
- VALID/READY handshakes: not drawn, and not modelled per channel (no width meaning); clock/reset omitted.
- Spill registers on W, B, R and at the demux-mux boundary: PULP says spill registers between demux and mux risk deadlock in the W FIFOs [S1]; CUT_ALL_AX puts them on AW/AR only.
- Atomic (ATOP) handling and its extra ID-table injection [S2]: out of scope for plain AXI4.
- W FIFO pop on WLAST: no WLAST tap is drawn (documented in assumptions).
- Default-master-port option and run-time map enable [S1]: not modelled; error slave only.
- `FallThrough`, `LatencyMode` alternatives, `UniqueIds`, `AxiIdUsedSlvPorts` false-conflict trade-off: configuration options, only mentioned.
- The fabrics variant (no ID prepend, route-info FIFOs) [S5]: the PULP structure was chosen.
- Not in understanding but in IR: none other than `amap`, which is the physical form of the "address map" parameter.

---
# r2 revision (circuit `axixbar2`)

Everything above is the r1 text. Where it conflicts with this section, this section wins. The IR is now: top `axi_xbar` (amap, `dm0`,`dm1` = module `Demux`, `mx0`..`mx2` = module `Mux`); Demux 15 instances / 53 nets / 30 ports; Mux 12 / 34 / 21; top 6 / 74 / 25. All 1-bit control nets are active high.

## 2a. Scenario traces (net-id sequences; IR-level, VALID/READY abstracted)
Names inside a module are written `dm0/awsel` (module instance / net). Top nets have no prefix.

T1. Write M0 to S2 (no contention, empty FIFOs)
1. `m0_aw` -> dm0: `aw` -> `awdec`, `awsp.d`; `awsel` -> `awsp.dsel`.
2. dm0: `awq`, `awselq` (select travels with AW) -> `awdemux`, `idw` (`awstall` = 0, ID free), `wfull` = 0.
3. `awdemux.o2` -> dm0 `aw_o2` -> `m0_aw_s2` -> mx2 `aw_i0` -> `awarb`; `awidx` = 0, `awptr`; `awm` -> `awx` -> `aw` -> `s2_aw`.
4. Grant: mx2 `awarb.g0` -> `aw_g0` -> top `aw_g_s2_m0` -> dm0 `aw_g2` -> `awdemux.g2`; dm0 `awfire` -> `idw.fire` (count +1) and `wfifo.push` (target 2 pushed from `awselq`). mx2 `awfire` -> mx2 `wfifo.push` (`awidx` = 0 pushed).
5. W: `m0_w` -> dm0 `w` -> `wdemux`; `wsel` (head = 2), `wempty` = 0 -> `w_o2` -> `m0_w_s2` -> mx2 `w_i0` -> `wmux` (`wsel` = 0, `wempty` = 0) -> `wm` -> `s2_w`; readiness `w_g_s2_m0` -> dm0 `w_g2`.
6. On the WLAST beat: dm0 `wdone` -> `wfifo.pop`; mx2 `wdone` -> `wfifo.pop`.
7. B: `s2_b` -> mx2 `b` -> `bdemux` -> `b_o0` -> `b_s2_m0` -> dm0 `b_i2` -> `bjoin` -> `b` -> `m0_b` and `idw.done` (count -1). RR: `bgnt` -> `brr` -> `bptr`.
Result: PASS. The W FIFOs push on the AW handshake and pop on the WLAST handshake; both nets exist.

T2. Read M1 from S0
`m1_ar` -> dm1 `ar` -> `ardec` -> `arsel` -> `arsp.dsel`; `arq`, `arselq` -> `ardemux`, `idr` (`arstall` = 0) -> `ar_o0` -> `m1_ar_s0` -> mx0 `ar_i1` -> `ararb` (`g1`) -> `ar_g1` -> `ar_g_s0_m1` -> dm1 `ar_g0` -> `ardemux.g0` -> `arfire` -> `idr.fire`. mx0 `aridx` = 1 -> `arid` -> `arx` -> `ar` -> `s0_ar`. Return: `s0_r` -> mx0 `r` -> `rdemux` -> `r_o1` -> `r_s0_m1` -> dm1 `r_i0` -> `rjoin` -> `r` -> `m1_r` and `idr.done` (count -1 on last R; RLAST is inside the 71 bits). Result: PASS.

T3. Both managers write S1 (contention, order)
1. `m0_aw_s1` -> mx1 `aw_i0`; `m1_aw_s1` -> mx1 `aw_i1`; both reach `awarb`.
2. Winner (say M0): `awarb.g0` = 1 -> `aw_g_s1_m0` -> dm0 `aw_g1`; `g1` = 0, so dm1 `awdemux` keeps holding AW (no `awfire` in dm1). `awidx` -> `awrr` -> `awptr` updates the pointer. mx1 `awfire` -> `wfifo.push` with `awidx` = 0. Output `awx` -> `s1_aw`.
3. W: mx1 `wsel` = 0, `wempty` = 0 -> `wmux` passes `w_i0`; `w_g_s1_m0` = 1 for M0, `w_g_s1_m1` = 0 for M1 (dm1 `wdemux` holds). On WLAST `wdone` -> `wfifo.pop`.
4. Next round M1 wins AW (pointer past M0): `aw_g_s1_m1`, dm1 `awfire` -> its FIFO push, mx1 `wfifo` push (`awidx` = 1). Then `wsel` = 1 -> `wmux.i1`.
5. B for each: `s1_b` -> `bdemux` -> `b_o0` -> `b_s1_m0` / `b_o1` -> `b_s1_m1`.
Result: PASS for hold, order, pointer and B routing. The exact pointer update rule is a design decision (c).

T4. ID-table stall
M0 issues AW id 3 to S0, then AW id 3 to S1 before the first B. dm0 `awselq` = 1 while `idw` holds id 3 in flight to target 0 -> `awstall` = 1 -> `awdemux.stall`; `awfire` stays 0, so no FIFO push. After B: `b` -> `idw.done` -> count 0 -> `awstall` = 0. Result: PASS (r1 could not express the target compare).

T5. W FIFO full
dm0 `wfifo.full` -> `wfull` -> `awdemux.wfull` stops AW; mx `wfull` -> `awarb.full` stops the grant. Result: PASS.

## 2b. Source classification (docs/circuit-review-axi-noc5.md, reviewer table)
(a) read and confirmed:
- Decode error slave per slave port; `start <= addr < end`; higher rule position prevails: https://raw.githubusercontent.com/pulp-platform/axi/master/doc/axi_xbar.md ("Each slave port has its own internal decode error slave module").
- ID counters stall a same-ID request to a different port; decrement on B / last R; W FIFO pushed on AW handshake and popped on the last W beat; "W bursts must be sent in the same order as AW beats" (this confirms W-follows-AW, previously unverified); B/R merged by a round-robin tree: https://raw.githubusercontent.com/pulp-platform/axi/master/doc/axi_demux.md
- Manager index prepended to the ID (width + clog2(managers)); W order FIFO holds the high ID bits, popped on the last beat: axi_xbar.md and axi_mux.md (same site).
- CUT_ALL_AX spill registers on AW/AR, latency 2: axi_xbar.md.
- The select is registered together with AW inside the demux: axi_demux.sv `i_aw_select_spill_reg`. This contradicts the r1 claim "decoder taps AW before the spill register"; r2 follows the code.
- fabrics variant (no ID append, 8-entry route-info FIFOs): https://fabrics.readthedocs.io/en/latest/axi4_crossbar.html
(b) cited, not read: AMD PG059 round-robin among equal priority; Wikipedia "WID removed in AXI4"; RR behaviour when responses compete; R burst interleaving at the join.
(c) own design decisions: one error slave per manager, 3 ranges, widths 64/32/4, FIFO depths, 198-bit rules, the fire/g/rdy/done abstraction of VALID/READY, pointer update rule, no W/B/R spill registers.

## 2c. Corrections to section 5 (Unknowns)
- "Decoder taps before the spill register" is replaced by the registered select (a).
- "W follows AW order" is now (a) per axi_demux.md.
- R burst atomicity at the join (AX-6) remains unknown (b).
- Still not read: ARM spec text, SmartConnect, CoreLink.
