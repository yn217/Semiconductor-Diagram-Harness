# Agent Core status audit (harness-v0.12-view)

Scope: PR #33 (`docs/semiconductor-agent-core.md`, SAC-001..008) and Issue #34, checked against code on `harness-v0.12-view`. Only committed code and tests count. A Claude chat session that spawned subagents is not a harness component. No run directory with a real-model manifest is committed (`git ls-files` has no `manifest.json`); the only run evidence is `tests/orchestrator.test.js`.

Status values: **Implemented**, **Partial**, **Not implemented**.

## Status table

| Component | Status | Evidence | Gap | Acceptance criteria (SAC) |
|---|---|---|---|---|
| Agent Loop | Partial (skeleton only) | `harness/orchestrator.js:164-196` fixed loop generate, review, fix; `:55-57` fixture `fix()` returns null; `:66-68` ai `fix()` returns null; `:59-69` ai adapter is a stub, BLOCKED even if `HARNESS_AI_COMMAND` is set; `harness/cli.js:25-33` entry; `tests/orchestrator.test.js:13-19` | No model chooses actions; no tool_call/delegate/propose/request_approval/finish; no tool-result re-input; loop order is hard-coded | SAC-002: LLM decides next action, Core enforces; tool results re-entered; finish declaration alone is not PASS (`orchestrator.js:188-206` already refuses PASS without independent review, which is reusable) |
| Tool Registry | Not implemented | `harness/cli.js:14-54` is an if-chain over modes; `harness/registry.js:1-8` is the Rule Registry (`rules/registry.json`), unrelated | No Tool schema, permissions, timeout, side_effect, error_code; no callable wrapper for generate/plan-apply/validate | SAC-002 Tool: name, in/out schema, permissions, timeout, handler, side_effect, error_code; Tool result: status, artifacts, diagnostics, revision, elapsed. Existing engine entries to wrap: `run.js:472 generate`, `run.js:496 verify`, `run.js:529 judgeLayout`, `planapi.js:450 planApply` |
| Context Manager | Not implemented | none (grep for context/prompt in `harness/*.js` finds nothing relevant) | No context assembly, priority, compaction | SAC-004: priority order (user decisions, Policy, current Task, Skill, references, latest diagnostics); compaction must not drop mandatory constraints |
| Task Manager | Not implemented (run bookkeeping only) | `orchestrator.js:122-133` manifest with steps/iterations/verdict; `:109-120` `step()` timing | No Task object (id, parent_id, goal, input_refs, policy_version, budget, status, evidence_refs), no state machine UNDERSTAND/VERIFY_CIRCUIT/PLAN/LEARN, no session or resume | SAC-002 states INGEST..DONE; resume validates input hash, revision, approved artifacts. Partial reusable: sha256 of spec and IR (`orchestrator.js:145,160`; `planapi.js:452-461` IR byte-identical check) |
| Subagent Manager | Not implemented | none in `harness/`, `tests/`, `scripts/` | Independent review is a file written externally and matched by preview.png sha256 (`orchestrator.js:91-99`); nothing launches or isolates a reviewer or parallel candidate | SAC-005: roles separated; reviewer does not inherit generator judgment; parallel candidates in separate snapshots; Coordinator enforces dependencies/budget. Chat-session subagents do not count |
| Execution Guard | Partial (narrow) | `orchestrator.js:110` max iterations 5, time budget 15 min; `:164-167` budget check; `:199-206` verdicts FAIL/BLOCKED/PASS; `:142,149` BLOCKED on unknown adapter or blocked model; `harness/planapi.js:269 validatePlan`, `:450-466` REJECTED plan and IR-unchanged guard; `harness/hardgate.js:457` Hard Gate | No permission or tool timeout enforcement, no token budget, no per-cause repair limit (2 local / 5 total), no state-transition enforcement, no resume validation; the guard checks results, not model actions | SAC-002/006: Core enforces permission, budget, state; missing evidence BLOCKED, MUST violation FAIL; same-cause limit not evadable by renaming cause |
| Knowledge management | Not implemented | `skills/architecture-diagram/SKILL.md` and `docs/*.md` are static prose; `examples/*` IRs and `docs/circuit-review-*.md` are manual | No Knowledge store, no source/version/scope/assumptions/verification_status metadata, no retrieval | SAC-004: Knowledge with source, version, scope, assumptions, verification_status; on-demand retrieval for cache/AXI/NoC/DMA/CDC/clock-reset/MAC |
| Skill management / selection | Not implemented | single skill `skills/architecture-diagram/SKILL.md:1-20`, referenced by `CLAUDE.md` | One fixed skill, no applicability metadata, no selector, no hash recorded per run | SAC-004: Skill with applicability, procedure, failure examples, verification method, references; selected per task; hash in manifest |
| Memory | Not implemented | none in code (the Claude user auto-memory is outside the harness) | No persistent experience or session store | SAC-008 P1: persistent Memory, resume; success/failure records with cause classes |
| Verified Skill improvement | Not implemented | none | No candidate store, adoption gate, regression, versioning, rollback | SAC-007: candidate with diff/evidence/scope/counterexample; independent verification plus known and unseen regression; rollback; no promotion of single-figure coordinates |
| Circuit Understanding Gate | Partial (structural IR checks only) | `orchestrator.js:152-159` runs `inspect()` (`harness/model.js`) for schema, references, widths, hierarchy; `harness/hardgate.js:267,336,457` independent drawing connectivity rebuild (checks the drawing, not circuit understanding); `docs/36-circuit-semantic-checks.md` defines CSC-001..009 but `grep CSC harness/` finds nothing, so they are NOT_CHECKED; `docs/circuit-review-*.md` are manual reviews | No understanding.json / source-map.json / circuit-review.json; no evidence-to-source mapping; no RTL elaboration cross-check; no independent circuit reviewer in code; no approved-IR-hash gate before PLAN; no negative suite (fictional resource, process-as-resource, missing control dependency) | SAC-003: evidence-backed resources, connections, state, control, CDC; independent verification against source; unresolved mandatory unknown gives BLOCKED/FAIL; approved IR hash fixed before drawing; drawing success never offsets understanding failure |

Also relevant, not Agent Core components: `harness/planapi.js:450` `plan-apply` (AI layout plan to render, REJECTED/UNROUTABLE diagnostics) and `harness/auto.js:437 choose` (automatic multi-variant placement, no AI in the loop, `auto.js:376`) are reusable Tools. Autonomous re-planning (SAC-006) is tracked by #18 and is not implemented in the harness: the loop has no cold restart, no cause classification and no candidate comparison.

## Run evidence

- `tests/orchestrator.test.js:13-19`: the `ai` adapter returns BLOCKED and writes a manifest. This proves the stub, not an agent.
- Fixture runs record `real_ai: false` (`orchestrator.js:122-126,205`). No committed run exists with a real model, a real tool history, or a re-placement without human prompting.
- Therefore SAC-008 evaluation (real model, negative cases, manifest hashes, comparison) has no evidence.

## Missing tasks and dependencies

Duplicate check against open issues: #14 (single entry, real adapter), #18 (autonomous replan), #23 (15-circuit detail and CDS gate wiring), #28 (minimal CLI/JSON adapter, real AI placement, comparison), #5 (benchmarks). None covers Tool Registry, Task state machine, Execution Guard, Context, Subagent, Knowledge/Skill, Memory, Skill improvement, or the circuit understanding artifacts, so new issues were created and each links the overlapping existing issue.

| Issue | Task | Depends on |
|---|---|---|
| #35 | Core contracts: Agent Loop, Model Adapter, Tool Registry, Task state machine | #34, #28, #14 |
| #36 | Execution Guard | #35, #18 |
| #37 | Context Manager | #35 |
| #38 | Circuit Understanding Gate implementation (CSC-001..009, four artifacts, IR hash gate) | #35, #23 |
| #39 | Knowledge store and Skill registry/selection | #37 |
| #40 | Subagent Manager and role separation | #35, #36, #38, #18 |
| #41 | P1 Memory and resume | #35, #36, #39 |
| #42 | P1 Verified Skill improvement with rollback | #41, #39, #38, #40 |
| #43 | Real-model evaluation suite and manifest extension | #35, #38, #28, #14, #18, #5, #23 |

Suggested order: #35, then #36/#37/#38 in parallel, then #39/#40, then #43 (P0 close), then #41, #42 (P1).

## Unresolved assumptions

- The audit counts only committed code. Work on other branches (e.g. Astra evaluation or unmerged PRs #13/#16/#17/#27) was not inspected beyond the issue bodies.
- "Partial" for Agent Loop and Circuit Understanding Gate means a reusable skeleton exists, not that any SAC acceptance criterion is met.
- No validators were run for this audit; no code was changed.

## Update: real-model command and Subagent Manager (harness-launched reviewer)

- `scripts/model-claude.mjs` (HARNESS_AI_COMMAND): drives the installed `claude` CLI in print mode. Designer calls run with `--tools ""` and no session persistence; reviewer calls get only `Read`, cwd = a temp directory holding `preview.png` and `questions.json`, `--permission-mode dontAsk`. No permission-bypass flag; sign-in is the CLI's own. Exit 3 = not signed in, 4 = CLI error, 5 = timeout, 6 = malformed output after one retry.
- `harness/agent/subagents.js`: roles with declared inputs/outputs and tool allowlists; the reviewer sees only the image and question texts (ids q1..), enforced and logged with sha256; scoring against readback.json and `preview_sha256` are computed by the harness. All connection questions require both endpoints and the exact integer bit width. Missing evidence, any mismatch, an empty set or a MUST finding forces `changes`. Scope questions to the reviewed view before submission.
- `harness/agent/loop.js`: launches the reviewer after `validate`, feeds findings back, keeps the best candidate, counts every model call (`model_calls` in manifest.json), enforces `maxModelCalls` and the wall-clock budget.
- Still not implemented: parallel candidates in separate snapshots (SAC-005 criterion), child Tasks with their own budget, research/cause-analysis roles, `measure`. Subagent Manager is therefore Partial.

Run command (after `claude` sign-in): `node harness/cli.js agent examples/noc5-v2-r2 samples/agent-runs/noc5-v2-r2-run1 --model command --reviewer command --max 2 --max-calls 12 --time-ms 1200000` (HARNESS_AI_COMMAND defaults to `node scripts/model-claude.mjs`). Context isolation: the nested CLI runs with `--setting-sources local` and an empty temp cwd (designer) or the image sandbox (reviewer), so this repo's CLAUDE.md/settings are not discovered. The CLI has no flag to exclude user-level CLAUDE.md/memory other than `--bare`, which needs an API key (not the OAuth sign-in); user-level context may still be loaded and is unverified until a signed-in run.

## Real runs 1 and 2 on noc5-v2-r2 (evidence: samples/agent-runs/)

- Run 1 (20 min limit): BLOCKED, one 240 s call timeout ended the run. Causes: transcript rendered assistant turns as `tool_calls: [...]` and the model copied that instead of the JSON envelope (3 of 4 early calls needed the retry); default-effort thinking made single replies take 230-356 s (20k output tokens for a 1.9 KB reply).
- Run 2 (40 min limit, `--effort medium`, `--call-timeout-ms 600000`): BLOCKED after 7.5 min, 12/12 calls, no candidate rendered. Two plans were REJECTED: (1) `boundary_*` ids of hidden control ports taken from `read_circuit` (harness bug, fixed: `plan_block_ids`); (2) group frames overlapped boxes. Call 6 and one attempt of call 10 were malformed (an unbalanced brace in a long inline JSON; a truncated native tool-call fragment).
- Fixes: envelope rendering, per-attempt logs (`model-attempts/`), recovery from timeouts/malformed replies, usage limit as its own resumable cause, `plan_patch`, `--resume`, `--effort`, `--call-timeout-ms`.
