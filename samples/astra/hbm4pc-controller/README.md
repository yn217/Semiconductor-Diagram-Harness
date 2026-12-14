# HBM2 four-pseudo-channel controller evaluation

Status: **synthetic evaluation fixture; Circuit IR structural checks and reference vectors pass; diagram generation is blocked**.

This evaluation case models two controller slices, each servicing a pair of HBM2 pseudo-channels. It combines two requesters, address distribution, independent command/data paths, per-pseudo-channel queues and bank scheduling, pair-shared command/address control, BL4 data assembly, refresh, and response ordering. The target is 80–150 meaningful resources across a reusable hierarchy, not a verified vendor controller.

The 64-bit pseudo-channel width, paired pseudo-channels with shared command/address/control, and BL4 transfer shape are drawn from public product documentation. Queue depths, host interface, arbitration, request mapping, clock rate, and all cycle timings are explicit synthetic evaluation choices. This case is not RTL, JEDEC compliance evidence, or a production floorplan.

See [spec.md](spec.md) for the contract, unknowns, and operation cases; [references.md](references.md) for sources. No image is accepted as a Golden until the same IR passes connectivity checks and an independent reviewer can follow both the four-channel structure and the command/data/response relationships.

The current IR revision `hbm4pc-eval-v2` contains 113 elaborated leaf resources, includes explicit per-client tag uniqueness/allocation/retirement resources, and has 13 passing synthetic contract vectors. The saved v1 generation failures remain archived in [evaluation-v1.md](evaluation-v1.md). Current v2 diagram-generation evidence is recorded in [evaluation.md](evaluation.md); no image qualifies for visual review or operation overlays until the stock generator emits a base PNG.
