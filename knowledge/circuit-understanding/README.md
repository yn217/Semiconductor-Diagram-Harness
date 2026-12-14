# Circuit-understanding knowledge

- `lessons.json` / `lessons.md`: 23 generalisable lessons from the circuit reviews (axi-xbar, noc5, dma2, l2c; r1 to r4). Each has pattern, applies_to, symptom, IR check, fix pattern, limits, evidence and related CSC rule.
- `assumptions-schema.json`: JSON Schema for machine-readable design assumptions.
- `examples/l2c-v2-r4/assumptions.json`: first instance (3 timing/exclusivity assumptions from the r4 review, plus environment and unmodelled items).

## How an understanding or review agent uses them

1. Write `understanding.md` first (docs/35 section 0.5). List the circuit structures present (queues, arbiters, caches/MSHR, crossbars, credit links, DMA engines, pipelines with slices).
2. Load `lessons.json` and keep entries whose `applies_to` matches those structures. Do not apply the rest.
3. Walk the checklist in this order, cheapest and most structural first:
   1. Handshake completeness: LES-01, 02, 20, 19, 18 (ports and polarity, from the net list).
   2. Per-entry state: LES-05, 08, 14, 15 (set/clear, writers, pointers).
   3. Stage alignment and admission: LES-03, 04, 12, 13.
   4. Cache/MSHR semantics: LES-06, 07, 10, 16, 17 (only if present).
   5. Ordering across shared channels: LES-11.
   6. Liveness: LES-09 (wait-for graph, including environment edges).
   7. Documentation: LES-21, 22, 23.
4. Beyond the port check, follow each lesson's `system_level_check`: trace the structure through the whole circuit (feeders, drains, back-pressure path, same-cycle cases, overflow/underflow/deadlock/throughput symptoms).
5. For each hit, record the lesson id in the finding and use its `fix_pattern` as the proposal. Run the `check` as an IR query (nets and ports), then confirm by a scenario trace by net id.
5. Every argument that relies on a same-cycle or environment condition must cite an assumption id from the circuit's `assumptions.json` in `relied_on_by`. If none exists, add one (kind timing, exclusivity, ordering, environment, unmodelled) with `check.mode` set honestly (`unchecked` is allowed, hidden is not).
6. Report unimplemented validators: lessons with a `related_csc` of CSC-001..009 have no harness validator yet; LES-15, 22 and the `static` assumption checks are candidates for new rules.
7. Treat lessons as hypotheses to test, not as findings. Counterexamples are in `counterexample_or_limits`.

Validate assumptions files with any JSON Schema 2020-12 validator against `assumptions-schema.json`.
