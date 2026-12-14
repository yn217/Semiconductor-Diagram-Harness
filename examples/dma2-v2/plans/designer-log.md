# Designer log: dma2-v2 (3 cold candidates, 1 round)

IMPORTANT deviation. `plan-apply` on the real circuit is REJECTED for every plan: it places only the top module, but sub-module Chan has no feasible automatic placement ("no automatic route wtick/meta/..."). Candidates were therefore executed on a scratch copy (runs/designer-dma/topfix/circuit.json: same revision, non-top modules set to black_box, nothing else changed). Results judge the TOP view only. The real circuit.json was not modified.

Observation: control nets (k0/k1, done, irq, awgnt, wsel, wlast) are not drawn (visible() = data/address/bundle), so plan ports for them are rejected; W order queue has no wires. understanding 4 asks for control nets distinguishable; not satisfiable in this view.

| cand | strategy | status | MUST fails |
|---|---|---|---|
| c1 | rows: ch0/ch1 mirrored rows, AXI column right | RENDERED | RT-006, LBL-001 (aw0 label nearer ar1) |
| c2 | stacked: CSR top, channels side by side, AXI band below, masters exit down | RENDERED (after UNROUTABLE r1 / hd1 fixed by changing placement) | none |
| c3 | lanes: channels stacked, AXI column right split request (AR/AW/W+W order) / response (R,B) | RENDERED | none |

## c1
Intent: mirrored repetition, AXI buses horizontal into shared column. Saw: heavy crossing of ar/aw/w/r/b between rows and column. Not iterated (c3 is the improved ordering of the same idea). Next: abandoned.

## c2
Intent: band under channels, band order = pin order. Saw: clean hierarchy and symmetric repetition, but ch0 return buses (R,B) run the full band width and cross ch1 request buses; wide empty area. 0 MUST. Early tries: group frame g_axi forces all six AXI blocks into one compact box (demuxes cannot sit between channels); csr hd1 sideways routing UNROUTABLE.

## c3
Intent: request half / response half. Saw: fewest crossings, five AXI lanes readable, shared master box intact, W order Q next to W mux. Crossings remain between ch0 request buses and ch1 returns. 0 MUST. Best.

Unresolved: Chan/Fetch/Issue/... sub-module views unplaced by plan (no API); control nets invisible; 66 validators unimplemented, 30 input_missing, many manual (so "0 MUST" is not "approved").

## Missing APIs
1. Per-module plans (plan.modules[id]); plan-apply requires module == top and hierarchy() falls back to automatic, which fails for Chan.
2. Control nets in the top view / ports for control nets.
3. docs/35 does not state that group members (g_axi) must stay contiguous (frame overlap rejects plans).
