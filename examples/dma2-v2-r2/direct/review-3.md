# review-3 (independent image review)

Verdict: **changes**. Thresholds met (accuracy 96.6%, guessed 3.4%) but three major defects remain. sha256 of the 4 PNGs: see review-3.json. Phase 1 (review-3-phase1.json) was committed before phase 2.

## Accuracy (28/29 = 96.6%)
- top 5/5, chan-data 7/7, chan-flow 12.5/13, cross-sheet 1.5/2, rob 2/2.
- "traced" answers: 27.5/28 = 98.2%. "guessed from name": 1/29 = 3.4% (F7 ldp, scored 0.5: real sinks dq.pop and ret.mv; I found only dq).
- Partial: X2 (wvs goes to wmux.v1 only).
- Honest caveat: F11, F12, F13 and T5's return path were traced with low confidence (crowded dashed lanes); they were right but the picture does not make them reliable.

## (i) Omissions
Acceptable as declared: arv/awv/wv (valid, shown as arvo/awvo/wvo on flow), bz/busy, tkv, bvn, cidn, dqe->bz. Minor: with bvn and wv0/wv1 omitted, W valid into w_mux is nowhere visible. Undeclared: ldp -> ret.mv is not readable (see major 3).

## (ii)/(iii) Defects
MAJOR
1. top, w_mux/w_ord (x~750-940, y~540-600): wlast (to w_ord.pop), emp and wa0/wa1 (to wacc) share a dashed corridor. A reader cannot tell which line returns to w_ord and which to the channel; wlast cannot be traced. Level: wire (separate lanes) / pins.
2. chan-data, meta/wtick (x~780-840, y~430-580): label "meta 96" sits next to the wtick wire into wr; a reader assigns meta to wr (actually wtick -> wr, meta -> ret.dmeta). Level: wire/label.
3. chan-flow, dq/issue/hor region (x~560-940, y~170-350): dqe, ldp, hold, stall lanes overlap with labels off their wires. Reader cannot give direction or sinks of ldp (also ret.mv) or hold. Level: wire/pins.
MINOR
- Chan sheets have no pin names on blocks (which port a net enters is unknown). Level: pins.
- ret/issue/wr/rob boxes large for 2-3 text lines; chan-data top-right empty. Level: blocks.
- rob: labels struck by wires (slot, rlast, we), long pop loop at y~680; legend wording differs from other sheets.
- top: w_mux label crossed by red border; hold/push/gch crammed.
- Symbols (slim mux, RR glyph on arbiters, FIFO ticks, ghost placeholders for other-sheet blocks) are consistent with docs/38 s7 as far as visible (spec not re-read). Title and legend now consistent on all sheets.
- Split helps: each sheet is far less dense and the same positions make flipping cheap, but flow sheet blocks have no data context, so tracing a control net to its payload needs both sheets (X1/X2 doable). Net positive.
Absolute bar "usable in a chip design specification": top near, rob near, chan-data yes, chan-flow not yet.

## vs chan-r4-before-split and review-2
Fixed: top w0/w1 single line; title/legend/colors; left lanes mostly; groups restored. Partly: right-bottom control cluster (split across sheets, still 3 lanes at x~1200-1260), meta/wtick/rtick (separated but label ambiguous), ret/issue oversize (groups back, boxes still large). Not fixed: none outright.
