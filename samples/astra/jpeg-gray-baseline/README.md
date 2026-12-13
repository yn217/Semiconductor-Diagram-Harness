# JPEG grayscale baseline encoder proposal

- **State:** design work in progress; not converted to Circuit IR and not generated as a diagram.
- **Input mode:** new virtual circuit design, not extraction of existing RTL.
- **Baseline:** repository main commit 8a59010.
- **Design documents:** requirements, architecture, resource inventory, connectivity proposal, assumptions, Q15 FDCT profile, cycle scenarios, analytical throughput budget, Annex K marker profile, reference JPEG vectors with independent decoder evidence, references, and design-review findings are in this directory.
- **Current decision:** BLOCKED pending independent FDCT accuracy/width validation, broader marker/byte-level checks, independent validation of the cycle-stepped stripe/ownership model, a design change or verified margin for the modeled 60 fps shortfall, and independent design review.

- **FDCT arithmetic check:** [`fdct-independent-check.mjs`](fdct-independent-check.mjs) computes the formula through a separate direct-cosine reference; observed results and limits are in [`fdct-accuracy-review-2026-12-13.md`](fdct-accuracy-review-2026-12-13.md) and [`fdct-independent-check.json`](fdct-independent-check.json). The check validates proposed matrix values and width bounds for a defined finite corpus; it does not satisfy T.83 compliance testing or lift the BLOCKED decision.
- **Service-rate audit:** [`buffer-service-check.mjs`](buffer-service-check.mjs) recalculates the output service implied by the conservative byte bound. The earlier 70-cycle interval omitted the output stage; the current analytical bound is 104.5 cycles/block (0.8126 target utilization). Details and limits are in [`service-rate-review-2026-12-13.md`](service-rate-review-2026-12-13.md). This is not cycle simulation.
- **Buffer schedule model:** [`cycle-buffer-model.mjs`](cycle-buffer-model.mjs) advances stripe ownership, tile/coefficient capacity, entropy service, a 512-word output FIFO, and ready/valid input each cycle. Under its conservative assumptions, the always-ready target-input case takes 4,188,120 cycles (59.69 fps), missing the 4,166,667-cycle limit by 21,453 cycles; output stalls increase the delay and eventually backpressure input. Machine-readable runs are in [`cycle-buffer-model-results.json`](cycle-buffer-model-results.json). The model is conditional, not RTL-accurate; see [`cycle-buffer-review-2026-12-13.md`](cycle-buffer-review-2026-12-13.md).
- **Entropy vectors:** the T.02 suite includes an exact 16-zero ZRL boundary JPEG; T.04 now creates a deterministic baseline-legal injected-coefficient stream with eleven FF00 pairs, independently decoded by Pillow. Both validate reference entropy serialization, not FDCT reachability or hardware behavior. A proposed low-lane-first byte-enable probe remains subject to an interface contract.

## Next steps

1. Independently recompute and validate the fixed Q15 FDCT profile, its widths/overflow bounds, and its accuracy against T.81.
2. Exercise stuffed FF in a legal entropy stream and define/verify final partial-word byte-enable lane order against the output interface contract.
3. Independently validate/refine the cycle-stepped schedule for stripe/tile/coefficient ping-pong ownership, transform scheduling, entropy variable latency, and worst-case output stalls; resolve the conditional 60 fps miss.
4. Reconcile the 287 logical-node proposal with detailed SRAM ports and endpoint-level connectivity; fix widths before Circuit IR conversion.
5. Complete an independent design review; only then create the full Circuit IR, generate base and operation diagrams, and run the harness.

