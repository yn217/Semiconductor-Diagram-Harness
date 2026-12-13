# T.83 JPEG conformance vector availability audit

Date: 2026-12-14  
Scope: determine whether the existing JPEG proposal's fixed-point/encoder checks can be described as T.83 conformance evidence, and whether the missing normative corpus is publicly available from authoritative sources. This is a documentation and source audit; no hardware, Circuit IR, RTL, or diagram was created.

## Finding

The existing FDCT accuracy corpus and seeded entropy-stream probe are useful local checks, but they do not establish T.83 encoder conformance. T.83/ISO/IEC 10918-2 includes generic encoder and decoder procedures, quantization-table requirements, and a separate Annex E for greater-computational-accuracy test data. ITU's official record says that three diskettes of compliance data accompany the recommendation, that the recommendation remains in force, and that the text is available only by purchase. The official contents page lists Annex E. These sources support the need for normative vectors; they do not make the vectors themselves available for this repository.

Searches for T.83 Annex E encoder vectors and the named data did not identify an authoritative, clearly redistributable public copy. A third-party standards sample surfaced in search, but it is a copyrighted partial standard and does not establish access rights to the accompanying diskette data. It was not used as a source for test data. This is a bounded search result, not proof that no lawful copy exists elsewhere.

## Evidence and limit

- [ITU-T T.83 official recommendation page](https://www.itu.int/rec/T-REC-T.83-199411-I/en): identifies the 1994 recommendation, says it includes three diskettes containing generic encoder/decoder compliance data, and states that the publication is available through payment.
- [ITU T.83 contents page](https://www.itu.int/dms_pubrec/itu-t/rec/t/T-REC-T.83-199411-I%21%21TOC-HTM-E.htm): lists Annex A encoder/decoder compliance procedures, Annex B generic DCT quantization tables, and Annex E greater-computational-accuracy data.
- The existing repository corpus is a generated reference set and not those normative data. Its coefficient error counts and JPEG decoder smoke check remain proposal-level evidence only.

## Decision

Keep JPEG architecture and precision status `BLOCKED_PENDING_INDEPENDENT_REVIEW`. Do not label the 18,688-block local FDCT corpus, the seeded `FF00` stream, Pillow decoding, or the performance model as T.83 compliance. Before claiming conformance, obtain the T.83 test package through an authorized source, document its provenance and license/redistribution limits, implement the applicable Annex A/B/E procedure, and compare the required quantized DCT outputs and codestream behavior. Until then, acceptance is limited to the named local arithmetic and parser probes.

The result does not block continuing other complex-circuit work. It does mean the JPEG sample cannot satisfy the P2 encoder-accuracy/conformance objective yet. The existing performance and FDCT audits remain separate: neither substitutes for the T.83 corpus.

## Reproduction

The search itself is not fully reproducible as a deterministic test. The local evidence can be rechecked with:

```powershell
node samples/astra/jpeg-gray-baseline/fdct-independent-check.mjs
node samples/astra/jpeg-gray-baseline/buffer-service-check.mjs
node samples/astra/jpeg-gray-baseline/cycle-buffer-model.mjs
```

These commands verify only the repository's current proposal models, not T.83.
