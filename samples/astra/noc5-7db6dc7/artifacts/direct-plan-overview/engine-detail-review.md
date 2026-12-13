# Independent review: 5-port / 2-VC NoC Router on candidate 7db6dc7

Date: 2026-12-13. Engine: Claude `harness-v0.12-view`, commit `7db6dc7`. Input: `examples/noc5-v2`. View: automatic top-level detail with hierarchical child diagrams and three operation overlays.

## Reproduction and provenance

```sh
node harness/cli.js generate examples/noc5-v2 <new-output-dir> --auto
```

Captured run:

```sh
node harness/cli.js generate examples/noc5-v2 "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\noc5-7db6dc7\artifacts\top" --auto
```

Input SHA-256: `circuit.json` `719c383f302660d200b7f7845566d9720344e663432379f103739533752ea600`; `operations.json` `eca21e6536bea98f0676080f9eac81a347c36460c0cb1c2df36bac2856641edd`.

The input has five module definitions, 14 top-level instances and 92 top-level Nets (20 data, 72 control). Top-level operation overlays are HeadFlitWtoE, ParallelNtoSWtoE and ContendNWforE; there is no explicit credit-return/resume operation. The selected candidate is `structured` (`spread=false`, `pitch=48`, `gapX=76`, `gapY=28`); 42 attempts were recorded.

## CLI and metrics

The CLI returns BLOCKED. Validation: 206 rules; 43 PASS, 0 MUST failures, 2 SHOULD failures (`GRP-003` for the one-member Crossbar group and `LC-001` label collisions), 75 unimplemented, 30 manual, 30 input-missing, 25 N/A, 1 partial. The root view reports length 2,663, 0 crossings, 16 bends, area 799,779, aspect 2.97, peak density 1.53, and subtotal 26.87/35. This is an overview, not proof that the router's internals or protocol are fully represented.

## Image-only review

Images inspected: `artifacts/top/preview.png`, `modules/m-496e707574556e6974.png` (InputUnit), `modules/m-5377416c6c6f63.png` (SwAlloc), and rendered PNGs for HeadFlitWtoE, ParallelNtoSWtoE, and ContendNWforE.

- The overview consistently aligns five input lanes, one 5×5 crossbar, five output lanes and port boundaries. Its central Crossbar is one large generic resource box. The allocator group sits separately at the lower left; the functional relationship to the crossbar and inputs is not visually apparent because the control-only connections are hidden and summarized in long footer text. 72 of the 92 top-level Nets are control Nets, so the hidden relation carries most of the arbitration/credit structure.
- The overview title says “5-port VC mesh router,” but the visible crossbar is only “5 inputs x 5 outputs, one input per port; select from SA.” The crossbar's VC selection, per-output grant, conflict handling and internal switch connectivity are not expanded. Treat it as an architectural overview, not a detailed router implementation diagram.
- InputUnit detail usefully separates buffer-write, route computation, grant/credit return and per-VC state. However, it is very wide, and the bottom control-only footer grows into several long lines; the input RR and crossbar request/grant relation is not visually traceable from wires.
- SwAlloc detail expands five per-input and five per-output arbiters, but the selected diagram is a tall stack of boxes with no visible connecting wires because its relations are control-only. The repeated arrays and large empty canvas make the arbitration matrix difficult to understand. The image does not show which request competes for which output grant.
- Operation overlays carry named net IDs (including both `xoS`/`xoE` and `txS`/`txE` for the Parallel operation) and place numbered markers on routes. They still pass through a single black-box crossbar, so the image does not reveal how a winner is selected internally. There is no operation illustrating the returned credit reopening a blocked VC, despite credit counters and return paths appearing in the design description.
- Some broad operation text (“SA output arbiter E grants W; N retries”) supplies behavior that the static diagram itself does not express. This is useful annotation, but it must not substitute for the arbiter's inputs, grants, state, and credit dependencies in the hardware structure view.

## What this evaluation establishes

The current candidate can generate a 5-port, 2-VC hierarchical overview and child diagrams from a sizable IR, and it keeps operation net references in the overlay files. It does **not** show a complete, readily traceable router architecture: central switch internals and most control relationships are hidden or collapsed; the allocator child view is visually disconnected; credit return has no operation overlay. No visual-quality PASS is claimed because the CLI is BLOCKED and the independent review found substantial semantic visibility gaps.

## Required improvements and acceptance

1. Define separate overview and router-detail views. Keep the top Crossbar block for overview, but expand the 5×5 selection/connectivity and VC arbitration in an internal detail view with exact input/output indices.
2. Retain control dependency in placement and structural views even when wires are hidden in the standard datapath view. Provide a control overlay that draws the request, VA/SA grant, ready/credit, and return paths without moving base resources.
3. Replace the disconnected SwAlloc stack with a legible input-to-output arbitration matrix or equivalent topology, preserving all five input and five output arbiters and their per-VC request/grant mapping.
4. Add a credit-return/resume operation that begins with no downstream credit, holds the head flit, shows the returned credit, and then grants/transmits it. Preserve the base coordinates.
5. Review the control-only footer and repeated labels; visible signal paths and group boundaries must carry the architecture, rather than long footer prose.
6. Re-run the same circuit and operation set after a generic harness change; compare geometry, fanout/readback, and fresh images. Keep the result BLOCKED until the reviewer can trace a request through buffering, VA/SA, crossbar, output, credit consumption, and credit return from the images and their explicit scope.

## Limits

This checks a proposed, synthetic architecture input, not a production RTL or vendor router. It does not prove deadlock freedom, protocol correctness, timing closure, or physical implementation. Full tests were not run; only the targeted CLI generation and direct image inspection were used. No harness implementation was changed.
