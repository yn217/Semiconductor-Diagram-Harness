# L2C r4 architecture overview R4

Reproduce with `node samples/astra/l2c-v2-r4/render-overview-r4.mjs`. Source SHA-256: 851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a; PNG SHA-256: 1c8fe897daacc790f732f696b48b884f0cd380757c4805f65afcd64b617b0b18.

The central four-Bank macro is a declared overview abstraction. Six indexed interface bundles are source-checked against 24 independent Net IDs, exact endpoints and widths; ten additional displayed data edges are checked against source port contracts. D1–D6 expand the indexed members. This is not a pin-expanded schematic and does not claim control coverage.

Independent blind review: PASS.

Limitations: control/state routes are not drawn (their 66 source Nets are inventoried separately), external request boundary arrows are omitted, and automated box-overlap checks are not part of this generator. See validation.json and net-map.json.
