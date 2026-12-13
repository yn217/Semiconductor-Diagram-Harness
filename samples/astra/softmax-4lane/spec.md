# Four-lane, 64-value Softmax Core

Status: synthetic architectural evaluation fixture; proposal only, **not RTL-verified and not a golden design**. Revision `smx4x64-v1`.

## Purpose

Exercise a real accelerator datapath with a 64-value row, a four-lane streaming engine, row maximum feedback, exponent approximation, cross-cycle sum accumulation, ping-pong row storage, four normalization lanes, and valid/ready backpressure. The fixture is intentionally larger than a single operator sketch. It is not a complete Transformer or a claim about a particular vendor implementation.

## Reference and scope

EFA-Trans describes a Softmax Core whose first stage subtracts the row maximum, evaluates exponential lookup tables, and reduces an `m`-way sum; a second stage accumulates a row sum across multiple cycles; row data is buffered until the denominator is ready; and an `m`-way divider array generates normalized results. It also describes obtaining the row maximum with a comparator tree and coupling maximum acquisition to upstream outputs. This fixture adapts that structure to `m=4`, `d=64` and explicit ready/valid interfaces. [EFA-Trans, §§3.3.1 and 3.3.2](https://www.mdpi.com/2079-9292/11/21/3550)

The source paper's reported parameterization, FPGA results, and arithmetic are not inherited. Lane count, fixed-point formats, pipeline boundaries, storage depths, row scheduling, and the approximation contract below are evaluation assumptions created for this fixture.

## Proposed architecture assumptions

- Four parallel signed score inputs per cycle. One row contains 64 scores and therefore takes 16 accepted beats.
- Input scores are signed Q4.11, 16 bits. Each lane has two score SRAM banks (A/B), each 16 entries × 16 bits. The two banks alternate row ownership and permit row capture while a different row is read for exponentiation.
- A four-input comparator tree computes one chunk maximum per accepted beat. A registered chunk maximum and one shared row-maximum update comparator write the selected bank's row-max register. The bank register is initialized to the minimum signed score before its first beat.
- The exponent pass reads four scores per cycle, subtracts the matching bank's row maximum, and feeds four parallel `Exp PWL` lanes. The proposed approximation clamps differences at or below −8 to zero and uses a 256-segment piecewise-linear natural-exponential table on [−8, 0]. Output is unsigned Q0.16; the table coefficients and error bound remain TBD and must not be treated as numerically verified.
- Four exponent values are written to four striped SRAM banks in ping-pong bank A/B. In parallel, a 4→1 adder tree makes a 18-bit chunk sum. A 22-bit accumulator adds 16 chunk sums. Two 22-bit total registers preserve the completed denominator by row-buffer bank while the next row is accumulated.
- The normalization pass reads four exponent values per cycle, divides each by the selected 22-bit row sum, and produces unsigned Q1.15 probabilities. Four output registers hold their values during downstream backpressure; all four lanes advance together.
- Three control resources coordinate capture/max, exponent/sum, and normalize/retire stages. Their detailed FSM encoding, row-tag width, and exact cycle latency are unspecified; control nets remain in Circuit IR even when hidden in a default datapath view.
- Row phases may overlap for different rows only when score bank, exponent bank, max state, denominator register, and valid/ready ownership are distinct. The proposed A/B bank schedule is an evaluation assumption, not a cycle-accurate proof. No buffer may be overwritten while its row is being read or while a stalled result still owns it.

## Arithmetic widths

| Quantity | Format / width | Bound or reason |
|---|---:|---|
| Score and row maximum | signed Q4.11, 16 bit | fixture input contract |
| Difference | signed Q5.11, 17 bit | difference of two signed 16-bit scores |
| Exp lane output | unsigned Q0.16, 16 bit | [0, 1) approximation; `exp(0)` represented as 65535 |
| Four-lane chunk sum | unsigned 18 bit | `4 × 65535 = 262140 < 2^18` |
| 64-value row sum | unsigned 22 bit | `64 × 65535 = 4194240 < 2^22` |
| Normalized probability | unsigned Q1.15, 16 bit | `round((exp_q16 × 2^15) / sum_q16)` |

These are width-fit arguments under the stated formats, not a proof of approximation accuracy or a final rounding/overflow implementation.

## Expected topology and review questions

`build.mjs` produces the Circuit IR, operations and machine-readable resource inventory. `check.mjs` independently checks counts, endpoint uniqueness, bus widths, lane mappings, reduction membership, row-buffer banks, max feedback and interface endpoints.

Review the generated PNG for: identifiable score-bank A/B paths; max-tree and per-bank row-max feedback; parallel exponent lanes and balanced sum tree; separate exponent storage and denominator state; four divider lanes; the three-stage overlap and buffer ownership; readable widths without turning the datapath into one horizontal sequence. Inspect whether generic rectangles hide the comparator tree, PWL tables, accumulators, banked SRAM and division units.

The four row-index lanes are repeated physical resources. Control and address wires may be hidden in the default view, but their dependencies must affect placement and stage grouping. The image is not a timing diagram: use operation overlays for Capture/Max, Exponentiate/Accumulate, Normalize/Retire and a concurrent steady-state row example, with the base geometry fixed.

## Reproduction

```sh
node samples/astra/softmax-4lane/build.mjs
node samples/astra/softmax-4lane/check.mjs
node harness/cli.js generate samples/astra/softmax-4lane runs/astra-softmax4-<engine-revision> --auto
```

The generated report must record engine commit, input hashes, command, validation status, output PNGs, route metrics, independent image review, blocked checks and assumptions. Do not approve the fixture as a golden until the approximation and cycle schedule have been independently checked.
