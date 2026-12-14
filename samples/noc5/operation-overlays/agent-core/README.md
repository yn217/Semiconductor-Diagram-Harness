# NoC Operation IR compatibility check

This sample reuses the existing `examples/noc5` circuit and its authored `Transit` scenario. It exercises the same generic trace compiler and frozen-layout renderer on a second design family alongside the DMA2 Agent Core example.

## Reproduce

Run from the repository root in PowerShell:

```powershell
$root = Join-Path $env:TEMP ('noc5-operation-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$run = Join-Path $root 'run'
$ir = Join-Path $root 'operation-ir.json'
$overlay = Join-Path $root 'overlay'
node harness/cli.js generate examples/noc5 $run
node harness/cli.js operation-ir $run examples/noc5/model/transit-trace.json examples/noc5/model/transit-bindings.json $ir
node harness/cli.js overlay $run $overlay $ir
```

The base generation returns `BLOCKED` because checks remain unimplemented, but the rendered base is sufficient for this overlay compatibility run. The trace is authored from the existing `examples/noc5/operations.json` `Transit` sequence; it has no cycle timestamps, simulator provenance, credit values, or inferred runtime states. Do not treat it as the MCS-OP08 simulation or as a credit/backpressure demonstration.

`base-run/` and `transit/` preserve the base image, validation evidence, compiled Operation IR, overlay image, and hashes. The overlay tool reuses the saved geometry (`placement_recomputed: false`).

This confirms that the generic Operation IR and overlay renderer can map a NoC path as well as the DMA2 reference-model events. It does not verify a NoC simulation trace, successful base validation, or visual acceptance.
