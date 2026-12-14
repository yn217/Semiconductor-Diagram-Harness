# Wiring analysis (DMA2-1)

- Prediction, not a routing result. Nothing here places or routes anything.
- Interface candidates group nets between the same two instances only; boundary ports are separate endpoints; nets with several sink instances are listed as fanout_nets and never merged.
- Repetition compares module/type, port structure and peer structure (peer module, port direction/kind/width); the index k is the declaration order of the members. Peer ports of equal structure but different function cannot be told apart.
- Cuts: a vertical (horizontal) cut is a gap between box x (y) intervals that no box overlaps; a net crosses it when its endpoints lie on both sides (box centres). Free lanes = gap / 8 px track. Detours around the cut are not modelled, so a crossing count above the lane count means likely congestion, not a certain failure.
- Pin capacity is that of the box at its text-only size (measure.js); a box with more pins grows, so "overflow" marks pin-driven boxes, not an error. Side defaults: in=left, out=right unless a plan gives sides.
- Drawn nets are data/address nets (the default view draws no control nets); crossing_nets_all includes control nets for views that draw them.

## DMA2 (top)

18 instances, 20 nets. Wires individually: 20 (drawn 18); as interfaces: 20 units (drawn 18, 0 candidates).

Top hubs: a0 (3 drawn / 4 nets), c0 (3 drawn / 4 nets), a1 (3 drawn / 4 nets), c1 (3 drawn / 4 nets), ar (3 drawn / 3 nets)

Repetition:
- rep1 Stream [s0, s1] REGULAR
- IRREGULAR Issue [a0, a1]
- IRREGULAR Retire [c0, c1]

Feedback: 0 data back edges, 2 control back edges, 2 cycles.

## Issue

8 instances, 13 nets. Wires individually: 13 (drawn 12); as interfaces: 13 units (drawn 12, 0 candidates).

Top hubs: ctx (6 drawn / 6 nets), join (6 drawn / 6 nets), free (2 drawn / 3 nets), inc (2 drawn / 2 nets), left (2 drawn / 2 nets)

Feedback: 3 data back edges, 1 control back edges, 2 cycles.

Pins exceed the capacity of the text-only box (the box then grows with its pins; these boxes become pin-driven): ctx, join

## Stream

10 instances, 16 nets. Wires individually: 16 (drawn 11); as interfaces: 16 units (drawn 11, 0 candidates).

Top hubs: pair (5 drawn / 6 nets), sel (3 drawn / 4 nets), pack (3 drawn / 3 nets), rob (2 drawn / 4 nets), add (2 drawn / 3 nets)

Feedback: 0 data back edges, 2 control back edges, 2 cycles.

Pins exceed the capacity of the text-only box (the box then grows with its pins; these boxes become pin-driven): pair, pack

## Retire

7 instances, 10 nets. Wires individually: 10 (drawn 7); as interfaces: 10 units (drawn 7, 0 candidates).

Top hubs: meta (2 drawn / 3 nets), seen (2 drawn / 3 nets), decode (2 drawn / 2 nets), order (2 drawn / 2 nets), end (2 drawn / 2 nets)

Feedback: 0 data back edges, 2 control back edges, 1 cycles.

