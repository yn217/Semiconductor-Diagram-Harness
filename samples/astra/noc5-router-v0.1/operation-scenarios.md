# NOC5 operation scenarios

Expected behavior is defined by `contract-v0.1.md`. These vectors must be executed against a reference model before Circuit IR is treated as a behaviorally checked sample.

## N5-OP01 — each XY direction and Local ejection

Inject one unique flit at Local for destinations East, West, North, South, and `(0,0)`, one at a time with credit available. Each must leave the corresponding output unchanged and exactly once; all other output valid signals stay low.

## N5-OP02 — five disjoint simultaneous transfers

Present one eligible flit at each physical input, with destinations chosen to produce five distinct outputs and adequate per-VC credits. All five outputs may grant in one cycle; each ingress queue pops once and each matching credit decrements once.

## N5-OP03 — five-way same-output contention

Present eligible requests from N/E/S/W/Local to East. The East arbiter grants exactly one; four losers remain stable. Hold all five contenders and observe round-robin service, preserving each input's data and VC identity.

## N5-OP04 — dual-VC eligibility and blocked preferred VC

At one physical input, make VC0 preferred but its desired output/VC credit count zero. Make VC1 eligible for a different output with credit. The selector may choose VC1 and must not pop or advance VC0. When VC0 credit returns, both priorities and per-VC order must remain correct.

## N5-OP05 — per-output/per-VC credit isolation

Exhaust East/VC0 while leaving East/VC1 and North/VC0 available. East/VC0 requests hold; the other two transfers may proceed. Deliver a return to East/VC0, then confirm launch resumes no earlier than the following cycle.

## N5-OP06 — credit conservation and invalid returns

Exercise repeated launch/return pairs, simultaneous valid return and launch, return with no outstanding downstream slot, a fifth return, and launch at zero credit. Valid cases keep `available + outstanding = 4`; invalid cases are rejected without corrupting state.

## N5-OP07 — ingress backpressure and one-cycle credit return

Fill a selected input/VC queue to four entries, attempt a fifth write, then grant one head. Verify no fifth acceptance at full, exact data/order, and a same-input/same-VC credit-return pulse exactly one cycle after pop.

## N5-OP08 — invalid VC identity and route field boundaries

Present VC bit inconsistent with selected queue; present destinations at `−8`, `−1`, `0`, `1`, and `7`, plus vectors exercising X priority over Y. Verify mismatches and malformed requests do not alter queue or grant state.

## N5-OP09 — reset with queued flits and outstanding egress credits

Assert synchronous reset while ingress queues contain data and several egress credits are outstanding. No transfers or credit events are accepted during reset. After release, queues/priorities reset and credits return to four; pre-reset data is not emitted.

## N5-OP10 — operation overlay reference

Use N5-OP03 as a fixed-geometry operation view. Highlight active input heads, selected East grant and its output credit update; mark the four losing heads as held. Base block and route coordinates must remain identical.
