# Gate-SIMD8 targeted connection-defect reproduction

Reproduce from repository root:

```powershell
node samples/astra/gate-simd8/reproduce-connection-defects.mjs
node samples/astra/gate-simd8/check.mjs
```

The first command copies the official fixture checker and emits one isolated mutated Circuit IR per negative case under this folder. It never modifies `samples/astra/gate-simd8/circuit.json`.

| Injected defect | Expected rejection | Result |
|---|---|---|
| Add an A-bit-0 Net sink into bit-slice-1 AND input | cross-slice isolation assertion | Caught |
| Change `a_q0` physical width from 1 to 2 bits | source port width assertion | Caught |
| Remove the `and_q0` connection to `muxlo0.zero` | unconnected MUX input assertion | Caught |

`summary.json` records baseline and mutated Circuit IR SHA-256 values, exit status and diagnostics. The unmodified fixture check passes at 114 instances / 130 Nets and confirms all eight bit slices, MUX truth tables, widths, endpoint directions and pipeline coverage.

**Scope limit:** these are negative cases for the sample-specific `check.mjs`; they do not prove the production Validator rejects equivalent malformed inputs. The latest production CLI has no feasible placement on the 8-slice fixture, so these mutations were not pushed through production drawing/rendering. The existing blind image review still applies to the unchanged direct-authored schematic, not to these mutated source cases.
