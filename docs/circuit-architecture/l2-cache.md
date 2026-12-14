# L2 Cache 回路構成・設計チェックリスト
状態: 設計候補（既存IR未照合、外部資料未確認）。
## 構成候補
bank dispatch、bank別tag/data RAM、valid/dirty、tag compare、way select、replacement、MSHR、miss merge、refill、eviction/writeback buffer、memory arb、response routing。coherence/ECCは要求依存。
## データパス・動作・検証
hit: index→tag/data→compare→way→response。miss: MSHR予約→memory→refill→待機要求再開。dirty eviction、同一line競合、bank競合、MSHR満杯を検証。容量・way・line・アドレス分割・RAM portを整合。
## 詳細化の必須事項
既存仕様/RTL/IRの根拠を調べ、各資源の採否と理由、階層、個数、port方向・幅、接続、制御状態、cycle動作、容量、性能、reset/CDC、例外を具体化する。未確定値を捏造しない。資源ごとに要求IDとNet IDを対応付け、正常・競合・境界の期待値を作る。独立設計レビュー後に作図する。概要図と内部構造図を区別する。共通要件は[CDS](../circuit-design-first.md)参照。
