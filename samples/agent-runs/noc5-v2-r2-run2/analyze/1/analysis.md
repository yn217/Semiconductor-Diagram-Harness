# Wiring analysis (noc5v2-2)

- Prediction, not a routing result. Nothing here places or routes anything.
- Interface candidates group nets between the same two instances only; boundary ports are separate endpoints; nets with several sink instances are listed as fanout_nets and never merged.
- Repetition compares module/type, port structure and peer structure (peer module, port direction/kind/width); the index k is the declaration order of the members. Peer ports of equal structure but different function cannot be told apart.
- Cuts: a vertical (horizontal) cut is a gap between box x (y) intervals that no box overlaps; a net crosses it when its endpoints lie on both sides (box centres). Free lanes = gap / 8 px track. Detours around the cut are not modelled, so a crossing count above the lane count means likely congestion, not a certain failure.
- Pin capacity is that of the box at its text-only size (measure.js); a box with more pins grows, so "overflow" marks pin-driven boxes, not an error. Side defaults: in=left, out=right unless a plan gives sides.
- Drawn nets are data/address nets (the default view draws no control nets); crossing_nets_all includes control nets for views that draw them.

## NOC5 (top)

24 instances, 122 nets. Wires individually: 122 (drawn 20); as interfaces: 122 units (drawn 20, 0 candidates).

Top hubs: xbar (10 drawn / 15 nets), iuN (2 drawn / 13 nets), iuE (2 drawn / 13 nets), iuS (2 drawn / 13 nets), iuW (2 drawn / 13 nets)

Repetition:
- rep1 InputUnit [iuN, iuE, iuS, iuW, iuL] REGULAR
- rep2 OutputUnit [ouN, ouE, ouS, ouW, ouL] REGULAR / linked rep4 aligned
- rep3 register [sxrN, sxrE, sxrS, sxrW, sxrL] REGULAR
- rep4 register [gvrN, gvrE, gvrS, gvrW, gvrL] REGULAR / linked rep2 aligned

Feedback: 0 data back edges, 56 control back edges, 1 cycles.

Pins exceed the capacity of the text-only box (the box then grows with its pins; these boxes become pin-driven): xbar

## InputUnit

18 instances, 42 nets. Wires individually: 42 (drawn 9); as interfaces: 40 units (drawn 9, 2 candidates).

Top hubs: demux (3 drawn / 7 nets), xmux (3 drawn / 4 nets), q0 (2 drawn / 6 nets), q1 (2 drawn / 6 nets), stamp (2 drawn / 5 nets)

Interface candidates:
- if1 demux <-> q0: push0(64b demux>q0), we0(1b demux>q0)
- if2 demux <-> q1: push1(64b demux>q1), we1(1b demux>q1)

Repetition:
- rep1 fifo [q0, q1] REGULAR / linked rep2 aligned, rep3 aligned, rep4 aligned
- rep2 compute [ft0, ft1] REGULAR / linked rep1 aligned, rep3 aligned, rep4 aligned
- rep3 compute [rc0, rc1] REGULAR / linked rep1 aligned, rep2 aligned, rep4 aligned
- rep4 control [st0, st1] REGULAR / linked rep1 aligned, rep2 aligned, rep3 aligned, rep5 aligned
- rep5 register [cx0, cx1] REGULAR / linked rep4 aligned

Feedback: 0 data back edges, 22 control back edges, 2 cycles.

## OutputUnit

5 instances, 10 nets. Wires individually: 10 (drawn 2); as interfaces: 10 units (drawn 2, 0 candidates).

Top hubs: tx (2 drawn / 2 nets), dec (1 drawn / 3 nets), boundary_flit (1 drawn / 1 nets), boundary_tx (1 drawn / 1 nets), vst (0 drawn / 3 nets)

Feedback: 0 data back edges, 8 control back edges, 0 cycles.

## VcAlloc

20 instances, 70 nets. Wires individually: 70 (drawn 0); as interfaces: 70 units (drawn 0, 0 candidates).

Top hubs: s1_0 (0 drawn / 23 nets), s1_1 (0 drawn / 23 nets), s1_2 (0 drawn / 23 nets), s1_3 (0 drawn / 23 nets), s1_4 (0 drawn / 23 nets)

Repetition:
- rep1 control [s1_0, s1_1, s1_2, s1_3, s1_4] REGULAR / linked rep3 aligned
- rep2 control [s2_0, s2_1, s2_2, s2_3, s2_4] REGULAR / linked rep4 aligned
- rep3 register [r1_0, r1_1, r1_2, r1_3, r1_4] REGULAR / linked rep1 aligned
- rep4 register [r2_0, r2_1, r2_2, r2_3, r2_4] REGULAR / linked rep2 aligned
- IRREGULAR register [r1_0, r2_0, r1_1, r2_1, r1_2, r2_2, r1_3, r2_3, r1_4, r2_4]

Feedback: 0 data back edges, 110 control back edges, 1 cycles.

## SwAlloc

20 instances, 70 nets. Wires individually: 70 (drawn 0); as interfaces: 65 units (drawn 0, 5 candidates).

Top hubs: ia0 (0 drawn / 18 nets), ia1 (0 drawn / 18 nets), ia2 (0 drawn / 18 nets), ia3 (0 drawn / 18 nets), ia4 (0 drawn / 18 nets)

Interface candidates:
- if1 ia0 <-> iar0: ipn0(1b ia0>iar0), ipq0(1b iar0>ia0)
- if2 ia1 <-> iar1: ipn1(1b ia1>iar1), ipq1(1b iar1>ia1)
- if3 ia2 <-> iar2: ipn2(1b ia2>iar2), ipq2(1b iar2>ia2)
- if4 ia3 <-> iar3: ipn3(1b ia3>iar3), ipq3(1b iar3>ia3)
- if5 ia4 <-> iar4: ipn4(1b ia4>iar4), ipq4(1b iar4>ia4)

Repetition:
- rep1 control [ia0, ia1, ia2, ia3, ia4] REGULAR / linked rep3 aligned
- rep2 control [oa0, oa1, oa2, oa3, oa4] REGULAR / linked rep4 aligned
- rep3 register [iar0, iar1, iar2, iar3, iar4] REGULAR / linked rep1 aligned
- rep4 register [oar0, oar1, oar2, oar3, oar4] REGULAR / linked rep2 aligned

Feedback: 0 data back edges, 105 control back edges, 1 cycles.

