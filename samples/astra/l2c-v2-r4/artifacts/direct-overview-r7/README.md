# L2C r4 architecture overview R7

Reproduce with `node samples/astra/l2c-v2-r4/render-overview-r7.mjs`. Source SHA-256: 851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a; Plan SHA-256: 6817da6532fbd88800b050928716f94859a6782901f1b30745f43554732919c3; PNG SHA-256: d1eb209870985dc468e2e0e992e4bf11522e2daa886b1250e090541a8ce26b53.

The renderer consumes overview-plan.json: it derives the six indexed family memberships, checks the 110-Net partition and resolves every family member against the declared Bank array and Circuit IR endpoints/widths. Ten additional displayed data edges are checked against source port contracts. D1–D6 expand the indexed members. The R7 renderer is an AI-authored, fixture-specific direct-SVG experiment, not the production placer/router or a generic Plan executor. It checks Plan-to-Circuit IR endpoints and verifies both drawn select routes are orthogonal and touch their declared source/destination box edges.

Independent blind review: PASS.

Limitations: the overview abstracts four Bank instances and six data families; only the two bank-select control Nets are drawn (64 other control Nets remain inventoried, not visualized); external requester boundary arrows and Bank-internal details are omitted. Automated geometry-overlap checking is not implemented. See validation.json, net-map.json, and independent-review-20261214.json.
