# L2C r4 architecture overview R3

Reproduce with `node samples/astra/l2c-v2-r4/render-overview-r3.mjs`. Source SHA-256: 851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a; PNG SHA-256: d283165eb2b2e64f70518d2213df533ad5738e13250567ffad697d914e27c7c9.

The central four-Bank macro is a declared overview abstraction. Six indexed interface bundles are source-checked against 24 independent Net IDs, exact endpoints and widths. D1–D6 expand those members. This is not a pin-expanded schematic and does not claim control coverage.

Independent blind review: REJECTED.

Limitations: control/state routes are not drawn (their 66 source Nets are inventoried separately), external handshake detail is incomplete, and box overlap checks are not part of this generator. See validation.json and net-map.json.
