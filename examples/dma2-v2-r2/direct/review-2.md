# review-2 (independent image review)

Verdict: **changes**. Set B accuracy is 90% (>= 80%), but several major defects remain.

PNG sha256: top 2f766919..ed72, chan 2c6a8dbe..a63b, rob 6c0c516b..d04e5 (full hashes in review-2.json). Phase 1 answers are in review-2-phase1.json, committed before phase 2.

## Accuracy
- Set A: 9.5/10 = 95% (A8 partial: pop also pops the order queue).
- Set B: 13.5/15 = 90%. top 3/3, chan 9.5/11 (86%), rob 1/1. Partials: B11 wbsel also reaches wdec.sel; B12 ldp (issue.pop -> dq.pop, ret.mv) source unidentified and dq missed; B13 awsel also reaches awdec.sel.
- Caveat: many Chan answers (B3-B8, B10-B12) were low-confidence guesses; several were right via names and plausibility, not clean tracing. The score overstates real traceability in Chan. A hidden sink on a select (wbsel/awsel go to a decoder too) is visually lost.

## (i) Correctness / omissions
All checked nets match the IR (sources, sinks, widths). Omissions (valid/busy/tkv/bvn/cidn) are acceptable as declared, except: the W-accept return (wa0/wa1 -> wacc) is drawn in Chan (wacc into wdec) but absent from Top, so the two views disagree. Minor.

## (ii)/(iii) Defects
MAJOR
- Chan, right-bottom cluster (x1600-1900, y400-1050): about ten dashed controls (awvo, agd, ags, awsel, wvd, wad, tfw, was, wbsel) overlap in 3 lanes; labels sit on wires (wad on the sw data wire, agd/ags); not traceable. Level: grouping/wire.
- Chan, left lanes x250-330: dgnt/rgnt/rvf/arsel/arvo/argnt run near-parallel with unhopped crossings; arsel label on wires. Level: wire/blocks.
- Chan, y250-335: meta/wtick/rtick two 96b buses 15px apart, labels struck through by vertical wires (meta, dgo, ldp, cmd). Level: wire.
- Chan: ret (280x600) and issue are oversize for one line of text; pins far from each other; long wires result; region groups of the earlier round were dropped. Level: blocks/grouping.
- Top, W bus x=640: w0 and w1 are drawn as one continuous line from ch0 to ch1 with taps into w_mux, crossing hold/push/gch; reads as one net. Level: wire.
- Views: Chan has title at bottom and no legend; Top has title on top plus legend; Rob has title on top, no legend. Colors (peach/cream/purple/green/gray) are never explained. Level: view.
MINOR
- Top: hd0/k0/dn0 and hd1/k1/dn1 labels on wires; w_mux label crossed by the red dotted border; hold/push/gch crammed; b0/r1/b1 crossings without hops; pin dots dropped.
- Rob: pop loop (y680) with T branch to valid.clv is ambiguous; slot/rlast/we/sfull/stall labels struck by wires; re/rslot/loop lanes at x960-1000 near-parallel.
- Symbols: arbiters are boxes, muxes are slim trapezoids (acceptable per docs/38 s7, not re-read); consistent across Top/Chan.
Absolute bar "usable in a chip design specification": Top near, Rob near, Chan not (too dense, text small at 2080 px wide).

## Comparison with earlier versions (last)
Improved: Top slim muxes and tighter boxes; Chan now draws hor, arpri, ardec, awpri, awdec, wdec so hold/select/grants exist (review-1 majors on omitted hold/sel/ardec fixed); Rob view exists; symbols consistent.
Worse: Chan density and label/wire collisions are much higher than round 3 (which was readable with regions); groups removed; title moved to bottom; Top lost pin dots.
