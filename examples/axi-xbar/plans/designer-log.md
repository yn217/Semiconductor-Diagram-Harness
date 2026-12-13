# Designer log: axi-xbar (docs/35 designer role)

Circuit IR revision axixbar1. Plans c1..c3 are cold candidates, coordinates only in plan JSON. All three ended UNROUTABLE: no preview.png exists for any candidate. `samples/axi-xbar/best-designer.png` is the DIAGNOSTIC drawing of c3 (not a result). Group frames are fixed by the IR and must stay disjoint, so M0/M1/S0..S2 each have to be a compact block (staggered members make the frame swallow boundary ports; REJECTED seen once).

## c1 lanes (managers left column, subordinates right column)
- Strategy: AW/W/AR lanes flow right, B/R lanes flow left; 2x3 fan-out in the middle zone. Intent: understanding.md s4 (five separate channels, two mirrored manager groups, three mirrored subordinate groups, response opposite to request, W FIFO steering, spill at pipeline ends).
- Status: UNROUTABLE, `b_s2_m0` (all request nets routed; last B response failed). MUST fails: not evaluated (no validation.json).
- Seen: spaghetti mesh of ~6 wires per channel in the middle; joins' right-hand pins are fenced by earlier verticals. Earlier rounds: wfifo blocking wmux pins (fixed by moving wfifo), arb i1 pin moved to bottom, manager pitch widened to 1000. Splitting join pins (i2 bottom, ie top) made it worse (m1_ar_s0).
- Next: new cold structure (c2/c3).

## c2 columns (managers top row, subordinates bottom row, vertical channel columns)
- Intent: s4 per-channel vertical columns, B/R columns run up, repetition of two manager and three subordinate blocks, ID widening visible entering the subordinate row.
- Status: UNROUTABLE, `m1_ar_s0`. All AW, W fan-outs and many AR routed; failures move between nets (m0_aw_e, m1_aw_s0, s1_wm, m1_ar_s0) each time I changed a pin side. Seen: cleanest-looking decomposition (decode and ID table beside request column) but a very wide figure (about 2900 px) and M1 must cross to the far-left S0.
- Next decision: stopped (round limit); a narrower layout (columns 120 px, managers closer) is untried.

## c3 hub (M0 left, M1 right mirrored, subordinates stacked in the centre)
- Intent: s4 where managers compete: each arbiter takes M0 on its left pin and M1 on its right pin; request chains run down; responses go to both managers.
- Status: UNROUTABLE, `b_s1_m0` (every request net and the W/AR/AW lanes routed). Seen: most readable structure; B/R return wires jam at the join input pins. Trying `ie` on top gave `layout: operation id or steps` rejection (possible engine bug with that pin set, not investigated).
- Best candidate: c3 (furthest, symmetric), but BLOCKED: no MUST pass evidence.

## Missing APIs / observations
- Router order: unroutable nets depend on route order; the plan cannot express net order or wire channel reservations (`channels` is advisory only). A plan-level channel reservation or route priority would let the Designer separate B/R return paths.
- No way to place boundary ports via `ports`; they appear as `boundary_<port>` blocks and take part in group-frame overlap checks.
- No sub-module plans; unconnected (control-only) instances (`wfifo`, `amap`) still need coordinates.
- Rounds: more than 5 attempts were spent on whack-a-mole pin side changes; the 2-per-cause rule was not followed strictly.
