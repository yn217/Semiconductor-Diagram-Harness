# User-uploaded NoC5 diagram review (2026-12-15)

## Scope and provenance

Reviewed the user-uploaded 1536 × 1024 PNG at
[`samples/astra/noc5-v2-r2-target/user-upload-2026-12-15.png`](../../samples/astra/noc5-v2-r2-target/user-upload-2026-12-15.png).
SHA-256: `EEF2ECF69BDF7A93FFB4721C2113A3D5A5F71859B3DD29A12E97433342CA8D74`.

No source revision, spec, Circuit IR, View/Layout, Net map, or generation command
was supplied with this image. The assessment below is therefore a visual review;
all source comparisons are explicitly conditional on the repository's pinned
synthetic NoC5 v2-r2 fixture (`f956f409599e3a92c3ce2277abfef2a6a12e9a66`). It is
not an independent blind review, RTL verification, or signoff approval.

## Visual assessment

**Conditional visual pass for a high-level architecture overview; not approved
as a detailed circuit view.** The five ingress-to-crossbar-to-egress lanes are
regular and the central 5×5 fabric makes the intended router topology obvious.
The repeated port labels and pipeline legend are readable at the supplied
resolution. However, the image still gives substantial space and prominence to
stage ordering and explanatory annotations. It does not make shared allocator
dependencies, per-output arbitration, VC ownership, or the credit loop
traceable from the actual circuit connections alone. Long green perimeter
loops and dense signal names compete with the datapath. Colors help identify
classes, but there is no clear per-Net identity for the repeated port/VC
relationships.

The allocator and control blocks are grouped near the top, while the per-port
FIFO and credit state appears inside the output units. This is visually
compact, but the reader cannot determine from the connections shown which
specific per-VC state controls each grant, crossbar select, and credit update.
The central crossbar's grid is a useful symbol, but no mapping from its rows
and columns to the five indexed ports is shown inside the symbol.

## Conditional source comparison

If this image claims to depict the pinned v2-r2 fixture:

| Image claim | Pinned fixture | Assessment |
|---|---|---|
| Each Output Unit contains VC0 and VC1 FIFOs | OutputUnit IR has no FIFO instances; its resources are decode, VC state, credit counters, transmit register, and valid register | Mismatch; the image may represent a different architecture |
| Link credit is `credit[4:0]` | Top-level `cin{P}` / `cout{P}` are 2-bit credit interfaces | Width mismatch if labels refer to these ports |
| Link has `valid`, `ready`, and `vc[0]` pins | Fixture has `rxv` / `txv`; it has no top-level `ready` or separate VC pin (VC is carried/selected internally) | Interface mismatch if this is meant to be the same module boundary |
| Pipeline stages BW, RC, VA, SA, ST, LT | The fixture records those stage tags, but its configuration and timing claims are design choices/assumptions rather than RTL evidence | Stage names are plausible for the fixture, not independent proof of timing |

The repeated output-side FIFOs are the strongest structural discrepancy. This
is not a universal claim that the diagram is wrong: a different router design
may legitimately buffer at outputs. The image needs its matching circuit
source to decide.

## Evidence needed to promote this diagram

1. Identify the exact source commit and provide the matching spec, Circuit IR,
   View/Layout, SVG, Net-to-geometry map, and generation command.
2. Map every drawn per-port/VC FIFO, output credit counter, allocator, register,
   and crossbar input/output to stable instance and port IDs.
3. Map the crossbar's five input rows and output columns to the indexed ports;
   prove the 25 logical paths are not being visually joined or omitted.
4. Trace each credit-return net and VC index without using color as the sole
   identifier; check the stated width against the actual port declaration.
5. Have a separate image-only reviewer identify all five port mappings, both
   VC buffers, selected path, grant dependencies, and credit direction. Then
   perform a source-aware endpoint audit separately.

## Result

| Dimension | Result |
|---|---|
| Overview readability | CONDITIONAL PASS |
| Detailed resource/connectivity view | NOT DEMONSTRATED |
| Match to pinned NoC5 v2-r2 | FAIL IF CLAIMED AS SAME SOURCE (conditional mismatches above) |
| Net endpoint and crossbar mapping | NOT CHECKED |
| Cycle-accurate behavior / RTL equivalence | NOT CHECKED |
| Golden/reference approval | NOT APPROVED |
