# MCS1 / FAIL

未承認。原仕様との照合、文字・矢印・境界の目視確認が必要。

検査結果: total 206 / pass 33 / fail_must 1 / fail_should 3 / not_applicable 43 / manual 29 / unimplemented 66 / input_missing 30 / validator_error 0 / partial 1

## 不合格の規則

- LAY-002 (MUST) MCS1: host_rx_data>host_if.rx_data length 306 vs direct 210
- RT-010 (SHOULD) MCS1: host_rx_data>host_if.rx_data (4); NOC3: local_input_selected_data>crossbar_3x3.local_data (4)
- LC-001 (SHOULD) HostBridge: boundary_local_out_vc1_data..r2h_vc1 label_position m0.p0>m1.p0
- VIEW-004 (SHOULD) HostBridge: {"id":"host_tx_vc_decode","ratio":5,"w":240,"h":48,"ports":12}; HostBridge: {"id":"local_ingress_vc_rr","ratio":5.2,"w":248,"h":48,"ports":16}; HostBridge: {"id":"host_rx_vc_rr","ratio":4.9,"w":237,"h":48,"ports":14}; NOC3: {"id":"n_ingress_vc_demux","ratio":6.1,"w":292,"h":48,"ports":10}; NOC3: {"id":"e_ingress_vc_demux","ratio":6,"w":287,"h":48,"ports":10}; NOC3: {"id":"north_input_vc_rr","ratio":4.6,"w":220,"h":48,"ports":17} ほか2件

[配置の比較](quality.html) と [計測値](quality.json) を参照。

[帯域と物理配置](performance.html) の設計警告 0 件。

- MCS1　制約を満たし、さらに評価が改善する調整案はなし。 部分点 14.16/35
- HostBridge　同じ接続を保ち、配置コストを削減。 部分点 25.97/35
- async_fifo16x64　同じ接続を保ち、配置コストを削減。 部分点 26.45/35
- NOC3　制約を満たし、さらに評価が改善する調整案はなし。 部分点 21.47/35
- sync_fifo4x64　制約を満たし、さらに評価が改善する調整案はなし。 部分点 28.26/35
- ResetController　同じ接続を保ち、配置コストを削減。 部分点 20/20
- reset_release_sync2　同じ接続を保ち、配置コストを削減。 部分点 17.62/20

## 確認事項

制御線のみを持つ資源（配線なしで表示）: MCS1: clock_reset_if, MCS1: ResetController, HostBridge: local_egress_ready_gate, HostBridge: reset_qualifier, async_fifo16x64: wgray_to_rsync, async_fifo16x64: rgray_to_wsync, NOC3: n_ingress_credit_return, NOC3: e_ingress_credit_return, NOC3: north_output_rr, NOC3: east_output_rr, NOC3: local_output_rr, NOC3: north_output_credit_bank, NOC3: east_output_credit_bank, NOC3: local_ready_pack, NOC3: grant_accept_merge, NOC3: router_reset_qualifier, ResetController: request_merge, ResetController: host_release, ResetController: router_release, reset_release_sync2: release_value, reset_release_sync2: stage0, reset_release_sync2: stage1, reset_release_sync2: busy_decode。ARCH-003 では残してよいが、図で役割が伝わるか目視で確認する。

## 目視レビューが必要な必須項目

G08, GOLD-001, GOLD-002, GOLD-003, GOLD-004, GOLD-005, GOLD-006, GOLD-007, QA-005, REF-001, REF-003, TEST-001, TEST-002, TEST-003, TEST-004, CX-001, CX-002, CX-003, CX-004, CX-005, CX-006, CX-007, CX-008, ALG-001, ALG-002, ALG-003, ALG-004, ALG-005

## 検査器が未実装の必須項目

ARCH-001, ARCH-002, ARCH-004, ARCH-005, HIER-001, HIER-002, LAY-001, LAY-007, CMP-005, CMP-008, CMP-009, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, GRP-001, GRP-004, GRP-007, SYM-001, SYM-002, SYM-003, RT-004, RT-009, RT-011, RT-014, QA-006, QA-007, SC-001, SC-002, FC-001, FC-002, FC-003, FC-004, FC-005, FC-006, FC-007, FC-008, SQ-001, SQ-003, SQ-004, SQ-005, SQ-006, SQ-007, SQ-009, SQ-010, VIEW-002, VIEW-003, VIEW-006, VIEW-005
