# Review 5 (independent image review, base 9f96643)

Phase 1 (front.png, bank.png only, 20 questions) is review-5-phase1.json, committed as 2da4b4e before phase 2. PNG sha256 of all five sheets are in review-5.json. overview, mem and admission PNGs are byte-identical to review 4; they got no phase-1 questions, so their review-4 result is carried over, not re-reviewed.

## Score (full 1, partial 0.5, against circuit.json, understanding.md, assumptions.json)
| Sheet | Score | Accuracy | Guessed |
|---|---|---|---|
| front (F1-F8) | 8 / 8 | 100% | 0% |
| bank (B1-B12) | 11.5 / 12 | 95.8% | 8.3% (B6) |

- B7 (wfr/fidx) 0.5: widths (3, 3) and the pair were right, but I wrote the direction MSHR to WB buffer. Circuit: WB buffer `hit` -> MSHR `wbw`, `fidx` -> `wfr`. At zoom the arrowheads clearly point at the MSHR. I misread at 1x; see R5-4.
- B6 (ents) correct (In-flight sets to Same-set and Refill block, 36 bits) but I hedged the direction, so it counts as guessed (1 of 12).
- F2 "who goes first": I answered "cannot tell". That is correct (it depends on the RR pointer state, which the picture does not give); not a guess.
- Every other answer matched circuit.json (net ids t_b2full, t_sel0, t_b3rse, t_full1/t_rdy1, t_isn/t_ise/t_isp, t_o1/t_push1/t_rsf1, bk_blk, bk_wg, bk_rg, bk_pending, bk_maddr, bk_rvld/bk_rsqf, bk_sec, bk_cv). Lookup2 has only record and sec as inputs; the question "query into Lookup" answered "cannot tell" is right.

## 1-bit nets and sentences
Every dotted/solid/dashed 1-bit net on front and bank checked against the circuit; roles match: empty (e0/e1, rspe, mrqe, rsp FIFO empty) dotted 1 = no data; full/busy/rblk/stall/rfull/fqfull dashed 1 = stop; pop, g, wg, rg, rd_gnt, wb_gnt, rsp_gnt dashed 1 = go; push, hv, sv, mv, cv, ov, rvld, fillv, sec, f0, beat, done, fin, wreq, rreq thin solid. All text sentences on both sheets (dispatch pop rule, response arbiter rule, reading guide, bank notes, legends) match the circuit. No false sentence. Weak points: "bit numbers: spec gap" is true (the circuit gives no ID bit position) but is not recorded in assumptions.json; "slot, rcnt = 3-, 2-bit indices" calls rcnt an index, it is a waiter count.

## Status of review 4
- R4-1 (response requester choice): FIXED at note level. The front sheet now states "requester r = requester ID field of rsp, one of 2; g[k] = 1 only if that Rsp FIFO is not full; a loser keeps its entry in the bank Response Q; RR among banks". F1 and F2 were answerable from it. Residual minor R5-1.
- R4-2 (rblk polarity): FIXED. rblk is drawn dashed back with "1=blocked" at the net, and the bank legend explains flag types. B1 answered correctly.
- R4-9 bank part (title): fixed (sheet says "one of 4 identical banks"); admission part unchanged (minor).

## Findings
MUST: none. Major: none.

Minor
- R5-1 front: the requester choice has no pin or ID tap on the Response box, only text; "spec gap" is not logged as an assumption. A reader can state the rule but not see where the ID is tapped.
- R5-2 bank: the Hazard checks (Same-set, Refill vs S0) have no output stub or pentagon, and the sheet shows only stall and go as sheet-5 flags (header says "Stalls only in Admission"). B11 could list only the external ports and two flags; sset, rcf, rstv, pq, lqf, mfull, wfull, wcf, infl, rfull-to-adm are not visible as leaving this sheet. Consistent with a "data paths" sheet, but a reader cannot trace sset/rcf to its sink.
- R5-3 bank: "indices" for rcnt (see above).
- R5-4 bank: wbw/wfr are 45 px stubs with 8 px arrowheads; one reviewer misread the direction at 1x. Reading was right at zoom.
- R5-5 text size: smallest text 12 px: front 7.0 pt, bank 7.1 pt on A4 landscape (277 x 190 mm, fit by the limiting side). Readable on screen, small on paper (R4-7 open).
- R5-6 front: "fire" is an event flag with no legend wording (legend has valid, empty, back only); "pop" still undefined (R4-8). Dispatch and Response frames are 480 px tall for 12 pins (R3-7).
- R5-7 bank: R4-4 still open (rslot/done/pending/rcnt four adjacent verticals; blue chk line crosses f0, write, wreq, wg without hops; long fin detour).

docs/38 section 7: no trapezoid or wide symbol on front or bank; Dispatch and Response are rectangles with labels; no edit-port circles. Section 5.6: boxes carry name, function, key parameter only (rules are outside as notes). Consistency with overview/mem/admission: titles "Sheet n/5", legends and polarity wording agree; front legend lacks the "flag" entry that bank has (fine, front has no event flags except fire).

## Absolute bar ("usable in a chip design specification")
front: yes for tracing widths, direction, handshake, arbitration rule, stop conditions. bank: yes for data paths and the three single-port conflicts; hazard and admission inputs must be read on sheet 5.

## Verdict per sheet (accuracy >= 80%, guessed <= 20%, no MUST/major)
- front: 100%, 0%, no major: APPROVE.
- bank: 95.8%, 8.3%, no major: APPROVE.
- overview, mem, admission: unchanged PNGs; review-4 APPROVE carried over, not re-reviewed.
Unimplemented validators: none run; all findings from images plus a dump of circuit.json nets for L2C2 and Bank2.
