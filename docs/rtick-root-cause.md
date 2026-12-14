# DMA2 net rtick (Chan, issue -> rob): root cause experiments

Date 2026-12-13. Plan: examples/dma2-v2-r2/plans/c1.json (Chan plan identical in c1..c3). Reproduce with the throwaway script that calls `validatePlan` and then `makeView(project(Chan), engine.modules.Chan)` directly (module Chan only, so each run takes under a second). Nothing in `harness/` or `rules/` was changed for the experiments; where the plan schema refuses a field (channels, route_order in `modules`), the field was injected into the engine plan after validation, which is the only way to test it.

## Baseline (plan-apply now returns routing_failure)

```
status UNROUTABLE, net rtick, "module Chan: no automatic route rtick"
cause destination_port_congestion, blocking_nets [beat, wtick]
region x1073 y414 w80 h224, nearest blocks issue, rob, fork
```

Facts from the geometry (harness/layout.js:190-196, planapi.js:53-83): Chan has no `ports` in the plan, so every terminal is the BOX CENTRE and the wire is clipped to whichever edge the route leaves by (geometry.js `anchor`). issue is 243 x 34 px, rob 88 x 34 px (measure.json), rob is placed straight below issue (gap 110, aligned_x). Four data nets end at rob (rr, rtick, beat out, rdone out) and five leave issue (ar, rtick, wtick, ord, plus cmd in).

## Experiments (one factor at a time; "moves" = the first failing net changes, it is not a success)

| id | factor | experiment | result | conclusion |
|---|---|---|---|---|
| E0 | baseline | c1 as is | FAIL rtick (dest congestion: beat, wtick) | reference |
| a1 | pins | issue.rtick bottom, rob.rtick top (only these two) | FAIL rtick (now source congestion: cmd, rar) | pin pair alone moves the congestion to the issue end |
| a2 | pins | a1 + rob.r left, rob.beat right | FAIL b (dest congestion: beat, meta, sa) | rtick no longer first failure; b fails |
| a3 | pins | all drawn issue/rob ports pinned (in left, out right, rtick bottom/top) | FAIL b | same, rtick routes |
| a4 | pins | rtick on the same side (left, left) | FAIL rtick (source congestion) | worse than a1 |
| a5 | pins | other nets pinned, rtick unpinned | FAIL b | rtick routes when its neighbours get distinct pins |
| a6 | pins | every drawn port of Chan pinned (in left, out right) | FAIL rr (source: rd) | blind side rule breaks other flows |
| g1-g3 | pins | pins by geometry (side facing the peer, order by peer coordinate), spacing x1, x1.5, x2 | FAIL rr (source: rd) in all | rr/rd leave rsplit toward targets stacked in one column; spacing does not help |
| b1 | size | all Chan detail text cut to 12 chars (boxes shrink, plan unchanged) | FAIL rdone (dest: sw, beat, meta, sa, b) | rtick routes, rdone (rob -> ret) fails |
| b2 | size | b1 + a1 pins | FAIL rtick (source) | size and pins interact; neither alone fixes it |
| b3 | size/gap | issue-rob gap 110 -> 300 | FAIL rdone | rtick routes, rdone fails |
| c1,c2 | space | every Chan gap x1.5 / x2 | FAIL rdone (dest: sa, b) | rtick routes with more space, rdone and b still fail at ret |
| c3 | space | gaps x2 + a1 | FAIL rtick | pins a1 make it worse again |
| c4 | space (channel) | a channel for rtick between issue and rob (engine-level; the Chan plan schema rejects `channels`) | FAIL b (dest: beat, sa) | rtick routes; b fails |
| d1 | order | route_first/route_order = rtick (engine-level; schema rejects `route_order` in `modules`) | FAIL b | rtick routes when routed first |
| d2 | order | d1 + a1 pins | FAIL b | same |
| a9,g4 | order+pins | all-pin plans with rtick first | FAIL rr | the failure follows the unplaceable net |
| e1 | view | hide wtick and beat (set net and port kind to control in a scratch IR copy) | FAIL rdone | rtick routes after the two blockers disappear |
| e2 | view | hide rr | FAIL rdone | same |
| e3 | view | hide wtick, beat, rr | FAIL rdone | same |
| e5 | view | show all control nets | FAIL rtick (same as baseline) | the already hidden control nets are not the cause |
| f | router | not run separately (see below) | - | not concluded |

## Reading

1. rtick is not "unroutable": it routes in c4, d1, d2 (channel or first), b1, b3, c1, c2 (space or size), e1-e3 (fewer blockers) and a2, a3, a5 (more pins). Every single change moves the first failure to another net (rdone, b, rr) in the same two clusters (rob and ret). The failing net is the LAST net to be routed into a terminal region that cannot hold all of them.
2. Spacing (b3, c1, c2) and view reduction (e1-e3) fix rtick but not the cluster. Pins fix rtick when they cover its neighbours (a2, a3, a5) and still leave b failing at ret.
3. Route order and a reserved channel (c4, d1, d2) fix rtick directly, which proves that rtick fails only because earlier nets (beat, wtick) take its tracks. Neither can be written in a plan today: `modules.<id>` accepts only blocks, relative, groups, ports (planapi.js MODULE_KEYS, and the placement schema).
4. The cause that is common to all failures is TERMINAL CONGESTION: unpinned ports share the box centre, and rob and ret each terminate 4-6 data nets within a 40 px window (`routingFailure` cause is destination_port_congestion or source_port_congestion in every failing run; channel_full and blocked_by_block never appear).

## Proven layer

Pins and placement (the terminal side) together with route order in modules: pins decide where the wires meet (a2, a3, a5), order decides who gets the tracks (d1, d2, c4). Size (b1, b3), space (c1, c2) and view (e1-e3) each relieve rtick but do not remove the congestion, so they are contributing, not sufficient. The router is NOT concluded as the cause: no run showed a free path that the router missed, and an independent path search (factor f) was not run. Conclusion for the Designer: write a pin plan for rob, ret and issue (the measure.json feature gives sizes and pin capacity) and place rob so that rr does not pass the fetch column.

## What an engine change would need (not done)

- accept `route_order` and `channels` in `plan.modules.<id>` (planapi.js MODULE_KEYS and schemas/placement), since d1 and c4 are the cheapest proven fixes for the net that failed;
- report in routing_failure which later nets also fail (cascade), so a Designer does not fix rtick and meet b.

## Caveats

Experiments run on module Chan only; the top module routed in the earlier rounds. e* hide nets in a scratch copy of the IR, which is a view change, not a fix. g* pin heuristics are mine and may be poor.
