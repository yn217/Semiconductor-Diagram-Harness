# Wiring analysis (axi4x4-v1)

- Prediction, not a routing result. Nothing here places or routes anything.
- Interface candidates group nets between the same two instances only; boundary ports are separate endpoints; nets with several sink instances are listed as fanout_nets and never merged.
- Repetition compares module/type, port structure and peer structure (peer module, port direction/kind/width); the index k is the declaration order of the members. Peer ports of equal structure but different function cannot be told apart.
- Cuts: a vertical (horizontal) cut is a gap between box x (y) intervals that no box overlaps; a net crosses it when its endpoints lie on both sides (box centres). Free lanes = gap / 8 px track. Detours around the cut are not modelled, so a crossing count above the lane count means likely congestion, not a certain failure.
- Pin capacity is that of the box at its text-only size (measure.js); a box with more pins grows, so "overflow" marks pin-driven boxes, not an error. Side defaults: in=left, out=right unless a plan gives sides.
- Drawn nets are data/address nets (the default view draws no control nets); crossing_nets_all includes control nets for views that draw them.

## axi4_crossbar_4x4 (top)

78 instances, 181 nets. Wires individually: 181 (drawn 181); as interfaces: 181 units (drawn 181, 0 candidates).

Top hubs: m0_aw_decode (7 drawn / 7 nets), m0_w_router (7 drawn / 7 nets), m1_aw_decode (7 drawn / 7 nets), m1_w_router (7 drawn / 7 nets), m2_aw_decode (7 drawn / 7 nets)

Repetition:
- rep1 fifo [m0_awq, m1_awq, m2_awq, m3_awq] REGULAR / linked rep4 aligned
- rep2 fifo [m0_arq, m1_arq, m2_arq, m3_arq] REGULAR / linked rep5 aligned
- rep3 fifo [m0_wq, m1_wq, m2_wq, m3_wq] REGULAR / linked rep7 aligned
- rep4 compute [m0_aw_decode, m1_aw_decode, m2_aw_decode, m3_aw_decode] REGULAR / linked rep1 aligned, rep6 aligned
- rep5 compute [m0_ar_decode, m1_ar_decode, m2_ar_decode, m3_ar_decode] REGULAR / linked rep2 aligned
- rep6 fifo [m0_aw_routeq, m1_aw_routeq, m2_aw_routeq, m3_aw_routeq] REGULAR / linked rep4 aligned, rep7 aligned
- rep7 switch [m0_w_router, m1_w_router, m2_w_router, m3_w_router] REGULAR / linked rep3 aligned, rep6 aligned
- rep8 switch [s0_aw_arb, s1_aw_arb, s2_aw_arb, s3_aw_arb] REGULAR
- rep9 switch [s0_ar_arb, s1_ar_arb, s2_ar_arb, s3_ar_arb] REGULAR
- rep10 switch [s0_w_arb, s1_w_arb] REGULAR / linked rep12 aligned
- rep11 switch [s2_w_arb, s3_w_arb] REGULAR / linked rep17 aligned
- rep12 compute [s0_w_width, s1_w_width] REGULAR / linked rep10 aligned
- rep13 switch [s0_b_demux, s1_b_demux, s2_b_demux, s3_b_demux] REGULAR
- rep14 compute [s0_r_width, s1_r_width] REGULAR / linked rep15 aligned
- rep15 switch [s0_r_demux, s1_r_demux] REGULAR / linked rep14 aligned
- rep16 switch [s2_r_demux, s3_r_demux] REGULAR / linked rep18 aligned
- rep17 compute [s2_w_width, s3_w_width] REGULAR / linked rep11 aligned
- rep18 compute [s2_r_width, s3_r_width] REGULAR / linked rep16 aligned
- rep19 switch [m0_b_arb, m1_b_arb, m2_b_arb, m3_b_arb] REGULAR / linked rep21 aligned
- rep20 switch [m0_r_arb, m1_r_arb, m2_r_arb, m3_r_arb] REGULAR / linked rep22 aligned
- rep21 fifo [m0_bq, m1_bq, m2_bq, m3_bq] REGULAR / linked rep19 aligned
- rep22 fifo [m0_rq, m1_rq, m2_rq, m3_rq] REGULAR / linked rep20 aligned
- IRREGULAR fifo [m0_awq, m0_arq, m1_awq, m1_arq, m2_awq, m2_arq, m3_awq, m3_arq]
- IRREGULAR switch [s0_aw_arb, s0_ar_arb, s1_aw_arb, s1_ar_arb, s2_aw_arb, s2_ar_arb, s3_aw_arb, s3_ar_arb, error_aw_arb, error_ar_arb]
- IRREGULAR switch [s0_w_arb, s1_w_arb, s2_w_arb, s3_w_arb, error_w_arb]
- IRREGULAR switch [s0_b_demux, s1_b_demux, s2_b_demux, s3_b_demux, error_b_demux]
- IRREGULAR switch [s0_r_demux, s1_r_demux, s2_r_demux, s3_r_demux, error_r_demux]

Feedback: 0 data back edges, 0 control back edges, 0 cycles.

Pins exceed the capacity of the text-only box (the box then grows with its pins; these boxes become pin-driven): m0_aw_decode, m0_w_router, m1_aw_decode, m1_w_router, m2_aw_decode, m2_w_router, m3_aw_decode, m3_w_router, m0_ar_decode, m1_ar_decode, m2_ar_decode, m3_ar_decode, m0_b_arb, m0_r_arb, m1_b_arb, m1_r_arb, m2_b_arb, m2_r_arb, m3_b_arb, m3_r_arb, s0_aw_arb, s0_ar_arb, s0_w_arb, s0_b_demux, s0_r_demux, s1_aw_arb, s1_ar_arb, s1_w_arb, s1_b_demux, s1_r_demux, s2_aw_arb, s2_ar_arb, s2_w_arb, s2_b_demux, s2_r_demux, s3_aw_arb, s3_ar_arb, s3_w_arb, s3_b_demux, s3_r_demux, error_aw_arb, error_ar_arb, error_w_arb, decerr_responder, error_b_demux, error_r_demux

