# Wiring analysis (axixbar2)

- Prediction, not a routing result. Nothing here places or routes anything.
- Interface candidates group nets between the same two instances only; boundary ports are separate endpoints; nets with several sink instances are listed as fanout_nets and never merged.
- Repetition compares module/type, port structure and peer structure (peer module, port direction/kind/width); the index k is the declaration order of the members. Peer ports of equal structure but different function cannot be told apart.
- Cuts: a vertical (horizontal) cut is a gap between box x (y) intervals that no box overlaps; a net crosses it when its endpoints lie on both sides (box centres). Free lanes = gap / 8 px track. Detours around the cut are not modelled, so a crossing count above the lane count means likely congestion, not a certain failure.
- Pin capacity is that of the box at its text-only size (measure.js); a box with more pins grows, so "overflow" marks pin-driven boxes, not an error. Side defaults: in=left, out=right unless a plan gives sides.
- Drawn nets are data/address nets (the default view draws no control nets); crossing_nets_all includes control nets for views that draw them.

## axi_xbar (top)

6 instances, 74 nets. Wires individually: 74 (drawn 55); as interfaces: 32 units (drawn 31, 6 candidates).

Top hubs: dm0 (20 drawn / 30 nets), dm1 (20 drawn / 30 nets), mx0 (15 drawn / 21 nets), mx1 (15 drawn / 21 nets), mx2 (15 drawn / 21 nets)

Interface candidates:
- if1 dm0 <-> mx0: m0_aw_s0(65b dm0>mx0), m0_ar_s0(65b dm0>mx0), m0_w_s0(73b dm0>mx0), b_s0_m0(6b mx0>dm0), r_s0_m0(71b mx0>dm0), aw_g_s0_m0(1b mx0>dm0), ar_g_s0_m0(1b mx0>dm0), w_g_s0_m0(1b mx0>dm0) [AMBIGUOUS]
- if2 dm0 <-> mx1: m0_aw_s1(65b dm0>mx1), m0_ar_s1(65b dm0>mx1), m0_w_s1(73b dm0>mx1), b_s1_m0(6b mx1>dm0), r_s1_m0(71b mx1>dm0), aw_g_s1_m0(1b mx1>dm0), ar_g_s1_m0(1b mx1>dm0), w_g_s1_m0(1b mx1>dm0) [AMBIGUOUS]
- if3 dm0 <-> mx2: m0_aw_s2(65b dm0>mx2), m0_ar_s2(65b dm0>mx2), m0_w_s2(73b dm0>mx2), b_s2_m0(6b mx2>dm0), r_s2_m0(71b mx2>dm0), aw_g_s2_m0(1b mx2>dm0), ar_g_s2_m0(1b mx2>dm0), w_g_s2_m0(1b mx2>dm0) [AMBIGUOUS]
- if4 dm1 <-> mx0: m1_aw_s0(65b dm1>mx0), m1_ar_s0(65b dm1>mx0), m1_w_s0(73b dm1>mx0), b_s0_m1(6b mx0>dm1), r_s0_m1(71b mx0>dm1), aw_g_s0_m1(1b mx0>dm1), ar_g_s0_m1(1b mx0>dm1), w_g_s0_m1(1b mx0>dm1) [AMBIGUOUS]
- if5 dm1 <-> mx1: m1_aw_s1(65b dm1>mx1), m1_ar_s1(65b dm1>mx1), m1_w_s1(73b dm1>mx1), b_s1_m1(6b mx1>dm1), r_s1_m1(71b mx1>dm1), aw_g_s1_m1(1b mx1>dm1), ar_g_s1_m1(1b mx1>dm1), w_g_s1_m1(1b mx1>dm1) [AMBIGUOUS]
- if6 dm1 <-> mx2: m1_aw_s2(65b dm1>mx2), m1_ar_s2(65b dm1>mx2), m1_w_s2(73b dm1>mx2), b_s2_m1(6b mx2>dm1), r_s2_m1(71b mx2>dm1), aw_g_s2_m1(1b mx2>dm1), ar_g_s2_m1(1b mx2>dm1), w_g_s2_m1(1b mx2>dm1) [AMBIGUOUS]

Repetition:
- rep1 Demux [dm0, dm1] REGULAR
- rep2 Mux [mx0, mx1, mx2] REGULAR

Feedback: 13 data back edges, 15 control back edges, 1 cycles.

Pins exceed the capacity of the text-only box (the box then grows with its pins; these boxes become pin-driven): dm0, dm1, mx0, mx1, mx2

## Demux

15 instances, 53 nets. Wires individually: 53 (drawn 27); as interfaces: 51 units (drawn 27, 2 candidates).

Top hubs: awdemux (5 drawn / 12 nets), wdemux (5 drawn / 11 nets), ardemux (5 drawn / 11 nets), bjoin (5 drawn / 7 nets), rjoin (5 drawn / 7 nets)

Interface candidates:
- if1 wdemux <-> wfifo: wdone(1b wdemux>wfifo), wempty(1b wfifo>wdemux)
- if2 ardemux <-> idr: arfire(1b ardemux>idr), arstall(1b idr>ardemux)

Repetition:
- IRREGULAR register [awsp, arsp]
- IRREGULAR register [brr, rrr]

Feedback: 0 data back edges, 7 control back edges, 1 cycles.

Pins exceed the capacity of the text-only box (the box then grows with its pins; these boxes become pin-driven): awdemux, wdemux, ardemux, bjoin, rjoin, err

## Mux

12 instances, 34 nets. Wires individually: 34 (drawn 19); as interfaces: 31 units (drawn 19, 2 candidates).

Top hubs: awarb (3 drawn / 9 nets), wmux (3 drawn / 8 nets), ararb (3 drawn / 7 nets), bdemux (3 drawn / 3 nets), rdemux (3 drawn / 3 nets)

Interface candidates:
- if1 awarb <-> wfifo: awfire(1b awarb>wfifo), wfull(1b wfifo>awarb)
- if2 wfifo <-> wmux: wsel(1b wfifo>wmux), wempty(1b wfifo>wmux), wdone(1b wmux>wfifo)

Repetition:
- IRREGULAR register [awrr, arrr]
- IRREGULAR register [awsp, arsp]

Feedback: 0 data back edges, 11 control back edges, 2 cycles.

