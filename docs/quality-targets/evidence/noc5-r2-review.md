# NOC5 / BLOCKED

未承認。原仕様との照合、文字・矢印・境界の目視確認が必要。

検査結果: total 206 / pass 43 / fail_must 0 / fail_should 2 / not_applicable 25 / manual 30 / unimplemented 75 / input_missing 30 / validator_error 0 / partial 1

## 不合格の規則

- GRP-003 (SHOULD) InputUnit: g_st (1 member)
- LC-001 (SHOULD) NOC5: g_out node_offset m0; NOC5: g_out node_offset m1; NOC5: g_out node_offset m2; NOC5: g_out node_offset m4; NOC5: g_out node_size m0; NOC5: g_out node_size m1 ほか142件

[配置の比較](quality.html) と [計測値](quality.json) を参照。

[帯域と物理配置](performance.html) の設計警告 0 件。

- NOC5　制約を満たし、さらに評価が改善する調整案はなし。 部分点 32.07/35
- VcAlloc　制約を満たし、さらに評価が改善する調整案はなし。 部分点 16.4/20
- SwAlloc　制約を満たし、さらに評価が改善する調整案はなし。 部分点 15.98/20
- InputUnit　制約を満たし、さらに評価が改善する調整案はなし。 部分点 19.83/35
- OutputUnit　制約を満たし、さらに評価が改善する調整案はなし。 部分点 23.72/35

## 確認事項

制御線のみを持つ資源（配線なしで表示）: NOC5: coord, NOC5: va, NOC5: sa, NOC5: sxrN, NOC5: gvrN, NOC5: sxrE, NOC5: gvrE, NOC5: sxrS, NOC5: gvrS, NOC5: sxrW, NOC5: gvrW, NOC5: sxrL, NOC5: gvrL, VcAlloc: s1_0, VcAlloc: s2_0, VcAlloc: r1_0, VcAlloc: r2_0, VcAlloc: s1_1, VcAlloc: s2_1, VcAlloc: r1_1, VcAlloc: r2_1, VcAlloc: s1_2, VcAlloc: s2_2, VcAlloc: r1_2, VcAlloc: r2_2, VcAlloc: s1_3, VcAlloc: s2_3, VcAlloc: r1_3, VcAlloc: r2_3, VcAlloc: s1_4, VcAlloc: s2_4, VcAlloc: r1_4, VcAlloc: r2_4, SwAlloc: ia0, SwAlloc: oa0, SwAlloc: iar0, SwAlloc: oar0, SwAlloc: ia1, SwAlloc: oa1, SwAlloc: iar1, SwAlloc: oar1, SwAlloc: ia2, SwAlloc: oa2, SwAlloc: iar2, SwAlloc: oar2, SwAlloc: ia3, SwAlloc: oa3, SwAlloc: iar3, SwAlloc: oar3, SwAlloc: ia4, SwAlloc: oa4, SwAlloc: iar4, SwAlloc: oar4, InputUnit: pop, InputUnit: ovfc, InputUnit: st0, InputUnit: cx0, InputUnit: st1, InputUnit: cx1, OutputUnit: vst, OutputUnit: cred, OutputUnit: txv。ARCH-003 では残してよいが、図で役割が伝わるか目視で確認する。

## 目視レビューが必要な必須項目

G08, OP-011, GOLD-001, GOLD-002, GOLD-003, GOLD-004, GOLD-005, GOLD-006, GOLD-007, QA-005, REF-001, REF-003, TEST-001, TEST-002, TEST-003, TEST-004, CX-001, CX-002, CX-003, CX-004, CX-005, CX-006, CX-007, CX-008, ALG-001, ALG-002, ALG-003, ALG-004, ALG-005

## 検査器が未実装の必須項目

ARCH-001, ARCH-002, ARCH-004, ARCH-005, HIER-001, HIER-002, LAY-001, LAY-007, OVL-001, OVL-003, OVL-004, CMP-005, CMP-008, CMP-009, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, GRP-001, GRP-004, GRP-007, SYM-001, SYM-002, SYM-003, RT-004, RT-009, RT-011, RT-014, OP-001, OP-003, OP-004, OP-005, OP-008, OP-010, QA-006, QA-007, SC-001, SC-002, FC-001, FC-002, FC-003, FC-004, FC-005, FC-006, FC-007, FC-008, SQ-001, SQ-003, SQ-004, SQ-005, SQ-006, SQ-007, SQ-009, SQ-010, VIEW-002, VIEW-003, VIEW-006, VIEW-005
