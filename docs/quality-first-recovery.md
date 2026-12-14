# 作図品質優先・停滞解消仕様 (QFR)
2026-12-14 / P0 / 対象 #15 #47 #14 #18 #28 #34 #45 #48

## QFR-001 方針
機能数・テスト数・生成枚数ではなく、半導体設計者が仕様書に掲載できる回路図を成果とする。DMA2/NoC5を優先し、新規回路・無関係な機能拡張を一時停止。既存Hard Gate、回路理解Gate、証拠要件を緩和しない。
現状証拠: #47 head 9e94647 の報告では DMA2 AW/W 5枚中2枚APPROVE、3枚CHANGES、fixture実行BLOCKED、全テスト未実施。提示された別のwrite-pair図ではHOLD/WAIT/LOCK/停止原因がヘッダ依存、NoC5ではRegister縦積み・制御線迂回・VC状態不明瞭。別シナリオを同一評価として混同しない。

## QFR-002 ベースラインと目標図
Claude: Overlayなしの現行図・IR・View・Layout・SVG/PNG・commit/hashを保存。DMA2/NoC5各3案以上の構造的に異なる目標図を作成。DMA2は反復チャネル・共有Arbiter・Completion経路、NoC5はデータ/制御領域・Register群・VC階層を検討。接続・幅・階層・方向をIR照合し、架空接続禁止。目標図は手動配置可だが自動生成成果と区別。ユーザー承認を得てから目標を固定。既存の左→右、右出力、直交配線、最小曲がり、階層インスタンス、非表示内部クロックの方針を維持。

## QFR-003 基本図の受入
回路正確性、Hard Gate、視覚品質を独立判定。旧版と同一IR/階層/表示条件で比較し、配線長・曲がり・交差・ラベル衝突・局所密度・反復構造・面積・縦横比・縮小時可読性を記録。改善と悪化を個別報告し、単一スコアで隠さない。独立画像レビューとユーザー承認前に正式ベースとして固定しない。既存承認済みベースは勝手に上書きしない。

## QFR-004 Overlay
Codex: 承認済み基本図のhash/座標/配線を保持。基本図の欠陥はClaudeへ差し戻す。経路ID色と状態色を分離し、全イベント・部分描画で経路色を固定。HOLD/WAIT/GRANT/LOCK/STALL/CREDIT/READYを対象近傍の短い注釈で区別。状態バッジ・ラベル衝突ゼロ、重要状態の省略禁止。実Netと因果注釈を区別し、根拠のない制御線を描かない。NoCのcredit/grant時相、DMAのready/occupancy/lockを証拠照合。上部ログを短縮、凡例は使用項目のみ。説明文を隠した独立読解で選択・停止原因・対象・受理状態を正答できること。fixture/参考モデル/RTL証拠を分離。

## QFR-005 停止条件
同一原因・同一手法の修正は最大3回（暫定上限）。各試行に仮説、変更、前後画像、指標、独立評価を記録。改善なし・同一指摘再発時は根本原因を分類し、cold restart/構造変更/別手法へ移行。上限でFAIL/BLOCKED、無限再生成禁止。別の作業可能な課題は継続可。評価基準緩和は禁止。ユーザー承認待ちは明示。

## QFR-006 汎用化と完了
目標図との差から汎用配置・配線・View制約を実装し、回路名/座標ハードコード禁止。DMA2/NoC5全対象ステップ、L2C回帰、未見回路1件、負例、全テスト、実モデル独立レビューを実施。実行不能はBLOCKED。比較画像、IR/hash、再現コマンド、レビュー、残課題を保存。#15/#47統合は#48契約と品質承認後に判断。既存Issueを再利用し重複実装を避ける。

## QFR-007 回路理解・Viewの因果監査 (P0)
NoC5の基本図では10個のSA→ST Registerが縦積み、Allocator/Coordinateが孤立、制御接続が脚注に列挙される。これは理解不足、Viewによる情報喪失、配置意図の伝達不足のいずれでも起こり得る。画像だけで原因を断定しない。
- 現行#15/#47の実装・実行ログ・中間成果物を監査し、既存IR/制約/配置APIの実装と実使用を区別する。
- NoC5のFIFO/VC/RC/VA/SA/ST/LT、Credit、Select/Grant、競合・並列性、状態保持・解除、cycle境界を仕様/RTL/モデルの根拠と対応付ける。独立担当が原資料から検証し、一般論による補完禁止。UNKNOWN/BLOCKEDを明示。
- 構造理解、意味理解、View、配置意図、Solver、Router、Renderer、Reviewのどこで情報が失われるか、具体的な証拠で分類。
- 制御信号の一律省略を禁止する方向でView方針を検証。機能理解に必須の接続は当該Viewまたは対応する制御Viewで表現し、孤立資源を検出。内部クロック省略方針は維持。集約は個別インスタンス/Netとの対応を保持。

## QFR-008 次世代アーキテクチャ候補 (PoC、未採用)
AIは意味理解・図の目的・抽象度・機能グループ・相対配置構想を担当し、詳細座標・直交配線・ラベル衝突回避は決定的アルゴリズムを主体とする仮説を検証する。AIの直接座標方式も比較対象に残す。
候補データフロー: Source → Circuit IR → Semantic information → Diagram Intent → View IR → Layout Intent → Constraint Compiler → hierarchical Placement Solver → Orthogonal Router → Renderer → independent verification → approved base → Operation Overlay。
名称は論理的責務であり、新規ファイル/IRを必須化しない。既存のCircuit Understanding Gate、View IR、Plan schema、配置制約、Agent Core、Hard Gate、Operation IR、Rendererを調査し再利用。全面書き直し・重複実装禁止。
Layout Intent候補: column_order, same_row/column, align_by_index, near, separate, between, symmetric, repeated_structure, pipeline_stage, feedback_corridor, bundle。実ID参照、根拠、hard/soft区分、優先順位、適用範囲、矛盾診断を持つ。配置不能時は制約緩和を黙って行わず上流へ返す。
機能領域のfloorplan→グループ配置→端子割当→概略配線/混雑→詳細配置配線の順を検討。ELK/Sugiyama、CP-SAT/MILP/Cassowary、既存Router/A*/libavoidは候補であり導入決定ではない。依存追加前に既存方式との差と小規模PoCの結果を提示。

## QFR-009 比較実験と採用判定 (P0)
同一Circuit IR・View・表示条件・記号・予算でDMA2/NoC5を比較する。
A 現行方式、B AI直接座標、C AIなしグラフ配置、D AI意味/相対配置意図＋制約Solver、E 人間承認の目標図（品質参照、生成方式とは区別）。
配置方式の比較とView変更の比較は別実験にする。各方式の入力hash、commit、モデル/設定、seed、時間/試行数、介入回数、全候補、失敗、SVG/PNG、接続/Hard Gate、配線長/曲がり/交差/密度/反復整列/面積、独立画像読解を記録。未実行はBLOCKED、fixtureと実モデルを分離。Eが未承認なら暫定参照と明示。
Dの採用はAより意味的可読性が明確に向上し、接続正確性/Hard Gateを悪化させず、時間・介入・他指標のトレードオフを説明できる場合に限る。L2Cと未見回路で汎用性を確認し、ユーザー承認後に本格統合。勝者を事前決定しない。
Claude: 既存アーキテクチャ監査、配置PoC。Codex: 独立回路理解監査、比較評価、Overlay契約維持。#48で共有境界を合意。既存#18/#28/#34/#38/#43/#32を利用し、同じPoCを二重実装しない。QFR-005の停止条件を適用し、品質改善の証拠がない大規模実装を開始しない。
