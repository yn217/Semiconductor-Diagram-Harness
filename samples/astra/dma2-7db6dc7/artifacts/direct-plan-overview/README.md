# DMA2 direct Plan-authored architecture overview

Date: 2026-12-13. This experiment transfers the representation-first approach to a dual-channel DMA with separate shared read and write resources. SVG composition is authored directly from a declarative Plan and preserved Circuit IR; it bypasses the production placer/router.

## Reproduce

From repository root:

```sh
node samples/astra/dma2-7db6dc7/render-direct-plan-overview.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/diagram-planning-contract/dma-overview.json
node samples/astra/diagram-planning-contract/validate-plans.mjs
```

The no-argument command restores the four-fixture Plan matrix after a Plan-specific check.

## Provenance and mapping evidence

Plan: `dma2-shared-read-write-overview`; source: `samples/results/DMA2/circuit.json`, revision `DMA2-1`, SHA-256 `394fdb406f494544b141b6b61cc7569213799e023f36bfcfe5c5b6fe94015a9e`. The module has 18 instances and 20 Nets (18 data, 2 control). This is a synthetic fixture and not an RTL-verified implementation.

The renderer checks all 20 Net IDs once, exact source/sink endpoint pairs for both channel indices on descriptor, read address, ticket fanout, read data, write beat, acknowledgement, completion, and release paths, and sidecar hashes for SVG/PNG. The four-family Plan validator independently passes source membership/endpoint/index mapping. These checks do not prove that arrows attach at the rendered pixel coordinates or validate DMA protocol behavior.

The top module contains no external AXI boundary ports; this overview does not invent external pins. It distinguishes arbitration (Read RR / Write RR) from queues and ID steering by labels and separate symbols, without asserting internal mux topology not established by this fixture.

## Views and review

- `direct-plan-overview.png` / `.svg`: two explicitly indexed parallel channel rows, shared Read fabric above and Write fabric below, with per-row ticket fanout annotations and a separate release-control relation summary. Ticket is intentionally expressed as a semantic fanout annotation rather than another overlapping routed line; exact endpoints remain in the sidecar.
- `engine-detail-preview.png`: pre-existing Engine rendering at `samples/results/DMA2/diagnostics/DMA2/base.png`, from main commit `8a59010` and the same source fixture hash. It represents a different layout/view generation and is not a controlled same-scope comparison.
- `engine-detail-review.md`: preserved fixture review. Engine metrics report 3,187 px wire, 12 crossings, 16 bends, 14% fill, `hard_gate=true`, and two missing arrows; Issue and Stream child views remain infeasible in that run.
- `image-only-review.md`: independent reviewer inspected only the two PNGs. The revised direct view passes as an overview, with a minor width-label crowding issue; the prior version was conditional. The Engine view is conditional as detail: it shows more path detail but center crossings and ticket/ack semantics remain hard to read.

## Conclusion and limits

This transfers the *representation concept*: keep channel index identity, show shared read and write fabrics once, and separately record exact Net endpoint mappings. A first image-only review found center-path crowding and a wire through a Retire block; separating route-family colors, using dedicated channels, and labeling ticket fanout as an indexed relation produced a revised image accepted as an overview. A minor `264` label crowding remains. This is hand-authored Plan-guided SVG, not a generic production Diagram Planner; no RTL/protocol sign-off or operation overlay was evaluated.
