# vmac8 / FAIL

未承認。原仕様との照合、文字・矢印・境界の目視確認が必要。

検査結果: total 206 / pass 41 / fail_must 1 / fail_should 2 / not_applicable 35 / manual 30 / unimplemented 75 / input_missing 21 / validator_error 0 / partial 1

## 不合格の規則

- LAY-002 (MUST) vmac8: weight_broadcast>mul1.weight length 158 vs direct 126
- RT-010 (SHOULD) vmac8: acc_feedback0>reduce_l0_0.a (3); vmac8: acc_feedback1>reduce_l0_0.b (3); vmac8: acc_feedback2>reduce_l0_1.a (3); vmac8: weight_broadcast>mul7.weight (4); vmac8: weight_broadcast>mul0.weight (4); vmac8: weight_broadcast>mul1.weight (4)
- LC-001 (SHOULD) vmac8: lane4 node_offset m3; vmac8: lane5 node_offset m3; vmac8: lane6 node_offset m3; vmac8: lane7 node_offset m3; vmac8: lane4 node_offset m4; vmac8: lane5 node_offset m4 ほか109件

[配置の比較](quality.html) と [計測値](quality.json) を参照。

[帯域と物理配置](performance.html) の設計警告 0 件。

- vmac8　制約を満たし、さらに評価が改善する調整案はなし。 部分点 19.42/35

## 確認事項

制御線のみを持つ資源（配線なしで表示）: vmac8: scheduler。ARCH-003 では残してよいが、図で役割が伝わるか目視で確認する。

## 目視レビューが必要な必須項目

G08, OP-011, GOLD-001, GOLD-002, GOLD-003, GOLD-004, GOLD-005, GOLD-006, GOLD-007, QA-005, REF-001, REF-003, TEST-001, TEST-002, TEST-003, TEST-004, CX-001, CX-002, CX-003, CX-004, CX-005, CX-006, CX-007, CX-008, ALG-001, ALG-002, ALG-003, ALG-004, ALG-005

## 検査器が未実装の必須項目

ARCH-001, ARCH-002, ARCH-004, ARCH-005, HIER-001, HIER-002, LAY-001, LAY-007, OVL-001, OVL-003, OVL-004, CMP-005, CMP-008, CMP-009, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, GRP-001, GRP-004, GRP-007, SYM-001, SYM-002, SYM-003, RT-004, RT-009, RT-011, RT-014, OP-001, OP-003, OP-004, OP-005, OP-008, OP-010, QA-006, QA-007, SC-001, SC-002, FC-001, FC-002, FC-003, FC-004, FC-005, FC-006, FC-007, FC-008, SQ-001, SQ-003, SQ-004, SQ-005, SQ-006, SQ-007, SQ-009, SQ-010, VIEW-002, VIEW-003, VIEW-006, VIEW-005
