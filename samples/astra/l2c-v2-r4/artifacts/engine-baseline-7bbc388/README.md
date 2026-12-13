# Engine baseline evidence (development snapshot 7bbc388)

Source fixture: `examples/l2c-v2-r4`, revision `l2cv2-r4`. Evaluated in a detached linked worktree at commit `7bbc388`; no production files were modified.

## Auto placement

Command: `node harness/cli.js generate examples/l2c-v2-r4 runs/astra-l2c-r4-auto --auto`

Outcome: FAIL, no image. Full validator output: [`auto-validation.json`](auto-validation.json). It records 53 candidate failures; inspect `unresolved` for exact router and `comb` errors.

## Concept-led Layout Plan candidate C1

Input: [`layout-plan-c1.json`](layout-plan-c1.json). Command in the development worktree:

```powershell
node harness/cli.js plan-apply examples/l2c-v2-r4 examples/l2c-v2-r4/codex-layout-plan-c1.json runs/astra-l2c-r4-plan-c1-r2
```

The plan file must first be copied to the path supplied above. Result: **REJECTED** at placement geometry validation, before routing/rendering; 37 reported box/group overlaps. See [`plan-result.json`](plan-result.json) and [`diagnostic.svg`](diagnostic.svg). The `ir_sha256` is the Windows worktree byte hash. Git blob bytes are LF while the checkout is CRLF (`git ls-files --eol` reported `i/lf w/crlf`), so a byte-level SHA differs even though the fixture is from the same commit. The evaluation copy in `samples/astra/l2c-v2-r4/circuit.json` preserves blob bytes and uses a different SHA-256; do not compare the hashes without normalizing line endings or recording checkout policy.

This folder records a failed baseline and a rejected plan. It contains no accepted diagram or image-quality result.

