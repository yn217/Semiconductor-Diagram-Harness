# NoC5 v2-r2 structural view concepts

These are draft **view concepts**, not approved circuit diagrams. They use an
exact copy of the synthetic NoC5 v2-r2 fixture from source commit
`f956f409599e3a92c3ce2277abfef2a6a12e9a66` (`source/`). No RTL is present in
that source revision. The source audit allows, conditionally, only an overview
of fixture-backed structure; it does not approve behavioral, cycle-accurate,
production, or signoff claims.

## Reproduce

From the repository root:

```powershell
node samples/astra/noc5-v2-r2-target/render-target-candidates.mjs
node samples/astra/noc5-v2-r2-target/verify-control-relations.mjs
```

The second command checks 40 explicitly required SA request/credit/grant and
SA→ST select/grant-register Net IDs against the pinned top-level fixture. It is
a source-structure assertion only, not a circuit-understanding approval,
behavior/timing test, RTL check, or rendered-view acceptance.

The generator checks the source revision, every Net ID, endpoint direction,
kind and width. Each candidate's `*.net-map.json` retains all 122 source Nets
and their 248 endpoint references. Twenty data Nets are drawn individually;
the other 102 control Nets are represented as indexed summaries. Summary
connectors do not imply electrical joins. The map is the authority for exact
Net membership; the pictures intentionally do not claim detailed pin geometry.

## Blind image review

An independent reviewer was given only the three rendered PNGs, without source
or candidate descriptions. This is a visual legibility review, not a circuit
correctness review:

| Candidate | Image verdict | Review note |
| --- | --- | --- |
| A — shared fabric | Conditional | Clear aligned lanes and central fabric; lower control labels crowd the allocator area. |
| B — compass ports | Fail | Port tiles, allocator region, arrows and labels collide; endpoints are ambiguous. |
| C — separated data/control planes | Pass for visual legibility only | Clean parallel data lanes and readable group separation; vertically sparse. |

Candidate C is the best visual concept among these drafts. **It is not selected
as the final view.** The reviewer did not assess whether the resource roles,
control dependencies, pipeline stages, state retention, or implied connectivity
are faithful to the intended router. The data lanes' left-to-right arrangement
is a structural visual aid, not evidence of cycle flow or fixed path pairing.

## Current decision and blockers

- Keep these as comparison artifacts only; do not use them as a certified
  architecture or operation view.
- Candidate B is rejected in its current rendering due to visible collisions.
- No candidate has user approval or an approved circuit-understanding review.
- Before promoting a view, independently establish from a suitable source the
  allocator request/grant semantics, crossbar select/grant register mapping,
  credit/VC control relationships, and the meaning of the BW/RC/VA/SA/ST/LT
  stages. Mark unsupported behavior `UNKNOWN`.
- This fixture has no RTL and its `operations.json` is not a cycle-accurate
  trace. Do not infer packet/flit timing, arbitration outcomes, credit
  exhaustion behavior, pointer updates, deadlock freedom, or production
  equivalence from these pictures.

The source evidence and understanding gate are recorded in
`docs/analysis/noc5-circuit-understanding-audit-2026-12-14.md`.
