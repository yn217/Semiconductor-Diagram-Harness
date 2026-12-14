# Async FIFO recheck on main-derived evaluator

Date: 2026-12-13
Evaluator worktree commit: `53f93c9` (derived from main `8a59010b66d24c9a681e4c7a4c39b48729492add`)
Harness version: `0.10.0`; Node `v24.18.0`
Source snapshot: [`afifo-recheck-14133fb/`](../afifo-recheck-14133fb/)

## Result

**BLOCKED before rendering: no feasible placement. No visual-quality pass is possible.** This differs from the earlier `14133fb` assessment, which rendered an image but had a MUST detour and two SHOULD failures. The same preserved circuit/operations inputs were run through the current main-derived CLI into a new empty output directory. The latest CLI has no layout artifact to visually review.

Input SHA-256:

- `circuit.json`: `e61f5bbe0f2a83d006a96380df07593cbd33d98d06f72bac7d40cc121bb3c3db`
- `operations.json`: `3278e233143601ea67033b8493460ecb4958d77a50c59c3f8ffc9532d00c7ca0`

## Failure evidence

`validation.json` records failure across all 21 candidate attempts. Initial candidates cannot route `raddr` or find a junction for `rg`; structured variants repeatedly fail to route `wg`. No `diagram.svg`, `preview.png`, layout or placement file was produced.

Source trace in current `harness/layout.js` sorts unlocked data Nets by descending width, routes each net sequentially, and adds accepted segments to the obstacle list before routing later nets. `harness/router.js` evaluates a bounded set of orthogonal tracks and reports a generic `no automatic route <id>` or `no junction for <id>` when no candidate survives. The layout process has no global reroute step after later failures. This explains how route ordering and bounded search can contribute, but the current diagnostics do not identify the exact obstacle or constraint that blocks `raddr`/`wg`; that remains unproven.

## Design and image limits

This is still the illustrative 16-entry × 64-bit asynchronous FIFO smoke fixture, with assumed clock placeholders. The earlier assessment lists missing reset release, clock relationship/MTBF, full/empty boundary, RAM collision, and executable transaction behavior. It is not a production CDC design or golden. Because there is no image, this recheck makes no claim about visual quality, and it does not replace RTL or CDC verification.

## Reproduction

Run from repository root with a fresh output directory:

```sh
node harness/cli.js generate samples/astra/afifo-recheck-14133fb samples/astra/afifo-recheck-main-53f93c9 --auto
```

The command exits nonzero and writes `validation.json`; expected outcome is `no feasible placement`, with no SVG/PNG.

## Required implementation follow-up

- Preserve the same endpoints and widths while exposing the route search’s blocking obstacles/constraints for each failed Net.
- Add global placement/route feedback or rip-up/re-route so a failed later signal can cause earlier routes or pin assignments to be reconsidered; do not loosen MUST geometry rules.
- Reproduce on this FIFO and one unrelated repeated/shared datapath without per-example coordinates.
- Acceptance requires an emitted image, zero connectivity defects, no MUST detour, an independent visual/CDC scope review, and comparison against the prior rendered candidate. A placement score alone is insufficient.
