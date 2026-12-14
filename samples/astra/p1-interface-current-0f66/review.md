# L2 / BLOCKED

未承認。原仕様との照合、文字・矢印・境界の目視確認が必要。

検査結果: total 206 / pass 52 / fail_must 0 / fail_should 1 / not_applicable 17 / manual 30 / unimplemented 84 / input_missing 21 / validator_error 0 / partial 1

## 不合格の規則

- LC-001 (SHOULD) arrays: boundary_indata..boundary_outdata node_offset m1; arrays: boundary_indata..boundary_outdata node_offset m2; arrays: boundary_indata..boundary_outdata node_size m1; arrays: boundary_indata..boundary_outdata node_size m2; arrays: boundary_indata..boundary_outdata port_offset m1.p0; arrays: boundary_indata..boundary_outdata port_offset m1.p1 ほか33件

[配置の比較](quality.html) と [計測値](quality.json) を参照。

[帯域と物理配置](performance.html) の設計警告 0 件。

- L2　制約を満たし、さらに評価が改善する調整案はなし。 部分点 33.33/35
- bank　制約を満たし、さらに評価が改善する調整案はなし。 部分点 21.66/35
- lookup　制約を満たし、さらに評価が改善する調整案はなし。 部分点 28.64/35
- arrays　制約を満たし、さらに評価が改善する調整案はなし。 部分点 33.48/35
- tag　制約を満たし、さらに評価が改善する調整案はなし。 部分点 30.8/35
- data　制約を満たし、さらに評価が改善する調整案はなし。 部分点 30.75/35
- miss　制約を満たし、さらに評価が改善する調整案はなし。 部分点 30.78/35
- service　制約を満たし、さらに評価が改善する調整案はなし。 部分点 32.95/35
- refill　制約を満たし、さらに評価が改善する調整案はなし。 部分点 30.72/35
- writeback　制約を満たし、さらに評価が改善する調整案はなし。 部分点 30.71/35
- context　制約を満たし、さらに評価が改善する調整案はなし。 部分点 33.34/35
- ticket　制約を満たし、さらに評価が改善する調整案はなし。 部分点 31.06/35
- address　制約を満たし、さらに評価が改善する調整案はなし。 部分点 31.03/35

## 目視レビューが必要な必須項目

G08, OP-011, GOLD-001, GOLD-002, GOLD-003, GOLD-004, GOLD-005, GOLD-006, GOLD-007, QA-005, REF-001, REF-003, TEST-001, TEST-002, TEST-003, TEST-004, CX-001, CX-002, CX-003, CX-004, CX-005, CX-006, CX-007, CX-008, ALG-001, ALG-002, ALG-003, ALG-004, ALG-005

## 検査器が未実装の必須項目

ARCH-001, ARCH-002, ARCH-004, ARCH-005, HIER-001, HIER-002, LAY-001, LAY-007, OVL-001, OVL-003, OVL-004, CMP-005, CMP-008, CMP-009, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, GRP-001, GRP-004, GRP-007, SYM-001, SYM-002, SYM-003, RT-004, RT-009, RT-011, RT-014, OP-001, OP-003, OP-004, OP-005, OP-008, OP-010, QA-006, QA-007, SC-001, SC-002, DH-001, DH-002, DH-003, DH-004, DH-005, DH-006, DH-007, DH-008, DH-009, FC-001, FC-002, FC-003, FC-004, FC-005, FC-006, FC-007, FC-008, SQ-001, SQ-003, SQ-004, SQ-005, SQ-006, SQ-007, SQ-009, SQ-010, VIEW-002, VIEW-003, VIEW-006, VIEW-005
