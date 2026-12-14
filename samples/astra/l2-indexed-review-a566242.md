# Independent L2C floorplan and Indexed Bundle review

## Provenance

- Implementation and artifacts reviewed: [PR #15](https://github.com/yn217/Semiconductor-Diagram-Harness/pull/15), branch `harness-v0.12-view`, commit [`a566242`](https://github.com/yn217/Semiconductor-Diagram-Harness/commit/a566242234bedbbb1fece1d45b27e8717b78f2ae). The PR is open; this is not yet the main-branch result.
- Circuit: `examples/l2c/circuit.json`, module `L2C`, revision `L2C-1`; 14 instances and 22 data Nets.
- Reviewed at native size: [individual-Net comb layout](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/a566242/samples/l2c/after-comb.png), [indexed Bundle layout](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/a566242/samples/l2c/after-indexed.png), and [indexed monochrome layout](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/a566242/samples/l2c/after-indexed-mono.png).
- The raw `L2C` module object in the earlier `samples/results/L2C/circuit.json` and PR #15 `examples/l2c/circuit.json` has the same SHA-256 after JSON serialization (`417075fef860f81511ffd7f0aee7090c5bcbb115c6b88a3aa75f34dc96102dd9`). The individual and indexed images therefore use the same circuit module, not merely matching net counts.

## Independent structural audit

Run from the Astra evaluation checkout, passing the four paths from a clean PR #15 checkout:

```powershell
$source = 'C:\path\to\harness-v0.12-view'
$reference = 'samples/results/L2C/circuit.json'
node samples/astra/visual/audit-indexed-view.mjs `
  "$source\examples\l2c\circuit.json" `
  "$source\samples\l2c\after-comb.layout.json" `
  "$source\samples\l2c\after-indexed.layout.json" `
  "$source\samples\l2c\after-indexed.view.json" `
  $reference
```

Result: **PASS**. The two serialized `L2C` module objects match at SHA-256 `417075fef860f81511ffd7f0aee7090c5bcbb115c6b88a3aa75f34dc96102dd9`. The detail layout has 22 routes whose endpoints match the original 22 source/sink pins. The indexed View IR expands bijectively to the same 22 distinct Circuit IR Nets: four four-channel bundles (520, 200, 560, and 144 bits per channel) plus six singleton Nets. The audit checks each member's original ID, width, direction, hub/member ports, bank index, View Port mapping, layout tap endpoint, and the shared trunk endpoint. It confirms the view/layout route IDs agree. This is a data/geometry correspondence check, not a behavioral or full validator sign-off.

## Visual review

**Result: substantial improvement; conditional pass as a top-level summary only.** The ordered Bank 0–3 row becomes the floorplan anchor. The memory interface is above it; admission and completion are below. This separates the four transfer families into recognizable regions, keeps Dispatch and Response close to the Bank row, removes the large outer detours in the earlier 2×2 image, and uses trapezoid symbols for Fill demux and Memory arb. The individual-Net drawing is already much easier to read than the earlier 2×2 and router-first result.

The PR #15 report gives the following same-IR measurements for the comb-template comparison. These are implementation-reported metrics; this independent review did not recompute the geometric counter implementation.

| Metric | Individual Nets | Indexed Bundles | Change |
|---|---:|---:|---:|
| Crossings | 16 | 8 | −50% |
| Bends | 40 | 20 | −50% |
| Routed length | 3,949 px | 2,821 px | −28.6% |
| Frame area | 211,098 px² | 207,666 px² | −1.6% |
| Repeated width labels | 22 | 10 (4 bundle labels + 6 singleton labels) | Reduced |

The indexed image preserves distinct Nets rather than depicting one shared bus. The four trunk labels give channel count and per-channel width; `[n]` identifies each Bank tap; open diamonds and slash marks encode taps and Bundle trunks. The monochrome rendering remains traceable from the trunk families and endpoint order without color alone. Relative to individual Nets, the width annotations are less repetitive and the central Bank channels are less cluttered.

Residual issues:

- Eight crossings remain. The implementation notes an unconstrained `K4,4` lower bound of four; the current view is therefore not at that simple bound. This is a target for same-IR ordering/placement comparison, not a reason to remove real connections.
- Each Bank has multiple nearby `[n]` labels. In monochrome the reader must follow the corresponding trunk to distinguish the two families on the same side. Keep each index visually attached to its tap and test label association at normal document scale.
- The `4 × 520b` refill annotation sits beside its vertical stem rather than on the long horizontal trunk. It remains understandable, but is a placement exception and should be measured by the label-association check.
- The title does not identify the view as an interface/overview. Add scope wording so the summary is not mistaken for the full cache internals.
- The indexed drawing has no operation overlay in the reviewed artifact set. The base image alone does not explain Read Hit/Miss, Refill, Eviction, Writeback, or Conflict timing.

## Full-circuit status

The overview improvement does not establish that the full L2 diagram package is ready for design review. The PR #15 artifact [`samples/l2c/full/review.md`](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/a566242/samples/l2c/full/review.md) reports **FAIL**: five MUST and three SHOULD failures, including missing operation arrows, a symbol-size failure, label proximity warnings, and tall Bank/Lookup blocks. It also reports many manual, unimplemented, and missing-input checks. The `full` artifact directory contains only `arrays.png`, `bank.png`, and `miss.png`; the complete required hierarchy and all operation views are not present there.

Thus the indexed L2C overview is a concrete quality improvement with audited Net preservation, but the overall L2 goal remains open. Keep PR #15's overview result separate from full-hierarchy acceptance and from the older compact-candidate metrics, whose candidate sweep did not include this indexed rendering.
