# NOC5 r2 credit-stall Operation Overlay

This is an end-to-end reference-model example of the shared Operation IR path on the NoC r2 Circuit IR. The same compiler and overlay renderer are exercised through Agent Core in `tests/operation-ir.test.js`; DMA2 already uses that path in `tests/agent.test.js`.

## What the trace demonstrates

The small deterministic model emits five states from the credit rules in `examples/noc5-v2-r2/understanding.md`:

1. E/VC0 has no credit and stalls while W/VC1 is granted.
2. The VC1 flit traverses W input → crossbar → E output.
3. An external E/VC0 credit returns; `cinE` and the E credit-availability control are included.
4. W/VC0 becomes eligible and is granted.
5. The VC0 flit traverses the same W→E path.

Each image uses the same saved base geometry. Control nets are purple and dashed in the overlay; the data path is orange. The base `diagram.svg` and `layout.json` are byte-for-byte unchanged by overlay generation.

## Artifacts

- [Operation IR](operation-ir.json)
- [Saved base preview](base-run/preview.png)
- [VC0 stall / VC1 grant](01-vc0-stall/overlay.png)
- [VC1 transfer](02-vc1-transfer/overlay.png)
- [VC0 credit return](03-credit-return/overlay.png)
- [VC0 resume](04-vc0-resume/overlay.png)
- [VC0 transfer](05-vc0-transfer/overlay.png)
- [Base validation](base-run/validation.json)

## Reproduce

From the repository root, generate the reference-model trace and a fresh base run, then compile and render one event at a time:

```powershell
$run = Join-Path $env:TEMP 'noc5-v2-r2-operation-run'
node examples/noc5-v2-r2/model/credit-stall-reference-model.mjs
node harness/cli.js generate examples/noc5-v2-r2 $run
node harness/cli.js operation-ir $run examples/noc5-v2-r2/model/credit-stall-trace.json examples/noc5-v2-r2/model/credit-stall-bindings.json (Join-Path $run 'operation-ir.json')
node harness/cli.js overlay $run (Join-Path $run 'vc1-transfer') (Join-Path $run 'operation-ir.json') --event vc1-flit-through-east
node harness/cli.js overlay $run (Join-Path $run 'credit-return') (Join-Path $run 'operation-ir.json') --event east-vc0-credit-return
```

The current base generation reports `BLOCKED` because many quality rules remain unimplemented or lack inputs. It still produces the saved SVG/Layout used by the overlay. `placement.json` has automatic mode and no input centers; the overlay recovers final centers from the frozen Layout and reports `placement_recomputed: false`.

## Scope and limits

This is an explicit **reference model**, not an RTL simulation log. Initial credits, FIFO occupancy, the incoming credit, and model-cycle boundaries are assumptions recorded in the trace provenance. The example demonstrates the generic Operation IR, event selection, resource states, data/control references, and immutable-layout overlay; it does not validate the NoC RTL timing.

The base NoC drawing remains visually weak and validation is `BLOCKED`. The control lines are routed as temporary overlays and may cross dimmed base wires using the existing no-join convention. This sample is evidence that the operation path works, not a visual-quality pass. No independent image-only reviewer has reviewed these generated states yet.
