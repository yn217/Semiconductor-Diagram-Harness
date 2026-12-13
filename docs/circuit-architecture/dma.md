# DMA Controller 回路構成・設計チェックリスト
状態: 設計候補（既存IR未照合、外部資料未確認）。
## 構成候補
descriptor queue/decode、channel context、address/remaining counter、burst splitter、ID allocator、outstanding table、read/write queue、data FIFO、response tracking、completion/error。
## データパス・動作・検証
descriptor→issue→read→buffer→write→retire。境界分割、unaligned（対応時）、ID再利用、backpressure、out-of-order応答、複数channel競合。byte countとID寿命を検証。
## 詳細化の必須事項
既存仕様/RTL/IRの根拠を調べ、各資源の採否と理由、階層、個数、port方向・幅、接続、制御状態、cycle動作、容量、性能、reset/CDC、例外を具体化する。未確定値を捏造しない。資源ごとに要求IDとNet IDを対応付け、正常・競合・境界の期待値を作る。独立設計レビュー後に作図する。概要図と内部構造図を区別する。共通要件は[CDS](../circuit-design-first.md)参照。
