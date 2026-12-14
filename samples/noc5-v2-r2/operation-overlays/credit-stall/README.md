# NOC5 r2 credit-stall Operation Overlay

This is an end-to-end reference-model example of the shared Operation IR path on the NoC r2 Circuit IR. The same compiler and overlay renderer are exercised through Agent Core in `tests/operation-ir.test.js`; DMA2 already uses that path in `tests/agent.test.js`.

## What the trace demonstrates

The small deterministic model emits five states from the credit rules in `examples/noc5-v2-r2/understanding.md`:

1. E/VC0 has no credit and stalls while W/VC1 is granted; the E credit counter is explicitly marked `CREDIT WAIT` with VC0's unavailable-credit reason.
2. The VC1 flit traverses W input → crossbar → E output.
3. An external E/VC0 credit returns; `cinE` and the E credit-availability control are included.
4. W/VC0 becomes eligible and is granted.
5. The VC0 flit traverses the same W→E path.

Each image uses the same saved base geometry. The selected-event caption is attached above the drawing and preserves the trace's `STEP n` sequence. Control nets are purple and dashed in the overlay; the data path is orange. The base `diagram.svg` and `layout.json` are byte-for-byte unchanged by overlay generation.

## Artifacts

- [Operation IR](operation-ir.json)
- [Saved base preview](base-run/preview.png)
- [VC0 stall / VC1 grant](01-vc0-stall/overlay.png)
- [VC1 transfer](02-vc1-transfer/overlay.png)
- [VC0 credit return](03-credit-return/overlay.png)
- [VC0 resume](04-vc0-resume/overlay.png)
- [VC0 transfer](05-vc0-transfer/overlay.png)
- [Independent image review with PNG hashes](image-review.json)
- [Independent review of the current renderer outputs](image-review-codex-cli-r2.json)
- [Base validation](base-run/validation.json)

## Reproduce

From the repository root, generate the reference-model trace and a fresh base run, then compile and render one event at a time:

```powershell
$runTag = [guid]::NewGuid().ToString('N')
$run = Join-Path $env:TEMP "noc5-v2-r2-operation-run-$runTag"
$modelRun = Join-Path $run 'model'
node examples/noc5-v2-r2/model/credit-stall-reference-model.mjs $modelRun
node harness/cli.js generate examples/noc5-v2-r2 $run
node harness/cli.js operation-ir $run (Join-Path $modelRun 'credit-stall-trace.jsonl') (Join-Path $modelRun 'credit-stall-bindings.json') (Join-Path $run 'operation-ir.json')
node harness/cli.js overlay $run (Join-Path $run 'vc1-transfer') (Join-Path $run 'operation-ir.json') --event vc1-flit-through-east
node harness/cli.js overlay $run (Join-Path $run 'credit-return') (Join-Path $run 'operation-ir.json') --event east-vc0-credit-return
```

To exercise the same trace through the standard Agent Core CLI without allowing it to re-place or re-route the base, copy the circuit and saved candidate under one input directory, then run the recorded tool script:

```powershell
$runTag = [guid]::NewGuid().ToString('N')
$nocInput = Join-Path $env:TEMP "noc5-agent-input-$runTag"
$nocAgent = Join-Path $env:TEMP "noc5-agent-run-$runTag"
Copy-Item examples/noc5-v2-r2 $nocInput -Recurse
Copy-Item samples/noc5-v2-r2/operation-overlays/credit-stall/base-run (Join-Path $nocInput 'candidate-base') -Recurse
node harness/cli.js agent $nocInput $nocAgent --model fixture --script examples/noc5-v2-r2/model/agent-operation-script.json --max 1 --max-calls 12
```

The Agent Core `adopt_candidate` tool accepts only a candidate directory inside the circuit input tree whose Circuit IR matches the current input. It copies the candidate into the agent run, then validation and Operation IR rendering use those saved files. This path deliberately does not invoke the plan executor, placement or visible-net router. The reproducible fixture emits all five stall, transfer, credit-return and resume states from one cached Operation IR; the expected final verdict remains `BLOCKED` because the base's quality checks are unresolved and no independent image review is supplied. To request the installed Claude CLI as an independent base-and-overlay image reviewer, add `--reviewer command --max-calls 20`; reviewer calls are charged to the Agent Core model-call limit.

On 2026-12-14 the documented standard Agent Core CLI flow was rerun from a fresh temporary circuit input and generated all five event overlays. The Agent Core run returned the expected `BLOCKED` verdict because it used the fixture model and no reviewer was configured. Each event manifest retained the same saved base layout and diagram hashes and reports `geometry_modified=false`, `placement_recomputed=false`, and `routing_recomputed=false`. All five refreshed PNGs were independently reviewed image-only and approved; see `image-review-codex-cli-r2.json` for the exact image hashes and review scope.

The current base generation reports `BLOCKED` because many quality rules remain unimplemented or lack inputs. It still produces the saved SVG/Layout used by the overlay. `placement.json` has automatic mode and no input centers; the overlay recovers final centers from the frozen Layout and reports `placement_recomputed: false`.

## Scope and limits

This is an explicit **reference model**, not an RTL simulation log. Initial credits, FIFO occupancy, the incoming credit, and model-cycle boundaries are assumptions recorded in the trace provenance. The example demonstrates the generic Operation IR, event selection, resource states, data/control references, and immutable-layout overlay; it does not validate the NoC RTL timing.

The base NoC drawing remains visually weak and validation is `BLOCKED`. An independent image-only review approved all five current overlay states. It confirmed the status markers are on the mapped W input, allocator, and E output resources; the solid W→crossbar→E data paths are clear on transfer events; and the legend makes dashed control references distinct from data flow on stall, credit-return, and resume events. It noted that the base's explanatory text block remains dense. A first status-pill attempt was rejected because it visually associated W/VC0 with the neighboring S input unit; the current small in-box markers and per-instance caption lines resolve that ambiguity. Control lines are routed as temporary overlays and may cross dimmed base wires using the existing no-join convention. This sample is evidence that the operation overlay path works, not a visual-quality pass for the base diagram. Image review cannot verify circuit connectivity or protocol timing.

All five manifests share base layout hash `95cd27501cd9a13b7d70902dbaa3807ff45b2e9e5baf4ece9eb27949bd257d3b` and base diagram hash `142bb84be11cea93cb1d074bf11b411298b887c9c50af93a9aebf5753767c4c8`; each reports `placement_recomputed: false`. Independent review: blind image-only review completed 2026-12-14; findings are summarized above for the five `overlay.png` files in this directory.

## Explicit credit-wait state (2026-12-14)

`resource_states[].status` now accepts `credit-wait`, rendered as a brown marker and `CREDIT WAIT` label. The NOC5 reference model attaches this status to the E output credit resource while VC0 has zero credits, including while VC1 proceeds, then records `credit-return` when the token arrives. The Agent Core script consumes the generated JSONL trace and reuses one Operation IR for five states. Reproduce the saved run with the commands above; the latest JSONL run and PNGs are in [`agent-core-credit-wait-jsonl`](agent-core-credit-wait-jsonl/). Agent Core correctly remains `BLOCKED` because this run uses the fixture designer and has no full harness reviewer; the separate image-only reviewer approved all five images. Its SHA-bound per-image record is [`independent-image-review-codex.json`](agent-core-credit-wait-jsonl/independent-image-review-codex.json), with the detailed review in the adjacent Markdown file. All five outputs have the same base layout and diagram hashes and report no geometry, placement, or routing recomputation. The overlay update does not change the base's existing BLOCKED visual-quality state.
