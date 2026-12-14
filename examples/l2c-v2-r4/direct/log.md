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

# Round log, revision 4: review of overview (1 round)
Before: `rounds/r6-overview-before.png` (= r5 final). After: overview.png, `rounds/r6-overview-final.png`.
- Finding (rule violation, level: symbol): the memory arbiters and the fill/ack demuxes were drawn as wide trapezoids, dispatch/response had cut corners; docs/38 section 7 bans this. Change: all blocks are plain labelled rectangles (arbiters, demuxes, dispatch, response; symbol kept in data-symbol and in the block text). Why it came back: the rule lived only in prose and the earlier checker never looked at outlines, and a trapezoid was the natural way to show "N terminals on one edge, one on the other". Prevention: checker rule (checkShapes) rejects an arbiter with a path/polygon outline and any mux/demux with a cut outline whose short side exceeds 48 px; negative tests for both; the lesson is to put every drawing ban into the checker when it is first stated. Lesson (circuit-independent): show many-to-one by terminal count and an "N to 1" label, not by the outline.
- Finding (a shared bar reads as one multiplexed bus): every trunk now carries a bold label "member 4 x W" centred on the bar (white halo, in the row gaps), the block drops show [0..3], and the checker requires an "N x W" label equal to index count x IR width on indexed buses (negative tests: 3 x 200, no N x W). Lesson: a shared bar is only honest if it states how many independent nets it stands for.
- Finding (labels touched the neighbouring companion bar): labels moved onto their own bar (centred, halo) instead of beside it; row pitch raised from 96 to 108 so two stacked labels fit between rows.
- Finding (dispatch/response too tall): chains moved up (first chain at the title line), block heights follow the pins plus the bottom terminal labels; the second chain cannot move closer without bending the ready/valid loop (NOT gate row), so the height is set by two chains of 70 px boxes plus that row.
- Not done: bank cells still show pin names only; one drawn pin per index for members that share a stroke.

# Round log, revision 5: shared notation, overview bundles, front re-floorplan, mem compaction (3 rounds, PNG viewed each round)
Before: `rounds/r7-overview-before.png`, `r7-front-before.png` (+svg), `r7-mem-before.png`. After: overview.png, front.png, mem.png, `rounds/r7-*-final.png`.

## Page budget (set first, after the coordinator's note): A4 landscape, 277 x 190 mm printable = 785 x 538 pt, every label >= 7 pt
Smallest text is 12 px, so the sheet may be at most 1346 x 923 px (12 px * 0.583 = 7 pt). Effective size = 12 px * min(785/W, 538/H):
| sheet | px | 12 px label | 13 px | 15 px title |
|---|---|---|---|---|
| front | 1348 x 908 | 7.0 pt | 7.6 | 8.8 |
| mem | 1330 x ~930 | ~6.9 pt | 7.5 | 8.6 |
| overview | 1606 x 900 | 5.9 pt | 6.4 | 7.4 |
Overview does NOT meet 7 pt. Reason in numbers: 6 interface columns need payload bar + cell (>= 114 px for "fill, fillv, fqfull" at 12 px) + companion bar + 4 drops each = 200 px pitch (1200), plus the requester chain left of the dispatch (about 400 px: port 92, FIFO 130, label gaps, dispatch). Minimum width about 1600 px, i.e. 5.9 pt at 12 px; 7 pt needs 1346. Options not taken: split the overview (but front.svg/mem.svg already are that split), or print on A3 (8.4 pt). Mem is 0.1 pt short for the same reason (height). Reported, not hidden.

## Round 1 (notation, situation / action / effect / applies-when)
- Situation: each sheet defined its own style (dashed = handshake on overview, bank-bound flow incl. 520-bit fill on mem, group frame on front; orange = control on front, ack elsewhere; payload dashed on mem). Action: `notation.mjs` (additive): role (payload thick solid, valid thin solid, back thin dashed), arrowhead = flow, colour per interface, tinted group frames without outline, hollow bundle stroke, title, legend, netStyle(id) so every sheet gets the style from the net id. Checker `checkNotation` (check-direct-bundles.mjs, runs inside checkSheets): opt-in `data-notation="v1"`; same net same style on every sheet, payload never dashed, every back handshake dashed, legend items = drawn roles/interfaces with matching dash/colour, group frames without outline/dash; 6 negative tests. Effect: front/mem/overview agree; bank.svg/admission.svg are not opted in, so not checked yet. Applies when: a diagram set has several sheets of one circuit (put the style in one function of the net, not in each generator).
- bank.svg / admission.svg adoption (other agent): `import { wireOpts, groupFrame, title, legend, markNotation } from './notation.mjs'`; draw each wire with `S.wire(id, w, from, sinks, wireOpts(id, w, { labelAt }))` (gives colour, weight, dash, arrowhead, data-nrole); replace `S.group` by `groupFrame`; title(); legend() listing only drawn roles/interfaces; call markNotation(S) before save. Bank-internal nets need entries in the RULES table of notation.mjs (classify throws for unknown nets, so none is forgotten). Group frames: `Scene.group` (dashed) must no longer be used on notation sheets.

## Round 2 (front floorplan v2, mem compaction)
- Situation: front 2560 px, ~40 crossings, 3 pt text. Action: re-planned all nets together: banks are a column, dispatch pins req[k]/busy[k] and response-arbiter pins rsp[k]/e[k]/g[k] sit at the y of bank k, requester chains left, response FIFOs right, RR registers directly below their arbiters; pins named (nptr, fire, ptr / d, en, q; pop0, pop1, busy0..3). Compared with the old floorplan (rounds/r7-front-before.png, banks in a row + long lanes) by image. Effect: 56 wires, 0 crossings, every bank wire straight, 1348 x 908 px, 7.0 pt. Applies when: a shared block touches N identical units one-to-one: give the block the units' pitch and put its pins at the unit rows.
- Situation: mem 1900 x 1360, tall empty arbiters. Action: pitch 112 -> 76, tabs 110 wide, block height follows the 12 pins (arbiter 4 x 76), RR register pins below the title rows, demux title beside the demux, legend in the free corner, two columns. Effect: 1330 x ~930; arbiter boxes are 126 wide and use their height only for pins (the pins set it; no smaller box fits 12 terminals at 20 px).

## Round 3 (overview)
- Situation (X1): one line with taps read as a time-shared bus; subtitle said "shared bus". Action: indexed buses are drawn as hollow thick strokes (outer 6.5 px, white core) with a slash and "4 x W" label placed in the row gap beside the bar, strands [k] are thin single lines leaving the bundle to the cells and drops; companion bars are dashed with the same slash; subtitle now says four dedicated nets per interface. In-bank path is a tinted note ("not wires here", points to bank.svg). Effect: no crossing, labels beside lines, rows 92 px pitch (was 108), cells and blocks narrower, NOT gates as inverter symbols, legend lists only what is drawn. Applies when: an indexed shared line must read as N separate nets: bundle stroke + count mark + one strand per index.
- Tests: tests/direct-bundles.test.js 29 pass (trunk width 6.5, notation negatives). check-direct-bundles on front+mem+overview: 0 errors, 110/110.
## Honest status (not self-approved)
Not done / open: overview below 7 pt (5.9); mem about 6.9 pt; bank.svg and admission.svg not on the notation yet; the checker does not verify that the strand really leaves the bundle visually (image review only); notation RULES is circuit specific (L2C2 net ids).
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

# Round log, revision 6: text collisions (generic checker), mem/front text fixes, overview re-placed to 7 pt (2 rounds + checkpoint, PNG viewed each round)
Before: `rounds/r8-overview-before.png`, `r8-front-before.png`, `r8-mem-before.png`. After: overview.png, front.png, mem.png; checkpoints `rounds/r8-*-r1.png`, `r8-overview-r2.png`.

## Round 1 (checker first, then mem and front)
- Situation: checkers verified wires, nets and notation, not text. Texts on a box border, text on text inside a box, text on a FIFO cell glyph and text straddling a panel edge passed. Action: `checkText` in scripts/check-direct-bundles.mjs (opt-in with data-notation="v1", so bank/admission are untouched): extent estimated from font size (advance table, bold factor, rotation), rules T1 text vs box outline / panel edge (group-frame, legend-frame, row-frame; inside or clearly outside, 2.4 px margin for boxes), T2 text vs text, T3 text vs FIFO cell. 6 tests (positive, 5 negatives incl. unmarked sheet skipped). Effect: reported 15 front, 21 mem, 22 overview defects, i.e. all the ones named in the review. Applies when: any directly drawn sheet; the estimate is conservative, a text near a border is better moved than argued.
- mem: bank tabs 64 high, pin rows at +12 (gnt pin names clear of the bottom border), channel tag rd[k] drawn once, centred on the wire in the free line next to the first width label (was two tags jammed between rows), terminal names pulled inside the panels (TX per panel), RR register 100 wide with the title below the q pin, 1330 x 916 -> 7.0 pt.
- front: Req FIFO 90 high with the title above the pin rows, bottom pins re-spread (full/pop/empty inside the box), cells right of "push", FIFO and wire labels moved off the frame edge (requester ports 74), Rsp FIFO pop pin moved in from the corner and title lowered, frames start at y=62 so rsp_rdy is inside, Response egress frame ends before the port names, 12 px "Bank select". 1348 x 908 unchanged.

## Round 2 (overview re-placement, the 5.9 pt claim was only true for that arrangement)
- Situation: the six bus columns started at x=420 because the requester chain sat left of the dispatch, and a yellow note plus a Key box took 300 px at the right. Action (compared by image against the old arrangement): column order is now read cmd, write-back | request, response | fill, ack, so the dispatch and response blocks stand over the two middle columns and the requester chain sits over the two empty left columns (the response chain over the right ones); the memory blocks are below the outer columns, which leaves the middle bottom free for the legend (short texts). Yellow note and Key box removed: their content is two 12 px lines under the title. Drops 20 px pitch, block 190 wide, cell 104, trunk arrowhead 15 (was 11, now clearly larger than the hollow stroke), companion tap labels off the cell border, bundle labels in the 32 px row gap, pop1 off req[0..3], row frames get class row-frame so the checker sees them.
- Effect: 1320 x 920 -> 7.0 pt (12 px * min(785/1320, 538/920)); was 1606 x 900 (5.9 pt). check-direct-bundles 0 errors on front+mem+overview, 110/110 nets. Second arrangement tried on paper only (rq/rsp first and chains above the blocks): needs a third row of chains in 922 px height, rejected before drawing.
# Round 8: bank + admission on the shared notation, hazard checks regrouped (3 rounds, PNG viewed each round)
Before: `rounds/r8-bank-before.png`, `rounds/r8-admission-before.png`. After: bank.png, admission.png, `rounds/r8-bank-r1.png`, `rounds/r8-admission-r2.png`. Metrics from a temporary script (outside the repo), wire length counts shared trunks once; crossings of different nets, true count (the script double counts a crossing when a wire is split at a branch).
| | before (B2) | after (B3) |
|---|---|---|
| bank page px (A4 pt of 12 px) | 1340 x 920 (7.1) | 1320 x 915 (7.06) |
| bank wire length / bends / crossings | 8284 / 21 / 6 | 7499 / 23 / 5 |
| admission page px (pt of 12 px) | 1340 x 830 (7.1) | 1000 x 788 (8.2) |
| admission wire length | 5200 | 2130 |
| check-direct-svg errors | 0 | 0 |
- Notation: RULES got a `bk_*` block (interface per path, role per signal); payload thick solid, valid thin solid, back dashed, colour per interface (bank: all 7). Stubs are now pentagon flags (white, outlined, a shape, never a line) with the net name; C/H/R tags on sheet 2 are black (colour is reserved for interfaces, the old blue/purple/red tags collided with request/read/write-back).
- Situation: `ents` ran round the page edge (36-bit, ~1100 px). Action: gathered Same-set, In-flight sets, Refill vs S0, Refill block in one column at the left (band "Hazard checks"), query spine feeds them from the right, `ents` is a rail on their left edge. Cost: the 1-bit `fin` from Lookup takes the long way (top margin and left edge, ~940 px), but it is thin and crosses nothing. Applies when: one signal links two distant blocks and a bus links the others: put the long run on the narrowest net.
- Situation: Reply arb sat above Refill with four L-bends. Action: third row Refill | Reply arb | Response Q, all seven wires between them straight; `hit`/`hv` come down the right of WB buffer instead (one bend each). Lookup lost its right-hand pins' spread.
- Situation: labels beside close parallel wires were attributed ambiguously. Action: horizontal pin groups at 26 to 28 px pitch (checker needs the label clearly nearer its own wire than a neighbour). Pin labels: one row, no guide lines; boxes with rounded ends inset their labels.
- Admission: tabs stacked as cells (28 px per pin), box as tall as its eleven pins, wires 150 px instead of 430, Refill age title above its pins, ins/cnt clear of the memory glyph, tags explained in a key.
## Remaining weaknesses (not self-approved)
- `chk` (200-bit query to MSHR) still crosses wg, wreq, f0, refwr; inherent unless MSHR moves left of the Array write arb (rejected: separates it from WB buffer). `refwr` crosses `f0` once near the Refill checks (planar embedding needs one crossing).
- Lookup is still 510 px wide for 106 px of content; the right middle of the sheet (x 1000-1320, y 340-640) is empty; bank sheet is 7.06 pt, admission 8.2 pt.
- bank-plans.mjs keeps plans A and B2 for history; gen-bank.mjs now only supports the notation plan (B3).
- Net semantics (interface class of each `bk_*` net in RULES) is my reading of the net names, not verified.

## review-2 R2-1 (mem)
- Situation: nothing showed what selects the Fill and Ack demux outputs or how mem_fill_rdy is formed. Action: text annotations at the demux pins (no net, no block): select = bank bits of the ID in mem_fill / mem_ack; rdy = not fqfull[k], k = bank of the ID (addressed bank only, not an AND). Source: circuit.json fdemux detail, assumptions.json line 8 (fill = {ID 8 = {bank, MSHR slot}, line 512}; ack = ID of the write = {bank, WB entry index}). Circuit-specification gap stated on the sheet: bit numbers of bank/slot inside the ID are not defined. Legend title on mem is "Legend" (option `title` in notation.mjs, other sheets unchanged). Before image: rounds/r9-mem-before-r2-1.png. Not self-approved.

## review-3 R3-1 and cheap minors (all five sheets, notation.mjs shared)
Before images: rounds/r10-{overview,front,mem,bank,admission}-before.png. Not self-approved.
- Situation: notation classified every 1-bit companion as valid; mrqe, rspe, qe, rse are EMPTY flags (1 = nothing to send), so the mem key "e/v valid" and front "valid = NOT empty" misled the reader. Action: new role `empty` (thin DOTTED line, arrowhead 10) next to `valid` (thin solid, 1 = data present) and `back` (thin dashed); legend lines on every sheet; key on mem ("e: EMPTY, 1 = nothing to send"); bundle labels on the overview say "(empty)". On the overview an empty flag rides in the bundle line of its payload (thick solid), so there the difference is the label, not the dash (checker: such members are `carried`, role still checked).
- Polarity of every 1-bit companion (sources: circuit.json pins and instance text, understanding.md l.33 polarity paragraph, assumptions.json):
| net (sheet) | source pin | polarity | role drawn |
|---|---|---|---|
| t_qe0/1 (overview, front) | rq.empty | empty, 1 = no request | empty |
| t_rse0/1 (overview, front) | rs.empty, feeds rsv = NOT empty | empty, 1 = no response | empty |
| t_rspv0/1, t_reqv0/1 | rsv.y, top.req_v | valid, 1 = data | valid |
| t_b*rse = rspe (all), bk_rspe | b.rspe = rsq.empty | empty, 1 = response Q empty | empty |
| t_b*mre = mrqe (all), bk_rqe | b.mrqe = miss.rqe = snd.nse ("no sendable entry") | empty, 1 = nothing to send; mrd.e0..e3 are empty inputs | empty |
| t_b*mwv = mwbv, bk_ov | wbuf.ov | valid | valid |
| t_b*fv, t_memfillv, t_memrdv, t_memwrv, bk_fillv, bk_hv, bk_sv, bk_mv, bk_vvalid, bk_tchv, bk_cv, bk_rvld | valid strobes | valid, 1 = present | valid |
| t_b*full, t_full, t_rsf, bk_*full (mfull wfull rsqf lqf), bk_wcf, bk_fqfull / t_b*fqf | fifo/module full | full, 1 = no space (stop) | back |
| bk_stall, t_b*full (bank busy) | adm.stall | 1 = stop | back |
| t_b*rsg rdg wbg, bk_wg rg, *_gnt, ms_gnt | arbiter / update grants | 1 = granted | back |
| t_rdy0/1, t_rrdy0/1, t_memfillrdy | rdy0.y (NOT full), top.rsp_rdy, fdemux.rdy | ready, active-high, 1 = accepted | back |
| bk_blk, bk_rcf, bk_rstv | rbcmp, rcmp, rage | 1 = refill/request blocked or stopped | back / valid as before (unchanged) |
Not drawn on these sheets but empty polarity too: ms_rqe0, ar_lqe (lq.empty), rf_fe (fq.empty, rctl.fe). Wording of full/busy/stall/grant/rdy: legend says "full/busy/stall 1 = stop; rdy/grant 1 = go"; front reading guide "busy[k] = bank k full, 1 = no space".
- Check (N5, scripts/check-direct-bundles.mjs checkPolarity/emptyNetIds, run inside checkSheets): a net whose source pin is empty (empty, rspe, mrqe, rqe, nse) must have role `empty`; a net drawn `empty` must come from such a pin; `empty` must be dotted (except carried), `back` must not be dotted; legend must list `empty`. Tests (tests/direct-bundles.test.js, 41 pass): positive on all three L2C2 sheets, negatives for empty-as-valid, valid-as-empty, solid empty line, missing legend entry, dotted back; the old payload-arrowhead negative now mutates data-size 10.
- Minors: legend title "Legend" everywhere; arrowheads 10 for 1-bit roles (was 7), payload 13 (overview stubs 12) so rcnt etc. read at 1x; legend wraps an item before it leaves the frame, rows 18 px; sheet titles "Sheet N/5: ..." (1 overview, 2 front, 3 mem, 4 bank internals, 5 bank admission), "module Bank2" instead of a bare "Bank2" (not bank number 2), sheet-reference lines updated; mem key (i o v e ov g fv f in rdy d en q) and "other sheets" line listing 1, 2, 4, 5; gap text "only 5 of the 8 ID bits assigned (bank 2 + slot 3)" and for ack "4 of 8 (bank 2 + WB index 2, derived from depth 4)"; overview legend demux symbol is now the box the overview draws (option demuxBox), slim octagon elsewhere. A4 landscape 12 px text: overview 7.0, front 7.1, mem 7.0 (1330 x 922), bank 7.1, admission 9.1 pt. check-direct-bundles overview+front+mem 110/110 and bank+admission 64/64, 0 errors.
- Open: bank "rspe"/"mrqe" terminal names carry no "(empty)" suffix (page edge); the difference there is the dotted line, the legend and the sheet note. Overview: an empty flag inside a payload bundle is not dotted (label only).

## review-4 R4-1 (front), R4-2 (bank)
- front: two text blocks, no nets. Response arbiter rule: requester = requester ID field of rsp (circuit.json reply detail "RR by requester ID"; bit numbers are NOT defined anywhere: spec gap, stated on the sheet), grant g[k] only if that Rsp FIFO is not full, loser keeps its Response Q entry. Dispatch pop rule (issue detail, understanding.md scenario 1): pop only if queue not empty and the selected bank (sel = PA[7:6]) not full, requesters compete per bank round robin, head-of-line blocking.
- bank: bk_blk (rblk, 1 = refill blocked) is now role back (dashed) with label "1=blocked". The other thin solid nets keep style (admission shares wreq/rreq/beat and is approved, byte-identical); the bank legend line is reworded "flag: thin solid, 1 = true (valid, event or wait: see the note)" (option roleText, bank only) and the note lists valid (hv sv mv cv), event (f0 beat done fin), wait (wreq rreq), sec = secondary miss, slot/rcnt = 3-/2-bit indices. Not changed: admission sset/rcf/rstv (stop conditions drawn solid, R4-3 minor, approved sheet).
- check N6 (checkPolarity): a net in role valid whose source pin is rblk/blk/stall/busy/hold/*full fails; negative test on bk_blk. Overview, mem, admission svg/png sha256 unchanged. lib.mjs: optional labelText on wires (additive).
