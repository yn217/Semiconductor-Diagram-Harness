# L2C r4 direct overview R2 — rejected

Direct SVG with hand-authored groups, placements and family connectors, using accepted IR SHA 851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a and plan SHA 6817da6532fbd88800b050928716f94859a6782901f1b30745f43554732919c3. The production placement/router was bypassed.

- 24/24 resource instances shown; 110/110 source Nets preserved in the sidecar partition.
- Indexed family glyphs terminate at array/group interfaces; the individual member routes and pin geometry are abstracted. This SVG is an architecture overview, not a net-accurate schematic.
- Independent blind image review: **REJECTED**. The broad groups are recognizable, but dispatch/refill/read/ack paths stop at the array boundary without showing individual bank destinations/sources. Admission routes overlap around the selector/dispatcher; index-specific routes are not traceable.
- A follow-up image-only review after cleanup still found array-edge routes ambiguous, bank select inputs and dispatch branches difficult to follow, and shared response egress unclear.
- Mechanical validation is limited to resource coverage and Net partition; no endpoint geometry or overlap check is implemented.
- Reproduce with `node samples/astra/l2c-v2-r4/render-direct-overview-r2.mjs`.
