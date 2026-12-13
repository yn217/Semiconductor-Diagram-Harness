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

- Identical instances: ch0/ch1 are two boxes, same size, with an array tag `[Chan x2]`; their detail lives only in chan.svg.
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
- The big mostly-empty channel boxes waste area; they could carry the array tag only. Kept large so chan.svg is visibly "the inside".
- Chan view: the descriptor chain runs right to left (against reading direction) to keep R-in near the AXI column; the data buffer inside WrGen and the ticket queues are hidden in boxes (`Chan:tkv`, `hold` not drawn).
- Control nets not drawn (35 in Chan, 10 in top) are NOT_CHECKED by the checker.
