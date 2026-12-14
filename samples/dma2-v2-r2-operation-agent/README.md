# DMA2 v2-r2 Operation IR proof

This run imports the committed Claude direct top view (`examples/dma2-v2-r2/direct/top.svg`) into Agent Core, validates it against `DMA2V2`, compiles the bounded AW/W reference-model trace, and generates one frozen-geometry overlay for each model cycle.

Reproduction commands and scope are documented in `docs/41-operation-ir-runtime.md`. The reference model covers only shared AW arbitration and W ordering; it is not RTL simulation. Independent visual review is pending, so this artifact is not a visual acceptance claim. All five overlay manifests record `geometry_modified: false`, `placement_recomputed: false`, and `routing_recomputed: false`.
