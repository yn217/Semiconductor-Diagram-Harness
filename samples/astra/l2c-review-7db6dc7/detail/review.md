# L2C / FAIL

未承認。原仕様との照合、文字・矢印・境界の目視確認が必要。

検査結果: total 206 / pass 40 / fail_must 4 / fail_should 2 / not_applicable 24 / manual 30 / unimplemented 75 / input_missing 30 / validator_error 0 / partial 1

## 不合格の規則

- OVL-002 (MUST) L2C/ReadHit step net without arrow in0; L2C/ReadHit step net without arrow out0; L2C/ReadMiss step net without arrow in1; L2C/Refill step net without arrow out1; L2C/Eviction step net without arrow in0; L2C/Conflict step net without arrow in0 ほか3件
- CMP-001 (MUST) L2C: mem w 89 > 88
- RT-010 (SHOULD) Bank: store>update.store (4); Bank: hit>reply.hit (4); Miss: slot>reserve.slot (3); Miss: slot>table.slot (3)
- OP-002 (MUST) L2C/ReadHit step net without arrow in0; L2C/ReadHit step net without arrow out0; L2C/ReadMiss step net without arrow in1; L2C/Refill step net without arrow out1; L2C/Eviction step net without arrow in0; L2C/Conflict step net without arrow in0 ほか3件
- OP-009 (SHOULD) L2C/ReadHit step net without arrow in0; L2C/ReadHit step net without arrow out0; L2C/ReadMiss step net without arrow in1; L2C/Refill step net without arrow out1; L2C/Eviction step net without arrow in0; L2C/Conflict step net without arrow in0 ほか3件
- SQ-008 (MUST) L2C/ReadHit step net without arrow in0; L2C/ReadHit step net without arrow out0; L2C/ReadMiss step net without arrow in1; L2C/Refill step net without arrow out1; L2C/Eviction step net without arrow in0; L2C/Conflict step net without arrow in0 ほか3件

[配置の比較](quality.html) と [計測値](quality.json) を参照。

[帯域と物理配置](performance.html) の設計警告 0 件。

- L2C　制約を満たし、さらに評価が改善する調整案はなし。 部分点 18.08/35
- Bank　制約を満たし、さらに評価が改善する調整案はなし。 部分点 14.62/35
- Arrays　制約を満たし、さらに評価が改善する調整案はなし。 部分点 20.79/35
- Lookup　制約を満たし、さらに評価が改善する調整案はなし。 部分点 21.68/35
- Miss　同じ接続を保ち、配置コストを削減。 部分点 15.12/35
- Evict　制約を満たし、さらに評価が改善する調整案はなし。 部分点 30.85/35
- Install　制約を満たし、さらに評価が改善する調整案はなし。 部分点 22.68/35

## 目視レビューが必要な必須項目

G08, OP-011, GOLD-001, GOLD-002, GOLD-003, GOLD-004, GOLD-005, GOLD-006, GOLD-007, QA-005, REF-001, REF-003, TEST-001, TEST-002, TEST-003, TEST-004, CX-001, CX-002, CX-003, CX-004, CX-005, CX-006, CX-007, CX-008, ALG-001, ALG-002, ALG-003, ALG-004, ALG-005

## 検査器が未実装の必須項目

ARCH-001, ARCH-002, ARCH-004, ARCH-005, HIER-001, HIER-002, LAY-001, LAY-007, OVL-001, OVL-003, OVL-004, CMP-005, CMP-008, CMP-009, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, GRP-001, GRP-004, GRP-007, SYM-001, SYM-002, SYM-003, RT-004, RT-009, RT-011, RT-014, OP-001, OP-003, OP-004, OP-005, OP-008, OP-010, QA-006, QA-007, SC-001, SC-002, FC-001, FC-002, FC-003, FC-004, FC-005, FC-006, FC-007, FC-008, SQ-001, SQ-003, SQ-004, SQ-005, SQ-006, SQ-007, SQ-009, SQ-010, VIEW-002, VIEW-003, VIEW-006, VIEW-005
