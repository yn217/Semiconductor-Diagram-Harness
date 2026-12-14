# NoC Router 回路構成・設計チェックリスト
状態: 設計候補（既存IR未照合、外部資料未確認）。
## 構成候補
5ポート2VC wormholeを候補とする。入力VC別FIFO・pointer/occupancy・packet state、route decode、VC allocation（方式により不要）、switch allocation、出力別5:1 MUX、credit counter/return、pipeline FF。
## データパス・動作・検証
rx→VC FIFO→選択→crossbar→tx。headで経路確定、tailで解放。credit不足、同一出力競合、異なる出力同時転送、deadlock回避を検証。64bit等は既存仕様と照合。
## 詳細化の必須事項
既存仕様/RTL/IRの根拠を調べ、各資源の採否と理由、階層、個数、port方向・幅、接続、制御状態、cycle動作、容量、性能、reset/CDC、例外を具体化する。未確定値を捏造しない。資源ごとに要求IDとNet IDを対応付け、正常・競合・境界の期待値を作る。独立設計レビュー後に作図する。概要図と内部構造図を区別する。共通要件は[CDS](../circuit-design-first.md)参照。
