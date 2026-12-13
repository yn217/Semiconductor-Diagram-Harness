# afifo / FAIL

未承認。原仕様との照合、文字・矢印・境界の目視確認が必要。

検査結果: total 206 / pass 40 / fail_must 1 / fail_should 2 / not_applicable 35 / manual 30 / unimplemented 76 / input_missing 21 / validator_error 0 / partial 1

## 不合格の規則

- LAY-002 (MUST) afifo: wnext>wptr.next length 211 vs direct 165; afifo: rnext>rptr.next length 211 vs direct 165; afifo: rsa>ws2.d length 231 vs direct 165
- RT-010 (SHOULD) afifo: rg>ws1.d (3); afifo: raddr>ram.raddr (4)
- LC-001 (SHOULD) afifo: rdom node_offset m0; afifo: rdom node_offset m3; afifo: rdom node_offset m6; afifo: rdom node_size m0; afifo: rdom node_size m3; afifo: rdom node_size m6 ほか57件

[配置の比較](quality.html) と [計測値](quality.json) を参照。

[帯域と物理配置](performance.html) の設計警告 0 件。

- afifo　同じ接続を保ち、配置コストを削減。 部分点 18.02/35

## 目視レビューが必要な必須項目

G08, OP-011, GOLD-001, GOLD-002, GOLD-003, GOLD-004, GOLD-005, GOLD-006, GOLD-007, QA-005, REF-001, REF-003, TEST-001, TEST-002, TEST-003, TEST-004, CX-001, CX-002, CX-003, CX-004, CX-005, CX-006, CX-007, CX-008, ALG-001, ALG-002, ALG-003, ALG-004, ALG-005

## 検査器が未実装の必須項目

ARCH-001, ARCH-002, ARCH-004, ARCH-005, HIER-001, HIER-002, LAY-001, LAY-007, OVL-001, OVL-003, OVL-004, CMP-002, CMP-005, CMP-008, CMP-009, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, GRP-001, GRP-004, GRP-007, SYM-001, SYM-002, SYM-003, RT-004, RT-009, RT-011, RT-014, OP-001, OP-003, OP-004, OP-005, OP-008, OP-010, QA-006, QA-007, SC-001, SC-002, FC-001, FC-002, FC-003, FC-004, FC-005, FC-006, FC-007, FC-008, SQ-001, SQ-003, SQ-004, SQ-005, SQ-006, SQ-007, SQ-009, SQ-010, VIEW-002, VIEW-003, VIEW-006, VIEW-005
