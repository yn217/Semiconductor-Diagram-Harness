# L2C r4 architecture overview R4

Reproduce with `node samples/astra/l2c-v2-r4/render-overview-r4.mjs`. Source SHA-256: 851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a; Plan SHA-256: 6817da6532fbd88800b050928716f94859a6782901f1b30745f43554732919c3; PNG SHA-256: 1c8fe897daacc790f732f696b48b884f0cd380757c4805f65afcd64b617b0b18.

The renderer consumes overview-plan.json: it derives the six indexed family memberships, checks the 110-Net partition and resolves every family member against the declared Bank array and Circuit IR endpoints/widths. Ten additional displayed data edges are checked against source port contracts. D1–D6 expand the indexed members. Positions, symbols, labels, colors, family presentation roles and route coordinates remain an L2-specific template; this is not a generic Plan executor or pin-expanded schematic.

Independent blind review: PASS.

Limitations: control/state routes are not drawn (their 66 source Nets are inventoried separately), external request boundary arrows are omitted, and automated box-overlap checks are not part of this generator. See validation.json and net-map.json.
