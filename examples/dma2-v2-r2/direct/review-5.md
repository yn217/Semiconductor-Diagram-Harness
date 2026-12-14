# review-5 (independent image review, dma2-v2-r2 direct)

PNG sha256 are in review-5.json. Phase 1 (review-5-phase1.json) was committed (6c0cd83) before phase 2. Scored against circuit.json, partial = 0.5.

## Verdict per sheet
| sheet | accuracy | guessed | MUST/major | verdict |
|---|---|---|---|---|
| top | 6/6 = 100% | 0% | none | approve |
| chan-data | 5/5 = 100% | 20% (D5 hedged, correct) | none | approve (guessed exactly at the limit) |
| chan-flow | 9/10 = 90% | 30% (F4, F5, F6 hedged) | 1 major | changes |
| rob | not scored (not in phase 1) | - | 1 major (colour language) | not rated |

Partial answers: F4 (wbwv/wbsel destinations not separable, 0.5), F6 (wdec.advd route to wr.wadv not traced, 0.5). F1 agd, F2 awvd (the two review-4 errors) are now correct.

## Text vs circuit (every sentence)
- top notes: all correct (aw_arb.hold = w_ord.full, wlast pops, wa0/wa1 return accept, ID bit 4 = channel, omissions arv/awv/wv/bz are the real list).
- chan-data: "all 23 data and address nets" = 23 in circuit (counted). rsplit/mux sentences correct.
- chan-flow: "every control net except tkv, bvn, cidn, fb/rb/busy" is incomplete: dqe has a second sink bz.de that is not drawn and not listed (minor omission, not stated). Sentence "hor: OR of the full flags stops issue" correct; wdec/awdec sentence correct.
- Contradictions: none found. Omissions beyond the dqe sink are stated.

## Defects
MAJOR
1. chan-flow, x=959..1029, y=290..740: six vertical lanes (awvd 959, agd 973, wad 987, was 1001, wbsel 1015, wvs 1029) at 14 px pitch (about 2.9 mm on A4); the wbsel label starts on the lane edge. Reader cannot tell which of wvs/wbsel/was reaches wmux, wdec or ret (my F4/F6 partials) and may attach a grant to the wrong channel of the write path. Level: wire (lane spacing), grouping (move wdec/awdec so these nets do not share a corridor).
2. rob.png vs top/chan: rob uses blue for read data (chan: blue = descriptor fetch, green = read data), green = address, control grey; its legend still has memory/arbiter/group/address entries not matching chan. Reader carrying colours from chan to rob reads rob's R/beat data as descriptor traffic. Level: view (legend/colour).
MINOR
- Text 7.0 pt on all three (12-unit text, 1340x915 / 1340x830 fitted to 277x190 mm; rob 6.3 pt). Readable but under the usual 8 pt.
- chan-data: wtick drawn green (read data) though it feeds the write generator; crossings rd x rar at the issue.ar pin and daw x sw without dot, and the chan legends lack the "crossing without dot = no connection" note that rob has.
- chan-data/flow: select/valid nets on sheet 1 are flag stubs only; reader must turn the page (by design, stated).
- top: csr has 3 named pins but 6+ wires end at its edge (hd0/1, k0/1, dn0/1) - unconnected-looking terminals; w_mux pins unnamed (a0, a1, wlast, sel, emp); wa0/wa1 detour about 800 units around the group; ar_arb/aw_arb RR circle glyph can read as an open terminal; wsel label touches its wire.
- chan-flow: dvf/dgnt verticals 16 px apart; agd/awvd close; wvo has no flag shape while sheet 1 treats it as stub.
- dqe second sink omitted (see above).
Box size vs content: chan-data ret (about 215x215, 4 text lines, 60-65% empty), wr (about 60% empty) and top ch0/ch1 (about 50%): the empty area costs page space and lengthens sw/rd/daw but does not make a wire ambiguous; on chan-flow ret's size is justified by 12 pins. Verdict: not harmful, minor. Unused area: chan-data top right (about 390x140) and lower left; chan-flow lower-left; about 15-20% of each page.
Symbols (docs/38 s7): slim muxes, rectangular arbiters, port circles hidden: conform.

## Absolute bar ("usable in a chip design specification")
top: yes after the minor csr pin names. chan-data: yes (data flow reads left to right, traceable). chan-flow: not yet; the right lane bundle must be opened (major 1). rob: no until colours match.

## Earlier complaints (base2-chan-data / base2-chan-flow)
- Empty space in boxes: partly (tighter, ret/wr still 60% empty on data).
- Bends: partly (data nets mostly 1-2 bends; was, wad, wbsel, ags still 3-4).
- Selectors looking unconnected: fixed on flow (dot junctions to mux and decoder), partly on data (flag stubs by design).
- Hard-to-follow data flow: fixed on data, partly on flow (right corridor).
- Late wires threaded through gaps: partly (the 959..1029 lane bundle is exactly this).

## review-4 majors
1 awvd/agd: fixed (traced correctly; lanes still tight, now part of new major 1). 2 wvo: fixed (short stub, wdec.vo traced). 3 omission list on picture: fixed (dqe sink missing, minor). 4 legend colour language: fixed for top/chan/data, NOT fixed for rob. 5 text size: partly (4.8-5.2 pt to 7.0 pt, rob 6.3).
