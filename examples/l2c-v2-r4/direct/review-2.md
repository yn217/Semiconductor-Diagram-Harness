# Review 2 (independent image review) of overview, front, mem, bank, admission

Phase 1 (pictures only, 26 questions) is in review-2-phase1.json, committed before phase 2. PNG hashes in review-2.json. Base: 9ec0605.

## Scores (full 1, partial 0.5, against circuit.json and understanding.md)

| Sheet | Score | Accuracy | Guessed | Cannot tell | Verdict |
|---|---|---|---|---|---|
| overview | 5.5/6 | 92% | 17% (O4) | 0% | approve |
| front | 5/5 | 100% | 0% | 0% | approve |
| mem | 3.5/4 | 88% | 0% | 25% (M3) | NOT approved (R2-1 major) |
| bank | 10.5/11 | 95% | 0% | 0% | approve |
| admission | 4/4 | 100% | 0% | 0% | approve |

Misses. O4 0.5: I named busy and round robin from the sheet but not the empty condition; the sheet draws busy[0..3] and qe into the dispatch but states no pop rule (circuit: pop only if queue not empty and bank not full). M3 0.5: terminal rdy of the Fill demux found, its source (not full of the addressed bank, circuit fdemux detail) is not drawn. B5 0.5: I read rcnt as Refill to MSHR; the circuit and, when zoomed to 4x, the picture say MSHR to Refill (the arrowheads are about 5 px at 1x). B7 counted full: arbiter refill input, Refill vs S0 rw, Refill block rw match bk_refwr.

## Text on the sheets against the circuit

Checked every sentence: overview subtitle and parameter lines, front subtitle and Reading guide, mem panel captions and terminal key, bank header note and footer, admission tags and footer. Widths (200, 144, 48, 560, 520, 8, 547, 1279, 416, 208, 552, 40, 36, 10, 9, 3, 2, 4), bank PA[7:6], 32 KiB 2-way, queue depths (4 x 200, 4 x 144, Response Q 8 x 144, MSHR 8, WB 4, In-flight 4 x 9), pointer widths 4/4/2/2 and the pointer load-on-fire rule match. No sentence contradicts the circuit. Omissions and claims:
- R2-1 "Not modelled: memory READY" (overview, front) is true for mem_rd/mem_wr, but mem_fill_rdy is modelled and its rule is not drawn (see R2-1).
- R2-3 every legend is titled "same on every sheet" but they differ.

## Findings

MUST: none.

Major
- R2-1 mem (and overview, which only draws the terminal), pins/blocks: the Fill demux has no select input and no drawn cause of rdy. The circuit says select = bank bits in the fill ID and rdy = fill queue of the addressed bank not full. The sheet shows f0..f3 entering the demux and rdy leaving, with no rule; "by bank bits" does not say bits of which field (the 520-bit fill, the ID inside it). Reader gets wrong: cannot tell whether mem_fill_rdy is AND of all f[k], or depends on the addressed bank, and cannot place the select field. Cannot do: write the memory-side handshake. Same for the Ack demux select (8 bit ack ID), less critical, no backpressure. Fix level: pins (draw sel/ID taps on both demuxes) plus one rule sentence.

Minor
- R2-2 bank, wire: rcnt (MSHR to Refill) is a thin 5 px arrowhead between three other vertical nets of opposite direction (slot, done up; pending, rcnt down); one reviewer misread it at 1x. Level: wire (larger arrowheads or direction grouping).
- R2-3 all, view: legends say "same on every sheet" but differ: overview has bundle and symbols; front has symbols and RR register; mem has RR and demux, no NOT/FIFO; bank has no symbols although it shows FIFO icons, memory icons and a register flag; admission has no payload line. Level: view.
- R2-4 sheet numbering: front "sheet 1/2", mem "sheet 2/2", bank "Sheet 1 of 2", admission "2/2", overview none; five sheets, three numbering schemes. The title "Bank2" reads as bank number 2 beside Bank 0..3 on other sheets. Level: view.
- R2-5 bank, wire: the blue chk line to MSHR (y about 565) crosses four refill nets (f0, write, wreq, wg) without hop marks; the long fin line runs over the top and the whole left edge (detour about 1500 px) but is unambiguous. Level: wire.
- R2-6 bank/admission, pins: stall, go are pentagon flags only; nfree/full/wfull of MSHR, nfree/full of WB, pq and lqf of Arrays are not on the bank sheet at all (only sheet 2, footer text says so). Level: view. lqf, pq, wcf, rcf, sset, npend are not spelled out anywhere.
- R2-7 admission, pins/view: infl and go sit on the right with no C tag although infl is a credit input; net colours follow the source block (purple for MSHR full/wfull, which are not read-command nets) while the legend says colour = interface; MSHR pin "wfull" feeds Admission "wcf" while the WB pin "full" feeds "wfull". Level: pins.
- R2-8 overview, concept: 24 identical per-bank boxes in 6 columns, rows mostly empty; the Request block pair (Bank column) and arbiter inputs carry [0..3] clusters about 15 px wide; arrowheads sit mid-run on the bundle at the bottom (a large arrowhead on a horizontal run before the [0][1][2][3] drops), so merge versus branch is ambiguous. Level: blocks.
- R2-9 overview, view: demux drawn as a rectangle but legend shows an octagon; mem uses the slim symbol. docs/38 section 7: no wide trapezoid, arbiters rectangular, editing port circles hidden, junction dots kept: complies.
- R2-10 box size and unused area: Dispatch and Response boxes (front) are 480 px tall with 12 pins, arbiters on mem are 300 to 400 px tall with pins on one edge; admission sheet right third and bank sheet lower left corner empty; Refill block and Same-set frames mostly empty. Level: blocks.
- R2-11 smallest text on A4 landscape (277 x 190 mm, fit by width): 7.0 pt (overview, front), 7.1 pt (mem, bank), 8.2 pt (admission). Width numbers and pin names are at that size. Readable on screen, small in print. Level: view.
- R2-12 front/overview: bank bundles end in arrowheads on both the strand and the trunk; dispatch pop rule not stated (O4). Level: concept.

Terminals that look unconnected: none found. Crossings on front and mem: none; overview none beyond the shared bundle drops.

## Status of review-1 majors
- X1 shared bus impression: fixed (subtitle now "four dedicated nets", hollow bundle with strand [k] and "4 x 200").
- X2 dashed payload on mem: fixed (fill and ack thick/thin solid, dashed only for back signals).
- X3 colour mismatch: fixed (ack orange, grey front end, same legend colours; no stray orange on front).
- X4 unnamed RR and pop pins: fixed (d/en/q, nptr/fire/ptr, pop0/pop1 named, widths 4/1/4).
- X5 front size and crossings: fixed for crossings (one straight wire per bank row) and size (1348 px, 7 pt); the 7 pt remains a minor (R2-11).

## bank.png against rounds/r5-bank-before.png
Before: one crowded sheet, rotated pin names, about 15 crossings of 547/144/416 nets, Admission shown as a box with "12 status inputs", Refill age and hazard blocks in the top band. Now: horizontal pin names, data-path columns, hazard checks in a left column, Admission, Refill age and the stall conditions moved to admission.png with C/H/R tags, so stall causes are readable (all four admission questions traced). Gains: traceability (9 of 11 traced with no ambiguity), fewer crossings (4, at one lane). Losses: Admission's inputs are no longer visible on the data sheet (R2-6); rcnt direction harder to read (R2-2).

## Verdict per sheet
- overview: 92%, guessed 17%, no major: approve (minors R2-3, R2-4, R2-8, R2-9, R2-11).
- front: 100%, 0%, no major: approve.
- mem: 88%, guessed 0% but cannot-tell 25%, R2-1 major: not approved.
- bank: 95%, 0%, no major: approve (R2-2, R2-5, R2-6 are minor; R2-2 caused one misread).
- admission: 100%, 0%, no major: approve (R2-7).
Note: the absolute bar (usable in a chip design specification) is held by the minors listed; none blocks tracing, but 7 pt text and the unnamed rdy/select rules are the weakest points.
