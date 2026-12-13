# Designer log: dma2-v2-r2 (3 cold candidates, 4 rounds used, STOPPED: BLOCKED)

## Step 1 attribution (docs/35 4.5)
The previous plans examples/dma2-v2/plans/c1..c3 cannot be rerun on r2 (different IR, revision "dma2v2-r2"; rerun is REJECTED on circuit_revision and on g_axi overlap). The earlier blocker "no per-module plans, Chan unplaceable" is now addressed by the `modules` field: Chan plans are accepted and placed. A new blocker appears (below). Baseline: `generate` (auto) on r2 fails: "no feasible placement" (no automatic route hd0/aw0/aw1), so there is no auto render to compare with.

## Step 2 routing concept (written before placing boxes)
Understanding section 4: five AXI channels as separate buses on ONE shared master port; descriptor fetch AR/R with chain loop; slot-release loop; W order queue next to AW arbiter.
- CSR to channels: hd0/hd1 (address, 48 b) one bus per channel, from the CSR toward each Chan; csr_req/csr_rsp at the boundary on the opposite side of the AXI side. (kick/done/busy/irq are control nets and are NOT drawn, see findings.)
- AR (66 b) and AW (66 b) request buses ch -> arbiter; W (145 b) ch -> w_mux; R (136 b) r_dmx -> ch; B (7 b) b_dmx -> ch. 10 wide buses per channel pair must cross between channels and the AXI column; reserved channel space: c1 a 170 px vertical channel between Chan and column (plan `channels`), c2 500 px gap each side, c3 a horizontal band under the channels.
- W order: aw_arb.push/gch to w_ord to w_mux.sel is control, not drawn; w_ord is kept adjacent to aw_arb and w_mux in column order AR, AW, Word, Wmux, R, B (request half above response half).
- Descriptor fetch: inside Chan, fetch.ar and issue.ar merge at armux left of issue; R enters rsplit, desc R goes to fetch, data R to rob. Retire/WrGen/muxes sit below, AXI boundaries (ar, aw, w, r, b) at left/bottom so the busy middle is not crossed.

## Rounds (candidate runs; pre-flight REJECTED validation runs are not rounds)
Pre-flight (validation only, 4 REJECTED iterations, layer: skill/Executor): control ports and control-only boundary blocks are rejected ("no drawn connection"), but control-only instances (cid, arpri, ardec, awpri, awdec, wdec, bz, hor) still need positions and are drawn as unconnected boxes; group frames (g_axi, g_wr, g_rd) must not touch other boxes or boundaries; box widths (130..820 px) are driven by detail text, not known to the Designer without running (no size-query API).

| round | cand | level | change | status | MUST fails | saw | layer |
|---|---|---|---|---|---|---|---|
| 1 | c1 lanes (AXI column right, Chan pins right) | L5 cold | first full plan + Chan A | UNROUTABLE rtick (Chan issue->rob) | n/a (not rendered) | diag: issue.rtick and rob pins both mid-box; wires ar/rsplit/desc pass the gap | router/Executor (pin escape) |
| 1 | c2 mirror (ch0 left, ch1 right of centre column) | L5 cold | | UNROUTABLE w1 (top) | n/a | ch1.w must reach w_mux.i1 on far left side of an 820 px box | AI concept (pin side on wrong face) |
| 1 | c3 stacked band (pins down) | L5 cold | | UNROUTABLE rtick (Chan) | n/a | same as c1 | router |
| 2 | c1,c3 | L2 | rob.r top, rob.beat bottom | UNROUTABLE rtick again | n/a | no change | router (fix 1 of 2 for rtick) |
| 2 | c2 | L2 | w_mux.i1 right, o bottom, arbiters i1 right | UNROUTABLE r0 (top, r_dmx->ch0) | n/a | wires around w_mux box block the lane | AI concept (lane too narrow, channel_full) |
| 3 | c1,c3 | L3 | Chan rebuilt: rob directly below issue (g_rd), g_wr to the right | UNROUTABLE rtick again | n/a | pins at the same x, gap crossed by ar/ret wires | router (fix 2 of 2) |
| 3 | c2 | L3 | ch gaps 500 px | UNROUTABLE r0 | n/a | same | AI concept |
| 4 | c2 | L3 | channels aligned to w_mux height, column order kept | TOP ROUTED; UNROUTABLE rtick in Chan | n/a | top passes, Chan fails as before | router |

STOP: rtick (failed_net issue->rob, same cause) has used its 2 fixes (round 2 pin, round 3 placement) and a 4th placement still fails identically, so it is the same (net, cause) across three Chan structures. Per the budget, no further attempts. No candidate rendered; best-designer.png is not delivered (nothing RENDERED on the real IR).

## Missing APIs / findings (layers)
1. plan-result.json has no `routing_failure` (4.5): only {id, message}. cause, blocking_nets, region, demand/capacity missing; diagnostic.svg draws no blocker info beyond wires. I had to read the SVG. (Executor)
2. Control nets are not drawn and cannot be planned; control-only instances appear as isolated boxes (arpri, hor, bz, cid...). Understanding 4 asks for visible control nets (doorbell, grant, wlast, release, done). (Executor/skill)
3. rtick (16 b issue->rob, adjacent boxes, any placement) is unroutable: both pins are mid-box and wires crossing the issue/rob gap block it. Needs router capability (crossings/escape) or pin offset control; Designer cannot fix by placement. (router)
4. No box-size query: sizes depend on detail text (up to 820 px for w_mux) and on pin sides. Need an API or plan-apply `--dry-run` printing sizes. (Executor)
5. Group frames require contiguity; needed trial and error (g_wr vs g_rd).
6. 66 validators remain unimplemented (unchanged); nothing here is approved.

Plans: examples/dma2-v2-r2/plans/c1.json, c2.json, c3.json (Chan plan identical in all three: chanC).
