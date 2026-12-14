# Gate-SIMD8 logic-symbol reference review

Date: 2026-12-14  
Scope: P0 independent check of the existing direct schematic and production Engine result. No harness implementation was changed.

## Evidence and reproduction

- Circuit fixture: `gate-simd8-v1`; Circuit IR SHA-256 `de8737f2ffebdbc60f472d3222db770c8859b5030f99e2fd94b4026b701e4a25`.
- Inspected image: `diagram.png`; SHA-256 `491A410ECB97D63D69AF175DC2C78041E9D0847FFC31272E49DD70F251B8F13C`.
- Direct schematic checker: `PASS_IR_RESOURCE_ENDPOINT_AND_GEOMETRY_COVERAGE_ONLY` for 114/114 instances and 130/130 Nets. This is source correspondence evidence, not normative-symbol compliance.
- Independent PNG-only review: [`independent-review.md`](independent-review.md), readability PASS for the 8-bit repeated Boolean pipeline; connectivity and RTL correctness were explicitly out of scope.
- Production current-main `engine-auto-8a59010/validation.json`: FAIL before image generation. Therefore there is no production-rendered Gate image to assess for visual or symbol quality.
- Reproduce the authored direct image with `node samples/astra/gate-simd8/render-direct-schematic.mjs`; reproduce the narrow topology check with `node samples/astra/gate-simd8/check.mjs`.

## What is actually drawn

The authored SVG uses distinct AND, OR, XOR, and inverter geometries; XOR adds the extra input-side curve. It draws FF as a rectangular D/Q block with a clock-edge triangle, and MUX as a tapered body labeled `MUX 2:1` with selector inputs. These are recognizable logic-symbol conventions and the independent reader distinguished the functions at image scale. This finding does not establish exact conformance to a named standard.

The SVG is hand-authored and fixture-specific. It is not output from the production symbol library/renderer. Its visual PASS must not be used as evidence that the production Gate workflow or reusable library has passed.

## Standards status and limits

- IEEE SA's public record for [IEEE/ANSI 91a-1991](https://standards.ieee.org/ieee/91a/7048/) identifies it as an Active Standard titled *IEEE Standard Graphic Symbols for Logic Functions* and says it presents logic functions, graphic representations, and application examples. The public page does not expose the normative symbol figures or clause-level requirements. I therefore did not certify the drawn MUX/FF glyphs against the standard.
- DLA ASSIST's [MIL-STD-806 record](https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=35975) identifies the title *Graphical Symbols for Logic Diagrams* and describes a scope covering logic-function symbols and circuit/symbol correspondence. The record labels the document Canceled and displays cancellation date `26-FEB-1962`, the same date as its revision/document date; because the metadata is anomalous and this is an old military document, do not present MIL-STD-806B as a current normative basis. The scanned 806B text was used only to inspect historical examples: its FF representation is a general FF block with S/C/T and 1/0 terminals and a 1.75:1 aspect ratio, unlike this SVG's D/Q plus edge-trigger marker. This difference alone does not prove nonconformance to IEEE 91a or make the recognizable DFF symbol incorrect.
- A searchable copy of the combined IEEE 91-1984 / 91a-1991 document lists §5.6, “Multiplexers and demultiplexers,” in its contents, but it is not the IEEE-hosted normative copy and does not establish exact glyph compliance for this SVG. Without verified access to the complete normative figures, geometry and clause-level compliance remain unverified. No copied standard diagrams are embedded here. [Secondary searchable copy](https://www.elecenghub.com/NewSamples/IEEE/114782866/IEEE-91-1984-IEEE-91a-1991-1.pdf#page=10).

## Decision

**Visual/readability:** PASS for the existing direct schematic only.  
**Source mapping:** the narrow checker passes listed resource/endpoint coverage; it does not prove the circuit is a correct RTL implementation.  
**Formal standards compliance:** UNVERIFIED.  
**Production Engine Gate rendering:** FAIL/BLOCKED before image output; no visual verdict is possible.

For a standards claim, select an explicit normative symbol standard and edition, obtain an authorized copy, then record a symbol-to-clause mapping for AND/OR/XOR/NOT, edge-triggered DFF, MUX/DEMUX, and any other supported symbol. Add visual golden examples and endpoint-pin mapping checks to the shared symbol library workflow. Until this is done, label symbols as conventional/recognizable, not “MIL/ANSI compliant.”
