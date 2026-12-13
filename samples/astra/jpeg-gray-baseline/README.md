# JPEG grayscale baseline encoder proposal

- **State:** design work in progress; not converted to Circuit IR and not generated as a diagram.
- **Input mode:** new virtual circuit design, not extraction of existing RTL.
- **Baseline:** repository main commit 8a59010.
- **Design documents:** requirements, architecture, resource inventory, connectivity proposal, assumptions, Q15 FDCT profile, cycle scenarios, analytical throughput budget, Annex K marker profile, reference JPEG vectors with independent decoder evidence, references, and design-review findings are in this directory.
- **Current decision:** BLOCKED pending independent FDCT accuracy/width validation, broader marker/byte-level checks, cycle-level stripe ownership/backpressure analysis, and independent design review.

- **FDCT arithmetic check:** [`fdct-independent-check.mjs`](fdct-independent-check.mjs) computes the formula through a separate direct-cosine reference; observed results and limits are in [`fdct-accuracy-review-2026-12-13.md`](fdct-accuracy-review-2026-12-13.md) and [`fdct-independent-check.json`](fdct-independent-check.json). The check validates proposed matrix values and width bounds for a defined finite corpus; it does not satisfy T.83 compliance testing or lift the BLOCKED decision.
- **Service-rate audit:** [`buffer-service-check.mjs`](buffer-service-check.mjs) recalculates the output service implied by the conservative byte bound. The earlier 70-cycle interval omitted the output stage; the current analytical bound is 104.5 cycles/block (0.8126 target utilization). Details and limits are in [`service-rate-review-2026-12-13.md`](service-rate-review-2026-12-13.md). This is not cycle simulation.
- **Entropy vectors:** the T.02 suite now includes an exact 16-zero ZRL boundary JPEG (`golden-vectors/JG-T02-ZRL-run16-8x8.jpg`), independently decoded by Pillow. Synthetic FF stuffing and proposed low-lane-first byte-enable probes are recorded in `golden-vectors/generator-profile-check.json`; they do not validate hardware behavior.

## Next steps

1. Independently recompute and validate the fixed Q15 FDCT profile, its widths/overflow bounds, and its accuracy against T.81.
2. Exercise stuffed FF in a legal entropy stream and define/verify final partial-word byte-enable lane order against the output interface contract.
3. Turn the analytical throughput budget into a cycle-level model for stripe/tile/coefficient ping-pong ownership, transform scheduling, entropy variable latency, and worst-case output stalls.
4. Reconcile the 287 logical-node proposal with detailed SRAM ports and endpoint-level connectivity; fix widths before Circuit IR conversion.
5. Complete an independent design review; only then create the full Circuit IR, generate base and operation diagrams, and run the harness.

