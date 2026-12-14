# review-6 (independent image review, dma2-v2-r2 direct, commit 390685d)

Phase 1 answers: review-6-phase1.json (commit f56f383, made from the three PNGs only). Scored against circuit.json (partial 0.5); text and 1-bit meanings checked against circuit.json and understanding.md. PNG sha256 in review-6.json. At native size some arrowheads were too small to read (my confidence 0.55-0.6); at 2x zoom all were clear.

## Verdict per sheet
| sheet | accuracy | guessed (confidence <= 0.6) | MUST/major | verdict |
|---|---|---|---|---|
| chan-data | 6/6 = 100% | 0% | none | approve |
| chan-flow | 11/12 = 92% (F7, F8 half) | 25% (F2, F4, F7) | none | changes: guessed share above 20% |
| rob | 7/7 = 100% | 43% (R4, R6 read from caption, R7) | 1 major | changes |
| top | not scored (approved reference) | - | - | unchanged |

Partials: F7 (named wbsel and wvs, missed wvd and that wdec/wacc closes the beat, 0.5). F8 (dqe goes to issue.ce and also bz.de; the second sink is not drawn but is now declared in the footer; I only gave issue, 0.5).

## Text vs circuit
All sentences and 1-bit meanings are correct: 23 data/address nets on chan-data (counted: head r b rd rr dar rar ar desc dout cmd meta rtick wtick ord beat rdone daw sa aw dw sw w); sel = 1 picks descriptor (armux i0) / status (awmux, wmux i1) path; hold = OR of tft tfw tfr; stall = wr.dfull; oe = order empty; se = skid empty; sfull; tfull; bv; spop; pop and rslot sinks; block detail strings (4x304, 8 x 16, 2 x 129, 8x1). The omission list (tkv, bvn, cidn, fb/rb/busy, dqe -> bz.de) matches the circuit. No contradiction found. Unlisted minor: stub labels dar/rar/sa/daw on chan-flow carry no width while ar does.

## Status of review-5 majors
1. Right lane bundle on chan-flow: mostly fixed. Lanes awvd/agd now about 20 px (4 mm) apart, wvs/wbsel/was separated; I traced all three correctly. Crossings without dot remain (wacc, wvo cross awvd/agd) but the legend says so.
2. rob colours: fixed (read data green, tickets olive, flow grey as in chan).
Review-5 minors: rtick/wtick now olive (fixed); dqe sink declared (fixed); wvo now a stub shape (fixed); rob text 6.3 -> 7.0 pt (fixed); crossing note missing on chan-data legend (not fixed); top csr unnamed pins (not re-checked).

## Defects
MAJOR
1. rob, whole lower area (y 560-690, x 130-1270): sfull runs about 1130 of 1340 px (down at drain, along the bottom, up to skid) with 4 bends, crossing pop, clv, rslot-return, stall and se/spop verticals; se makes a U-turn around xfer to reach its se pin. Reader cannot tell without a long trace which of se, spop, sfull, stall belongs to which pair (my R4, R7 at 0.6) and may attach sfull or stall to the wrong block, or miss that skid-full stops drain. Level: grouping/placement (skid, xfer and drain closer, or sfull routed on a shorter side), then wire.
MINOR
- chan-data: label "wvs . 1" and "wvd . 1" touch the wmux edge (last "1" clipped); sw crosses daw and rdone crosses wtick without dot and the chan-data legend has no "crossing without dot" note. Level: label, legend.
- chan-flow: stub flags show the sheet digit next to nets whose width is 66 or 145 (dar, rar, sa, daw "1"), which reads like width 1; arrowheads are small (direction of awvd/agd/was needs zoom). Level: symbol size.
- rob: parallel pop/clv dashed olive wires 25 px apart with clv unlabelled; many 4-bend dashed routes. Level: wire.
- top (not scored): csr right edge has 6 wires on 3 pin names; w_mux pins unnamed (carried from review-5).
- Text: smallest text 7.0 pt on A4 landscape (12 units, 1340 viewBox to 277 mm), all four sheets; legible, under the usual 8 pt. Level: view.
- Boxes: ret/wr/fetch/rob blocks 55-65% empty on chan-data/chan-flow; costs space, causes no ambiguity.

## Consistency of the four sheets
Colours the same on all four (descriptor blue, read green, write orange, status pink, ticket olive, flow-control grey, dashed = control, thick+slash = bus >= 8 bit); mux symbols slim on all (docs/38 s7 conforms, port circles hidden). Differences: legends differ in entries (top has expanded instance and arbiter, rob has memory and functional group, chan has neither), which is acceptable; "flow control" is a thick grey bus in top (csr req/rsp) but a dashed grey stall net in chan/rob (minor); control-logic and FIFO fills are almost the same pale yellow (symbol ticks distinguish).

## Absolute bar ("usable in a chip design specification")
chan-data: yes. chan-flow: yes with zoom; the guessed share is a legibility issue of small arrowheads, not a wiring error. rob: not yet (major 1). top: yes.

## Earlier complaints (base2-chan-data / base2-chan-flow)
- Empty space in boxes: partly (blocks still 55-65% empty, but the unused page area is much smaller; placeholder boxes are gone).
- Bends: partly (chan data nets 0-2 bends, chan-flow mostly 1-2; rob 3-4).
- Selectors looking unconnected: fixed on chan-flow (dot junctions to mux and decoders); partly on chan-data (flag stubs by design, stated).
- Hard-to-follow data flow: fixed on chan-data (left to right, all 23 traced); partly on chan-flow (long tfw/hold/dqe runs).
- Late wires threaded through gaps: partly (chan-flow corridor opened; rob sfull/pop runs are exactly this).
