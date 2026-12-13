# DMA2 cycle-oriented scenarios

**Status:** expected-behavior vectors derived from the virtual design contract in [spec.md](spec.md); not RTL simulation results or a signoff reference. Evaluation source commit: main `8a59010`. Exact combinational timing and the tag bit concatenation remain unspecified, so vectors use symbolic IDs/tags where the bit encoding is not given.

## Scenario A — one 32-byte descriptor, tagged return, two-beat write

Initial conditions: channel 1 has one descriptor with source `S`, destination `0x1000`, count 1, cookie `C`; a slot and all required queues are available; no stalls or arbitration contention. The memory returns one tagged 256-bit payload and successful write responses. The return latency is unconstrained.

| Event | Required observable result |
---|---|
| Descriptor accepted | Channel 1 stores the descriptor; remaining count is 1. |
| Read issue | Exactly one 48-bit read request addresses `S`; its tag identifies channel 1, the allocated slot, and read half. |
| Issue state update | Source advances by 32 bytes to `S+32`; remaining count becomes 0. No second read is issued for this descriptor. |
| Tagged 264-bit response accepted | The 256-bit payload is stored in the channel/slot identified by its tag; it cannot be consumed as another slot's data. |
| Low half emitted | First 176-bit write contains destination `0x1000`, the matching tag with low-half identity, and payload bits `[127:0]`. |
| High half emitted | Second 176-bit write contains destination `0x1010`, the matching tag with high-half identity, and payload bits `[255:128]`. |
| Only one B response observed | The slot is not retired; cookie `C` is not published. |
| Both B responses observed, either order | Both half bits are recorded; only when both are present and the slot is oldest may the slot retire. Because this is the final descriptor slot, cookie `C` is enqueued once. |

Check exact field slicing and tag encoding against an implementation before using this vector to validate RTL. The design contract specifies widths and meanings, but not byte/bit endianness or tag concatenation order.

## Scenario B — out-of-order B responses

Use the same write pair. Return the high-half B response before the low-half response.

| Observation | Expected state |
|---|---|
| High-half B response | High-half completion bit set; low-half bit clear; slot remains allocated; no completion cookie. |
| Low-half B response | Both bits set; retire only if this slot is at the head of the in-order retirement queue. |
| Duplicate high-half response | Must not be mistaken for the missing low half or cause early retirement. Duplicate-response protocol handling is unspecified and must be resolved before RTL signoff. |

## Scenario C — two channels contend for the locked write pair

Both channels have a complete pair ready. The shared writer accepts the first beat of channel A's pair, then experiences backpressure before accepting its second beat.

| Cycle/event | Required observable result |
|---|---|
| Pair A low beat accepted | Shared writer locks to A for the pair. |
| Ready deasserts before A high beat | A's high-beat data, address, tag, and phase remain stable through the stall. |
| Channel B continues requesting | B cannot interleave a beat between A low and A high. |
| Ready returns | A high beat is accepted at `base+16`; only then may arbitration select B. |

The spec states a two-stage Skid buffer and a Ready FF, but does not specify the exact handshake pipeline. This vector checks stability and non-interleaving, not an exact fixed cycle count.

## Coverage / unresolved items

- Covers address increment, count decrement, tag-directed return, 256-to-2×128 split, pair locking, out-of-order B bookkeeping, and in-order retirement.
- Does not define error responses, duplicate tags, reset during traffic, malformed descriptors, or exact cycle latency; these remain explicitly outside the current design contract.
- Use the same vectors after a renderer/placement change to ensure operation overlays preserve the base geometry and do not imply a different beat order.

