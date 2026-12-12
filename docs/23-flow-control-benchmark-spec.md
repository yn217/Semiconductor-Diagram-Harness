# FIFO・Credit・Backpressure重点ベンチマーク
## 対象
同期/非同期/FWFT/fall-through/elastic/skid/幅変換/packet/shared/VC FIFO、ready-valid（combinational/registered ready）、credit、on/off、request-ack、outstanding、reservation、hop-by-hop/end-to-end。方式ごとに実装仕様を先に定義する。
## 必須fixture
FC1: registered-ready elastic pipeline、skid/bypass/hold、連続転送・停止・再開。
FC2: credit長距離link、TX/RX FIFO、forward/return pipeline、credit counter、初期化、同時send/return、credit枯渇・回復。
FC3: almost-full backpressure、停止通知遅延、in-flight data、閾値と容量。
FC4: 非同期FIFO、Gray pointer、同期FF、wrap、full/empty、独立clock/reset条件。
FC5: 多段NoC/VC、共有buffer、arbiter、credit per VC、複数hop、競合、head-of-line blocking、deadlock条件。
FC6: 幅変換packet FIFO、部分word、packet境界、stall、credit単位変換。
## 要求
FC-001 MUST: 基本datapath図は制御線非表示を維持し、専用flow-control viewでは必要なready/valid/credit/stop経路を表示する。実データ線と区別し、同じ固定layoutを再利用する。制御回路のIRは削除しない。
FC-002 MUST: forward/returnのFF段数、clock、伝搬latency、FIFO容量、最大転送率、in-flight数、credit単位を明記。固定/可変latencyとCDCを区別する。
FC-003 MUST: credit保存則を実装方式に合わせ検査する。単純な1 credit/entry方式では available credit + forward in-flight + occupied receiver entries + return in-flight = 初期総credit（予約や中間bufferがある場合は項を追加）。underflow/overflow、重複返却、reset整合を検査。
FC-004 MUST: 停止通知から送信停止までに到着し得る最大データ量を算出し、almost-full余裕容量と比較する。既存in-flight、burst、同時read、通知遅延を明示し二重計上しない。
FC-005 MUST: 理想的な定常credit linkでは throughput <= min(link rate, credit window / credit round-trip time)。受信消費率、arbitration、stall等も別途評価。数値は仮定と単位を明記。
FC-006 MUST: cycleごとの送信、受信、保持、消費、credit返却をreference modelと照合。stall中のvalid/data安定性（該当protocol）、順序、loss/duplication、full/empty境界、同時read/write、resetを検査。livenessは環境仮定を明示。
FC-007 MUST: 基本図、詳細階層図、正常/停止/再開/枯渇の動作overlay、cycle表またはtiming chart、容量・帯域計算、検査証跡を保存。基本図減光、座標不変。データと制御の矢印を区別。
FC-008 MUST: FC5は複数階層・共有資源・多対多接続を含む。単純FIFO反復だけで複雑回路合格としない。docs/21,22と併用する。
初期優先: FC1〜FC3を先行、FC4〜FC6を並行評価。実装方式・数値・優先順は初期提案。
