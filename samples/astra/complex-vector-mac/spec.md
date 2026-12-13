# Eight-lane Vector MAC Array: evaluation fixture

Status: synthetic architectural stress fixture; **not** RTL-verified and not a golden design. Revision `vmac8-v1`.

## Purpose and scope

This sample tests whether the current harness can preserve and draw a replicated datapath with shared operand distribution, per-lane state and feedback, a balanced reduction tree, and a result queue. It is a more demanding replacement probe for the small two-lane MAC and four-lane dot-product examples. It does not claim to represent a particular commercial accelerator or a complete valid/ready protocol.

## Assumed architecture

- Eight identical signed lanes, numbered 0–7, on one `core` clock.
- Each lane has two local 16-bit operand SRAM read ports and a 2:1 operand MUX. One shared 16-bit coefficient register broadcasts to all eight multipliers.
- Each lane has a signed 16×16 multiplier with two pipeline stages, a 32-bit product register, a 40-bit accumulator adder, and a 40-bit accumulator register. The accumulator Q feeds both its adder feedback input and the reduction tree.
- A balanced reduction tree adds adjacent lane pairs, then adjacent pair groups, then the final two groups: 8×40 → 4×41 → 2×42 → 1×43 bits. The 43-bit result is scaled/rounded/saturated to signed 16-bit and written to a 16-entry result FIFO.
- Scheduler outputs for lane enable, accumulator clear, and operand-bank select are represented as control nets. The default datapath view may hide the wires, but must retain their structural relationships. This fixture does not specify cycle-level handshake behavior.

## Expected topology (machine-checkable against `circuit.json`)

| Resource / relation | Expected |
|---|---:|
| Total instances | 67 |
| Lane-local operand SRAMs | 16 |
| Operand MUX / multiplier / product FF / accumulator adder / accumulator FF | 8 of each |
| Shared coefficient register / scheduler / result FIFO | 1 of each |
| Reduction adders | 7 (4 pair, 2 group, 1 final) |
| Quantization resource | 1 |
| Nets / data nets / control nets | 70 / 67 / 3 |
| Lane mapping | `lane i`: `acti`, `residi` → `opmuxi` → `muli` → `prodi` → `accaddi` ↔ `acci` |
| Weight fanout | `coeff.q` → `mul0..mul7.weight`, exactly eight sinks |
| Accumulator fanout | each `acci.q` → own `accaddi.feedback` and exactly one adjacent pair reducer input |
| Reduction membership | `(0,1)`, `(2,3)`, `(4,5)`, `(6,7)`; then `(pair0,pair1)`, `(pair2,pair3)`; then final pair |
| Output | final 43-bit sum → quantizer → 16-bit result FIFO input |

Counts exclude ports. `build.mjs` regenerates the JSON deterministically and prints the instance/net summary. These expectations describe this fixture, not a universal Vector MAC implementation.

## Review questions

1. Can a reader distinguish the replicated eight-lane resources from the shared coefficient, scheduler, reduction, quantizer, and output FIFO?
2. Can the reader follow one lane through operand selection, multiplication, product staging, accumulator feedback, and its exact reduction-tree branch without depending on color?
3. Does the drawing preserve a compact, balanced reduction tree and lane numbering, or does it turn these resources into a generic left-to-right process chain?
4. Are the hidden control relationships still reflected in placement/grouping, and can a control view expose them without moving the base diagram?
5. Are labels, crossings, route density, area, and generated time acceptable at this scale?

## Reproduction

From repository root:

```sh
node samples/astra/complex-vector-mac/build.mjs
node harness/cli.js generate samples/astra/complex-vector-mac runs/astra-vmac8-<engine-revision> --auto
```

`runs/` is intentionally not committed by this fixture. Archive the selected engine revision, command, input hashes, output summary, validation status, and independent visual review beside the evaluation artifacts before treating this as evidence.

## Architecture-view experiment

The direct-authored, Plan-guided overview and its paired image-only review are in [`artifacts/direct-plan-overview/`](artifacts/direct-plan-overview/README.md). This is an alternate overview abstraction of the same source topology, not a replacement for the expanded detail diagram. It preserves the source Net mapping in a sidecar and reports the limits of image-only endpoint tracing.
