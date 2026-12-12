# データモデル・帯域・物理配置仕様 v0.1

## モデル分離
Circuit（論理的事実）、Layout（座標・Port・経路）、Overlay（動作）、Technology（推定モデル）、Report（検査結果）を独立させる。JSON Schemaで型を検証し、参照整合性は別Validatorで検査。Stable IDは名称変更・移動で変えない。

| Entity | 必須情報 |
|---|---|
| Module | id, name, ports, instances, nets, groups |
| Instance | id, module/type, label, parameters, provenance |
| Port | id, direction, width_bits, kind, clock_domain |
| Net | id, source, sinks, kind, payload_width_bits, physical_width_bits |
| FunctionalGroup | id, parent_module_id, member_ids, label |
| Layout | id, circuit_revision, node_rects, port_positions, routes, locks, units |
| Overlay | id, base_layout_hash, operation, ordered/parallel steps, net_refs, callouts |
| Estimate | value, unit, status, assumptions, source, model_version |

Netは複数sinkを許容。幅変換、CDC、双方向、複数driverは明示的な型と制約を要求する。未知値はnull/TBDであり0としない。推定・要求・実測・仮定を区別する。論理モデルの制御線は非表示でも保持する。

## 帯域
BW-001: payload幅W[bit]、周波数f[GHz]、転送回数R[/cycle]、独立並列チャネル数Nを定義。
Peak[GB/s] = W/8 × f × R × N（十進GB）。
Effective = Peak × efficiency（0〜1、根拠付き）。
例: 512bit × 1.5GHz × 1 × 1 / 8 = 96GB/s、効率0.8なら76.8GB/s。必要64GB/sなら余裕12.8GB/s。
BW-002: payloadとECC等を含む物理幅を分離。共有Read/WriteとFull Duplexを区別。平均・Burst・方向・同時実行条件を保持。
BW-003: 合流点で同時要求の合計とサービス能力を比較。分岐は複製と分配を区別。SRAM Bank/Port競合、Arbitration、NoC競合、Backpressure、Outstanding、FIFO深さを評価する。単純加算できない場合は未評価とする。
BW-004: PipelineはLatencyを増やしても定常Throughputを必ずしも減らさない。II、処理Latency、転送Latencyを別管理。
BW-005: 主要Netに幅・Peak/Effective・必要帯域・Latencyを表示可能にし、ラベル衝突時は専用ビューを使用。入力変更時に再計算する。

## 物理配置
PHY-001: Die/Partition寸法、Macro面積・縦横比・固定座標・Pin位置、Halo/Keepout/Blockage、IO位置、Clock/Power domainを保持。
PHY-002: 高帯域・低Latency・Feedbackを近接配置。Array/Mesh、局所SRAM、配線チャネル、混雑、Clock/Power routingを考慮。論理階層と物理Partitionは別。
PHY-003: 物理座標はmmまたはµmで保持し、表示座標pxと混同しない。距離は初期Manhattan推定と実配線長を区別する。
PHY-004: Technology DBにMetal RC、Repeater、Fanout、FF setup/clk-q、Clock uncertainty、Logic delay、SRAM access、FF面積/電力、混雑補正を保持。出典・PVT・単位を必須とする。
PHY-005: 初期推定の例として周期T、各段の固定オーバーヘッドO、配線遅延Dを用い、利用可能予算B=T-O>0、段数=max(1,ceil(D/B))、中間FF段数=段数-1。これは均等分割・線形遅延を仮定した候補でありSTA保証ではない。Logic delay、Repeater、Hold、CDC、既存段、プロトコルを別途確認。
例: 2GHz、5mm、仮定180ps/mm、O=180psならT=500ps、B=320ps、D=900ps、3転送段・中間FF2段候補。実測値ではない。
PHY-006: Pipeline追加候補は設計変更提案として扱い、承認なしに論理モデルを書き換えない。Latency/帯域/面積/電力を再評価。
PHY-007: L0概念→L1 Macro/Pin→L2 RC/混雑推定→L3部分RTL→L4配置STA→L5 Global route/CTS→L6 Signoff。初期段階で精度を誇張しない。

## 連携候補
既存Semiconductor-Diagram-EditorのJSON/Stable ID/MCPを調査してAdapterを設計する。OpenROAD/Innovusの過去結果を技術DBに利用する場合は機密・ライセンス・PVTを確認する。現時点で互換性は未検証。
