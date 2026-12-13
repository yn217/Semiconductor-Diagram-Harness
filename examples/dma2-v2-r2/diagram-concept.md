# Diagram concept: dma2-v2-r2 (Diagram Architect, docs/38 section 2)

Written before drawing, from `understanding.md` (sections 1, 4) and `docs/circuit-review-r2-dma2-l2c.md`. Net ids are `Module:net`.

## 1. Purpose and reader

Reader: the DMA designer reviewing the structure of the accepted r2 circuit. Questions the diagram must answer at a glance:

1. How many AXI masters leave the block, and what is shared between the two channels (AR/AW arbiters, W order queue + W mux, R/B demux)?
2. Does W really follow AW grant order (`DMA2V2:awpush`, `gch`, `wsel`, `wemp`, `wlast`, `awhold`)?
3. Inside a channel: where does the descriptor chain loop run, where does descriptor fetch compete with data read on the AR port, where does status write-back compete with data AW/W, and where is the slot-release loop (issue -> read -> rob -> wr -> ret -> issue)?

Limits (from the reviews): structural benchmark, not a performance model; Issue stops at descriptor end (D-2 trade-off); not drawn are valid/ready, busy and cid handshakes.

## 2. View choice

Structural detail view, two levels: **top** (`DMA2V2`) expanded to CSR, two `Chan` instances and the shared AXI blocks; **Chan** expanded one level (fetch, dq, fork, issue, rob, wr, ret and the three AXI muxes). The five sub-modules of Chan (Fetch, Issue, Rob, WrGen, Retire) stay boxes. Not shown: an operation view (would hide the structure) and a flow-control view (a separate drawing task).

## 3. Representation decisions

- Identical instances: ch0/ch1 are two boxes, same size, with an array tag `[Chan x2]`; their detail lives only on the chan sheets (section 8).
- Shared resources: arbiter = rectangle with round-robin glyph, mux/demux = trapezoid (wide side = many ports), FIFO = box with cell ticks. The symbol must match the IR type (checked).
- Bus widths: labelled on every wire (66/136/145/7 ...), thick wires for >= 8 bits, thin for 1-bit; address green, control thin dashed.
- Control dependencies drawn (thin dashed, labelled): the W order loop (`awpush`, `awhold`, `wemp`, `wlast`, `gch`/`wsel` as 1-bit data), AR/AW grants (`arg*`, `awg*`), doorbell `k*`, done `dn*`, irq. In Chan: `dfull`, `dne`, `release`, `wbsel`, `kick`, `done`. Not drawn: valid/accept/busy handshakes; listed in notes.
- Placement-relevant but not drawn: priority (`arpri`, `awpri`) is expressed as "wins" text in the mux notes.

## 4. Labels

In boxes: instance name, one-line function, key parameter only (e.g. `W order Q 16 x 1 b`, `chan_id = 1`). Everything else in the notes block: round-robin loser holds, hold = full, W has no ID, ID-bit routing. No font below 12 px.

## 5. Wiring plan

Top: ch0 above and ch1 below, mirrored; the shared AXI blocks sit between them in a staggered staircase (ar_arb, aw_arb + w_ord + w_mux, then r_dmx/b_dmx to the right), so each channel-to-block net is a straight vertical. External AXI ports leave to the right at separate heights. CSR is on the left; its six nets run in lanes to the channel left faces. Chan: descriptor path along the top (R in at upper right, chain flows right to left), read path in the middle, write path + retire at the bottom, three AXI muxes in a right-hand column at the module boundary.

## 6. Structurally / representationally different alternatives

- **A. Channel-parallel lanes (first sketch, drawn in round 1):** channels stacked left, shared AXI blocks in a right-hand column, 14 nets through a lane corridor. Pro: reads as "two channels feed one port". Con: 14 long parallel vertical lanes with ~40 crossings; the W order loop is far from where the eye starts.
- **B. Mirrored channels around a shared band (chosen):** shrinks channel-to-block wires to straight verticals and puts the shared resources in the middle, visually "shared". Con: channel pins must be ordered to match the block staircase; R/B demux lanes still cross.
- **C. Bundle form (not drawn):** each channel to the shared port as one `AXI(5 ch)` bundle with a member table; reads best at the very top level but hides W-order and arbiter wiring, which are the review focus. Rejected for this view.

Chosen: B, because question 2 (W follows AW) is answered by one compact red-bordered loop in the middle of the picture, and crossings drop from about 40 to about 14.

## 7. Risks

- Pin order on the channel boxes is an invention of the diagram (the IR has no pin order); a designer may expect AR, AW, W, B, R.
- The big mostly-empty channel boxes waste area; they could carry the array tag only. Kept large so the chan sheets are visibly "the inside".
- Chan view: the descriptor chain runs right to left (against reading direction) to keep R-in near the AXI column; the data buffer inside WrGen and the ticket queues are hidden in boxes (`Chan:tkv`, `hold` not drawn).
- Control nets not drawn (35 in Chan, 10 in top) are NOT_CHECKED by the checker.

## 8. View decomposition after review-2 (supersedes the single-sheet Chan of section 2)

Finding (review-2, level = VIEW): Chan on one sheet carried about 64 nets, ten dashed control lanes overlapped in the lower right and at x 250-330, labels collided, `ret` was oversized and the IR groups were dropped. Wires and placement had already been reworked once, so more rerouting was the wrong level.

**Decision: Chan is drawn on two sheets with identical block positions.**
- Sheet 1/2 `chan-data.svg` (datapath): all 23 data/address nets (head, r, ar, aw, w, b, rd, rr, dar, rar, desc, dout, cmd, meta, rtick, wtick, ord, rdone, beat, daw, sa, dw, sw). Control blocks (arpri, ardec, awpri, awdec, wdec, hor) appear only as dashed placeholders at their final position.
- Sheet 2/2 `chan-flow.svg` (flow control): 35 control nets (grant, valid, select, hold, stall, tickets-full, accept, done, kick). Control blocks are real boxes; datapath blocks are drawn as plain boxes without their buses.
- Every IR net is drawn on at least one sheet or declared omitted with a reason (tkv, bvn, cidn, fb/rb/busy, dqe to bz; instance cid, bz). The checker verifies the union.
- Each sheet states in a red note what the other sheet contains; both carry the same title block, legend (including box colours) and groups (Descriptor path, Read path, Write path = IR g_front, g_rd, g_wr). Boxes are sized to their content (`ret` 340 x 220 instead of 280 x 600).
- Top and Rob use the same title/legend modules. Top draws the W-accept return (wa0/wa1) and makes w0/w1 two distinct verticals that enter `w_mux` at different x (640 and 672). Rob gets the IR group `In-order release` and a pop path without a T.

Rejected alternatives for the Chan view:
- **R1. One sheet, all nets (previous design).** Rejected by review-2: density, label collisions, untraceable control lanes.
- **R2. Split by side (read side / write side).** Each sheet would carry its own data AND control nets (about 32 each). Sheets would be balanced, but the cross-cutting loops (issue -> rob -> wr -> ret -> issue, hold-OR over rob/wr/ret) would be cut in two, and control lanes and data buses would still mix on each sheet. The reader question "what does control do" would have no single place to look.
- **R3. Split by function into three sheets (datapath / read-side flow / write-side flow).** Lowest density, but hold, stall and the ticket-full flags span both sides and would need to be repeated or cut. Held in reserve if the two-sheet flow sheet is still judged too dense.
- **R4. Collapse nets into bundles (ticket bundle rtick/wtick/ord, AXI bundles) on one sheet.** Reduces line count but hides exactly the members the reviewers asked to trace (rslot, release, rv); rejected for this view.
- **R5. Layer toggle in one SVG (CSS classes).** Not usable in a printed specification; rejected.

Why the data/flow split: the review questions about data (where does R go, how is a descriptor fetched) and about flow (what stops issue, who wins AR) are different questions with different readers' paths, and the two kinds of net almost never need the same corridors. Identical positions let a reader overlay the sheets mentally.

Risks of this decomposition (to be judged by the next reviewer): a reader must flip between two sheets to follow a handshake against its data; flow sheet still has about 20 crossings in the right hand corridor; datapath blocks on the flow sheet are drawn without their buses and may look disconnected.
