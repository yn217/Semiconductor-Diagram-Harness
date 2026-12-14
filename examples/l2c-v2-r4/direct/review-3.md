# Review 3 (independent image review) of mem.png

Phase 1 (picture only, 10 questions) is in review-3-phase1.json, committed (8a46354) before phase 2. Base 3702d2f. PNG sha256 in review-3.json.

## Score (full 1, partial 0.5, against circuit.json, assumptions.json, understanding.md)
Q1 1, Q2 1, Q3 1, Q4 1, Q5 1, Q6 1, Q7 1, Q8 1, Q9 0.5, Q10 1 = 9.5/10 = 95%. Guessed 0% (all traced or read from annotations; Q7 and Q10 medium confidence but traced). Cannot tell 0%.
Q9 0.5: I read mrqe as a valid into the arbiter, because the sheet key says "e/v valid". The circuit net ms_rqe comes from snd.nse and means "nothing to send" (understanding.md: e/empty = 1 means no data).

## Sheet text against the circuit
Checked: title, subtitle, three-line captions per panel, terminal key, the select/rdy/spec-gap/no-rdy annotations, widths 48, 1, 560, 520, 8, 2, 1, 2 (nptr/fire/ptr), block names, RR pointers.
- Widths, directions, ID = 8 b of 520 = {bank, MSHR slot}, ack 8 b = {bank, WB entry index}, rdy = not fqfull of the addressed bank (fdemux detail), no ack backpressure, no READY for mem_rd/mem_wr: all match.
- Stated specification gap: true. circuit.json and understanding.md give ID = {bank, slot} and {bank, WB index} with no bit numbers. Not stated by the sheet, also undefined: the 8-bit ID has 2 bank bits plus 3 slot bits (or 2 index bits), so 3 (or 4) bits are of unknown content. Minor omission, see R3-3.
- Contradiction: key "e/v valid" (see R3-1).

## R2-1 of review-2: fixed (annotation level)
Select field (bank bits of the ID inside the 520-bit fill), the rdy rule (not fqfull of the addressed bank only) and the Ack equivalent are now stated, and phase 1 Q1, Q2, Q5 were answered correctly from the picture. Residual: the demux still has no select pin or ID tap; the rule is text, not wire (R3-4).

## Findings
MUST: none.

Major
- R3-1 mem, label/key: the subtitle says "e/v valid" and the layout draws mrqe as a plain 1-bit line named like mwbv. In the circuit mrqe is the Read Q "nothing to send" (empty polarity, 1 = no read), while mwbv is a true valid. Reader gets wrong: implements the read-arbiter request input active-high, so an idle bank is arbitrated as having a command (or the grant logic is inverted). Cannot do: write the polarity of the arbiter inputs without opening the circuit. front.png's reading guide ("valid = NOT empty") adds to the confusion. Fix level: label (key "e empty (1 = nothing to send), v valid") or invert the net in the circuit.

Minor
- R3-2 mem, key: "ov", "nptr", "fire", "ptr", "d", "en", "q", "in", "v", "rdy" are not in the terminal key; "front end, internal" legend entry has no use on this sheet; the key points to front.svg/bank.svg and omits admission and overview (Other sheets line). Level: view.
- R3-3 mem, annotation: gap text omits that only 5 of the 8 ID bits are assigned (bank 2 + slot 3 / WB index 2). Level: annotation.
- R3-4 mem, pins: the Fill and Ack demuxes show no select input and no f[k]-to-rdy structure; a reader who wants the wire must use the text. Acceptable, not blocking. Level: pins.
- R3-5 mem, view: legend/title wording "same on every sheet" is gone here but other sheets still carry it with different content (R2-3 open there). Level: view.
- R3-6 mem, notation: fqfull is drawn on mem as "fqfull" (bank pin) and "f0..f3" (demux pin) but overview calls the net "fqfull 4 x 1" and the demux pin "f[0..3]"; the Fill demux "v" input is "fv" on overview ("o,fv[0..3]") and "v" here, and the output pin per bank is "fv0" on mem. Names differ by sheet. Level: label.
- R3-7 mem, view: the panels leave large empty blocks (arbiters 300 to 400 px tall with pins on one edge; Ack panel lower left); docs/38 section 7 compliance otherwise OK (slim octagonal demux, rectangular arbiters, no editing port circles, no wide trapezoid). Level: blocks.
- R3-8 mem, size: smallest text 12 px = 7.1 pt on A4 landscape (277 x 190 mm, fit by width, 0.208 mm/px). Readable on screen, small in print. Level: view.

Defects: labels touching: none found; label "fqfull"/"f0" next to the demux edge are close but separate. Terminals looking unconnected: none (every pin has a wire; mem_fill_v and mem_fill_rdy have arrows). Ambiguity: the mem_fill_v line goes only to the demux "v" pin, and the sheet does not say whether fv[k] is v gated by the select; assumed from fdemux (v input, per-bank fv outputs). Crossings: none.

## Absolute bar and verdict
Usable in a chip design specification? Almost: width, direction and handshake are traceable and the earlier major is fixed, but the polarity statement for e is wrong and would produce a wrong implementation.
Accuracy 95% (>= 80), guessed 0% (<= 20), but one major (R3-1): NOT approved. After R3-1 is fixed at label level this sheet would be approved.
