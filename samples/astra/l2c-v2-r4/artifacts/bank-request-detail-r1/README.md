# Bank Request detail view R1

Focused expansion of the bank_requests family from accepted L2C r4, source SHA-256 851fb76bc62ca87e485888ff67c3c8222b8df1bd928403b991883b361944a28a. Reproduce with node samples/astra/l2c-v2-r4/render-bank-request-detail.mjs.

Four independent 200-bit Nets are drawn endpoint-to-endpoint from issue.req[i] to b[i].req with visible bank index. The diagram deliberately omits other interface families; see the architecture overview. validation.json checks Net identity, endpoint names, width, route anchors and orthogonal route crossings.

Independent blind image review: PASS for the four request routes only. The reviewer traced indexes 0..3 to the matching Bank0..3 with no apparent crossings or ambiguity. See review.json. This does not establish quality of other interface detail views or the overview.

