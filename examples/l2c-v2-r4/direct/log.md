# Direct drawing log (method B), l2c-v2-r4

Tools: `direct/lib.mjs` (SVG helper, mine; includes a small grid router used for the memory-side nets of top and for all wires of Bank2), `gen-top.mjs`, `gen-bank.mjs`. No harness engine output was used or viewed. Boxes and ports are hand-placed; the router only draws orthogonal wires between those ports. Checker: `scripts/check-direct-svg.mjs` (origin/harness-v0.12-view). I had written my own geometric checker first; it was deleted when the origin one arrived.

## Round 1 (concept C2, trapezoid MUX, hand lanes)
All 4 banks in a row, dispatch/reply as trapezoids, memory arbiters as wide trapezoids with 12 terminals. Own checker: 16 missing width labels, one collinear overlap (a bank port x equalled a block terminal x). Image: front side readable; memory side was a 40-wire spaghetti; terminal labels collided with box text. After channel colours and ribbon lanes: still 370 crossings. Evidence: `evidence/top-round2-trapezoid-crossbar.png`.

## Round 2 (docs/38 section 7, router, RR registers)
Trapezoids removed (arbiters rectangles, fill/ack demux slim vertical, fixed width 36 px); white port circles hidden (data-port kept for the checker); memory nets routed by an obstacle-aware grid router; the 12 pointer nets drawn with 4 small RR registers (origin's checker requires them: non-control kind in the IR); bank pitch 324 so ports sit on the 6 px grid.
Checker: top 0 errors, 110/110 nets, 24 boxes; Bank2 0 errors, 64/64 nets, 15 boxes. Router failures (blocked port stubs) fixed by reserving all stubs first.
Control nets: drawn from the IR net list, endpoints and width taken from the IR and verified by the checker (source, sinks, width, label, direction). That a net means what its id suggests (e.g. t_b1full = bank busy to dispatch) is not verified by any script.

## Round 3 (Bank2 only)
Boxes enlarged so vertical pin labels miss the name text; hazard boxes enlarged; groups resized. Three rounds used; no concept switch for top within the budget.

## Self-review against the absolute bar (honest)
- Bank2: hit path, miss path (to mrq), write-back (to mwb) and refill (from fill) are traceable by colour. Control (grey) is not: Admission has 14 pins and its wires circle the picture; a few pin labels still touch box text (Arrays lruv/pending, Response Q pop). Bar not met for control tracing.
- Top: request and response are traceable per bank. The memory side is still a 4x4 crossbar; following one bank's fill or write-back wire needs colour plus a long path. Bar not met for the memory side. Next step per diagram-concept section 5: C5 (split) or C1, not more tweaking.
- Fonts at least 12 px (checker enforces); box text follows 5.6.

## Transferable lessons (structure -> representation -> why)
1. N identical banks x M shared resources (crossbar) -> colour per resource plus ribbons of adjacent pins -> otherwise 40 crossing nets are untraceable. Colour is not enough alone; consider splitting the view.
2. Shared arbiter with N indexed inputs -> rectangle with pins in index order, RR pointer as a tiny register beside it -> trapezoids invite width growth; pointer nets are required nets, so the register must exist.
3. Demux with 12 outputs -> slim symbol, fixed width, height follows pin count -> avoids the fat-trapezoid ban, keeps terminals aligned to indexes.
4. Hand placement + routing tool: ports on a common grid and all port stubs reserved before routing -> otherwise later nets block earlier ports.
5. A checker requiring a width label on every net (1-bit too) creates clutter; put the label next to the source pin so parallel wires have labels in a row.
6. A control hub (Admission, 14 pins fed from five sub-blocks) is its own drawing problem; consider an admission sub-view or credits as a bundle.

# Round log after review (finding / level / change)
Before-evidence: `rounds/r0-top.*`, `rounds/r0-bank.*` (single-sheet top and old bank).
## Round A (view level): single-sheet top -> two sheets (C5)
- Finding (view): memory side untraceable on one sheet (wires over banks, along the demux edge). Change: split into front.svg and mem.svg; banks on both with their own pins; each sheet says what the other holds. Level: view/grouping.
- mem.svg v1 (banks column left, blocks column right, router): wires wandered left of the banks and block pins were packed; still dense.
## Round B (pins and routing)
- mem.svg: bank pin order = block order (read, write-back, fill, ack); block terminals grouped by bank with gaps; router bounded to the channel (minX), slim demux pin labels moved outside. Result (rounds/r2-mem.png): bank 0 read and write groups trace almost straight; middle channel still crosses (4x4), but each net can be followed by colour plus its straight runs. Bar for memory side: partly met, not fully (see below).
- front.svg: inverter port fixed (wire now ends on the symbol base: the flipped inverter input was 9 px off), top-level names moved clear of width labels, Response egress title moved right, banks reduced to front pins.
## Round C (bank)
- bank.svg: top-level ports now have inward stubs (earlier wires doubled back through the port); router bounds stop wires circling the sheet; name/pin collisions reduced by resizing Request FF, In-flight sets, Arrays, Lookup, Response Q, Array write arb and shortening titles. Remaining: Admission is still a 14-pin hub with long grey wires (inside the Hazard control group and across the pipeline), MSHR/Response Q pin labels still touch titles at two places.
## Checker results
check-direct-svg.mjs on front.svg and mem.svg: the only errors are `missing net` / `neither drawn` for the nets that live on the other sheet (60 and 70 lines, 0 of any other kind); bank.svg: ERRORS 0 (64/64 nets). union-check.mjs (mine, generic, sheet coverage): 110/110 nets, negative test (front.svg alone) exits 1 with 54 problems. No bundle is drawn, so no bundle check was needed.
## Honest status
Not self-approved. Front sheet: meets the bar for request and response tracing. Memory sheet: per-bank groups are traceable only with effort in the middle (banks 1 and 2 cross the most); I judge it as improved, not as meeting the bar. Bank view: the data and miss/refill paths are traceable; Admission/hazard control is not.

# Round log, revision 2 (representation of the repetition; 4 rounds used)
Before-images are in `rounds/` (r3-mem-crossbar.png, r4-bank-before.png, r4-front-before.png, r4-mem-panels-v1.png); after-images: mem.png, bank.png, admission.png, front.png, overview.png and rounds/r4-*-final.png.

## Round 1: mem.svg, crossbar -> per-channel panels (representation change)
- Finding (view/representation, level 3-4): 40 individual per-bank nets between a bank column and shared blocks stay untraceable after pin reordering and sheet split (K4,4-like).
- Change: four channel panels (read, write-back, fill, ack); shared block drawn once per panel; Bank k as a tab facing terminal k; every net is one straight wire; per-bank ribbon rd[k]/wb[k]/fl[k]/ak[k] with member list "name[k]: 4 x width". Solid = bank to block, dashed = block to bank. Concepts R1..R5 in diagram-concept.md section 7.
- Result: no crossing on the memory sheet; every net traceable by its row. v1 -> final only moved frames and notes (rounds/r4-mem-panels-v1.png).
## Round 2: bank view (Admission) and front
- Finding: Admission was a 14-pin hub whose grey wires circled the pipeline; pin labels touched titles (Response Q pop, MSHR, Lookup, Same-set).
- Change: Admission status inputs moved to an own sheet (admission.svg: one tab per source, one straight wire per status net, reason tags C/H/R at the pins); bank.svg keeps go/stall, declares the 12 status nets (and the rsqf sink to Admission) as omitted. Boxes/pin ranges adjusted (Response Q taller, Lookup wider, Reply arb wider, MSHR pins shifted). front.svg: banks moved right (req0 wire no longer runs along the dispatch edge), ready inverters and their text moved inside the group border.
- Not done: a bank re-floorplan (bank.svg remains dense in the lower half: miss/refill wires, vertical pin labels). Left to a follow-up.
## Round 3-4: interface-level overview.svg (coordinator direction) and bundle checker
- overview.svg: ONE page, 24 interface ribbons (rq, rsp, rd, wb, fl, ak per bank), each ribbon = solid stroke (bank to block) + dashed stroke (block to bank); members declared with net ids, widths, direction; checked against the IR (completeness per instance pair, width sums, pins on block edges, line ends, distinguishable directions). Front-end IO (requester queues, response FIFOs) is plain text there and is not bundle-checked.
- Planning step: lane order of the 16 memory ribbons found by a small crossing-minimising search (gen-overview.mjs); front lanes ordered analytically (reverse order so rq ribbons do not cross each other). Remaining crossing: memory ribbons still cross (K4,4 structure); readable at bundle level (24 ribbons, colour per interface) but not crossing-free.

## Checker results
- check-direct-bundles.mjs: front+mem+overview L2C2: 0 errors, 110/110 nets covered; bank+admission Bank2: 0 errors; tests/direct-bundles.test.js: 15 pass (negatives: missing member, swapped index, swapped terminal, wrong width/label/count, wrong direction, indistinguishable directions, wire off pin, non-IR sink, coverage by one sheet, overview: missing member/width/direction/index/pin off edge).
- check-direct-svg.mjs (unchanged): front.svg and mem.svg errors are only "missing net/neither drawn" for the other sheet plus, on mem.svg, 'pin ... lies outside its box' for the Bank k tabs: that checker keeps one bounding box per instance id, and the same instance is drawn as four tabs. Not a drawing fault, but a checker limit (it needs per-tab boxes). bank.svg 0 errors; admission.svg: only other-sheet items.

## Techniques and lessons (circuit-independent)
1. Per-channel panels for N identical units on M shared resources. Applied: mem.svg. Before: r3-mem-crossbar.png (40 crossing wires); after: mem.png. Helped: removes crossings by construction, each net straight and indexed. Applies when each shared resource serves all N units and the channels are independent (a bipartite N x M structure drawn on one sheet is non-planar). Cost: a unit is split over panels; repeat its name/index and say so.
2. Indexed ribbon with member list. Applied: rd[k]... in mem.svg, 24 ribbons in overview.svg. Helped: states the repetition once and keeps member ids/widths/direction checkable. Applies when members share endpoints (same pair of blocks per index). Needs a checker; ID match alone is not accepted.
3. Opposite direction by line style (solid vs dashed + arrow at the receiver). Applied: mem, overview. Helped: grant/full stay visible next to data. Applies whenever a request/data and its grant/ready travel in one ribbon.
4. Hub with many status inputs -> own sub-view with one tab per source and reason tags. Applied: admission.svg. Before: r4-bank-before.png; after: admission.png. Helped: the stall conditions are readable as a list; the main view loses 12 wires. Applies to a control block with more than about 8 inputs from many sources; declare the omitted nets on the main sheet and check the union.
5. Plan lanes before drawing and search lane order. Applied: overview memory ribbons (search), front ribbons (analytic order). Helped for the front (no rq/rq crossing); memory ribbons still cross (36 by my counter, fewer visually). Applies when several ribbons share a channel; a search cannot beat the bipartite minimum.
6. Reserve separate areas for pin labels, block names, width labels and legend. Applied in all new sheets (labels above wires, titles outside wires, legend table below). Helped: no label-on-wire collisions in mem/admission/overview. Applies always; when a title collides with a vertical pin label, enlarge the box instead of shrinking the text.
7. Place sources and sinks so wires are straight (tab facing terminal). Applied: mem, admission. Helped: no routing needed. Applies when the sources can be repeated as tabs.

## Honest status against "usable in a chip design specification"
- mem.svg: meets the bar for tracing any per-bank net and checking widths/directions (my judgement; not self-approved). Weak: a bank is split over four panels; blocks are tall.
- overview.svg: meets "one page, interface level"; the memory ribbons still cross and the long ack/fill ribbons are hard to follow; requester/response FIFO IO is not drawn as nets.
- front.svg: acceptable for request/response tracing. bank.svg: control and miss/refill paths remain dense; a re-floorplan is needed (not done). admission.svg: readable.
- Unimplemented/NOT_CHECKED: orthogonality/crossings/overlaps in my checker; semantic meaning of nets; tab-pin geometry of repeated instances in the origin checker.

# Round log, revision 3: overview.svg redesign (bus + indexed taps), 2 view rounds
Before-image: `rounds/r5-overview-before.png` (24 ribbons, memory ribbons cross). After: overview.png, `rounds/r5-overview-final.png`.

## Plan before drawing (interfaces, loops, shared resources)
- Interfaces per bank k (payload direction, widths): rq (req 200, block to bank; full 1 back), rsp (rsp 144 + rspe 1, bank to block; rsp_gnt 1 back), rd (mrq 48 + mrqe 1 out; rd_gnt back), wb (mwb 560 + mwbv 1 out; wb_gnt back), fl (fill 520 + fillv 1 in; fqfull out), ak (ack 8 in). Front end per requester: port -> Req FIFO -> dispatch; reply -> Rsp FIFO -> port, plus NOT gates for req_rdy and rsp_v. External memory ports on the four memory blocks.
- Shared: dispatch, response arbiter, mem read/write arbiter, fill/ack demux (one each). Loop: request -> bank -> rd/wb out -> mem -> fill/ack in -> bank -> response.
- Concepts compared (sketch, structure differs): (A) stacked rows = banks, columns = interfaces, one shared bus bar per interface with index taps, block drops indexed; (B) ribbons per bank pair as before (rejected baseline: K4,4, 36 crossings); (C) two sided spine: front buses west of the banks, memory buses east. C needs taps to cross nearer bars (6 per bank on the memory side); A has none because every bar owns a column (payload bar left of the cells, companion bar right), blocks sit at the ends of their column. Chosen A.

## Round 1 (concept A built, checked, viewed)
- Finding (flow reads backwards): "solid = bank to block" made request/fill dashed and the 1-bit handshake carry the arrow. Change: roles replace line styles. Payload = the line with the widest member (thick, big arrowhead), companion = thin dashed small arrowhead; every stroke (trunk, each tap) ends in its own arrowhead in flow direction. Level: representation. Lesson: style encodes importance (payload vs handshake), the arrowhead encodes direction; never use the style for direction.
- Finding (4x4 crossbar): replaced by bars and taps, 0 crossings between independent nets by construction (bipartite N x M on one sheet is non-planar; with banks as rows and interfaces as columns each bar sits in its own column). Level: representation. Lesson: when N identical units meet M shared blocks, draw the units as rows and each shared interface as a column bus with an indexed tap per row; block terminals get indexed drops.
- Finding (external ports are text; FIFOs plain): requester ports, Req/Rsp FIFOs, ready/valid NOT gates and the four memory ports are real links (xbus without index) checked against the IR.
## Round 2 (view of round 1)
- Pay/companion drop labels overlapped ([3] against [0]): drop pitch 26 with a 36 px gap, comp drops placed at px+114. gnt labels shortened (clipped by next bar). Memory port labels moved beside the lines, pads widened, canvas widened (Ack demux was cut), pin names added inside dispatch/response blocks, empty panel space removed. Level: view/geometry. Lesson: allocate label width per column gap before choosing the pitch.

## Checker (generic, scripts/check-direct-bundles.mjs, class xbus)
Bus + indexed tap and plain link: members per index complete; IR source/sinks/width/direction; tap pins equal the IR endpoint of that index (wrong tap index fails); drawn pin on an edge of any box of the instance (multi-box instances such as the bank cells); stub ends on the trunk; arrowhead at the flow end of every stroke; trunk flow runs from source taps to sink taps; tap label shows its index; payload line holds the widest member and has strictly thicker stroke and larger arrowhead than companions; width labels. Tests: tests/direct-bundles.test.js (21 pass): wrong tap index, wrong tap label, missing tap, missing member, swapped member net, reversed dir, reversed trunk, reversed stub, companion thicker, payload on companion, bigger companion arrow, wrong width/label, wrong external pin, reversed FIFO link.
Checker result: front+mem+overview L2C2: 0 errors, 110/110 nets covered.

## Honest status (not self-approved)
- Meets: payload direction obvious, no crossings, one indexed tap per bank, external ports and FIFOs checked.
- Weak: block pins with several members (e.g. mrq + mrqe) share one drawn pin point per index (data keeps both, the picture shows one stroke); the dispatch/response blocks are tall with sparse interiors because the two requester chains set their height; width labels sit close to neighbouring bars (mwb/fill); bank cells show pin names only, not the internal block that owns the pin. RR pointer registers are not drawn here (mem.svg/front.svg). check-direct-svg.mjs was not run on this sheet (it is a bundle sheet).

# Round 5: bank.svg cold restart (floorplan A vs B, B refined)
Before: `rounds/r5-bank-before.png`, `rounds/r5-admission-before.png` (97 checker errors over bank.svg + admission.svg, 1800 x 1230 px, labels 5.2 pt at A4). Metrics were computed by a temporary script (outside the repo): box empty ratio = 1 - (area of estimated text boxes inside boxes / box area); wire length = sum of orthogonal segment lengths, shared trunks counted once; bends = vertices where direction changes; crossings = proper crossings of segments of different nets; straight = share of wire polylines with 2 points.
| | before | A v1 (router) | B1 (router) | B2 final (hand routed) |
|---|---|---|---|---|
| page px2 (A4 labels) | 2.21 M (5.2 pt) | 1.23 M (7.1 pt) | 1.23 M | 1.23 M (7.1 pt) |
| boxes | 15 | 15 | 15 | 13 (+2 on sheet 2) |
| box empty ratio | 0.80 | 0.74 | 0.78 | 0.84 |
| wire length px | 24696 | 10681 | 9399 | 8284 |
| bends | 106 | 36 | 32 | 15 |
| crossings | 151 | 50 | 38 | 6 |
| straight wires | 31 % | 69 % | 75 % | 80 % |
| check-direct-svg errors | 97 | - | - | 0 |
Floorplan A (`rounds/r5-bank-planA-v1.png`): hit path stays in the top row (Reply arb and Response Q to the right of Lookup), Refill wide at the bottom, MSHR and WB buffer under Lookup. Reply arb's four refill wires needed L bends. Floorplan B1 (`rounds/r5-bank-planB1-v1.png`): the hit path turns down under Lookup, so Reply arb sits above Refill and its refill wires are straight; costs a wide Lookup box. B chosen: fewer bends and crossings, one reading direction (down for everything that leaves Lookup). The empty ratio got worse (0.84 vs 0.80): Lookup and Refill are wide only because their pins are far apart; the page is 44 % smaller and every label is at least 7 pt, which was the harder constraint. Refill was narrowed again in B2 by turning its four Reply arb wires with one bend each.

## Techniques (circuit-independent)
1. Page budget first. Situation: labels came out at 5 pt on the printed page. Action: derive the maximum viewBox from page size, minimum point size and font px (here 277 mm / 2.47 mm * 12 px = 1346 px) before placing anything. Effect: every later decision had a width limit (wbuf ports moved below the box instead of widening the page). Applies always; does not apply when the sheet is screen-only.
2. Outputs of the hub face the consumers. Situation: one block (Lookup) has 5 consumers. Action: put the pins on the side facing the consumers and place each consumer directly under its pin (boxes at different widths, staggered). Effect: 80 % of all wire polylines straight. Applies when one producer feeds several consumers that need not talk to each other; does not apply to a producer whose consumers are also mutual neighbours.
3. Pin at the fan-out branch point. Situation: a 1-bit strobe goes to a neighbour and to a far checker. Action: take the branch from the straight run between the neighbours, keep the trunk straight, accept one crossing with the nearest sibling instead of a detour. Effect: 6 crossings in total instead of 50. Applies to control fan-outs; not to payload buses.
4. Staggered horizontal pin labels on top/bottom pins. Situation: rotated pin labels collide when pins are 18 px apart and are read as overlapping by the label checker. Action: pin pitch 30 px, labels alternate between two rows with a thin tick to the pin. Effect: 0 label overlaps without rotated text. Applies to groups of 3 or more pins on one box edge; not needed on left/right edges.
5. Wide label on the outer side of a vertical wire group. Situation: width labels ("1279", "552") run into the next wire at 24-30 px pitch. Action: wide numbers on the outer (left) side, 1-bit numbers on the right. Effect: no label lies over a wire. Applies to vertical groups of mixed widths.
6. A hidden terminal gets a stub. Situation: Admission and its inputs moved to sheet 2. Action: dashed stub with the signal name at the pin; the net is declared omitted per sink and drawn on sheet 2. Effect: nothing looks unconnected; union-check 64/64. Applies when a block moves to another sheet but its pins stay.
7. Group frames as filled bands without stroke. Situation: dashed frames look like companion signals. Action: `Scene.band` (filled, no outline). Applies always when dashes mean "companion".
8. Router only to explore. Situation: the grid router threads late wires between earlier ones. Action: use it for the first two floorplans to compare, then give every wire explicit waypoints; the generator throws on an unplanned wire. Effect: the final sheet has no wire that was found rather than planned. Does not apply to throwaway exploration.
9. Wire ends the wide box with one bend instead of widening the box. Situation: Refill had to span the x range of the Reply arb pins. Action: narrow Refill, four wires with one bend each. Effect: -365 px width, +4 bends. Applies when the far neighbour's wires are few and nested (no crossing); not when they would cross.

## Status (honest)
- bank.svg + admission.svg: check-direct-svg 0 errors, check-direct-bundles 0 errors, union-check 64/64. No bundle (ribbon) is used: all members are individual nets on one bank, there is no indexed repetition on this sheet.
- Unverified / NOT_CHECKED: net semantics (e.g. that `bk_wb` means what its id suggests), orthogonality and crossings (my temp script only), box empty ratio is an estimate.
- Remaining crossings (6): query to MSHR `chk` crosses the four Array write arb to Refill wires (`refill`, `f0`, `wreq`, `wg`), `ents` crosses the query branch, `f0` branch to Refill vs S0 crosses `refwr`. All named; they come from the 200-bit query needing to reach the MSHR CAM.
