# review-1 (independent image review)

Accuracy: 70% (6 correct, 2 partial, 2 cannot tell). Verdict: **changes** (accuracy < 80%, major issues).

## Readback
- Which wire carries the doorbell for channel 0? -> csr.k0 -> ch0.kick, 1b [high]: correct
- AR grant to channel 1? -> ar_arb -> ch1.argnt (arg1, 1b); grant pin not identified [medium]: correct
- W order queue push / data? -> aw_arb.push -> w_ord.push 1b; stores granted channel (gch) [medium]: correct
- What stops AW arbiter? -> w_ord (full) -> aw_arb.hold, 1b [medium-high]: correct
- Which block selects desc over data on AR? -> armux ('desc wins'); selector arpri/arsel not drawn [high]: partial (true source arpri.sel, not drawn; no sel wire)
- Slot release block / strobe? -> ret.release -> issue.release, labelled 3b [medium]: partial (IR: ret.rv -> issue.rv, 1b strobe; drawn as release.3)
- Wire stopping Issue on ticket-queue full? -> cannot tell (note says 'hold, not drawn') [none]: cannot tell (hor.hold -> issue.hold omitted)
- Status write completed to Issue? -> ret.dne -> issue.dne, 1b [high]: correct
- What clears burst-complete bit in ROB? -> cannot tell (ROB is an opaque box) [none]: cannot tell
- Done pulse of ch0? -> ch0.done -> csr.dn0, 4b [high]: correct

## Own questions
- How is a descriptor fetched? csr.hd0 head(48)+kick -> fetch; fetch.ar dar66 -> armux i0 -> ar; R returns via rsplit(isDesc) rd136 -> fetch.r; desc304 -> dq -> fork. (answerable)
- Where is W ordering enforced? w_mux passes W of the channel at head of w_ord; wsel from w_ord, wlast pops (red group + note). (answerable)
- How is a channel slot released? ret.release(3) -> issue.release; strobe not distinguished from slot id. (partial)
- How is status write-back arbitrated vs data? ret.wbsel -> wmux; awmux select has no visible driver wire. (partial)
- What backpressures descriptor fetch? dq.full -> fetch.full (dfull 1b). (answerable)

## Findings
- **major** (circuit/omission) Chan: hor.hold->issue.hold, arpri/arsel, ardec, rv strobe, awmux select not drawn; Issue stop and desc priority exist only in notes Fix (blocks/pins): Add the OR block and hold wire, and visible sel pins on armux/awmux
- **major** (circuit/mismatch) Chan ret->issue 'release . 3' vs IR 1b strobe rv Fix (pins): Reconcile IR and picture
- **major** (circuit/omission) Rob is an opaque box; burst-complete clear (rslot) untraceable; rtick/beat/rdone semantics unexplained Fix (view/concept): Add a Rob sub-diagram or expanded view
- **major** (visual) Chan: meta.96 and dne/release dashed returns run the whole left side crossing nets; hard to trace Fix (grouping/wire): Place ret closer to issue; column layout for read/write/retire; reroute
- **minor** (rule) Top: hd0.48/k0.1/dn0.4 labels sit on wires; grant dashed lines run along data buses at x~445/565 Fix (wire): Offset labels, separate grant from data buses
- **minor** (visual) Top: w_ord and ch boxes oversized for content; big empty areas; arrowheads on hold/push small Fix (blocks): Shrink boxes, tighten band
- **minor** (visual) Chan: wbsel dashed loop to wmux long; kick label overlaps head wire region Fix (wire): Reroute wbsel, move label

No MUST issue found; majors are omitted control nets, opaque Rob, long return wires.