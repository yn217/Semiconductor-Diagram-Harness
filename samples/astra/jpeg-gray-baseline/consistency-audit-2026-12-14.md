# JPEG proposal throughput consistency audit

Date: 2026-12-14  
Scope: compare the narrative architecture with the machine-readable analytical model and cycle-stepped proposal model. No Circuit IR or drawing exists for this proposal.

## Finding and correction

`architecture.md` previously said the 70-cycle entropy service was the slowest stage and the design had margin under the 60 fps target. That was stale: `throughput-model.json` and `service-rate-review-2026-12-13.md` already include the downstream output stage. With the conservative 418-byte/block envelope, the 32-bit output requires 104.5 cycles/block and analytically supports a 73.84 fps ceiling at continuously-ready output. The finite-buffer cycle model gives a different, stricter frame-completion result: target-rate input with output always ready takes 4,188,120 cycles (59.6927 fps), missing the one-frame budget by 21,453 cycles. The analysis model and cycle-stepped model are not contradictory calculations of the same quantity: the former is a steady-state service interval, while the latter includes stripe readiness, finite ownership/buffers, final-frame processing, and drain.

Corrected `architecture.md` to carry both results and to explicitly keep the design BLOCKED pending schedule validation. No circuit stage, timing value, or unsupported hardware behavior was changed.

## Targeted reproduction

From repository root:

```powershell
node samples/astra/jpeg-gray-baseline/buffer-service-check.mjs
node samples/astra/jpeg-gray-baseline/cycle-buffer-model.mjs
```

Observed analytical values: 128.6008 target cycles/block; 70 entropy cycles/block; 104.5 conservative output-service cycles/block; utilization 0.812592; analytical service ceiling approximately 73.8378 fps.

Observed finite-buffer frame results:

| Scenario | Cycles | Modeled fps | 60 fps frame completion | Input stalls | FIFO full stalls |
|---|---:|---:|---|---:|---:|
| Target input, output always ready | 4,188,120 | 59.6927 | Fail | 0 | 0 |
| Target input, output ready 85% | 4,192,566 | 59.6294 | Fail | 0 | 519,178 |
| Target input, output ready 75% | 4,563,115 | 54.7871 | Fail | 358,933 | 1,133,316 |
| Peak input, output always ready | 3,415,543 | 73.1948 | Pass with input backpressure | 1,306,546 | 0 |

The model states that legal entropy payload sizes, markers, exact SRAM ports, handshakes, and RTL are not modeled. Thus the correction resolves narrative drift; it does not certify the proposed 60 fps contract. The 75% ready case also shows that output backpressure affects frame completion and propagates to input under this model.

## Acceptance and remaining work

- The architecture narrative and machine-readable throughput model now agree on the 104.5-cycle conservative output service and do not claim verified frame-rate compliance.
- The proposal remains `BLOCKED_PENDING_INDEPENDENT_REVIEW`; no Circuit IR or diagram should be treated as approved based on these analytical results.
- Before creating the full Circuit IR, independently validate schedule assumptions, exact SRAM port conflicts and frame overlap; model legal entropy streams, markers and interface handshakes; then prove a sustained 60 fps contract over at least two frames or revise the requirement/design.
- A separate independent reviewer has not validated the JPEG architecture. This audit only reconciles the existing documents and reruns their targeted models.
