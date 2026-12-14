# Review 4 (independent image review of the five sheets, commit 47c6624)

Phase 1 (pictures only: overview, front, mem, bank, admission; 24 questions) is in review-4-phase1.json, committed (45d3681) before phase 2. PNG sha256 values are in review-4.json.

## Score per sheet (full 1, partial 0.5, against circuit.json, understanding.md, assumptions.json)
| Sheet | Questions | Score | Accuracy | Guessed (answers with a guessed element) |
|---|---|---|---|---|
| overview | O1-O5 | 5 / 5 | 100% | 0% |
| front | F1-F4 | 3.5 / 4 | 88% | 25% (F4) |
| mem | M1-M4 | 4 / 4 | 100% | 0% |
| bank | B1-B8 | 7.5 / 8 | 94% | 12.5% (B7) |
| admission | A1-A3 | 3 / 3 | 100% | 0% |

Partial credit. F4 (trace rsp of Bank 3 to requester 1): I traced Bank 3 rsp to Response rsp3 and then out1/push1 to Rsp FIFO 1 to rsp1, but nothing in the picture says why a response goes to requester 1; the circuit says "by requester ID", and the destination FIFO must not be full. That choice is guessed. B7 (`rblk`): I traced the line to the Refill `blk` pin and the feed `ents` (In-flight sets), but missed the second feed (refill write `rw`, 547) of the Refill block, and the polarity (1 = blocked) is nowhere on the sheet; I guessed it. The first 24 answers are small samples, so one question moves a sheet by 12 to 25 points.

Phase 1 results checked against the circuit: all "1 = empty" answers (O1, F1, M1, B1) were right and traceable; R3-1 is fixed (see below). Widths and directions of rcnt (2, MSHR to Refill), rslot (3, Refill to MSHR), done (1, Refill to MSHR), rblk (1, Refill block to Refill), hv/hit, rfull, go, wreq/rreq/beat to rstv all match circuit.json.

## Polarity and role, net by net (1-bit nets)
Checked every dotted (empty), solid thin (valid), dashed (back) and the legends, keys and notes on the five sheets against the circuit.
Correct: mrqe, rspe, rsp0/1 empty (dotted, 1 = none; NOT empty gives rsp_v), req FIFO empty to e0/e1 (dotted), full, busy, rdy through NOT, stall, hold, wg, rg, rd_gnt, wb_gnt, rsp_gnt, fqfull, rfull, wfull, mfull, lqf, wcf, mwbv, ov, fillv, fv, mem_fill_v, mem_rd_v, mem_wr_v, hv, sv, mv, sec, tchv, wreq, rreq, beat, go.
Wrong or inconsistent drawn role (name of net: drawn / circuit):
- bank `rblk` (Refill block to Refill `blk`): thin solid "valid, 1 = data present" / circuit: blk = 1 means refill blocked (stop). No text on the sheet states the polarity. See R4-2.
- admission `sset`, `rcf`, `rstv`: thin solid (valid style) / circuit: 1 = stop admission (hazard, hazard, refill starvation bound). The same sheet draws the other stop flags (lqf, mfull, wcf, wfull, rfull) dashed back. Tags H and R and the note "rstv = 1 stops admission" carry the meaning. See R4-3.
- front/overview `pop0/pop1` (dispatch to Req FIFO) and `Rsp FIFO pop` (from rsp_rdy): dashed back, "1 = go" as the legend wording for rdy/grant; "pop" is not named in any legend. Fine in practice. Minor (R4-8).
Stated meanings checked: "empty 1 = NO data", "busy[k] = bank k full, 1 = no space", terminal key on mem (e, ov, v, g, fv, f, in, rdy, nptr, fire, ptr), "rdy = not fqfull of the addressed bank only, not an AND of f0..f3", the spec-gap text (only 5 of 8 fill ID bits and 4 of 8 ack ID bits are assigned), the admission notes (credit, hazard, refill age counts waits for write port or reply port), the bank sheet note (store hit wins the write port, hit wins the reply port, refill waits). All match the circuit. No false sentence found.

## Findings
MUST: none.

Major
- R4-1 front (also overview), pins: the Response arbiter has no drawn rule for picking requester 0 or 1 (circuit: "4 x 2 RR by requester ID", and a grant only if the destination Rsp FIFO is not full). The Dispatch side draws its selection (Bank select boxes feeding sel0/sel1), the Response side only has out0/out1 and f0/f1. Reader cannot: say from the picture which requester gets a response, or that the ID field of the 144-bit response decides; would implement a fixed or round-robin requester choice. Same class as the earlier R2-1. Level: pins (a sel pin or an ID-tap annotation).
- R4-2 bank, label/legend: `rblk` is drawn like a valid (thin solid, 1) and its polarity (1 = refill blocked) is not stated on any sheet; `blk` as a pin name does not remove the conflict with the legend. Reader gets wrong: reads rblk = 1 as "refill may proceed", or at least cannot write the Refill hold condition. Cannot do: derive the stall of the refill from the picture. Same class as the fixed R3-1, smaller (one net). Level: label or line style (dashed back with "1 = blocked").

Minor
- R4-3 admission, style: sset, rcf, rstv drawn solid (valid) though they are stop conditions; the other stop flags on the sheet are dashed. Tags H and R and the text keep it readable. Level: line style.
- R4-4 bank, wire: rslot, done (up) and pending, rcnt (down) run as four adjacent verticals 35 px apart with short arrowheads; direction readable only at zoom (R2-2 open). The blue chk line to MSHR still crosses f0, write, wreq, wg without hop marks (R2-5 open); fin detour long.
- R4-5 overview, concept: [0]..[3] clusters at arbiter and dispatch inputs only ~15 px wide; arrowheads on both strands and trunk (R2-8, R2-12 open).
- R4-6 mem, key: "internal" legend colour has no use on the sheet; Fill and Ack demuxes still have no select pin (R3-4) and notation differs from overview (f0 vs f[0..3], fv vs v, R3-6); panels have large empty blocks (R3-7).
- R4-7 all, text: smallest text 12 px = 7.0 pt on A4 landscape (277 x 190 mm, fit by the limiting side) on overview, front, mem, bank; 8.2 pt on admission (1000 x 788 px). Readable on screen, small on paper (R2-11, R3-8 open).
- R4-8 front/overview, legend: "pop" not defined; "NOT full" labels and the numbers "1" beside the NOT gates sit within 5 px of pin names (FIFO full/pop/empty row is tight but nothing touches).
- R4-9 bank/admission, title: "module Bank2" and "(Bank2)" read as bank number 2 beside Bank 0..3 (bank sheet says "one of 4 identical banks"; admission does not). infl on admission has no C tag while it is a credit input; bank sheet shows only stall/go flags, the other admission inputs exist only on sheet 5 (R2-6, R2-7 open).

Defects: labels touching: none found. Ambiguous branches: the pop/e branch points on front are clear (dots); the bundle ends on overview are the weakest spot. Unconnected-looking terminals: none; mem_fill_v goes only to the demux (not stated whether it gates the select, assumed).
docs/38 section 7: demux on mem is slim octagonal; other boxes are rectangles with labels (allowed); no wide trapezoid; no edit port circles; arbiters rectangular. Oversize frames: Dispatch and Response boxes on front (480 px tall, 12 pins) and mem arbiters 300 to 400 px are large for their pin count (minor, R3-7).
Consistency: legends, titles "Sheet n/5" and polarity wording are now the same on all five sheets; net names for the Fill demux differ between overview and mem (R3-6).

## Earlier reviews
- R3-1 (e/v valid): FIXED. mem key now "e: EMPTY, 1 = nothing to send" and all five sheets draw empty dotted; O1, F1, M1, B1 answered correctly from the picture.
- R3-3 (5 of 8 ID bits): FIXED. R2-3 (legend "same on every sheet"): FIXED in wording; legends differ by sheet content (acceptable). R2-4 numbering: FIXED (n/5), "Bank2" title open (R4-9). R2-9 (overview demux vs legend): FIXED.
- Open minors: R2-2, R2-5, R2-6, R2-7, R2-8, R2-11, R2-12, R3-2 (residual: "internal" legend item), R3-4, R3-6, R3-7, R3-8.

## Absolute bar and verdict per sheet
Usable in a chip design specification? Overview, mem, admission: yes for tracing widths, directions and handshakes. Front and bank: not yet, because one decision each (requester choice, rblk polarity) cannot be read from the picture.
- overview: 100%, guessed 0%, no major: APPROVE (minors R4-5, R4-7).
- front: 88%, guessed 25% (> 20%), major R4-1: NOT approved.
- mem: 100%, guessed 0%, no major: APPROVE (minors R4-6, R4-7).
- bank: 94%, guessed 12.5%, major R4-2: NOT approved. (Borderline: one net, one label; after R4-2 is fixed at label level it is approved.)
- admission: 100%, guessed 0%, no major: APPROVE (minors R4-3, R4-7, R4-9).
Unimplemented validators: none checked here; all findings come from the images and the circuit files.
