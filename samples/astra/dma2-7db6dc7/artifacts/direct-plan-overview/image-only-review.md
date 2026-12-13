# Independent image-only review: DMA2

Date: 2026-12-13. The reviewer inspected only the PNG images, without seeing the Plan, Circuit IR, or sidecar. The diagrams have different view/layout generations; verdicts are per intended scope, not a head-to-head score.

## Direct Plan-authored overview

Verdict: **CONDITIONAL PASS as an architecture overview**.

Channel 0 and 1 identity is clear through separately grouped rows and indexed Descriptor/AGU/Stream/Retire/Done blocks. The shared Read and Write fabrics and their arbitration, command/beat/status queues, and ID-steering blocks are apparent. Dashed ticket paths visibly fan out to the matching Stream and Retire. Data and acknowledgement path labels indicate channel-specific relationships.

However, several central blue routes overlap or pass close to one another and traverse the channel groups. Near crossings, widths and ack labels are crowded, so exact individual endpoint attribution takes effort. The view is not a clean routing solution and should remain conditional. No obvious block/text collision was seen.

Reviewed PNG SHA-256: `6B38D1006B555C124E1DEE01BC7F7B0CBA4EF4EC1360AF7C2467129E34721532`.

## Existing Engine base/detail view

Verdict: **CONDITIONAL PASS as an Engine/base detail view**.

The two indexed channels and shared Read RR/command and Write RR/command resources are visible. R ID and B ID steering and widths are shown. Multiple dark routes cross densely through the center; branch ownership requires tracing. Ticket fanout is not explicit. B status → B ID → Retire can be inferred, but ack semantics and per-channel endpoint attribution are not proved by the image.

Reviewed PNG SHA-256: `D67874A1CC758797044161D5ED43A4E3B57F71D8136C3B730DA5506E75433611`.

## Limits

Neither image proves DMA protocol behavior, arbitration policy, pixel-to-Net endpoint attachment, or detailed ticket/ack semantics. Image-only review also cannot establish whether crossings are electrical joins; the source/sidecar correspondence is a separate check.
