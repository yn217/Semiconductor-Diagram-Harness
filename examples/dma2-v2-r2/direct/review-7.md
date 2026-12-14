# review-7 (independent image review, dma2-v2-r2 direct, base dc9851b)

Phase 1 (review-7-phase1.json, commit f81e5f6) was made from chan-data.png, chan-flow.png and rob.png alone; I used no zoom (everything at the native 1340 px render). Scored against circuit.json (partial 0.5). PNG sha256 in review-7.json.

## Verdict per sheet
| sheet | accuracy | guessed | MUST/major | verdict |
|---|---|---|---|---|
| chan-data | 7/7 = 100% | 0% | none | approve |
| chan-flow | 10.5/11 = 95% | 27% (F2 start pin, F4, F8) | 1 major | changes |
| rob | 8/8 = 100% | 0% | none | approve |
| top | not scored (frozen reference, no trace) | - | none found | no verdict (consistency checked only) |

Partial: F4 (wdec): I got sel, vo, acc and the wacc source right, but gave advs as an input; in the circuit wdec.advs -> ret.swadv (was) and wdec.advd -> wr.wadv (wad) are both outputs (0.5). F2 (ags = awdec.advs -> ret.sgnt) and F8 (was = wdec.advs -> ret.swadv) were right but I could only name the start pin by guessing. All three sit in the right-hand lane bundle of chan-flow. Everything else traced and matches circuit.json (D1-D7, F1, F3, F5-F7, F9-F11, R1-R8), including that rar crosses rd without connection (D7) and that wr also feeds stall -> rob.stall.

## Text against circuit
All sentences and 1-bit meanings agree with circuit.json: 23 data/address nets counted on chan-data; sel = 1 picks descriptor (arsel) / status (awsel, wbsel) path; hold = OR of tft/tfw/tfr; stall = wr.dfull; dqe, dfull, valid/grant/accepted key; oe = order empty; se, sfull, tfull, bv, we/re, spop/pop; rob caption (pop -> order.pop + valid.clv, rslot -> rob.rslot + valid.clr, re -> rob.re + skid push, done 5 = valid,err,slot); widths entry 131, beat 129, head 16. Declared omissions (tkv bvn cidn fb rb busy, dqe -> bz.de) match. Unresolved assumption (circuit, not the drawing): the circuit's armux detail says "sel=1: descriptor (i0)" while awmux/wmux say "sel=1: status (i1)", so the i0/i1 convention flips between muxes; the drawing states the meaning (sel=1 = descriptor/status path), which is right for all three. Unlisted: wemp on top has no meaning stated (suggested earlier in log.md, not added).

## Review-6 status
- MAJOR rob sfull/se/spop/stall run: fixed (skid above drain, sfull straight about 80 px, xfer under skid; my R2/R4/R7 all high confidence).
- chan-data wvs/wvd label touching wmux: fixed. chan-data legend crossing note: fixed (visible, v16). arrowheads small: fixed on chan-data/chan-flow/rob (2.69 mm), not on top (2.27 x 2.07 mm). rob parallel pop/clv wires: fixed (one wire, dot). rob 4-bend dashed routes: partly (21 bends, oe/pop still 3).
- chan-flow stub flags dar/rar/sa/daw show only the sheet digit and no width: not fixed (minor).
- top csr/w_mux pin names, flow-control style grey bus vs dashed: not fixed (frozen). Smallest text 7.0 pt: not fixed. Empty box interiors: not fixed.
- Review-5 right lane bundle: partly (lanes separated, but see major 1).

## Defects
MUST: none.
MAJOR
1. chan-flow, right half (x 780-1320: wvd, wad, was, ags, agd, awvd, wacc, wvo, wbsel, wbwv lanes, 4 crossings without dot). Reader gets wrong or cannot do: confirm which of wad/agd/was/ags is advance-data vs advance-status and where each ends (I needed guesses for ags, was, and the direction of wdec.advs/advd); a designer can attach the status grant ags to the wrong decoder output, or miss that wdec.advd feeds wr.wadv. Level: placement (put awdec/wdec so advs runs straight to ret and advd straight to wr, grouping sinks by source side) then wire; add an arrowhead-bearing side convention (outputs on one side).
MINOR
- chan-flow: stub flags dar/rar/sa/daw carry no width and the digit reads like width 1 (symbol/label).
- chan-flow/chan-data: block positions differ between sheets (declared), so a reader cannot overlay them; ret, wr, issue interiors 55-70% empty (placement).
- chan-data: sw and daw run as parallel verticals about 20 px (4 mm) apart then cross; traceable but tight (wire).
- rob: edge terminals (rdone, tfull, stall, bv, beat, rtick, tkv) have no destination note on the sheet; only the caption names retire (label).
- top: csr and w_mux/r_dmx/b_dmx pins unnamed; wemp meaning missing; arrowheads 2.27 x 2.07 mm vs 2.69 on the others (frozen).
- All sheets: smallest text 7.0 pt (12 units on 1340 to 277 mm), below the usual 8 pt (view/page).

## Consistency and docs/38 section 7
Colours, dashed = control, thick+slash = bus >= 8 bit, mux symbols identical and slim on all four sheets; section 7 satisfied (no wide trapezoids; arbiters are rectangles; no edit port circles on muxes; ar_arb/aw_arb carry a round-robin glyph). Pins named on top (head kick done ar argnt aw awgnt w wacc b r) match chan sheets and widths (48, 66, 145, 7, 136, 4). Differences: top flow-control is a thick grey bus (csr) vs dashed grey in chan; arrowhead size differs; legends differ by content (acceptable).

## Absolute bar ("usable in a chip design specification")
chan-data yes. rob yes. top yes (minor pin naming). chan-flow: not yet; the right-hand bundle is the one place where a spec reader cannot reliably get the accept/grant wiring.

## Complaints vs base2-chan-data / base2-chan-flow
- Empty space in boxes: partly. Page fill is 94-96% (base2 had large voids and 17 sparsely used boxes), but ret/wr/issue interiors stay mostly blank.
- Bends: partly. base2 chan-flow 56 bends / 35 crossings, chan-data 21 / 8; chan-flow now about 30 bends (log), chan-data 0-2 per net, rob 21. Several flow nets still have 2-3.
- Selectors looking unconnected: fixed on chan-flow (arsel branch dots to armux and ardec, mux selects reached); partly on chan-data (selects are flag stubs by design, wires on sheet 2).
- Hard-to-follow data flow: fixed on chan-data (left to right, all 7 traces right, 0 guesses); partly on chan-flow (clear on the left, ambiguous on the right bundle).
- Late wires threaded through gaps: partly. The base2 gap threading (hold, stall, tft, dqe through the middle) is much reduced and rob sfull is now short, but tfw, stall, awvd, agd, done remain long lanes through gaps.
