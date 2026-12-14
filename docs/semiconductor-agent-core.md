# Semiconductor Agent Core — P0 architecture proposal

## 目的と境界
Hermes AgentのAgent Loop、薄いCore、Tool Registry、Context、Subagent、永続記憶、Skill改善の設計思想を参考に独自実装する。Hermesの導入・実行依存・コード移植は不要。参考: https://github.com/NousResearch/hermes-agent/blob/main/AGENTS.md と run_agent.py。既存作図EngineはToolとして再利用し、独自Routerの追加を主目的にしない。既存必須検査、ユーザー承認、論理接続を保持する。PR #13/#16/#17/#27 および Issue #14/#18/#28 と統合し、重複実装を避ける。未統合の仕様を実装済みと扱わない。

## SAC-001 Coreと責務
Coreは分野非依存のAgent Loop、Task/Session Manager、Context Manager、Model Adapter、Tool Registry、Subagent Manager、Execution Guardを提供する。回路専門知識や配置判断をCoreへハードコードしない。既存Coordinator/Executorを調査し再利用する。CLI/JSON adapterを優先、MCPは必要に応じて追加。Claude/Codex等の利用可能な実行インターフェースをadapter化し、既存Desktopセッションを操作できると仮定しない。認証情報はログに残さない。

## SAC-002 実行契約
Task: id, parent_id, goal, input_refs, policy_version, budget, status, evidence_refs.
Tool: name, input/output schema, permissions, timeout, handler, side_effect, error_code.
Agent action: tool_call / delegate / propose / request_approval / finish.
Tool result: status, artifacts, diagnostics, revision, elapsed.
状態: INGEST → UNDERSTAND → VERIFY_CIRCUIT → PLAN → EXECUTE → REVIEW → REPLAN または ACCEPT → LEARN → DONE。
LLMは次の行動を判断し、Coreは権限・予算・状態遷移を強制する。ツール結果を再入力する。モデルのfinish宣言だけではPASS不可。必須証跡なしはBLOCKED、必須違反はFAIL。中断・再開時に入力hash、revision、承認済み成果物を検証する。

## SAC-003 Circuit Understanding Gate（最優先）
作図前に実在資源、RTL module/instance、端子、幅、接続、状態保持、共有、選択、並列・排他、feedback、制御依存、clock/reset/CDC、動作ごとの資源利用を根拠付きで記録。処理工程・機能Group・実在資源を区別する。RTLがある場合はelaboration/解析結果と照合。仕様・論文のみなら設計仮定と未確定事項を区別し、根拠のない実装を確定しない。独立Reviewerは元資料から資源・接続を検証し、生成者の自己申告を信用しない。出力は understanding.json, circuit.json, source-map.json, circuit-review.json。必須不明・不一致は再調査、解消不能はBLOCKED/FAIL。承認済みCircuit IR hashを固定して作図へ進む。制御線の非表示はViewのみ、配置判断に必要な依存は保持する。

## SAC-004 Knowledge / Skill / Memory / Policy
Knowledge=根拠付き回路知識、Skill=実行手順、Memory=経験、Policy=必須制約、Reference=RTL/論文/図の原資料。混同しない。Knowledgeにはsource/version/scope/assumptions/verification_status、Skillには適用条件・手順・失敗例・検証方法・参照を付ける。cache/AXI/NoC/DMA/CDC/clock-reset/MAC等を必要時に取得する。全資料を毎回プロンプトに詰め込まない。Contextはユーザー決定・Policy・現在のTask・関連Skill・必要な資料・最新診断を優先し、圧縮で必須制約を失わない。

## SAC-005 Specialist Agents
回路理解、独立回路検証、資料調査、配置構想、作図、独立画像レビュー、原因分析、Skill改善を役割として分離する。必ずしも別モデルである必要はないが、独立レビューは生成者の判断を引き継がず原資料/実画像を確認する。並列候補は別snapshotで実行し、共有成果物への競合書込みを禁止する。Coordinatorは依存関係、予算、統合を管理する。

## SAC-006 自律再計画
同一IRから構造的に異なる配置案を初期3案以上検討。直列、並列、共有資源中心、2D、段違い・斜めオフセット等を回路に応じて選ぶ。枠の回転や斜め配線は不要。画像レビューと配線診断を根拠に、配線→端子→資源→Group→全体再配置→View再計画を必要に応じて選択する。低レベル修正に固執しない。cold restartは論理IRと明示lockを保持し座標/端子割当/経路を破棄。初期設定は同一原因の局所修正2回、全体5反復（設定可能）。Coordinatorが強制し、原因名変更による回避を防ぐ。最良候補を保存し、全候補失敗ならFAIL/BLOCKED。人間の指摘を待たない。画像がLEGALでも読みづらければ再計画する。

## SAC-007 検証付き自己改善
失敗と成功を記録し、原因を回路知識、Skill、View、配置、Tool、評価に分類する。Knowledge/Skill変更はcandidateとして差分・根拠・適用範囲・反例を保存。独立検証と既存/未知回路の回帰評価で採用判定する。誤った回路知識や単一図の座標を一般ルールに昇格させない。Policy/ユーザー決定の変更は承認必須。採用前の候補は正式Contextに混入させない。版管理とrollbackを備える。LLM重みの学習は対象外。

## SAC-008 最小構成と評価
P0は既存Engineを使った実モデルの一貫実行。既存コードの調査→薄いCore/adapter→回路理解Gate→候補生成→描画→独立レビュー→自律再配置。P1は永続Memory、Skill改善、再開、複数providerの拡充。P2は仕様書・検証項目等への展開。SNS/音声/汎用Desktop開発は対象外。
評価: 既知RTLの小回路（MUX/FF/FIFO等）とCache/AXI/NoC/DMA/MAC、未知回路。誤接続、幅違い、架空資源、処理工程の資源化、制御依存欠落、LEGALだが読みにくい図、同一原因反復、レビュー不能、予算超過、Skill汚染を負例にする。実モデルとfixtureを分離。少なくとも一件は人の追加指示なしで悪い配置を完全再配置し独立レビューで改善を確認する。回路理解の失敗は作図の成功で相殺しない。
manifestに入力/IR/Policy/Skill hash、model、commit、tool履歴、候補、画像、review、予算、再計画理由、採否、学習候補を保存。Golden認定はユーザー承認。既存方式との比較で品質・時間・token・人の介入回数を報告。

## 構成案（既存構成を確認してから確定）
agent/core, agent/providers, agent/subagents, agent/tools, agent/memory, agent/learning; knowledge/, skills/, references/, policies/, evaluations/, sessions/, tests/; 既存 harness/ を保持。機密RTL・session・認証情報は公開/外部送信しない。
Claudeは最小Coreと既存adapterを実装、Codexは回路理解と実モデル評価を独立担当する案。既存作業と競合しないbranchで進める。仕様追加だけで完了とせず実行証跡を提出する。
