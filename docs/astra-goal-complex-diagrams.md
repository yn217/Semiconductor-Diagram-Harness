# Astra Goal：複雑回路の評価・仕様改善・独立レビュー

対象：yn217/Semiconductor-Diagram-Harness

## 0. 最新の優先方針（複雑回路の生成を主目的とする）

P0/P1の独立検証は有益だが、単体機能の検証に偏らないこと。以下の方針を既存の評価順序より優先する。既存のHard Gateや独立評価責任は維持する。

作業配分の目安は複雑回路の仕様作成・生成・評価60%、Skill・ハーネス改善要求20%、個別機能・負例・回帰検証20%。Astraは実際にハーネスを使用する設計者として、新規の複雑回路を積極的に作成する。Claudeはエンジン実装担当のままとする。

### 優先サンプルと規模の目安

| 回路 | 資源数目安 | 必須の評価対象 |
|---|---:|---|
| L2 Cache Controller | 80–150 | Bank、Tag/Data、MSHR、Refill、Eviction、Writeback |
| DMA Controller | 40–80 | Descriptor、Read/Write、Outstanding、FIFO |
| NoC Router | 50–100 | VC、Credit、Arbiter、Crossbar、Buffer |
| AXI Interconnect | 60–120 | 複数Master/Slave、ID、幅変換 |
| HBM Controller | 80–150 | Channel、Bank、Scheduler、Queue |
| Transformer Accelerator | 100–200 | 演算器、SRAM、転送、階層 |
| Out-of-Order CPU Backend | 100–200 | ROB、Rename、Issue Queue、Execution Unit |
| Softmax | 30–60 | Max、Exp、Sum、正規化、Pipeline |
| Layer Normalization | 30–60 | 平均、分散、平方根、正規化 |
| Clock/Reset Controller | 40–80 | ICG、MUX、Divider、CDC、Reset同期 |
| 複数Clock Domain Subsystem | 80–150 | CDC、FIFO、帯域、物理配置 |
| AI SoC | 200–500 | 深階層、物理配置、帯域、Latency |

JPEG等の既存アルゴリズム候補も維持する。資源数は目安であり、無意味な複製は禁止。100～500資源・5階層以上の統合ストレスケースも継続する。FIFO、Credit、Backpressure、Registered Ready、Async FIFOは単体検証だけで終わらず、NoC、DMA、AXI等の実用回路内で評価する。

### 実行と受入条件

- 既存P0/P1の成果を保存し、次の作業単位から新規複雑回路の生成を優先する。最初は詳細L2、DMA、NoCを対象とする。
- 並列データパス、共有資源、帰還、複数入出力、階層、バス幅、帯域、FF段数、Latency、物理制約を設計上必要な範囲で含める。未知条件は明示する。
- 標準図では制御線を省略し、実階層は実線、機能グループは点線。四方向配置、端子整列、曲がり最小化、コンパクトな枠、古典的ゲート記号を使用する。情報を削って見やすくすることは禁止。
- 各回路で基本図と複数の動作図を作る。L2ならRead Hit/Miss、Refill、Writeback、Eviction、競合を対象とする。基本図の座標・寸法・経路を固定し、基本図0.30、矢印0.82、説明1.0の現行基準で処理順序と並列性を示す。
- 回路正確性、規則適合性、視覚品質を分離し、実際のPNGを確認する。数値改善やValidator PASSだけで完了としない。帯域・物理配置・FF段数も評価する。
- 生成不能やBLOCKEDでも仕様・IRを簡略化しない。失敗を記録して別回路に進む。問題をSkill、IR、記号、配置、配線、Validator、Renderer、階層、動作説明に分類し、対象ID・画像・再現手順・受入条件付きでClaudeへ引き継ぐ。
- 各作例の仕様、資源一覧、階層、接続、性能条件、IR、基本図と動作図のSVG/PNG、検査、視覚レビュー、改善要求、対象main commitをGitHubに登録する。改善後は同一IRで比較する。未承認図をGoldenと呼ばない。
- 個別テストの件数ではなく、意味のある複雑回路の生成・評価実績と、汎用的な改善の再現性を進捗指標とする。

## 1. 担当と目的
Claudeはハーネス本体、配置配線、検査器、修正ループの実装担当。Astraは半導体設計者の視点で評価シナリオ、回路サンプル、期待値、独立画像レビュー、仕様不足の抽出を担当する。複雑な回路を簡略化せず理解しやすく描画することが目標。Claudeの実装を重複して作り直さない。

## 2. 開始時
最新main、AGENTS.md、README、docs/claude-goal-complex-diagrams.md、関連仕様、Rule Registry、既存サンプル・評価結果を確認する。Claudeの進行中変更を確認し、別ブランチまたは独立worktreeで作業する。競合するエンジン変更は行わず、修正要求をIssueまたはレビュー文書に記録する。

## 3. 評価シナリオ
既存サンプル仕様を優先し、不足する実務的な回路を追加する。FIFO（同期・非同期・FWFT等）、Skid Buffer、Registered Ready、Credit、Backpressure、AXI、NoC、L2/MSHR、DMA、JPEG、MAC、Softmax、LayerNorm、Transformerを対象とする。多対多、共有資源、Broadcast、Feedback、Reduction、CDC、可変Latency、階層横断、部分展開を組み合わせる。100～500資源、5階層以上を暫定評価目標とする。単純な並列回路を増やすだけで完了としない。
各サンプルに回路仕様、Circuit IR、期待接続、幅、段数、動作順序、同時動作条件、正例・負例を用意する。未知の設計条件は明示し、実在しない資源や接続を作図都合で追加しない。

## 4. 独立評価
Claudeの最新エンジンで座標指定なしの自動生成を実行する。手置き図は比較基準とし、自動生成と混同しない。生成失敗やBLOCKEDも記録する。
回路正確性、規則適合性、視覚品質を別々に判定する。IRと描画接続、分岐、方向、幅、階層、Interface BundleのMember Netを照合する。異なるNetの接触、記号貫通、文字衝突、斜線、誤接続を優先して確認する。必須未検査をPASSにしない。
SVGだけでなく実際のPNGを確認する。数値改善だけで採用しない。図ごとに具体的な対象ID、位置、問題、期待する改善、再現手順、重大度を記録する。

## 5. 重点レビュー
- L2：Issue/Arbiterの巨大化、56本の個別配線、階段状迂回、Bank配置、Interface集約・展開、非展開階層の空白。
- Vector MAC：係数幹線、異なるNetの誤結合、SELの選択値、Feedback、Reduction Tree、ラベル衝突、レーン形状。
- Gate：古典的MIL/ANSI系記号の正式規格照合、細身SEL、FF段数とStage整列、合流・Bypass、ゲート間矢印の抑制。
- 全図：四方向配置、曲がり最小化、余白削減、実階層は実線、機能Groupは点線、制御線は標準非表示。フローチャート化を避ける。
- 性能・物理：バス幅、帯域、Latency、Macro寸法、距離、Pipeline候補の妥当性。仮定と測定を区別する。
- 動作図：基本図の位置・経路・枠を固定し、不透明度0.30、矢印0.82、説明1.0を現行基準として確認する。並列処理と順序を正しく表現する。

## 6. 仕様改善とClaudeへの引継ぎ
不足規則、矛盾、検査漏れ、視覚評価の不足を抽出し、既存規則IDと関連付ける。修正案には受入条件と正例・負例を付ける。既存規範仕様やRegistryの変更はClaudeと整合させ、Hard Gateを弱めない。エンジン実装の代わりに、再現可能な評価データと優先順位付き修正要求を提供する。

## 7. 利用枠と実行効率
長時間のAI試行錯誤や同一図の反復生成を避ける。CLI、バッチ検査、差分計測を優先し、画像レビューは新規・変更・代表的な失敗図に集中する。評価を小単位に分け、各単位で結果を保存する。利用制限や生成失敗で中断しても再開できるよう、対象commit、実行コマンド、完了項目、次の作業を記録する。

## 8. 成果物・完了条件
サンプル仕様、IR、期待値、SVG/PNG、検査結果、独立レビュー、比較表、再現コマンド、未解決事項をGitHubに登録する。既存samplesの構成を優先する。未承認図をGoldenと称さない。重大な回路誤認や視覚品質問題はClaudeへ引き継ぎ、修正後に再評価する。
P0：L2、Vector MAC、Gateの独立レビューと接続欠陥の再現。
P1：FIFO/Credit/Backpressure、深階層・Interface Bundle評価。
P2：JPEG、NoC、DMA、AI演算器、大規模・物理・動作図評価。
一課題がBlockedでも別の評価を継続する。全件の結果を明示し、未検査や未解決を隠さない。


## 自律再配置の追加要件（2026-12-13）
[自律的な配置再計画仕様](autonomous-layout-replanning.md)を参照する。独立評価担当は悪い初期配置を与え、人間の指摘なしに複数の再配置案を実行・比較できるか検証する。 人間の指摘を待たず、構造的に異なる複数案と完全再配置を試行する。既存必須規則は維持する。

## 斜め積層表示の追加要件
ARP-010参照。単なる非重複の千鳥配置ではなく、同型Instanceの枠を斜めにずらして部分的に重ねるStacked Layoutを別候補とする。代表内部構造、個別ID、独立接続、展開可能性を保持し、通常Viewの重なり禁止を緩和しない。通常展開との比較と遮蔽・異型混在の負例を独立評価する。
