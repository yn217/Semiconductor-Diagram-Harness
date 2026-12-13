# 開発計画

## Phase 0: 仕様・手本
要求レビュー、実回路に近い複雑な標準図3件（Cache、NoC、MAC）を作成しユーザー承認。既存EditorのAPI/JSONを調査。配色・余白・記号の最終調整。

## Phase 1: 最小実装
Circuit/Layout/Overlay Schema、手書きfixture、SVG Renderer、文字計測、階層・点線Group、四方向Port、幅ラベル、制御線非表示。接続・重なり検査。完了条件: 3標準ケースを再現しHard gate合格。

## Phase 2: 配置・配線
制約付き2D配置、直交Router、Compaction、複数候補比較、固定Layout、動作Overlay。完了条件: 基本図不変テスト、負例検出、9ケース評価。

## Phase 3: 性能・物理
帯域計算、要求対比、物理座標、Macro/Pin、Technology DB、Latency/Pipeline候補、混雑推定。完了条件: 単位テストと仮定明示、既知の手計算との一致。

## Phase 4: AI Harness
Claude Code/Codex用Skill、モデルAdapter、検査・修正ループ、独立レビュー、実行上限、再現可能ログ。完了条件: 同一仕様で複数モデル比較、失敗時にPASSを返さない。

## Phase 5: 拡張
既存Editorとの連携、階層ナビゲーション、標準図集拡充、物理設計ツールとの連携。

## ディレクトリ予定
skills/, rules/, schemas/, harness/, validators/, layout/, renderers/, symbols/, styles/, references/, golden-examples/, benchmarks/, tests/, docs/。空ディレクトリは実装時に作成。
実装言語・依存ライブラリはPhase 0で決定。現時点でGitHub Actions等のCIは追加しない。ローカル検査を優先する初期案。

## 詳細仕様との対応
Phase 0: 08/10/13/15/18。Phase 1: 07/08/10/16。Phase 2: 06/11/12。Phase 3: 09。Phase 4: 14。全Phaseで17の受入テストと14の検査証跡を適用する。


## 優先順位改訂
Phase 0からH1〜H3の仕様・正解IRを設計し、Phase 1完了にはH1の部分/全展開と接続検査を必須とする。Phase 2完了にはH2/H3の配置配線評価を追加する。単純図のみの合格は禁止（docs/21）。


## 配置品質の優先改訂
新規サンプル量産より既存Vector MACとL2 partialの再生成を優先する。docs/25 SQ-001〜010を配置段階の受入条件とし、構造別配置、階層協調、折畳み寸法、配線長・余白・曲がりの同時最適化を実装する。


## AI主体の作図ハーネスへの方針改訂（2026-12-13）
[AI主体の作図ハーネス仕様](agent-first-harness.md)を優先する。独自配置エンジン完成を前提にせず、AI直接操作・既存Router・画像レビュー・複数案再配置の縦断実験をP0とする。既存必須規則と回路情報を維持する。従来のPhase順序・開発優先順位より本比較実験を先行する。
