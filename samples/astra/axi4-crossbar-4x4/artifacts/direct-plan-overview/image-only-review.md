# Independent image-only review: AXI4 4×4 overview

Date: 2026-12-13. Review context inspected only `direct-plan-overview.png`; it did not inspect the Circuit IR, Plan, sidecar, or specification. No production Engine image exists for this fixture because placement failed before SVG/PNG generation, so this is not a same-scope comparison.

Verdict: **PASS for an architecture overview**.

The five AW/AR/W/B/R matrices are distinct by title, color, width, and direction. AW/AR/W clearly run M→S; B/R run S→M. Manager/target row and column numbers are readable, and the note that each dot is a distinct Net rather than an electrical join prevents interpreting the matrix as one connected bus. Repeated Manager 0–3 and Subordinate 0–3 resource summaries are indexed; subordinate 0/1 versus 2/3 width differences are visible. The separate DECERR group shows distinct address/data arbiters, one responder, and B/R demultiplexers. There is no material overlap or crowding.

DECERR relations are summarized textually rather than with individual arrows. Matrix cells show top-level connectivity candidates, not grants, cycle timing, or a physical central crossbar. Detailed arbitration, ID behavior, exact pixel-to-Net attachment, and protocol correctness remain unproven.

Reviewed PNG SHA-256: `89d314f7eccbfe342a17ddd42ba83ba7b185598925476f02afeed20e84ff5292`.
