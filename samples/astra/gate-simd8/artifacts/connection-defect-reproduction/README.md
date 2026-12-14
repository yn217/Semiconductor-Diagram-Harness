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

## Current-main pre-placement model inspection

To separate Circuit IR rejection from the later no-feasible-placement failure, the same three mutations were also passed directly to `harness/model.js` `inspect(circuit, autoPlacement)` on current main `8a59010b66d24c9a681e4c7a4c39b48729492add`:

```powershell
node samples/astra/gate-simd8/probe-production-inspect.mjs
```

All three were rejected before placement: the cross-slice sink was rejected as a reused input port (`and1.a`), the width mutation as a port/Net mismatch (`a_ff0.q`), and the missing MUX input by the Circuit schema's nonempty-sink constraint. The initial results and source hash are in [`production-inspect-probe/summary.json`](../production-inspect-probe/summary.json).

This confirms these three malformed Circuit IR cases are rejected by the production model inspector. It does **not** prove the full CLI Validator covers all defect classes, test mutated drawings/rendering, or provide an image-level assessment; the full 8-slice fixture still fails automatic placement and emits no PNG.

## Latest-main pre-placement recheck (2026-12-14)

The production `inspect()` probe was rerun after fetching `origin/main` at `bc7a0df27989780fc5cdf819390259f1b1c584b4`. The execution checkout was `4ef93b6e98c3fbdc716197d343945ee82445f8e2`; the four runtime files used by this probe (`harness/model.js`, `harness/pipeline.js`, `schemas/circuit.schema.json`, `schemas/placement.schema.json`) have the same Git blob IDs as latest main. All three malformed IR mutations were rejected before placement again. Exact blob IDs and diagnostics are recorded in [`production-inspect-probe/summary.json`](../production-inspect-probe/summary.json).

This confirms only the targeted structural inspection behavior on the latest-main runtime code. It does not establish semantic circuit understanding, image generation, or visual-quality acceptance. The full 8-slice automatic-generation case remains a separate failure with no PNG.

## Current main automatic-generation recheck (2026-12-14)

Reproduce on the exact 8-slice input with the current checkout based on main `8a59010`:

```powershell
node harness/cli.js generate samples/astra/gate-simd8 samples/astra/gate-simd8/artifacts/engine-auto-8a59010 --auto
```

Outcome: **FAIL, no SVG/PNG**. The archived report is `artifacts/engine-auto-8a59010/validation.json`. Center/grid/columns fail to route `a_q0`; right/fold and most structured candidates fail `b_in0`; some structured candidates fail `b_in1`, and the spread structured candidate reports no bus-label space for `b_q0`. The standalone direct schematic and five overlays are fixed-coordinate diagnostic images, not current production auto-generation.
