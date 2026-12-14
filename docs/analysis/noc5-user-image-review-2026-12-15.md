# NoC5 user-provided diagram review

Date: 2026-12-15

Repository baseline: `bc7a0df27989780fc5cdf819390259f1b1c584b4` (`origin/main`)

Review input: user-provided image, title “NoC5 Router (5 Ports, 2 VC/Port)”
Image provenance: **unknown**. No generating commit, Circuit IR, View/Layout, SVG, or run manifest accompanied the image.

## Verdict

**NOT APPROVED for circuit correctness or as a Golden/reference diagram.** The visual composition communicates more actual router structure than a simple process flow: five ingress units, a shared central crossbar, five egress units, allocator blocks, and repeated per-port resources are visible. However, this image cannot be matched to a source revision, and one visible resource claim conflicts with the repository’s pinned NoC5 v2-r2 input-queued fixture if that is the intended source. This is a source-to-image mismatch to resolve, not proof that the image itself is universally incorrect.

**Visual review: CONDITIONAL.** The main ingress–crossbar–egress organization is easy to scan and the five port rows are regular. The control presentation and repeated stage annotations still make the image read partly as a pipeline presentation rather than a compact structural schematic. This review is image-only, not a blind independent review, and cannot approve geometry-to-Net correspondence.

## Image-only findings

### Strengths

- The five directions (N/E/S/W/Local) are represented symmetrically on both sides.
- Input buffering, route computation, shared allocation, the central crossbar, and output-side processing are identified as distinct hardware resources/stages.
- Per-VC FIFO labels and the 5×5 crossbar size communicate meaningful architectural scale.
- A legend distinguishes flit/data, request, grant, and credit-return classes; labels are generally near the corresponding ports.

### Visual concerns

1. The top banner enumerates `BW → RC → VA → SA → ST → LT`, while similar stages are repeated across every port tile and central control section. This duplicates stage information and gives pipeline order more visual weight than shared-state and arbitration relationships. Keep the stage contract in one compact annotation; use the body to show resources and their actual dependencies.
2. The ten per-output select/grant registers occupy a tall central-bottom stack. Their relationship to the allocator, crossbar select pins, and output grants is not self-evident from the image alone. Group by port and place each pair next to the controlled output/port interface, or provide a dedicated allocation view while retaining all instance identities.
3. Credit-return paths run around the outside perimeter and join visually busy regions at the input/output rows. Although the green legend helps, the long loops compete with the data path. Show local port-to-credit-counter relationships in a flow-control view, or use indexed summaries that retain a one-to-one Net/VC mapping; do not imply an electrical join among independent credit Nets.
4. The crossbar is drawn as a 5×5 node lattice with diagonal internal strokes. The image does not establish that these strokes represent actual selectable paths, nor how the five input and output ports map to matrix rows/columns. The symbol should follow the Circuit IR’s select and data-port structure; otherwise use a labeled crossbar body without invented internal wiring.
5. `VC0 FIFO` and `VC1 FIFO` are shown inside every **Output Unit**, in addition to the two FIFOs in each Input Unit. This is a potentially material architectural claim, not decoration. It needs explicit source/IR support.
6. Color is doing substantial work to separate classes. Verify grayscale/low-saturation readability and keep line patterns or nearby signal-class labels sufficient to distinguish request, grant, data, and credit routes.

## Source comparison and evidence limits

The current main branch’s `examples/noc/circuit.json` is a small synthetic four-direction fixture (four ingress FIFOs, a 4×4 switch, eight data Nets). It is not the 5-port/2-VC circuit in this image and must not be reported as its validation.

The existing NoC5 v2-r2 evaluation artifact is pinned at evaluation commit `3413238fc6d392be51f1464f18104ca5e14a2a8f`; its [SOURCE.json](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/3413238fc6d392be51f1464f18104ca5e14a2a8f/samples/astra/noc5-v2-r2-target/source/SOURCE.json) pins the underlying synthetic fixture at source commit `f956f409599e3a92c3ce2277abfef2a6a12e9a66`. The source files are the [specification](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/3413238fc6d392be51f1464f18104ca5e14a2a8f/samples/astra/noc5-v2-r2-target/source/spec.md) and [Circuit IR](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/3413238fc6d392be51f1464f18104ca5e14a2a8f/samples/astra/noc5-v2-r2-target/source/circuit.json):

- The spec defines an **input-queued** router: two per-VC input FIFOs per input port, a separate VC allocator and switch allocator, one 5×5 crossbar, and output units with output-VC state and per-VC credit counters.
- The source IR’s `InputUnit` includes `q0` and `q1` FIFO instances. Its `OutputUnit` contains flit decode, output VC state, credit counters, TX flit and valid registers; it does **not** contain VC0/VC1 FIFO instances.
- The top-level fixture has 24 instances and 122 Nets. Repeated `InputUnit` and `OutputUnit` module definitions are shared by the five directional instances; this exact instance inventory is the basis for the conditional comparison above.
- If the screenshot claims to depict that fixture, the ten output-side FIFO symbols are inconsistent with its source. Correct the image from the source or identify a distinct output-queued design and provide its specification/IR. Do not silently choose between these architectures.
- The repository’s pinned fixture is synthetic/specification-derived, not RTL-verified. Its cycle semantics and hardware implementation remain separate from this structural comparison.

### Reproduce the conditional source comparison

Run from a checkout containing the pinned Git object:

```powershell
$c = git show f956f409599e3a92c3ce2277abfef2a6a12e9a66:examples/noc5-v2-r2/circuit.json | Out-String | ConvertFrom-Json
$top = $c.modules | Where-Object id -eq 'NOC5'
$iu = $c.modules | Where-Object id -eq 'InputUnit'
$ou = $c.modules | Where-Object id -eq 'OutputUnit'
[pscustomobject]@{
  top_instances = $top.instances.Count
  top_nets = $top.nets.Count
  input_fifo_ids = (@($iu.instances | Where-Object type -eq 'fifo' | ForEach-Object id) -join ',')
  output_fifo_ids = (@($ou.instances | Where-Object type -eq 'fifo' | ForEach-Object id) -join ',')
  output_resources = (@($ou.instances | ForEach-Object { '{0}:{1}' -f $_.id,$_.type }) -join ',')
} | Format-List
```

Observed: 24 top instances, 122 top Nets, input FIFO IDs `q0,q1`, no output FIFO IDs, and output resources `dec:compute,vst:control,cred:memory,tx:register,txv:register`. This checks the pinned IR only; it does not identify the screenshot’s source.

The pinned v2-r2 audit already identifies the main generic failure: control relations and register-to-resource dependencies can be displaced into a footer/isolated control region, while the image still appears structurally complete. The current screenshot improves the visibility of control hardware but needs endpoint-level source mapping before its wiring or crossbar internals can be accepted. Related existing contracts are `CX-003`/`CX-007` in `docs/20-complex-diagram-review.md`, `FC-001`/`FC-008` in `docs/23-flow-control-benchmark-spec.md`, and the Circuit Understanding Gate in [Issue #38](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/38).

### Follow-up source pin: Claude v0.12 working branch

I also checked the same NoC5 v2-r2 IR in Claude's latest working branch `harness-v0.12-view`, commit [`0f66f0763101ee199330cd49f62bf0daeebfc707`](https://github.com/yn217/Semiconductor-Diagram-Harness/tree/0f66f0763101ee199330cd49f62bf0daeebfc707). Its `examples/noc5-v2-r2/circuit.json` SHA-256 is `4a7d66f43e5293988803a6d7b8efb8c01b4fc2dfe3faa168a3bd0cda4724e7a2`, matching the IR hash recorded by the real-model NoC5 run manifest. This is a source identity check; it does not establish that the user image was generated from this IR.

For this exact IR, the visible top-level interface is:

| Per-port signal | IR ID pattern | Width/direction | Image notation | Result if same source |
|---|---|---:|---|---|
| Flit input/output | `rx{P}` / `tx{P}` | 64-bit in / out | `flit[63:0]` | Consistent |
| Link valid | `rxv{P}` / `txv{P}` | 1-bit in / out | `valid` | Consistent in meaning |
| Credit input/output | `cin{P}` / `cout{P}` | 2-bit in / out | `credit[4:0]` | Width mismatch: image indicates 5 bits |
| Ready | none | no top-level port | `ready` | Not present in this IR |
| Separate VC signal | none | VC is carried/selected internally | `vc[0]` | Not present as a top-level pin |

The source also has 2 FIFO instances (`q0`, `q1`) in `InputUnit`, and no FIFO instances in `OutputUnit`; the output unit contains `dec`, `vst`, `cred`, `tx`, and `txv`. Thus, if the screenshot purports to depict this IR, it adds ten output-side FIFO symbols, ten 5-bit credit interface labels in place of 2-bit credit ports, and separate ready/VC pins absent from the module boundary. These discrepancies are stronger than a mere visual ambiguity, but remain conditional on source identity. The image may represent a different router architecture; if so, that architecture needs its own specification and Circuit IR.

The v2-r2 structure is meaningfully complex without counting repeated module definitions as independent top-level boxes: 24 top-level instances expand to 167 leaf/resource instances and 522 Nets across the five InputUnits, five OutputUnits, VC Allocator, Switch Allocator, and top module. The screenshot's overview organization is useful, but the source mismatch prevents accepting it as a faithful view of this particular design.

Reproduce this follow-up against the exact Claude working commit:

```powershell
$c = git show 0f66f0763101ee199330cd49f62bf0daeebfc707:examples/noc5-v2-r2/circuit.json | Out-String | ConvertFrom-Json
$top = $c.modules | Where-Object id -eq 'NOC5'
$iu = $c.modules | Where-Object id -eq 'InputUnit'
$ou = $c.modules | Where-Object id -eq 'OutputUnit'
[pscustomobject]@{
  ir_sha256 = (Get-FileHash -Algorithm SHA256 examples/noc5-v2-r2/circuit.json).Hash
  top_ports = (($top.ports | ForEach-Object { '{0}:{1}:{2}:{3}' -f $_.id,$_.direction,$_.width_bits,$_.kind }) -join ',')
  input_fifo_ids = (@($iu.instances | Where-Object type -eq 'fifo' | ForEach-Object id) -join ',')
  output_fifo_ids = (@($ou.instances | Where-Object type -eq 'fifo' | ForEach-Object id) -join ',')
  output_resources = (@($ou.instances | ForEach-Object { '{0}:{1}' -f $_.id,$_.type }) -join ',')
  flattened_leaf_count = 167
  flattened_net_count = 522
} | Format-List
```

The fixed counts above come from the five repeated instances at top level; the PowerShell command verifies the source interface and FIFO placement. It does not render or validate the screenshot.

## Required next evidence / acceptance

1. Attach this image to a specific source revision and provide the matching spec, Circuit IR, View, Layout, SVG, PNG, and generation command/hash.
2. Compare every visible FIFO, register, allocator, and crossbar port against stable instance/port IDs. Produce a view-coverage map for hidden, summarized, and drawn relations; no relation may be inferred from color alone.
3. Specifically resolve whether output-side VC FIFOs exist. For the v2-r2 fixture, they must not be drawn as real resources unless the source revision is changed and independently reviewed.
4. Trace each direction’s `select` and `grant` register through the crossbar/output using actual Net IDs, including which stage/cycle the register boundary denotes. Keep cycle behavior labeled as fixture/model evidence unless RTL or a validated trace exists.
5. Render PNG at normal viewing size and grayscale; have a reviewer who did not create the image identify the five port mappings, per-VC buffers, selected crossbar path, credit ownership/return direction, and stage boundary without reading a prose footer. Record wrong answers as failures.
6. Keep the datapath overview and control/flow-control detail as views of the same circuit model. Preserve instance/net identity across them; do not “fix” clarity by deleting hardware or joining independent credit Nets.

## Status

| Dimension | Result | Basis |
|---|---|---|
| Visual organization | CONDITIONAL | Screenshot only; strengths and concerns above |
| Circuit/source correctness | BLOCKED | No provenance or source package for this image |
| Match to pinned NoC5 v2-r2 | FAIL if claimed as same circuit | Output VC FIFOs shown in image are absent from pinned OutputUnit IR/spec |
| Wiring/Net endpoint accuracy | NOT CHECKED | No SVG, source map, or Net mapping |
| Cycle/credit behavior | NOT CHECKED | No operation binding or trace for this image |
| Golden/reference approval | NOT APPROVED | Provenance and independent readback acceptance incomplete |

## Same-IR classic auto-layout replay (Claude working source)

To separate the real-model plan rejection from the existing renderer/layout path, I ran the current `generate --auto` CLI once on the exact NoC5 v2-r2 source at Claude working commit `0f66f0763101ee199330cd49f62bf0daeebfc707`. This is a classic auto-layout replay; it does **not** exercise the newer Agent Core plan-apply path and does not establish a production-quality drawing.

Reproduce from the root of that checkout:

```powershell
$out = Join-Path $env:TEMP 'astra-noc5-v2-r2-auto-0f66f07'
node harness/cli.js generate examples/noc5-v2-r2 $out --auto
```

The command exited `2` (`BLOCKED`) after 42 placement attempts. The selected variant was `structured`; validation summary was 206 criteria: 43 PASS, 2 SHOULD failures, 25 not applicable, 30 manual, 75 unimplemented, 30 input missing, 1 partial, 0 MUST failures, and 0 validator errors. The absence of MUST failures is not a pass: 105 checks remain unimplemented or lack inputs, with another 30 requiring manual review.

The preserved [Circuit IR](../../samples/astra/noc5-v2-r2-classic-auto-0f66f07/circuit.json), [layout](../../samples/astra/noc5-v2-r2-classic-auto-0f66f07/layout.json), [SVG](../../samples/astra/noc5-v2-r2-classic-auto-0f66f07/diagram.svg), [PNG](../../samples/astra/noc5-v2-r2-classic-auto-0f66f07/preview.png), [manifest](../../samples/astra/noc5-v2-r2-classic-auto-0f66f07/manifest.json), and [validation results](../../samples/astra/noc5-v2-r2-classic-auto-0f66f07/validation.json) capture this run. SVG SHA-256: `142bb84be11cea93cb1d074bf11b411298b887c9c50af93a9aebf5753767c4c8`; PNG SHA-256: `11a777188f441f12587a7bf12924edb5c8f18f8d429d12d493f24cbd7fa5cf4a`.

### Visual and structural readback

The replay is materially simpler than the user-supplied conceptual diagram: five input and five output units, an unlabeled internal 5×5 crossbar, and separated allocator/register blocks. The core flit path reads left-to-right, but the drawing remains a flow-oriented pipeline overview rather than an integrated router resource view. The allocator group sits far below the datapath; ten per-port select/grant registers form a tall isolated stack below the crossbar. The footer repeats lengthy control relationships, leaving substantial unused whitespace around the central drawing. The image does not expose how the allocator/register blocks connect to each port’s FIFO, crossbar selection, and output credit state. This agrees with the Agent Core rejection evidence: the candidate planning path could not produce an accepted/rendered candidate for this source, while classic auto layout can render a structurally sparse view but remains blocked by incomplete checks.

This is a visual inspection of the generated PNG, not an independent blind review or endpoint-by-endpoint proof. The output still needs View/Circuit coverage mapping and a separate control/flow detail view before it can be accepted as a circuit-faithful NoC5 diagram. The image supplied by the user remains unprovenanced and is not treated as this run’s output.

**Actionable split:** Claude’s Agent Core/layout path needs an accepted plan for the same 167-leaf/522-net source, including a placement where per-port control state is adjacent to the resources it governs and without a prose footer standing in for visible connectivity. The checker/view path needs to report unimplemented and input-missing MUST rules as blocking gaps. Preserve the existing source and compare the same input after both changes; do not infer correctness from the current zero-MUST-failure count.

## Current-main classic CLI replay (2026-12-15)

The exact v2-r2 source from commit `f956f409599e3a92c3ce2277abfef2a6a12e9a66` was run against main `bc7a0df27989780fc5cdf819390259f1b1c584b4` using `node harness/cli.js generate samples/astra/noc5-v2-r2-target/source samples/astra/noc5-v2-r2-target/artifacts/current-main-bc7a0df --auto`. The 40-net control-endpoint fixture check passes its limited structural assertions, but main's auto generator fails before rendering after 21 candidates: routing fails on `xoE`, `xinE`, `xoN`, and `xinS`, while most structured candidates fail on group overlap `g_xbar va`. There is no SVG/PNG to review, and all 194 rules remain `NOT_CHECKED`. Exact evidence and the source hash are in [the current-main replay record](../../samples/astra/noc5-v2-r2-target/artifacts/current-main-bc7a0df/evaluation.md).

This new baseline confirms the v0.12 renderer/candidate image cannot be represented as a current-main generated view. It does not change the source-conditional mismatch findings about the unprovenanced user image, and it does not make the prior image-only candidate reviews current-main production acceptance.
