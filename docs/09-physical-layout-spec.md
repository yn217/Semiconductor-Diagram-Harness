# 物理配置詳細仕様
PL-001 MUST: 論理図（記号寸法）、物理考慮図（相対近接・面積）、Floorplan（物理単位）を区別。各図に精度と縮尺を明示。表示切替は基本図固定、別配置は別Layout ID。
PL-002 MUST: Macro形状、許容orientation、Pin、固定位置、Halo、Keepout、Die境界を制約化。SRAMのPort面を接続先へ向ける候補を評価するが合法orientationを優先。
PL-003 SHOULD: 高帯域・低Latency・往復Feedbackを近接させ、Arrayの規則性、局所SRAM、IO位置を考慮。論理階層と物理Partitionの対応表を保持。
PL-004 SHOULD: Pin間Manhattan距離と推定経路長を別管理。高Fanout、負荷、Repeater、配線層、利用可能track、電源/Clock予約を考慮。技術情報なしの混雑値は仮定と明示。
PL-005 MUST: 各候補について距離、周波数、幅、必要/実効帯域、片道/往復Latency、Pipeline候補、面積、電力推定、混雑を比較。未評価項目をゼロとしない。
PL-006 MUST: Pipeline候補は配置位置と対象Netを示し、データと付随情報の整合、Backpressure、CDC、Hold、プロトコルを別途検討。承認前は提案表示のみ。
PL-007 MUST: 技術DBのPVT、Metal、単位、出典、版を記録。初期線形推定はSTA代替ではない。配置変更時に関連推定を無効化し再計算。
受入: 集中SRAM対分散SRAM、異なるMacro向きの候補比較。仮定変更でLatency再計算、制約違反検出。