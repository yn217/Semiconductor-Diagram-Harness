# ハーネス実装仕様 v0.1

## 責務
Skillは専門知識・手順・例。Harnessは実行順序、状態、制約、検査、再試行、成果物管理。AIは仕様理解・意味的グループ・動作順序・視覚レビューを担当し、決定的処理はプログラムで行う。

## Pipeline
1. 入力仕様/RTL/既存JSONを読み、対象階層・表示目的・出典・未確定事項を記録。
2. Circuit IR生成。Stable ID、Port、Net、Groupを定義。仕様と照合し、不明な接続を捏造しない。
3. Schema/参照/階層/幅/接続検査。エラーならモデル修正へ。
4. 表示対象を抽出。制御線を非表示にするがモデルから削除しない。
5. 文字実測、Symbol最小寸法、Port制約、Group境界を算出。
6. 物理制約・機能近接を考慮した複数Layout候補を生成。固定資源を尊重。
7. 直交Router、Junction、ラベル配置、Compactionを実行。
8. 帯域・Latency・物理推定を計算し、根拠を記録。
9. SVG描画とPNGプレビュー生成。幾何・接続・スタイル検査。
10. 独立した視覚レビュー。問題をID付き修正指示に変換。
11. 修正・再描画・再検査。合格時のみ基本Layoutを固定。
12. Operation Overlay生成、基本Layout hash比較、最終Report出力。

## 状態管理
INGEST→MODEL→LAYOUT→RENDER→VALIDATE→REVIEW→PASS。失敗は該当工程へ戻す。最大反復回数・時間・コストを設定（初期案5反復）。上限、入力不足、制約不可能時は BLOCKED/FAIL とし未解決項目を報告。AIの自己申告のみでPASSにしない。

## 実装境界
- parser/normalizer: 入力→Circuit IR
- schema/semantic validators: 型、参照、階層、幅、接続
- layout optimizer: 四方向Port、固定座標、Group、候補比較
- router: 障害物回避、分岐、交差、経路
- renderer: SVG/PNG、スタイル、文字実測
- performance: 帯域、Latency、物理推定
- geometry validators: overlap、clip、route、padding、density
- overlay validator: 基本図差分、経路参照、注釈
- orchestrator: 状態、再試行、ログ、承認
- adapters: Claude Code/Codex、既存Editor

## CLI案（未実装）
diagram generate --input spec.md --out run/
diagram validate --run run/
diagram render --run run/ --view datapath
diagram overlay --run run/ --operation read
diagram benchmark --suite golden-examples/
終了コード案: 0 PASS、1 FAIL、2 BLOCKED/入力不正、3 内部エラー。

## 成果物
run/ に circuit.json, layout.json, assumptions.json, diagram.svg, preview.png, validation.json, review.md, manifest.json, overlays/ を保存。manifestは入力hash、モデル/Skill/ルール/ツール版、seed、フォント、設定、実行履歴を記録。同じIR・設定で決定的な描画を目指す。ログに機密情報を出さない。

## 安全性
修正は候補上で実施し、元仕様や固定基本図を上書きしない。論理接続変更、物理制約緩和、推定値の確定扱いは承認を要求。外部AIへ機密RTLを送る場合は明示許可。既存Editorを破壊的変更しない。


## 最優先追加要件: 回路設計先行
[CDS-001〜008](circuit-design-first.md)を適用する。既存仕様/RTL/IRの全階層監査、回路方式調査、詳細設計、独立設計レビューを作図前に実施する。15回路の構成候補を起点に採否・根拠・接続・動作を詳細化する。箇条書きから直接IR化しない。M1に設計工程と合否ゲートを統合し、個別図修正より優先。 ARP自律再配置要件と併用する。
