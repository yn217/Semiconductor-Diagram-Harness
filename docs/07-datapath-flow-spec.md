# データ処理順序仕様
FLOW-001 MUST: 基本図のNetに転送方向を表示し、矢印はsink側を基本とする。双方向は明示する。基本図だけで主要データの生成・加工・保持・消費を追えること。
FLOW-002 MUST: 処理順序と物理位置を独立管理。実際の資源を時刻ごとに複製しない。
FLOW-003 MUST: 分岐、合流、並列、Feedback、共有演算器、SRAMへの書戻しを実際の接続で示す。条件菱形は禁止。
FLOW-004 MUST: Pipeline境界、転送Latency、演算Latency、IIを区別。時分割再利用は動作ステップが同一資源IDを再参照する。
FLOW-005 MUST: 動作はstep ID、resource/net ID、predecessors、条件、iteration、並列groupを持つ。順序未確定はTBD。反復は明示的loop参照とし依存DAGの循環と区別。
FLOW-006 MUST: Read/Write/Hit/Miss/Refill等を別Overlayにできる。基本図の制御線は省略し、動作条件は注釈に保持。
FLOW-007 MUST: 機能ごとに入力と出力のデータ種別・幅・接続先を照合。Address/Tag/Index等のデータとして必要な信号は制御線と区別。
受入: Cache hit/miss、共有MACの反復、並列Reductionで、資源複製なしに順序を説明できること。