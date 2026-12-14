# Diagram concept: L2C r4 top level (docs/38 section 2)

Circuit: `examples/l2c-v2-r4` (accepted r4, understanding.md; benchmark scope in docs/circuit-review-r4-l2c.md section 9: not verified RTL, no memory READY, no error/coherence, no cycle claims, thresholds are the author's choice).

## 1. Purpose and reader
The reader is a cache designer. From one picture they must be able to trace, per bank: request (requester -> FIFO -> bank select -> dispatch -> bank), response (bank -> response arbiter -> response FIFO -> requester), memory read command, write-back, fill return, ack. They must see that the four banks are identical and that all banks share dispatch, response arbiter, memory read/write arbiters, fill demux and ack demux. Second view: one bank internal (hit pipeline S0..S3, admission as the only stall point, miss/MSHR, write-back, refill, the three one-port conflicts).

## 2. Views
V1 top (4 banks as boxes, 2 requesters, shared resources). V2 Bank2 internal (children as boxes). Not drawn here: Arrays/Lookup/MSHR/WbBuf/Refill internals, behaviour overlay, flow-control view. Absolute bar for V1: a designer can follow any one bank's req/rsp/refill/command from the image alone.

## 3. Candidate concepts (differ in representation, not coordinates)

### C1 Bank Array with an Indexed Interface Bundle
- Purpose: show "4 identical banks" as ONE thing. Abstraction: banks drawn as a stacked card (Bank[0..3]), one bank expanded to its interface (or to V2). Symbols: stacked card, shared-resource rectangles/slim demux. Bundles: front{req,full,rsp,rspe,rsp_gnt} and mem{mrq,mrqe,rd_gnt,mwb,mwbv,wb_gnt,fill,fillv,fqfull,ack} each drawn as one indexed bundle x[0..3]; members in a legend. Groups: front, response egress, memory side. Routing: one thick bundle line per interface per direction between the card and the shared block; members break out only at the shared block terminals (index = terminal row).
- Risk: per-net endpoints disappear into the bundle; the checker contract "every member has its own drawn ends" and tracing one net both need the breakout drawn; index-to-terminal mapping must be unambiguous. Weak for tracing bank k.

### C2 Banks in a row, shared blocks above and below (drawn first)
- Purpose: one bank = one column, so bank k is traceable top to bottom. Abstraction: four equal boxes at V1 (the expansion is V2). Symbols: FIFO, inverter (NOT), rectangles for dispatch/arbiters, slim vertical demux for fill/ack, small RR registers beside arbiters. Bundles: shaded band at each bank edge (front above, memory below) with member list. Groups: Admission (left), Response egress (right), Memory side (below). Routing: requests left to banks above, responses banks to right above, memory channels below; channel colours (request blue, response green, read command purple, write-back red, fill teal, ack orange).
- Risk: banks x shared blocks is a 4x4 crossbar below the banks; 40 memory nets cross. Mitigated only by colour and ribbons.

### C3 Staggered (stepped) banks, per-bank bundles fanning into shared resources
- Purpose: give each bank its own diagonal slot so shared blocks meet banks at different heights. Symbols as C2, shared blocks as tall slim bars in a staircase. Routing: staircase of channel lanes; each bundle leaves its bank at a step.
- Risk: each bank has four shared blocks (read, write, fill, ack), so crossings remain; long reading distance; "identical banks" is less visible.

### C4 (invented) Channel-first view
- Purpose: answer "what happens on channel X for all banks". Four horizontal lanes (read cmd, write-back, fill, ack), each a shared block at left with 4 indexed taps to bank columns; front-end the same way. Bundles per channel, not per bank.
- Risk: a bank is no longer one connected object; good as an additional View, not as the first.

### C5 (invented) Two pictures: front-end and memory side, bank as a collapsed card in both
- Purpose: split the crossbar across two pictures so each is traceable; the card shows the same indexed ports in both. Risk: reader must join two pictures (shared port names, legend). Next candidate if C2 fails the bar.

## 4. Box text (docs/38 section 5.6)
Name, function, key parameter only (e.g. "Bank 0 / 32 KiB, 2-way / MSHR 8, WB 4"). Details (head-of-line blocking, requester contract, RR pointer rules, polarity) are notes under the figure. Symbols per docs/38 section 7: no wide trapezoids; arbiters are rectangles; demux is slim with fixed width.

## 5. Choice
Draw C2 first: bank k stays one connected column (what the reader asks about) and the front/response sides are clean. Expected failure: the memory-side crossbar. If C2 fails the absolute bar there, move to C5 or use C1 for the memory side, not more wire tweaks.

## 6. Revision after review (C5 chosen)
The reviewer saw that C2 on one sheet fails the bar on the memory side (wires over the banks, along the demux edge). Choice among C5, C1 and new ideas, decided at view level first:
- C1 (indexed bundle) rejected for now: it hides per-bank nets, which the reviewer requires to stay identifiable, and needs a bundle-to-net checker before it can be trusted.
- C5 chosen: sheet 1 (front.svg) keeps what worked (requesters, dispatch, response path, banks with front pins). Sheet 2 (mem.svg) holds only the memory side: banks as a column showing memory pins in the order read / write-back / fill / ack, shared blocks as a column in the same order, block terminals grouped by bank, so most of each bank's group runs to one block. Each sheet states what the other holds. Every IR net is on at least one sheet (direct/union-check.mjs: 110/110, negative test fails as expected).
- No bundle is drawn in the new sheets (so no bundle-to-net claim exists); the old shaded bundle bands are gone.
- Bank view: Admission kept as one block; routing bounded to the content area so status wires no longer circle the sheet.

## 7. Revision 2: representation of the per-bank repetition (sheet 2 and the Admission hub)
Problem found by review: sheet 2 (mem.svg, C5 version) still drew 40 per-bank nets of 4 identical banks individually between a bank column and a block column; after pin reordering and the sheet split it is still a 4 x 4 crossbar to trace. Same approach is not tried again; the REPRESENTATION of the repetition changes. Candidates (rounds/r3-mem-crossbar.png is the failed baseline):

- R1 Indexed bundles at both ends: one stacked Bank[0..3] card, one thick bundle line per channel and direction to the block, slice labels x[k] at both ends, members in a table. Predicted weaknesses: the per-net endpoints disappear into the bundle (the reader cannot follow bank 2's grant without decoding the table); opposite-direction members must be drawn as separate lines or the grant is lost; the break-out at the block is again a fan of 4 x 3 wires, only shorter. Needs the bundle checker to be trustworthy.
- R2 One representative bank expanded plus a k = 0..3 array: Bank 0 drawn with all memory wires to the blocks, banks 1..3 as stacked ghosts with index labels. Predicted weaknesses: nets of banks 1..3 are not drawn, so either they are claimed by "same as bank 0" (not a drawn net per IR) or they need their own wires (the crossbar again); the shared blocks still need 4 terminals per channel.
- R3 Per-channel panels (chosen): four panels (read command, write-back, fill return, ack). In each, the shared block is drawn once with its four per-bank terminals, and Bank k is a small tab facing terminal k, so every per-bank net is one short straight wire. Per bank and channel the wires form an indexed ribbon rd[k], wb[k], fl[k], ak[k]; members, widths ("4 x 560") and direction are listed at the panel head. Predicted weaknesses: bank k is split over four panels (the reader must join them; the identical tab name and ribbon index k do this); the bank-to-block relationship exists only per channel (that is the true structure: the channels are independent); the origin checker cannot model one instance drawn in several tabs.
- R4 Interleaved layout with the shared blocks between the banks: banks above and below one memory block row. Predicted weaknesses: only two banks can be adjacent to a block; the other two still cross; four different shared blocks cannot all sit between all banks.
- R5 Channel lanes through a common spine (own idea): one vertical spine with bank taps. Predicted weakness: taps of 10 nets per bank merge on the spine, which is the bundle problem again.

Choice: R3. Reasons: (1) it removes every crossing on the memory side by construction, instead of tuning lanes; (2) each net remains an individual, identifiable wire with its own endpoints (no merging, so the independence of the nets is visible); (3) opposite-direction signals are separated by line style (solid = bank to block, dashed = block to bank) and by arrow; (4) the repetition is stated once per panel with the index k, which also matches how a specification would define the interface (per channel, per bank index); (5) the bundle declarations are machine-checked against the IR (scripts/check-direct-bundles.mjs). If R3 fails visually the next candidate is R1 with the block terminals as a table (not chosen now because R1 hides endpoints).

Admission hub (bank view): 12 status inputs from 8 sources were drawn as long grey wires circling the pipeline. Representation change: own sub-view (admission.svg, sheet 2 of the bank view). Sources appear once as tabs, each status net is a straight wire; each Admission pin carries a reason tag (C resource credit, H set hazard, R refill starvation). In bank.svg the Admission box keeps only go and stall; the 12 status nets are declared omitted there and drawn on admission.svg (coverage of the union is checked).

## 7. Bank2 internal view, cold restart (round 5, direct/bank.svg + admission.svg)

Page budget fixed first: A4 landscape, 277 x 190 mm printable, labels at least 7 pt. With 12 px labels that is a viewBox of at most 1340 x 920 px (12 px * 277/1340 = 2.5 mm = 7.1 pt). Result: bank.svg is 1340 x 920, admission.svg 1340 x 830. The old sheet was 1800 x 1230 (labels 5.2 pt at A4). Nothing needed splitting for size; the one split (Admission and Refill age on sheet 2) is by function.

### Named flows (circuit function, from understanding.md scenarios 1-12)
1. Lookup / hit: Request FF (S0) -> Arrays (read, S1) -> Lookup (compare, S2-S3) -> Reply arb -> Response Q -> rsp. Companion: `hv`, `rvld`. Finish: `fin` to In-flight sets. Side path: `lruupd`/`tchv`/`rsv` back to Arrays (LRU touch, pending bit).
2. Miss allocation: Lookup -> MSHR (`miss`, `mv`); MSHR answers `sec` (secondary miss) to Lookup; memory read `read`/`rqe` out, `rd_gnt` in. The query also feeds the MSHR CAM (`chk`, status `wcf` to Admission).
3. Write-back: Lookup -> WB buffer (`victim`, `vvalid`, `maddr` for the address check) -> `wb`/`ov` out, `wb_gnt`, `ack` in; `hit`/`fidx` tell MSHR to wait for a line still in the buffer.
4. Refill: `fill`/`fillv` in -> Refill (queue, replay, S4) <-> MSHR (`slot`, `pending`, `rcnt`, `done`); Refill -> Reply arb (`rsp`, `rreq`, `beat`, `rg` back) and -> Array write arb (`write`, `wreq`, `f0`, `wg` back) and -> the two refill checks.
5. Array write: Array write arb takes the store hit from Lookup (`store`, `sv`) and the refill write from Refill, writes Arrays (`commit`, `cv`); store hit wins.
6. Admission / hazard: Admission decides every stall at S0 (credits C, set hazards H, refill starvation R); `go` into In-flight sets, `stall` to Request FF and to the requester side (`full`). In-flight sets (`ents`) feed Same-set and Refill block; Refill block returns `blk` to Refill.

### Route plan before coordinates
Heavy payload nets (ways 1279, victim 552, store/commit/refwr 547, pending 416, miss 208, query 200) all get straight vertical or horizontal runs: the pipeline row (Request FF, Arrays, Lookup) has Lookup's outputs facing down, so every consumer (Array write arb, MSHR, WB buffer, Reply arb) sits directly below its pin. Predicted congestion: (a) Refill talks to four blocks (Array write arb, MSHR, Reply arb, hazard checks): Refill is a wide box at the bottom with its four neighbours' pins straight above it; (b) the 200-bit query has five sinks: one spine left of Arrays with branches; (c) the MSHR `chk` pin is the only sink that sits behind the Array write arb wires, accepted as 4 crossings; (d) the 36-bit `ents` to Refill block runs along the page edge (1 crossing with the query branch). Feedback: `sec`, `rg`, `wg`, `blk`, `done`, `pending`, `rcnt`, `rfull` all go back against the main direction as short straight wires because the two blocks are neighbours.

### Hidden terminals
Admission, Refill age and their nets are on sheet 2. On sheet 1 the pins they drive (`hold`, `ins`) have a dashed stub with the signal name; the nets are declared omitted per sink and are drawn on sheet 2 (union-check: 64/64).

### What `analyze` changed (and got wrong)
Changed: the "hubs" list (probe 15 nets, miss 16, install 16) said where the congestion would be, which is why the floorplan was built around Lookup (everything below it) and Refill (a wide box under four neighbours); the hub count of Refill made me give it a dedicated row. The `cuts` data was not used. Wrong or misleading: interface candidate if1 (array <-> probe) mixes `ways` (lookup data) with `lruupd`/`tchv` (LRU side path) and is marked AMBIGUOUS; if10 (adm <-> miss) consists only of nets that are not on the main sheet; "drawn 21" assumes no control nets are drawn but this sheet draws 32; the fan-out nets (`refwr`, `query`, `rbeat`...) are listed but give no hint where the branch point should be. Not merged by judgement: if4 (miss/mv/sec) was kept as three nets because `sec` runs opposite to `miss`.
