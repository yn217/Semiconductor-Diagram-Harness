# Review 1 (independent image review) of direct/overview.png, front.png, mem.png

Phase 1 answers (pictures only) are in review-1-phase1.json, committed before phase 2. PNG hashes in review-1.json.

## Scores (full 1, partial 0.5, against circuit.json and understanding.md)

| Sheet | Score | Accuracy | Guessed share | Verdict |
|---|---|---|---|---|
| overview | 9.5/10 | 95% | 15% (O1 in-bank link guessed, O2 only via legend text) | NOT approved |
| front | 5.5/6 | 92% | 17% (F4 meaning of the three RR lines) | NOT approved |
| mem | 6/6 | 100% | 0% | NOT approved |

Misses: O1 0.5 (outside segments right; the miss decision between Request, Read cmd, Fill and Response cells is not drawn). F4 0.5 (widths and directions 4/1/4 right; nptr/fire/ptr not named on the sheet).
All other answers matched the nets (t_b*req, t_b*full -> busy, t_pop0, t_rsf*, t_b*rdg, t_b2fqf, t_memwrv, t_b2ack, t_isn/ise/isp).

## Findings (MUST none)

Major
- X1 overview, concept/view: subtitle "one shared bus per interface" and a single drawn line with taps look like a time-shared 200-bit bus. The circuit has four dedicated nets per interface. Only "4 x 200" and the legend contradict it. Reader implements a shared bus (1/4 the wires).
- X2 all sheets, view: dashed means handshake companion (overview), any bank-bound flow incl. 520-bit fill payload and 8-bit ack (mem), group frame (front). The overview legend says thick solid = payload, mem draws payload thick dashed. Fill and ack change style between sheets.
- X3 front, view: orange = generic control on front, but = ack on overview and mem; grey busy on front vs blue dashed on overview. Orange is not in the front legend.
- X4 front, pins: RR pointer lines unnamed (mem names nptr/fire/ptr, d/en/q); pop0/pop1 enter unnamed pins at box top/bottom. Load-on-fire cannot be read from the picture.
- X5 front, view: 2560 px wide with 10-11 px text (about 3 pt at page width); about 40 unmarked crossings from long wires (req3, busy lines). Traceable but slow.

Minor
- X6 overview: payload+valid merged into one arrow (stated); no in-bank link, so O1 not answerable (stated, details bank.svg).
- X7 overview: bus labels sit on their lines and mask them; tight [0..3] arrow clusters at arbiter inputs.
- X8 overview: much empty row space, dense text boxes; NOT gate drawn as rounded box vs triangle on front; demux rectangle vs slim symbol on mem. docs/38 s7: arbiters are rectangles (ok), no wide trapezoids (ok), no editing port circles visible (ok), junction dots present on front.
- X9 overview: RR pointers and bank select omitted; stated in Key parameters text.
- X10 mem: tall boxes with pins on one edge and large empty interior; Ack panel packed tighter than the other panels; small text.
- X11 front: width labels touch pin stubs; rotated busy pin names tiny; "Ready = NOT full" placed inconsistently.

Terminals that look unconnected: none found. Branch ambiguity: front req-FIFO out splits three ways at a dot (clear). Merged arrows: X6 only.

## Verdict per sheet
- overview: accuracy 95%, guessed 15%, but X1, X2 major: not approved.
- front: accuracy 92%, guessed 17%, X2, X3, X4, X5 major: not approved.
- mem: accuracy 100%, guessed 0%, but X2 (cross-sheet payload style) major: not approved. Closest to approval; fixing the dashed convention (or declaring it on all sheets) would likely clear it.

## Comparison with earlier rounds (last)
r5-overview-before.png: bundles of ribbons with 40 dashed/solid parallel strokes crossing each other, bank rows as boxes, no block detail. Current overview is far more traceable (rows and columns, taps), has the same cell-level omission, and now adds explicit req/rsp/queue blocks. The "shared bus" impression is new in the current version (the ribbon version said "members are individual nets"); the old legend was more honest on this point, the new one is cleaner to trace.
r3-mem-crossbar.png: all pins of four banks wired to the shared blocks with about 100 crossings and unreadable traces. Current mem sheet (per-channel panels, one straight wire per net) is a clear improvement: all six questions traced with high confidence versus guessing in r3.
