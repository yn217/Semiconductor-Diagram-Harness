# Independent image-only review: DMA2

Date: 2026-12-13. The reviewer inspected only the PNG images, without seeing the Plan, Circuit IR, or sidecar. The diagrams have different view/layout generations; verdicts are per intended scope, not a head-to-head score.

## Direct Plan-authored overview

Verdict after route-family and channel-ticket annotation revision: **PASS as an architecture overview**. The immediately preceding image revision was conditional and is not the current verdict.

Channel 0 and 1 identity is clear through separately grouped rows and indexed Descriptor/AGU/Stream/Retire/Done blocks. The shared Read and Write fabrics and their arbitration, command/beat/status queues, and ID-steering blocks are apparent. Dashed ticket paths visibly fan out to the matching Stream and Retire. Data and acknowledgement path labels indicate channel-specific relationships.

Separate colors/legend distinguish read request, read data, write beat, and write ack. Dedicated gaps carry read requests and ack0 is routed around Retire1. No large crossing or wire passing through a block was seen. The data0/data1 and ack0/ack1 endpoint attribution is mostly clear. The ticket relation is annotated per indexed channel instead of drawing a physical fanout wire; that is acceptable for this overview scope, but the exact individual route is intentionally not shown. Minor crowding remains around the `264` label between R beat Q and R ID steering; the lower control note and legend are small but readable.

The subsequent minor-label adjustment produced PNG SHA-256 `FD1A277624F591A6105DE65EE49434FB83F22BB38DE4216C9C76B793CF2C2265`; an image-only reviewer confirmed PASS and that the `264` label no longer crowds the line.

During final source-to-drawing audit, a reverse arrow absent from the IR was found between R beat Q and R ID steering. It was removed, leaving only the IR-directed Q→steering route. The final image-only re-review confirmed the arrow direction and retained the overview PASS.

Final reviewed PNG SHA-256: `A587DB1AC310001FF8E854801335AC0F5E7FFA2B60174E6FD6D3E4B6478AF8ED`.

Superseded conditional version PNG SHA-256: `6B38D1006B555C124E1DEE01BC7F7B0CBA4EF4EC1360AF7C2467129E34721532`. An intermediate PASS image (`A1466E19D03A6011C772B6D32AC28A1BF3E8A9140A86BE3DFB7CA45F5AB906DA`) contained the reverse arrow and is not an accepted artifact.

## Existing Engine base/detail view

Verdict: **CONDITIONAL PASS as an Engine/base detail view**.

The two indexed channels and shared Read RR/command and Write RR/command resources are visible. R ID and B ID steering and widths are shown. Multiple dark routes cross densely through the center; branch ownership requires tracing. Ticket fanout is not explicit. B status → B ID → Retire can be inferred, but ack semantics and per-channel endpoint attribution are not proved by the image.

Reviewed PNG SHA-256: `D67874A1CC758797044161D5ED43A4E3B57F71D8136C3B730DA5506E75433611`.

## Limits

Neither image proves DMA protocol behavior, arbitration policy, pixel-to-Net endpoint attachment, or detailed ticket/ack semantics. Image-only review also cannot establish whether crossings are electrical joins; the source/sidecar correspondence is a separate check.
