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
