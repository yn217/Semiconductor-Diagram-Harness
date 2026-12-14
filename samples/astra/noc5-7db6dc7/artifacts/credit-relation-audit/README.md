# NoC5 credit-return / resume relation audit

**Status: BLOCKED for a faithful operation overlay.** This is a source-map audit of the preserved synthetic fixture from development snapshot 7db6dc7; it is not an RTL or protocol sign-off.

The top IR does contain the endpoint chain for the east output credit counter and switch allocator, plus the west input request and east-output data plane. The existing operation records contain no control Net references, no initial credit state, and no temporal trace. Therefore they cannot establish the proposed sequence “no credit → held request → credit return → resumed transmission.” A drawn sequence would currently add unverified protocol behavior.

## Reproduce

```powershell
node samples/astra/noc5-7db6dc7/audit-credit-relation.mjs
```

The script verifies exact endpoints for ten relevant top-level Net IDs, checks all stored operations for control-Net coverage, and writes `audit.json`. Circuit SHA-256: `cd9678652e8e1cab4a0a776da37aabb57f76ee87c38eb022f8ec0f54572dc921`; operations SHA-256: `4dc4ae44212b75eeaa8fc25d779aaf42d7b1221a8f9778ec10f312a82990e4b3`.

## Verified source relations

- `cinE`: `@.cinE → ouE.credit_in`
- `crokE`: `ouE.cred_ok → sa.cr1`
- `sareqW_0`: `iuW.sa_req0 → sa.rq3_0`
- `sareqW_1`: `iuW.sa_req1 → sa.rq3_1`
- `sagntW`: `sa.gnt3 → iuW.sa_gnt`
- `xselE`: `sa.xsel1 → xbar.s1`
- `gvE`: `sa.gv1 → ouE.grant`
- `xinW`: `iuW.xin → xbar.in3`
- `xoE`: `xbar.out1 → ouE.flit`
- `txE`: `ouE.tx → @.txE`

## Boundaries and next work

Circuit assumptions say a returned credit increments an OutputUnit counter and that the allocator needs credit, but no executable state/cycle model or operation-level control bindings are present. This audit does not infer latency, a zero-credit stall, which VC wins, or a specific resumed flit. The operation view must first bind the same input VC, requested output, credit state, returning-credit Net, grant/select Nets, and data Net IDs. The exact required inputs are listed in `audit.json`.
