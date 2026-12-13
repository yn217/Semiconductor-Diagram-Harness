# Independent recheck: L2 Interface Bundle on candidate 7db6dc7

Date: 2026-12-13. Fixture: `examples/h1`, revision recorded in the generated manifest. Engine: Claude `harness-v0.12-view`, commit `7db6dc7`. View: `interface`, automatic placement, seed `null`.

## Reproduction and provenance

Run from the candidate checkout:

```sh
node harness/cli.js generate examples/h1 <new-output-dir> --auto --view interface
node <Astra-branch>/samples/astra/p1-interface-7db6dc7/probe.mjs <new-output-dir>
```

The recorded evaluation was generated with:

```sh
node harness/cli.js generate examples/h1 "C:\Users\yuuna\.codex\worktrees\astra-eval\Semiconductor-Diagram-Harness\samples\astra\p1-interface-7db6dc7\artifacts\interface" --auto --view interface
```

Input SHA-256: `circuit.json` `cbefba5c992215b0f9d283db385de5610a27bcb493f6745d500fb4bcb4daf5a6`; `operations.json` `c19b38a08359697c6969ebfd6669760a1ffc5962cc477a5aa2a8108f623b5eaf`.

The targeted probes in `probe.mjs` verified all eight bundles and 56 independent member Nets, 112 endpoint mappings, widths and directions, complete Net coverage, and Read/Refill operation-to-member mappings. It re-applied the earlier B01–B04 negative mutations against the 7db6dc7 view implementation. No repository-wide test suite was run.

## Current candidate result

The CLI exits BLOCKED. Rule summary: 206 total, 52 PASS, 0 MUST failures, 1 SHOULD failure (`LC-001`), 84 unimplemented, 30 manual, 21 input-missing, 17 N/A, and 1 partial. The single SHOULD is label collision in the expanded internal views. A clean geometry subtotal is not an acceptance pass while mandatory checks remain unresolved.

For the top interface view, reported geometry is 670 route units, 0 crossings, 0 bends, area 47,479, aspect 1.90, peak density 0.98, with no ambiguous labels. These metrics describe only the projected interface overview; the hierarchy has separate bank, arrays, tag, data, miss, refill, writeback, context, ticket and address views.

## Independent image review

The base `artifacts/interface/preview.png` and both Read/Refill overlay SVGs (rasterized to PNG with the candidate checkout's `@resvg/resvg-js`) were visually inspected.

- The top view is compact and regular: four indexed Bank endpoints line up between Issue and Arbiter, and the paired strokes plus legend convey that each displayed bundle has seven independent Nets. The earlier large blank right-hand area does **not** recur. The SVG viewBox width is 351 units on this candidate versus 653 in the saved `cd83824` predecessor, while height remains 282 versus 266; the generated top PNG is 702×564 rather than 1306×532. The old whitespace complaint is superseded by this candidate.
- The scope remains unclear: title `L2 / L2` does not say “interface summary” and can be read as a complete L2 drawing. The two large endpoint boxes are abstract interfaces, not internals.
- Each of the eight displayed bundles still says only `IF: 7 nets`. Read and Refill each mark two bundles with step numbers and text (“Issue bank request”, “Present response candidates”), but do not name active members or say `2/7` / `1/7`. The image cannot distinguish active from inactive bundle members. The member manifests confirm Read uses tag+data (2/7) per selected bundle; Refill uses refill (1/7) per selected bundle.
- Repeated `IF: 7 nets` labels occupy much of the small drawing. A legend/member key or compact scope label could clarify semantics without restoring the previous oversized canvas.

## Negative-probe results

Baseline is legal. The following invalid mutations were applied one at a time to a copy of the planned View IR:

| Mutation | Current result | Expected |
|---|---|---|
| `port_map['issue.bank0_tag'] = 'issue.if_bank1'` | **Accepted**, no violations | Reject endpoint-to-port mismatch (B01) |
| Replace first `ifb_issue_bank0` member with `issue_bank1_tag` | **Accepted**, no violations | Reject changed bundle membership (B02) |
| Change member width 40→12 | Rejected by IFB-003 | Preserve |
| Change member direction to reverse | Rejected by IFB-004 | Preserve |
| Change first rendered `IF: 7 nets` label to `IF: 6 nets` | **Accepted**, no violations | Reject rendered-count mismatch (B03) |

Results are saved in `artifacts/interface/independent-probes.json`. The first two findings show that endpoint identity is not validated end-to-end. The label probe shows that this drawing check does not catch a rendered member-count mismatch. This recheck supersedes the older cd83824 report: width and direction negatives are now caught, while endpoint/member and visible-count gaps remain.

To reproduce the overlay PNG raster used for this visual review from the generated SVGs, run from the candidate checkout: `node -e "const {Resvg}=require('@resvg/resvg-js');const fs=require('fs');for(const n of ['Read','Refill']){const p='OUT/overlays/op-'+n+'.svg';fs.writeFileSync('OUT/overlays/op-'+n+'.png',new Resvg(fs.readFileSync(p,'utf8')).render().asPng())}"` (replace `OUT` with the generated run directory).

## Required follow-up and acceptance

1. Bind every bundle member to its exact source/sink endpoint and port pair in the view checker; reject both B01 and B02.
2. Compare displayed `N nets` with the actual bundle membership and reject B03.
3. On operation overlays, show verified active members and count, such as `Read: tag + data (2/7)` and `Refill: refill (1/7)`, with inactive members visually distinct while preserving base coordinates.
4. Name the view as an interface summary and retain separate detailed bank-internal views. Do not use this projection as evidence for a complete L2 architecture diagram.
5. Re-run the same probes and inspect fresh base/operation images after the fixes. Keep Hard Gate/validator status distinct from independent visual acceptance.

## Evidence files and limits

The complete generated run is archived under `artifacts/interface/` (Circuit IR, View IR, SVG/PNG, overlays and member manifests, layout, validation, metrics, and manifest). `probe.mjs` provides a reproducible negative and correspondence check. This evaluation does not prove the internal cache design's RTL equivalence or certify timing/physical implementation. It evaluates an interface-level projection only.
