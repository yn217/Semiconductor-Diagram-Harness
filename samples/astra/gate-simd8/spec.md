# Eight-bit bit-sliced Boolean pipeline

Status: synthetic gate-level layout stress fixture; not RTL-verified and not a golden design. Revision `gate-simd8-v1`.

## Why this fixture exists

The existing 32-bit gate example has a wide operation graph, but its `32`-bit AND/OR/XOR cells do not tell the reader whether each cell is a replicated bit slice or a vector operator. This fixture makes each bit explicit as a separate one-bit gate and puts the 8 slices in named groups. It stresses repeated structure, control fanout, stage boundaries, and symbol rendering. It does not model a full ALU: there is no carry, shift, flag, or cross-bit dependency.

## Function and timing contract

For each bit `i` from 0 through 7, calculate four one-bit candidates in parallel: `A[i] AND B[i]`, `A[i] OR B[i]`, `A[i] XOR B[i]`, and `NOT A[i]`. Register all candidates, then use two levels of SEL to choose one. `op0=0` selects AND/XOR and `op0=1` selects OR/NOT; `op1=0` selects the AND/OR pair and `op1=1` selects XOR/NOT. A final output DFF captures each result bit.

- Data latency: three DFF boundaries from input sampling through output capture (input A/B DFF, candidate DFF, output DFF).
- Operation controls are external and stable for the transaction; they are not registered in this probe.
- Clock: positive-edge `core` domain. There is **no reset pin and no clock enable**. State is undefined after power-up; downstream logic must ignore results until three valid data boundaries have been primed.
- Each bit slice is independent. No assumption is made about a larger datapath around it.

## Checkable topology

| Item | Expected |
|---|---:|
| Instances total | 114 |
| Input / result interface | 1 each |
| Slices / groups | 8 |
| Gates: AND, OR, XOR, NOT | 8 each |
| SEL symbols | 24 (three per bit) |
| DFFs | 56 (seven per bit) |
| Nets | 130: 128 bit-local data nets + 2 shared control nets |
| Pipeline checks | 8, one per final SEL join, expected 2 FFs before the join |

Every slice group contains exactly its 14 local gates, MUXes, and registers. Each A Q fans to the four functions in the same slice; each B Q fans to AND/OR/XOR in that slice. No net may cross bit indices. The controls fan out to the intended selectors only. `check.mjs` checks endpoints, widths, slice membership, net isolation, select truth tables, and declared pipeline coverage.

## Reproduction

```sh
node samples/astra/gate-simd8/build.mjs
node samples/astra/gate-simd8/check.mjs
node harness/cli.js generate samples/astra/gate-simd8 samples/astra/gate-simd8/artifacts/candidate-7db6dc7-r6 --auto
```

Record a failed run as evidence; do not add per-fixture coordinates to force a pass. An image-only review is possible only after a renderer artifact is emitted.
