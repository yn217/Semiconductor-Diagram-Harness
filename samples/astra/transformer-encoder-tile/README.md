# Transformer encoder accelerator tile

Status: **synthetic evaluation proposal; Circuit IR and diagrams are not yet built.** This fixture is intended to add an integrated accelerator case to the existing standalone Vector MAC, Softmax, and LayerNorm evaluations. It is not a reconstruction of EFA-Trans or another vendor design.

Read [spec.md](spec.md) for the architectural contract and [references.md](references.md) for source facts versus fixture assumptions. Dimensions, fixed-point formats, buffer capacities, engine counts, and timings are explicit evaluation choices; they are not claims about the cited accelerator.

Current scaffolding: `resource-inventory.json` records the explicit 339 KiB capacity target and shared resource counts; `operations.json` records the seven operation-order contracts without fabricated cycle values. `build-memory-inventory.mjs` expands that capacity into 28 typed 128-bit 1R1W macros with exact depths and checks the total capacity. The macro partition remains a synthetic assumption, not an RTL macro map. These resources are not yet checked against a Circuit IR.

Reproduce the macro partition with `node samples/astra/transformer-encoder-tile/build-memory-inventory.mjs`. Next artifacts required before the fixture can be used as an evaluation result: deterministic Circuit IR `build.mjs`, exact endpoint/width checker, current-main CLI generation record, and visual review of any emitted PNG. The input must retain the shared-MCA schedule, two head paths, both residual/LayerNorm stages, full FFN, and data movement even if automatic layout fails.
