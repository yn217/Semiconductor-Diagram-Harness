# JPEG grayscale baseline encoder proposal

- **State:** design work in progress; not converted to Circuit IR and not generated as a diagram.
- **Input mode:** new virtual circuit design, not extraction of existing RTL.
- **Baseline:** repository main commit 8a59010.
- **Design documents:** requirements, architecture, resource inventory, connectivity proposal, assumptions, cycle scenarios, references, and design-review findings are in this directory.
- **Current decision:** BLOCKED pending fixed-point FDCT definition, marker/byte-level review, stripe ownership/backpressure model, and independent design review.

## Next steps

1. Resolve FDCT constants, scaling, widths, overflow and rounding using an independent numerical reference.
2. Verify the selected Annex K Huffman table definitions, exact marker segment lengths, entropy padding and byte-enable behavior against an independent decoder.
3. Model stripe ping-pong ownership, 8×8 gathering, transform scheduling, entropy variable latency and worst-case output stalls.
4. Reconcile the 245 logical-node proposal with detailed SRAM ports and endpoint-level connectivity; fix widths before Circuit IR conversion.
5. Complete an independent design review; only then create the full Circuit IR, generate base and operation diagrams, and run the harness.

