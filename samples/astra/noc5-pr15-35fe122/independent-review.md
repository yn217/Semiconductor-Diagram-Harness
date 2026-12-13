# NOC5 Operation View review on harness-v0.12 candidate

Date: 2026-12-14
Candidate: PR #15, `35fe12291ab57bba494873472176be7a678ddc8e`
Scope: image and IR correspondence review of the candidate's existing NOC5 example; no production code changed.

## Reproduction

In the candidate worktree, run:

```powershell
node harness/cli.js generate examples/noc5 samples/noc5/verification-35fe122 --auto
```

The command emits `BLOCKED` with run ID `16ad8be52fb3`. Preserve the exit result as BLOCKED even though `validation.json` reports zero explicit MUST failures: 43 pass, 2 SHOULD failures, 25 not applicable, 30 manual, 75 unimplemented, 30 input missing, and 1 partial. The validator set is incomplete; this is not an acceptance pass.

## Visual review

Reviewed `preview.png`, `modules/Ingress.png`, `modules/Egress.png`, and renderer-produced `operations/Contest.png` and `operations/Resume.png`.

- The top preview reads as a compact five-port architecture overview, but does not show compass placement, detailed switch internals, or control paths. It should not be treated as a detailed router schematic.
- Ingress detail leaves `Input RR` and `Credit FF` visually detached above the datapath with a large intervening blank region. Hidden control relations are emitted as dense footer prose.
- Egress detail is very wide and sparse: counter/update resources, `Delta`, `Pack permit`, and the output path are spread apart; control relations again appear as footer prose. This reproduces the concern that hiding control wires can detach control resources from their datapath.
- Contest overlay highlights both West and Local head-data routes at step 1 while its caption says West wins and Local waits; the image does not expose the arbitration winner/held state in the switch fabric.
- Resume says “Consume returned credit” on a step referencing `txE`, which is the East egress-to-external transmit data Net. The actual `creditE` control Net is not in the operation references and is not drawn in the base data layout. Thus the credit explanation is not traceable to its control Net.

The four operation SVGs (`Transit`, `Parallel`, `Contest`, `Resume`) have byte-identical `<g id="base">` SHA-256 `c719b890f978d25b8c652dbc886f13394d4088d80983e2a25df65aa2acf109b6`; the generated layout hash is `18aa2eb79a4feb8ad03fce5e12ce41fd03abe9ca76c378d42ce3777648f149bc`. This confirms base geometry is retained across states, not semantic correctness of event-to-Net bindings.

## Findings and limits

1. **Base-view quality remains a separate blocker.** The Ingress/Egress detail views need resource adjacency and control-context review before they can serve as design-quality baselines.
2. **Operation-to-Net semantic validation is insufficient.** Resume binds a credit-consumption claim to `txE` data and omits `creditE` control. A checker should distinguish data/control Net roles and require each state claim to cite the appropriate resource, Net, or state variable.
3. **Arbitration state is underrepresented.** Contest's highlighted paths and caption do not show the winner/loser or held request state inside the circuit view.
4. **The candidate run is BLOCKED.** Zero explicit `fail_must` entries are not equivalent to passing the goal while 75 checks are unimplemented and 30 lack input.

The cycle/event fixture is not an RTL simulation. No credit count, grant, FIFO occupancy, or protocol timing is inferred beyond values explicitly present in source. Operation PNGs were rasterized from emitted SVG using the candidate's own `harness/render.js` PNG function because the CLI did not emit operation PNGs.

## Required follow-up

- Preserve hidden control relations for placement and allow overlays to reveal selected control Nets.
- Bind operation claims to typed Net/resource/state references and validate before rendering.
- Add a layout criterion for control-resource adjacency and detached control islands, independently of overlay review.
- Re-run the saved operations against an improved base layout; verify state geometry stays fixed and each event maps to the correct data/control signal.

## Artifacts

The Circuit IR, operations, validation, layout, manifest, module images, and operation SVG/PNG files in this directory are copied from the candidate run. Source hashes: circuit `898A3322859119B40FE4F1FCD48E477748A76D4FEBC9966845BE533698453A3A`; operations `B426B420161A193D09505ED3BF5904276076D40BCF619A66F27B83ADC43B9A34`.

## Reproducible Net-binding audit

Run `node samples/astra/noc5-pr15-35fe122/audit-operation-bindings.mjs`. It resolves every operation reference in its top-level or named child-module scope against that module's Circuit IR: 0 unresolved references. It then flags control/arbitration claim text that has no referenced non-data Net or explicit state reference: 5 steps (`Parallel` grant, `Contest` winner/wait, and all three `Resume` credit/grant claims). This phrase-based pass is a screening aid, not a semantic proof or a production validator; the image review and exact endpoint comparison remain necessary. See `operation-binding-audit.json` for Net kind, endpoints, scope, top-layout route presence, and source hash.
