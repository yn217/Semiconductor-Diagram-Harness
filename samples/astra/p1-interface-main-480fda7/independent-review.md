# L2 Interface Bundle recheck on main-derived CLI

Date: 2026-12-13
Evaluator commit: `c5c19fa` (derived from main `8a59010b66d24c9a681e4c7a4c39b48729492add`)
Harness: CLI version `0.10.0`, Node `v24.18.0`
Resolved Circuit IR SHA-256: `cbefba5c992215b0f9d283db385de5610a27bcb493f6745d500fb4bcb4daf5a6`
Operations SHA-256: `c19b38a08359697c6969ebfd6669760a1ffc5962cc477a5aa2a8108f623b5eaf`

The generated `circuit.json` and `operations.json` hashes exactly match the prior `p1-interface-7db6dc7` artifacts, so this is a same-IR/operations comparison.

## Result

The default current CLI emits an image but is **BLOCKED**, not accepted: 186 checks, 41 pass, 80 unimplemented, 30 manual, 21 input missing, and no reported MUST or SHOULD failure. “No hard failure” does not settle the required semantic and visual checks.

The former command with `--view interface` is rejected by the current CLI usage parser. The current output is a full individual-Net view with 56 routes, not the earlier eight indexed bundle edges. The selected layout has 0 measured crossings and 0 bends, but its aspect ratio is 0.249 and it fills a very tall page. This shows why wire metrics alone do not capture the representation problem.

## Independent image readback

Inspected [`preview.png`](preview.png) and rasterized Read/Refill overlays [`op-Read.png`](overlays/op-Read.png), [`op-Refill.png`](overlays/op-Refill.png).

- The base image communicates four Bank instances in numeric order and shows Issue → Bank → Arbiter direction. It repeats all interface paths individually: seven paths per Bank on each side, with repeated widths. The Issue and Arbiter are stretched into very tall endpoint bars to host the repeated ports; Banks become narrow islands between them. This is visually dominated by repeated line rows rather than the L2 interface structure.
- The title `L2 / L2` does not explain that this is an interface projection. Internal Bank logic is absent, yet the scope is not stated.
- Read and Refill overlays highlight their corresponding members: Read selects tag+data through Bank 0 and Refill selects the refill paths through Bank 1. Numbered flow is visible, but the tall base layout and repeated nonselected paths make the active route hard to scan at native size.
- The image supports approximate member-index readback from the Bank labels; it does not visually aggregate the repeated interfaces. The previous interface-view artifact is materially different in representation and must not be mistaken for this default main output.

**Visual verdict: FAIL for a useful interface overview; detailed topology is still present but excessively repeated.** No connection change is inferred from visual appearance alone. The resolved IR hash, 56-route count, and saved operations establish the input and output scope; this review is not RTL or protocol signoff.

## Reproduction

```sh
node harness/cli.js generate examples/h1 samples/astra/p1-interface-main-480fda7 --auto
```

The old interface-view option probe was:

```sh
node harness/cli.js generate examples/h1 <new-output> --auto --view interface
```

It exits with the current CLI usage message. This means the prior specialized view is not exposed by the present CLI path; it does not by itself prove that no internal library code for views exists.

## Generic follow-up and acceptance

1. Restore or replace a view-planning interface that can select summary, indexed-bundle, partial expansion, and detailed views from the same Circuit IR without altering electrical connectivity.
2. Preserve all 56 distinct Nets and endpoint mappings; the compact visual bundle must maintain a one-to-one member map and must not electrically join members.
3. For the same source IR compare (A) current individual-Net rendering, (B) indexed interface overview, and (C) a combined overview plus expandable Bank detail. Report route count, page aspect, label count, and independent image readback separately.
4. Keep the title/scope explicit, avoid endpoint bars stretched by port count, and show Read/Refill active member counts without moving the base view.
5. Re-run the earlier endpoint/member and visible-count negative probes (B01–B03) against the current implementation. Acceptance requires all to reject malformed mappings and the valid 56-member mapping to pass.
6. Reproduce on one non-L2 repeated/shared circuit. No per-example coordinate patch or metric-only selection counts as generic success.
