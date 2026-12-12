# 実装・受入テスト詳細
| ID | 実装単位 | 受入条件 |
|---|---|---|
| T01 | IR/Schema | 正常fixture通過、重複ID/参照/幅/階層異常拒否 |
| T02 | Renderer/Symbol | 四方向Port、実線階層、点線Group、文字実測、制御線非表示 |
| T03 | Layout | 固定位置維持、2D候補、余白計測、資源集合不変 |
| T04 | Router | Junction/非接続交差、多sink、太線、障害物回避 |
| T05 | Flow | 並列、反復、Feedback、共有資源を正しく表示 |
| T06 | Overlay | Read/Write/Retryで基本座標/経路差分ゼロ |
| T07 | Bandwidth | 512bit×1.5GHz=96GB/s、効率0.8=76.8、合流不足警告 |
| T08 | Physical | 2GHz/5mmの仮定例で3段候補、予算<=0拒否、PVT未知明示 |
| T09 | Compliance | 必須未検査、古い証跡、根拠なしN/AでPASS禁止 |
| T10 | Harness | 失敗→修正→再検査、上限停止、ログ再現 |
| T11 | Golden | 同一IRの悪例検出、改善例、人間承認 |
| T12 | Adapter | 既存Editorとの往復でID/階層/幅/接続保持 |
| T13 | Scale | 20/100/300資源で時間、メモリ、面積、交差を記録 |
TEST-001 MUST: 単体、統合、負例、画像レビューを分離。各テストをルールIDに紐付ける。期待値を実装出力から自動更新しない。
TEST-002 MUST: ローカル実行手順、依存版、seed、フォントを記録。画像差分は環境差を考慮し幾何検査を併用。
TEST-003 MUST: Phase完了は対象テストとHard gateの証跡を要求。未実装は未実施。性能閾値は初回測定後に確定。
TEST-004 MUST: 実装前に言語・ライブラリ候補を比較し、既存Editor再利用と独立実装の利点を記録。GitHub Actions追加は現段階では行わない。
T14: ゲート記号原図照合、SEL選択値、FF段数・合流整合。docs/19の全受入条件を適用する。


T15: 配置・配線協調最適化。RT-009〜014のfixtureで曲がり削減、接続不変、固定制約維持、改善前後の指標を検証する。


T16: docs/20の複雑回路suite、減光、余白、動作step対応、共有幹線の追跡性を検査。基礎fixtureと複雑suiteの結果を分離する。


T17: H1/H2/H3深階層fixtureとDH-009負例を検査。Phase完了条件はdocs/21に従う。


T18: docs/22の実用アルゴリズムsuite。機能検証と作図検査を分離し、異常・境界動作overlayも検査する。


T19: docs/23 FC1〜FC6、credit保存則、停止余裕容量、cycle検証、専用flow-control view。


T20: docs/25 SQ-001〜010。MAC/L2の構造別配置、折畳み寸法、境界端子、文字衝突、overlay対象外強調、配置候補比較を検査。
