# Direct-authored Diagram Plan overview probe

This experiment takes the coordinate-free L2C overview Plan and authors a separate SVG overview without the production placement/router/renderer. It changes the **view abstraction**: four real Bank instances are presented as an ordered repeated array, and the four indexed transfer families terminate at the array boundary. No production source or Circuit IR is changed.

## Artifacts

- `direct-plan-overview.png` / `.svg`: direct-authored architecture overview.
- `net-mapping.json`: exact mapping from all 22 Circuit IR Nets to either an indexed family member or singleton, including endpoints and widths.
- `image-only-review.md`: independent reviewer used only the rendered PNG (SHA-256 `42138c7c78c4a81c73ce37d691e602ad258a7a0fce2db014ea37a698313ad0c1`). Verdict: **CONDITIONAL PASS for an architecture overview only**.
- Generator: `samples/astra/l2-diagram-planning/render-direct-plan-overview.mjs`.

## Results and comparison boundary

The generator resolves the input Circuit IR against `l2-overview.json`, checks all indexed members terminate at the Bank with the same index, and confirms exact once-only coverage: 16 Net IDs in four 4-member families plus six singleton Nets = 22/22. The source circuit hash is `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3`.

The independent reviewer could identify the two requester queues, dispatch, four ordered Banks, refill path, shared memory arbiter/queue, response arbiter and two outputs. The image has four separate strokes per family and no visible crossing. It avoids repeating one width label per Bank. It does **not** reveal each lane's individual endpoint from the image alone; the reviewer needed the sidecar for no part of its visual-only judgment and flagged this as an overview limitation. Internal Tag/Data structure, exact arbitration policy for the memory arbiter, and RTL/protocol correctness are out of scope.

This is not an apples-to-apples visual score against production layout: the production L2C top-level run based on the same hashed fixture fails before rendering (`cmd1`/`cmd3` route failures, documented in `router-rejection-eval-fa5a4c2`). The direct-authored overview intentionally uses less detail and an explicit array abstraction. Therefore, it proves that an explicit Diagram Plan plus direct composition can produce a readable overview where the current engine produces no top-level image, but it does not prove that direct drawing is superior at equal abstraction/detail, that the Plan can be consumed by the production engine, or that a generic renderer can infer the needed abstraction.

## Reproduce

From the repository root:

```powershell
node samples/astra/l2-diagram-planning/render-direct-plan-overview.mjs
node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/diagram-planning-contract/l2-overview.json
```

The second command writes the shared plan validation artifact; restore that tracked artifact after a one-plan run if you do not intend to replace the three-plan baseline record.

## Next harness requirements

1. The production flow needs a Plan input path between Circuit IR and layout; current CLI does not consume this Plan.
2. An overview array boundary must retain exact Net/member/index links and support a linked expanded view, so aggregation is reversible.
3. A view may hide internal circuit details only when scope is explicit; overview quality must not be used as a proxy for detailed schematic quality.
4. Arbiter, mux, demux, switch and queue symbols need distinct evidence-backed semantics, or an explicit neutral symbol when implementation meaning is unknown.
5. A robust comparison needs the same source circuit rendered at equal scope through production Engine, direct authoring and Plan-guided Engine, with exact endpoint validation and separate image-only review.
