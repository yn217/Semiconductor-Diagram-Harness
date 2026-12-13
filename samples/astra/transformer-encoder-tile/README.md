# Transformer encoder accelerator tile

Status: **new synthetic evaluation proposal; Circuit IR and diagrams are not yet built.** This fixture is intended to add an integrated accelerator case to the existing standalone Vector MAC, Softmax, and LayerNorm evaluations. It is not a reconstruction of EFA-Trans or another vendor design.

Read [spec.md](spec.md) for the architectural contract and [references.md](references.md) for source facts versus fixture assumptions. Dimensions, fixed-point formats, buffer capacities, engine counts, and timings are explicit evaluation choices; they are not claims about the cited accelerator.

Next artifacts required before the fixture can be used as an evaluation result: deterministic `build.mjs`, exact endpoint/width checker, expected resource inventory, operation definitions, current-main CLI generation record, and visual review of any emitted PNG. The input must retain the shared-MCA schedule, two head paths, both residual/LayerNorm stages, full FFN, and data movement even if automatic layout fails.
