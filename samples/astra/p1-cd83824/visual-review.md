# P1 L2 Interface Bundle image review (`cd83824`)

Review scope: the committed [base image](preview.png) and [Read operation image](op-Read.png) were inspected at their native display size. This is a visual audit independent of the bundle generator. Exact endpoint, direction, width, and member-set evidence remains in README.md and the JSON probes; visual clarity does not replace those checks. Both CLI validation and current P1 acceptance remain BLOCKED.

## Base interface view

**Result: legible summary view, insufficient as a standalone design diagram.** The four Banks align consistently between the Issue side and Arbiter. The paired strokes visually distinguish an interface bundle from one ordinary bus, and the footer correctly says `7 nets` rather than implying a 7-bit data bus.

- The bundle labels identify only the count. They do not reveal which indexed Net is `tag`, `data`, `miss`, `refill`, `writeback`, `ticket`, or `address`, nor whether each member has the expected direction and width. The reader cannot reconstruct the 56 member paths from the base image alone.
- A large blank region occupies roughly the right half of the canvas after the Arbiter. The prior report traced this to a 637 px viewBox width reserved for a long legend, even though the Arbiter ends near x=649 of 1286. This is avoidable layout area; shorten or wrap the legend and recenter the functional content without shrinking the labels.
- `L2 / L2` does not identify that this is an interface-only view. Add a concise scope label such as “Bank interface summary”; do not imply that the interior of the cache is represented.
- The tall Issue/Arbiter blocks and four repeated rows are acceptable as interface endpoints for this view. They should not be reused as substitutes for full internal resource detail.

## Read operation view

**Result: operation overlay is not semantically traceable enough.** The image highlights two of the eight bundles with numbered orange markers, but the selected bundle still reads `IF: 7 nets`. The user cannot tell which two of seven individual members are active or whether the other five are inactive, omitted, or still used. The text below says “Issue bank request” and “Present response candidates”; it names steps but does not map the active `tag`/`data` members to the numbered paths.

Add the active indexed member names and counts next to the affected bundle (e.g. `Read: tag + data (2/7)` only if verified by the operation Net set). Dim inactive member paths or provide a compact member list while keeping the base positions and connectivity fixed. Preserve stable endpoint mapping; never use the orange overlay to merge independent Nets.

## Acceptance implications

1. Keep individual-net expansion available and prove bundle-to-Net endpoint bijection in both directions.
2. For the same IR, compare full individual, indexed bundle, and partial expansion visually; measure canvas whitespace as well as line count.
3. In an operation image, identify active bundle members, inactive members, and operation order from the image without consulting a separate JSON file.
4. Retain the full L2 hierarchy and its internal Tag/Data/MSHR/refill/eviction paths in separate detail views. This bundle view only evaluates the repeated Bank interface.
5. Keep the negatives B01–B04 in README.md open until the view validator rejects each mutated endpoint/member/count and the image review confirms the corrected semantics.
