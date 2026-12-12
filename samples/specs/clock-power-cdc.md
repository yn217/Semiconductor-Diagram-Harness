# 追加サンプル: clock-power-cdc

全件PLANNED。数値は評価用提案。各IDを独立caseとし、docs/24に従い詳細spec、正解IR、基本/部分/全展開図、動作図、検査証跡を登録する。既存caseと類似する場合も指定された構成差を評価する。未確定の幅・FF・protocol・reset・物理条件は先に確定し、推測でPASSにしない。

| ID | 回路 | 必須内部構成・初期条件 | 動作図・負例 |
|---|---|---|---|
| CP01 | Clock mux | glitch-free mux、相互排他enable、同期FF | 切替、停止clock条件 |
| CP02 | Clock gating tree | ICG、階層enable、test override | idle、wake、test |
| CP03 | Reset tree | async assert/sync deassert、3 domain | reset順序、clock停止 |
| CP04 | Pulse CDC | toggle synchronizer、edge detect | 最小pulse間隔、reset |
| CP05 | Multi-bit CDC mailbox | data hold、req/ack、同期FF | 転送中保持、reset |
| CP06 | GALS bridge | async FIFO両方向、独立clock | 周波数差、stall |
| CP07 | Power island | isolation、retention、power switch、AON sequencer | sleep/wake |
| CP08 | DVFS controller | clock divider、voltage handshake、quiesce | 周波数変更、停止 |
| CP09 | Clock distribution | H-tree/mesh候補、macro位置、domain | 距離、skew仮定 |
| CP10 | Reset domain crossing | 独立reset、isolation/handshake | 片側reset、復帰 |
