# HBM2 four-pseudo-channel controller evaluation

Status: **synthetic evaluation fixture; Circuit IR structural checks and reference vectors pass; diagram generation is blocked**.

This evaluation case models two controller slices, each servicing a pair of HBM2 pseudo-channels. It combines two requesters, address distribution, independent command/data paths, per-pseudo-channel queues and bank scheduling, pair-shared command/address control, BL4 data assembly, refresh, and response ordering. The target is 80–150 meaningful resources across a reusable hierarchy, not a verified vendor controller.

The 64-bit pseudo-channel width, paired pseudo-channels with shared command/address/control, and BL4 transfer shape are drawn from public product documentation. Queue depths, host interface, arbitration, request mapping, clock rate, and all cycle timings are explicit synthetic evaluation choices. This case is not RTL, JEDEC compliance evidence, or a production floorplan.

See [spec.md](spec.md) for the contract, unknowns, and operation cases; [references.md](references.md) for sources. No image is accepted as a Golden until the same IR passes connectivity checks and an independent reviewer can follow both the four-channel structure and the command/data/response relationships.

The current IR contains 108 elaborated leaf resources, passes the endpoint/hierarchy checker, and has 12 passing synthetic contract vectors. The stock generator currently emits no feasible placement for either `origin/main` 8a59010 or candidate PR #15 at 35fe122; see [evaluation.md](evaluation.md). There are no base PNGs, so visual review and operation overlays remain blocked.
