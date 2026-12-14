# Understanding: AXI4 crossbar, 2 managers x 3 subordinates

Written per docs/35 section 0.5 before the IR (`circuit.json`, built by `examples/build-axi-xbar.js`). Claims are tagged [S#] with the source list at the end. Items without a tag are my inference and say so.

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
