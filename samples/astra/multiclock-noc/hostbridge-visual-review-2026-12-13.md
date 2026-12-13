# HostBridge isolated view review

## Provenance and verdict

- Verdict: **BLOCKED for acceptance; visual readability is mixed**.
- This is a HostBridge-only top-level derivative of the assembled MCS1 Circuit IR, not the full subsystem diagram.
- Derived input: [`circuit.json`](artifacts/hostbridge-isolation-2026-12-13/circuit.json), SHA-256 `ab5562cd5bd63e3249482e37d22e1ff880698c19ba572e45489c2d343d3c94a5`.
- Output: [SVG](artifacts/hostbridge-isolation-2026-12-13/diagram.svg) and [PNG](artifacts/hostbridge-isolation-2026-12-13/preview.png), 2529 × 1012; PNG SHA-256 `0c81973a929a840a261a984255dcc7cea9e57800c8c7b4ca8ecae2ca4aaf41cb`.
- Validator: `BLOCKED`; 34 PASS, 30 NOT_APPLICABLE, 122 NOT_CHECKED, 0 FAIL. The unchecked rules prevent a quality pass.

## Visual findings

The two independent 16 × 64 FIFOs in each direction are easy to distinguish. Data routes are clear, flow left-to-right, and do not crowd each other. The host TX VC decode, router-domain Local ingress RR, Local egress ready gate, reset qualifier, and host RX VC RR are named.

The 2,529 × 1,012 canvas has large empty bands between the two data paths and around their endpoints. Each route segment repeats the `64` label although the footer already says widths are in bits. The base view omits valid/ready, clock, reset, busy, and per-VC control paths (59 control-only Nets are hidden); a system reviewer cannot confirm handshakes from this view alone. It needs a linked control/detail view and a more compact floorplan before it can serve as a complete review artifact.

## Limits

This image proves only that the isolated HostBridge data-path view can be rendered. It does not prove full MCS1 generation, operation-view geometry, hidden control connectivity, protocol correctness, or visual acceptability for the complete subsystem. See [`generation-review-2026-12-13.md`](generation-review-2026-12-13.md) for the full-system and NOC3 placement failures.
