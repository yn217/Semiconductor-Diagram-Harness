# フローチャート化の原因分析（Claude 0f66f076・NoC5再現）

更新日: 2026-12-15  
対象リポジトリ: `yn217/Semiconductor-Diagram-Harness`  
評価ブランチ基点: `0f66f0763101ee199330cd49f62bf0daeebfc707` (`harness-v0.12-view`)  
評価入力: `examples/noc5-v2-r2` / top module `NOC5`

## 判定

**PASSではない。根本原因は複数層に確認できたが、A/B/Cの同条件比較、独立AI readback、DMA2/L2C2の再現性は未達。** 既存の [過去分析（初版・後続追記）](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/astra/complex-evaluation/docs/analysis/flowchart-root-cause.md) を再掲せず、現Claude HEADで再現したNoC5の新証拠と、残る因果切り分けをここに記録する。

添付された画像生成AIのNoC5図は、反復Portと中央Crossbarの配置、情報密度の参考例に限る。Circuit IR、RTL、または期待接続の正解資料として扱っていない。現行NoC5の入力 `understanding.md` はVA/SA段、VCごとのFIFO、共有資源、Credit loopを記述する一方、一部パラメータ・RTL選択を仮定と明記している。従って、図の形状評価と回路仕様の真偽は別々に扱う。

## 再現した評価

| ID | 入力と方法 | 結果 | 判定 |
|---|---|---|---|
| A | `node harness/cli.js generate examples/noc5-v2-r2 samples/goal-flowchart/A-current-noc5-v2-r2 --auto` | PNG/SVG/Layoutを生成。Circuit IR SHA-256 `C10A0D479978F83AB2C7BA59B143A5DC6EC7808A393DD36A4B107FF2BBE3166A`。PNG `11A777188F441F12587A7BF12924EDB5C8F18F8D429D12D493F24CBD7FA5CF4A`。検査206件: PASS 43、MUST fail 0、SHOULD fail 2、未実装75、入力不足30、手動30、部分1。総合 `BLOCKED`。 | 画像は読めるが不合格。Allocator / per-port state registersが主データ構造から離れた大きな縦列になり、制御依存の説明が長いフッターへ集約される。配置・情報密度は設計図として不足。 |
| B | 同じIRに`--method direct`を指定。モデル呼び出し上限8、実行上限5分。 | 2回連続CLI失敗後`BLOCKED`。実際のエラーはアカウントのweekly limit（2026-12-20 05:00 JST reset表示）。出力画像なし。 | 未実施。予算制限を回避する再試行はしていない。 |
| C | 過去のAI Layout Plan `001-cand-1.json` / `002-cand-2.json` を最新入力へ `plan-apply`。 | 両方REJECTED。1案はIRに存在しない25個の境界instance IDを参照。もう1案は`g_xbar`と`coord`/`va`/`sa`、およびgroup同士が交差。画像はDiagnosticのみ。 | 実行可能候補なし。AIの構想がExecutorの有効なLayout Planになっていない証拠。AI構想＋Executorの描画品質比較は未成立。 |
| D1 | Aと同じ入力・`--view detail` | SVG、PNG、LayoutがAとバイト一致。 | View比較になっていない。`detail`は既定View。 |
| D2 | 同入力・`--view interface` | `view.json`はinterfaceだが、bundles 0、instance map 0、hidden nets 0。SVG/PNG/LayoutはAとバイト一致。 | この入力で表示構造に差が出なかった。候補Netがないことは確認したが、View/階層変更の有効性を示す実験ではない。 |
| E | 現行コードとNOC5 Circuit IRを照合 | 24 instances、122 nets（`data` 20、`control` 102）。`visible()`は`data/address/bundle`のみtrue。`placer.js`の`edgesOf()`も同じ関数で絞り、その辺だけをlayered placement、共有・feedback判定に渡す。 | **原因をコードで確認。** 制御線を描かないViewは、制御関係を配置に使う完全な意味グラフから分離されていない。配置器には102のcontrol netsが辺として渡らない。 |
| F | 独立レビューで修正したIRを同じ作図方式に適用 | このターンではRTL/一次資料と照合済みのGolden IRを作れず、実施なし。 | 未実施。 |

Aの再現画像: [NoC5 v2-r2 current baseline](artifacts/flowchart-root-cause-0f66f076/noc5-v2-r2-current.png)。A/Dの同じPNG hashは、同一画像を示す。検査件数と主要artifact hashは[検証要約](artifacts/flowchart-root-cause-0f66f076/A-validation-summary.json)に保存した。Cの候補と拒否理由、Bの実行ログは同じ artifacts ディレクトリ内にある。

## 原因の所在（確認事実と仮説を分離）

### 1. Circuit IRと回路理解

**確認事実:** NOC5 r2の `understanding.md` は、入力・出力Unit、VCごとのバッファ、VA、SA、Crossbar、Credit loop、共有資源の意味を記述する。Circuit IRには24のtop-level instanceと122のNetがある。回路構造が単純な処理DAGだけ、とは言えない。トップ図には共有allocator、Crossbar、反復Port Unitが存在する。

**未確認:** NOC5 r2の各記述すべてがRTLまたは一次資料で検証済みではない。IR上で分割された各register/moduleが期待するRTL資源と一対一対応するかを網羅比較していない。今回の画像だけからIR生成の論理誤りを断定しない。

### 2. Semantic AnalysisとDiagram Intent

既存の`structure.js`はfeedback、broadcast、reduction、serial pipeline、parallel、shared、mux tree、bank array、CDC、多対多などを認識する。一方で、コードコメントはcredit return、backpressure、systolic、butterfly、arbiter roleを未認識として列挙する。従って、NoCの重要な資源・制御関係を自動抽出してDiagram Intentへ渡す機能は不足していると考えられる。今回、その不足を補う計測済みSemantic IRやIntent成果物は確認できなかった。

### 3. View IRと配置計画

**確認済み原因:** `harness/model.js`の`visible()`は描画対象を選ぶ一方、`harness/placer.js`の`edgesOf()`が同関数で辺を選別している。現在の`structuredPlan()`はその辺集合から連結、階層rank、macro group内配置を計算する。これは「配線を隠すが依存関係は配置に残す」責務分離ではない。NoC5のcontrol 102本が配置辺として除外される。

これにより、データ辺が乏しい制御インスタンスは、同じ機能groupに明示的に結び付けられない限り、データ配置上孤立しやすい。画像のallocatorと制御register列の離隔はこの経路と整合する。ただし個別instanceの座標変化を、今回control辺を含む対照配置で測っていないため、**control辺除外が当該座標を直接生んだとの因果効果は有力仮説**に留める。

配置器はlayered/topological rankとbarycenter順序を使う。この設計は直列パイプラインを表す回路では妥当な場合もあるが、意味的な共有・方角・資源中心性より可視データ依存を優先しやすい。今回の画像の主データパスが左から右の工程列に見える一因としてコード上の仕組みは存在する。ただし別配置とのmatched comparisonがないため、単独の根本原因とは確定しない。

### 4. Executor・Renderer

Rendererは汎用ブロックを矩形中心に描き、control-only関係を「Control only (wires hidden)」の文として図下部に出力する。これは回路資源本体を消すわけではないが、関係の読解を長文注釈に委ねる。現行画像では多数の隠し制御依存がフッターへ流れ、設計者が各関係を回路上で追えない。図から見た回路の説明コストを上げる実装上の原因である。

### 5. Validator・Reviewer

Aは206検査のうち必須失敗ゼロでも、未実装75、入力不足30、手動判定30があり総合BLOCKEDである。したがって「Hard GateにPASSしたので視覚品質も合格」という状態ではない。一方、今回のコマンド実行では外部モデル制限で直接作図と独立AIレビューを完了できなかった。人間視覚評価のみで自動Reviewerの有効性を主張しない。

## 原因切り分けの総括

1. **直接確認できた設計上の根本欠陥:** 表示用`visible()`が、描画だけでなく配置グラフ構築にも流用され、非表示の制御辺が配置制約から消える。
2. **直接確認できた図面上の課題:** control-only関係を大量の説明文として図の末尾に羅列する。
3. **実装経路として確認できたリスク:** layered layoutが依存方向をrankへ変換し、可視データ経路を横方向の列へ並べやすい。NoC5には共有資源や反復Portの構造表現が必要だが、現行認識だけではcredit/arbiter役割が不足。
4. **未確定:** Circuit IRのresource粒度/意味の誤りが、図のflow-like外観の主要因であるか。IRからRTLへのsource traceと、同一IRの独立作図比較がまだない。

## Claudeへの実装要求（既存Issue #32を更新）

1. 描画対象NetとSemantic/Layout dependency graphを分離する。非表示control netも配置の近接・group・制御対象関連付けに保持し、rendererでのみ表示を除外する。機能している全依存関係はIRに残す。
2. NoCの`credit_return`, `backpressure`, `arbiter_role`, input/output port、VC、共有資源、反復instanceを抽出できるSemantic Analysis/Intent contractを定義する。名前ヒューリスティックだけに依存しないsource annotationと根拠追跡を用意する。
3. `layout-plan`検査を改善する。受理前に全instance coverage、ID、group hierarchy/overlap、port legalityを検証し、AIに有効ID集合を渡す。C候補の二つの失敗を回帰fixtureにする。
4. control線を非表示にする場合、長文接続表をデフォルトで図面へ焼き込まない。必要なときだけ対応表/別viewとして出す。機能資源は通常図に残し、近接配置は完全な依存グラフから計画する。
5. 対照実験は同一commit・Circuit IR・View・表示instance/net・抽象度で行う。AI枠制限が解除された後にのみB/Cを最大3案で再試行する。A/Cで同一表示条件を作れなければ比較結果をPASSにしない。

## 残る比較と完了条件

| Goal項目 | 状態 |
|---|---|
| 既存初版root cause reportとの重複回避 | 部分: 初版を参照し、現HEADのNoC証拠のみ追記 |
| 最新Claude HEADでAを再現し画像を独立確認 | A生成・画像確認済み。専門Reviewer readback未実施 |
| A/B/C同条件比較 | 未達: Bはweekly model quotaでBLOCKED、Cは保存案がExecutor拒否 |
| Cを有効Planで実行 | 未達: AI呼び出し制限中。2拒否で同じ原因の再試行停止 |
| 記号だけを変えるC実験 | 未実施 |
| 同じIRのView/階層を変えるD実験 | 部分: interfaceは生成したが実出力同一。異なる抽象度比較はない |
| control依存を保持するE対照画像 | 未実施。コード経路から原因は確認、画像による因果実験なし |
| 独立レビュー修正IRのF | 未実施。RTL照合済みGoldenなし |
| DMA2/L2C2への汎用性 | 未実施。この作業単位はNoC5の原因特定まで |
| 外部公開図の比較を現行HEADで再実施 | 未実施。本レポートは既存調査を重複させない |
| 全回帰テスト | 未実施。実装変更を行わず、過剰なフルテストも未実施 |

同じ原因に対する拒否候補を繰り返さない。次の比較は、#32でcontrol edgeとrender visibilityを分離した実装が入った時点か、AI quotaが利用可能になった時点のどちらかで開始する。NoC5の原因報告を、ハーネス完成の主張へ拡大しない。

## 再現コマンド

```powershell
node harness/cli.js generate examples/noc5-v2-r2 samples/goal-flowchart/A-current-noc5-v2-r2 --auto
node harness/cli.js agent examples/noc5-v2-r2 samples/goal-flowchart/B-direct-noc5-v2-r2 --method direct --model command --reviewer command --max-calls 8 --time-ms 300000 --call-timeout-ms 45000 --effort low
node harness/cli.js plan-apply examples/noc5-v2-r2 samples/agent-runs/noc5-v2-r2-run2/plans/001-cand-1.json samples/goal-flowchart/C-plan-1
node harness/cli.js plan-apply examples/noc5-v2-r2 samples/agent-runs/noc5-v2-r2-run2/plans/002-cand-2.json samples/goal-flowchart/C-plan-2
node harness/cli.js generate examples/noc5-v2-r2 samples/goal-flowchart/D-detail-noc5-v2-r2 --auto --view detail
node harness/cli.js generate examples/noc5-v2-r2 samples/goal-flowchart/D-interface-noc5-v2-r2 --auto --view interface
```

