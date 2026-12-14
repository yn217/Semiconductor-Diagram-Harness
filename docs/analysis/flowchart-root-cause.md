# フローチャート化の原因分析（Claude 0f66f076・NoC5再現）

更新日: 2026-12-15\
対象リポジトリ: `yn217/Semiconductor-Diagram-Harness`\
評価ブランチ基点: `0f66f0763101ee199330cd49f62bf0daeebfc707` (`harness-v0.12-view`)\
評価入力: `examples/noc5-v2-r2` / top module `NOC5`

## 判定

**PASSではない。根本原因は複数層に確認できたが、A/B/Cの同条件比較、独立AI readback、DMA2/L2C2の再現性は未達。** 既存の [過去分析（初版・後続追記）](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/astra/complex-evaluation/docs/analysis/flowchart-root-cause.md) と[QFR-007〜011](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/main/docs/quality-first-recovery.md)を再掲せず、現Claude HEADのNoC5新証拠をそれらへ接続し、残る因果切り分けを記録する。独立PR #51にはcurrent-mainのP0/NoC5再実行と今回の添付図レビューがあるため、このレポートは重複生成せず同PRの証跡を参照する。

このターンの縦長NoC5画像（2048×2536）は、Astraの[PR #24監査](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/astra/complex-evaluation/docs/analysis/noc5-circuit-understanding-audit-2026-12-14.md)が `samples/label-split/noc5-v2-r2-after.png` と画素単位で一致すると確認した画像である。保存済みCircuit IRはNoC5 v2-r2のIRに結び付く。ただし画像の完全なagent run ID、Layout、個別Netから画素への対応表は見つからず、RTL由来でもない。したがって保存済みfixtureの同定はできるが、画像内の全配線がIRどおり描かれた証明や、実RTL正確性の証明ではない。

PR #24監査の画像所見では、方向別Input/Output Unitと中央5×5 Crossbar、VC別Input FIFOが示される一方、Allocator/Coordinateの孤立、10個のSA→ST registerの縦積み、制御接続の脚注化、64-bit表記の反復が確認されている。重要な制御関係が図の線として追えず、図の目的（構成/制御/動作）も分離されていない。この画像の配置改善参考には使えるが、別設計へ無条件に転記するGoldenではない。

別物として、PR #51の[ユーザー添付図レビュー](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/astra/complex-goal/docs/analysis/noc5-user-upload-review-2026-12-15.md)は1536×1024の横長画像を扱う。その画像にはOutput Unit内VC FIFO、5-bit Credit、境界ready/VC信号があり、NoC5 v2-r2のIRとの不一致は同fixtureを主張する場合に限る。このレビュー所見を今回の2048×2536画像へ適用してはならない。

同じPR #51では、current `main` `bc7a0df`に対して同じNoC5 v2-r2 IR（SHA-256 `C10A0D47…E3166A`）を`--auto`で再実行し、21候補後に配置・配線失敗、画像未生成となった結果も記録している。一方、本レポートのAはClaude候補`0f66f076`で画像を生成した。これは同一設計入力に対する異なるエンジン版の結果であり、候補版の画像をmainの現行品質とみなせないことを示す。エンジン差の因果を分離した比較実験ではないため、どの変更が成否を生んだかは未確定である。

今回取得した`origin/main`（`bc7a0df`）とClaude候補（`0f66f076`）のソース差分では、`harness/auto.js`にBank Array 2D、comb/lane/tree/mirror/xbar等の構造候補生成が追加され、`placer.js`・`model.js`・`render.js`も変更、`planapi.js`は候補側で新規追加されている。したがってmainの21候補失敗と候補版の42試行後BLOCKED画像生成は、少なくとも配置候補集合と実装が同一ではない。現状は候補別の構造署名・採否を含む対照表がなく、「追加アルゴリズムが配置可能性を上げた」「視覚品質を上げた」のどちらも因果としては未証明である。

今回追加で受け取ったNoC5概念図は、5方向の入力・出力を対称に並べ、VCごとのFIFOを入力Unit内に見せ、Crossbarを中央に置くため、反復構造と主データパスを一見して追いやすい。これは表現・視線誘導の参考であり、回路仕様の正解やGoldenではない。`examples/noc5-v2-r2/understanding.md`とCircuit IRに照合すると、図の「各Output Unit内のVC0/VC1 FIFO」はIRのOutputUnitにはなく、OutputUnitの`vst`/`cred`/`tx`（VC状態、credit counter、LT register）と取り違える。Credit returnは隣接Router境界をまたぐcredit信号であり、各ポート内の自己完結した緑色ループとして解釈できない。さらに、図中のVA/SA機能の粒度・register接続・credit/ready信号の正確な配線は添付画像から検証できない。従って、採用可能なのはポート反復の整列、中央Crossbar、階層の視認性という構図上の示唆に限り、個別資源、信号矢印、記号をIRへ転記してはならない。画像ファイル、生成条件、元データがリポジトリにないため、画素比較・IRとのNet単位照合は未実施。

## 再現した評価

| ID | 入力と方法 | 結果 | 判定 |
|---|---|---|---|
| A | `node harness/cli.js generate examples/noc5-v2-r2 samples/goal-flowchart/A-current-noc5-v2-r2 --auto` | PNG/SVG/Layoutを生成。Circuit IR SHA-256 `C10A0D479978F83AB2C7BA59B143A5DC6EC7808A393DD36A4B107FF2BBE3166A`。PNG `11A777188F441F12587A7BF12924EDB5C8F18F8D429D12D493F24CBD7FA5CF4A`。42試行の内訳はcenter/right/fold/grid/columnsが各1回で全て`xinS` routing失敗、lanegridが4回で全てRX境界block重複、structuredが33回で全て同一構造familyのparameter調整。manifestにarray2d/comb/mirror/tree/xbar/lanes候補は現れない。選択案の指標: 総配線長2548、交差0、折点0、面積790560、縦横比1.205、peak density 1.08、充填率0.22、repeat mismatch 1。検査206件: PASS 43、MUST fail 0、SHOULD fail 2、未実装75、入力不足30、手動30、部分1。総合`BLOCKED`。 | 42試行は42種類のfloorplan比較ではない。実行manifestにある成功候補はstructured一系統だけで、非選択41案の個別画像も保存されていない。幾何指標では良く見えても、画像は不合格。Allocator/state registersが主データ構造から離れた縦列になり、制御依存は長いフッターに集約される。面積に対し充填率0.22と空白も大きく、幾何only評価の限界を示す。 |
| B | 同じIRに`--method direct`を指定。モデル呼び出し上限8、実行上限5分。 | 2回連続CLI失敗後`BLOCKED`。実際のエラーはアカウントのweekly limit（2026-12-20 05:00 JST reset表示）。出力画像なし。 | 未実施。予算制限を回避する再試行はしていない。 |
| C | 過去のAI Layout Plan `001-cand-1.json` / `002-cand-2.json` を最新入力へ `plan-apply`。 | 両方REJECTED。1案はIRに存在しない25個の境界instance IDを参照。もう1案は`g_xbar`と`coord`/`va`/`sa`、およびgroup同士が交差。画像はDiagnosticのみ。 | 実行可能候補なし。AIの構想がExecutorの有効なLayout Planになっていない証拠。AI構想＋Executorの描画品質比較は未成立。 |
| D1 | Aと同じ入力・`--view detail` | SVG、PNG、LayoutがAとバイト一致。 | View比較になっていない。`detail`は既定View。 |
| D2 | 同入力・`--view interface` | `view.json`はinterfaceだが、bundles 0、instance map 0、hidden nets 0。SVG/PNG/LayoutはAとバイト一致。 | この入力で表示構造に差が出なかった。候補Netがないことは確認したが、View/階層変更の有効性を示す実験ではない。 |
| E1 | 現行コードとNOC5 Circuit IRを照合 | 24 instances、122 nets（`data` 20、`control` 102）。`visible()`は`data/address/bundle`のみtrue。`placer.js`の`edgesOf()`も同じ関数で絞り、その辺だけをlayered placement、共有・feedback判定に渡す。 | **原因をコードで確認。** 通常の`--auto`配置辺に102 control netsは渡らない。 |
| E2 | Aの保存Layoutから`va`（control-only）だけを省いたLayout Planを作り、現行`plan-apply`へ入力 | `va`は制御Net上の配置済み相手に近接自動配置されるが、最終検査で`g_alloc`が`iuN/E/S/W/L`と境界rx、および`g_in`のGroup枠に重なるとしてREJECTED。 | Plan APIの自動近接配置は仕様化されているが、group memberを近傍配置した際のGroup frame再配置/競合解決を完了できない。成功画像なし。再現Plan/結果/diagnosticは保存済み。 |
| F | 独立レビューで修正したIRを同じ作図方式に適用 | このターンではRTL/一次資料と照合済みのGolden IRを作れず、実施なし。 | 未実施。 |

`node --test tests/planapi.test.js`: 15/15 PASS（219.66 s）。既存テストは非grouped AFIFO control-only instanceの近傍配置を確認する。E2のgrouped NoC5 `va` caseは対象外で、現行APIがREJECTEDするnegative evidenceを新たに保存した。全回帰suiteは実行していない。

Aの再現画像: [NoC5 v2-r2 current baseline](artifacts/flowchart-root-cause-0f66f076/noc5-v2-r2-current.png)。A/Dの同じPNG hashは、同一画像を示す。42試行のfamily内訳と画像保存範囲は[候補サマリー](artifacts/flowchart-root-cause-0f66f076/A-attempt-summary.json)、検査件数と主要artifact hashは[検証要約](artifacts/flowchart-root-cause-0f66f076/A-validation-summary.json)に保存した。Cの候補と拒否理由、Bの実行ログは同じ artifacts ディレクトリ内にある。

### 候補生成コードと実行時の活性化

コードに候補関数が存在するだけでは、候補比較を実行した証拠にならない。今回の`manifest.json`には`array2d`/`comb`/`xbar`が一件もない。コードを確認すると、`xbarPlan()`は構造解析の冒頭で全Netを検査し、任意の多sink Netがあれば即`null`を返す。一方、対象NOC5 IRのtopには5 sinkを持つmulti-sink Net `coord`が一つあり、これは全RC unitに配るcontrol信号である。このため`choose()`がパラメータ探索前に置く`xbarPlan(top, plan)` gateは必ず閉じ、候補は一度も呼び出されない。候補の幾何計算はvisible Netのみを描画対象にする設計なのに、gateはhidden control broadcastを含む全Netで棄却しており、構造検出と描画配線条件の境界が過度に結合している。

`array2d`は`bankArray(top)`成功時だけ、`comb`は`arrayOf(top)`成功時だけ探索される。対象IRを関数へ直接渡して述語を評価すると、どちらもNoC5の5個のInputUnit/OutputUnitを反復配列として認識しない。両関数は反復instanceの可視外部driver/receiver ID集合が完全一致することを要求するが、各InputUnitの外部driverは`boundary_rxN/E/S/W/L`で異なり、各OutputUnitの外部receiverも`boundary_txN/E/S/W/L`で異なる。すなわち方角indexを保った反復構造でも、境界端点が違うため候補ゲートで落ちる。NoC RouterのPort配列に対して、今の等価条件は厳しすぎる可能性がある。これは`arrayOf`/`bankArray`の候補認識範囲に関する事実であり、index対応配列を正規の配列として扱うべきか、どの配置が良いかは設計判断・未評価である。対応するコードは`harness/auto.js`、`harness/xbar.js`、`harness/array.js`、実行証拠は[A候補サマリー](artifacts/flowchart-root-cause-0f66f076/A-attempt-summary.json)にある。

## 原因の所在（確認事実と仮説を分離）

### 1. Circuit IRと回路理解

**確認事実:** NOC5 r2の `understanding.md` は、入力・出力Unit、VCごとのバッファ、VA、SA、Crossbar、Credit loop、共有資源の意味を記述する。Circuit IRには24のtop-level instanceと122のNetがある。回路構造が単純な処理DAGだけ、とは言えない。トップ図には共有allocator、Crossbar、反復Port Unitが存在する。

**未確認:** NOC5 r2の各記述すべてがRTLまたは一次資料で検証済みではない。IR上で分割された各register/moduleが期待するRTL資源と一対一対応するかを網羅比較していない。今回の画像だけからIR生成の論理誤りを断定しない。

### 2. Semantic AnalysisとDiagram Intent

既存の`structure.js`はfeedback、broadcast、reduction、serial pipeline、parallel、shared、mux tree、bank array、CDC、多対多などを認識する。一方で、コードコメントはcredit return、backpressure、systolic、butterfly、arbiter roleを未認識として列挙する。従って、NoCの重要な資源・制御関係を自動抽出してDiagram Intentへ渡す機能は不足していると考えられる。今回、その不足を補う計測済みSemantic IRやIntent成果物は確認できなかった。

### 3. View IRと配置計画

**確認済みアーキテクチャ:** `docs/32-view-planning.md`は配置・配線・描画engineの入力をView IRのみと定義する。`harness/model.js`の`visible()`はdata/address/bundleだけを描画対象とし、`harness/placer.js`の`edgesOf()`と`harness/structure.js`も同じpredicateで辺を作る。NoC5 r2のcontrol 102本は通常`--auto`のrank、feedback、connected、macro-group内配置へ入らない。これは偶発的なif漏れではなく、現在のView/Engine境界による設計上の制約である。

**仕様と経路の差:** `docs/35-ai-layout-plan.md`は、Layout Planで位置指定を省略した制御Net専用instanceを、control netを共有する配置済みinstanceの隣へ置き、`auto_placed.near`を記録するよう定める。`harness/planapi.js`は全top-level Netからpartnerを探してこの近接配置を行う。一方、標準`--auto`の`structuredPlan()`は制御onlyの未group instanceをheader rowへ、group memberをvisible-edgeだけによるmacro内配置へ送る。つまり制御依存の近接配置はAI Layout Plan経路にはあるが、標準自動配置経路には揃っていない。

データ辺が乏しい制御資源の扱いをViewから配置まで切り離せていないこと、加えてauto/planの異なる配置契約が孤立した資源配置につながる主要因として確認できた。画像のallocatorと制御register列の離隔はこの経路と整合する。ただしcontrol依存をauto配置へ導入した対照画像はなく、各座標への因果効果は未実験である。

配置器はlayered/topological rankとbarycenter順序を使う。この設計は直列パイプラインを表す回路では妥当な場合もあるが、意味的な共有・方角・資源中心性より可視データ依存を優先しやすい。今回の画像の主データパスが左から右の工程列に見える一因としてコード上の仕組みは存在する。ただし別配置とのmatched comparisonがないため、単独の根本原因とは確定しない。

### 4. Executor・Renderer

Rendererは汎用ブロックを矩形中心に描き、control-only関係を「Control only (wires hidden)」の文として図下部に出力する。これは回路資源本体を消すわけではないが、関係の読解を長文注釈に委ねる。現行画像では多数の隠し制御依存がフッターへ流れ、設計者が各関係を回路上で追えない。図から見た回路の説明コストを上げる実装上の原因である。

### 5. Validator・Reviewer

Aは206検査のうち必須失敗ゼロでも、未実装75、入力不足30、手動判定30があり総合BLOCKEDである。したがって「Hard GateにPASSしたので視覚品質も合格」という状態ではない。一方、今回のコマンド実行では外部モデル制限で直接作図と独立AIレビューを完了できなかった。人間視覚評価のみで自動Reviewerの有効性を主張しない。

## 原因切り分けの総括

1. **直接確認できた設計上の根本原因:** View IRだけを全下流工程へ渡す境界により、標準図で非表示の制御辺が通常の配置/構造グラフからも消える。仕様も配置engineがView IRだけを入力にするよう定めている。
2. **直接確認できた図面上の課題:** control-only関係を大量の説明文として図の末尾に羅列する。
3. **実装経路として確認できたリスク:** layered layoutが依存方向をrankへ変換し、可視データ経路を横方向の列へ並べやすい。NoC5には共有資源や反復Portの構造表現が必要だが、現行認識だけではcredit/arbiter役割が不足。
4. **未確定:** Circuit IRのresource粒度/意味の誤りが、図のflow-like外観の主要因であるか。IRからRTLへのsource traceと、同一IRの独立作図比較がまだない。

## Claudeへの実装要求（既存Issue #32を更新）

1. 描画対象NetとSemantic/Layout dependency graphを分離する。非表示control netも配置の近接・group・制御対象関連付けに保持し、rendererでのみ表示を除外する。機能している全依存関係はIRに残す。
2. NoCの`credit_return`, `backpressure`, `arbiter_role`, input/output port、VC、共有資源、反復instanceを抽出できるSemantic Analysis/Intent contractを定義する。名前ヒューリスティックだけに依存しないsource annotationと根拠追跡を用意する。
3. `layout-plan`検査を改善する。受理前に全instance coverage、ID、group hierarchy/overlap、port legalityを検証し、AIに有効ID集合を渡す。C候補の二つの失敗を回帰fixtureにする。
4. control線を非表示にする場合、長文接続表をデフォルトで図面へ焼き込まない。必要なときだけ対応表/別viewとして出す。機能資源は通常図に残し、近接配置は完全な依存グラフから計画する。
5. 対照実験は同一commit・Circuit IR・View・表示instance/net・抽象度で行う。AI枠制限が解除された後にのみB/Cを最大3案で再試行する。A/Cで同一表示条件を作れなければ比較結果をPASSにしない。
6. `--auto`と`plan-apply`の制御only resource placementを同じ構造依存契約に揃える。NoC5のAllocatorとSA→ST register関係で近接配置を実測し、表示されるdata routesのhashと接続同一性を確認する。
7. `plan-apply`の省略control-only member配置について、同じfunctional groupの残りmemberとnear partnerに対するGroup frame計算を修正する。`va`省略のREJECTED fixtureを回帰条件に含める。
8. 候補manifestに「候補実装済み」だけでなく「適用可能性判定・不適用理由」を記録する。NoCの方角別port arrayを境界IDの完全一致ではなく、仕様上のindex対応で安全に認識できるかを検討し、control broadcastの存在だけでxbar構造候補全体を抑止しない契約を定義する。Netの意味的接続は保持し、描画可能性・候補適合性・配置品質を個別に報告する。

## 残る比較と完了条件

| Goal項目 | 状態 |
|---|---|
| 既存初版root cause reportとの重複回避 | 部分: 初版を参照し、現HEADのNoC証拠のみ追記 |
| 最新Claude HEADでAを再現し画像を独立確認 | A生成・生成側の画像確認済み。専門Reviewer readback未実施。Current main `bc7a0df`の同一NoC5 r2 fixtureはPR #51でauto配置不可（画像なし）と記録されており、版間の動作差を分けて扱う |
| A/B/C同条件比較 | 未達: Bはweekly model quotaでBLOCKED、Cは保存案がExecutor拒否 |
| Cを有効Planで実行 | 未達: AI呼び出し制限中。2拒否で同じ原因の再試行停止 |
| 記号だけを変えるC実験 | 未実施 |
| 同じIRのView/階層を変えるD実験 | 部分: interfaceは生成したが実出力同一。異なる抽象度比較はない |
| control依存を保持するE対照画像 | 未実施。コード経路から原因は確認、画像による因果実験なし |
| 独立レビュー修正IRのF | 未実施。RTL照合済みGoldenなし |
| DMA2/L2C2への汎用性 | 未実施。この作業単位はNoC5の原因特定まで |
| 外部公開図の比較を現行HEADで再実施 | 未実施。本レポートは既存調査を重複させない |
| NoC5ユーザー画像の位置付け | 今回の2048×2536画像はPR #24監査で`label-split/noc5-v2-r2-after.png`と画素一致。IR fixtureは特定済みだがrun/Layout/Net-to-pixel provenanceは不足。PR #51の1536×1024別画像の所見を混同しない |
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
node harness/cli.js plan-apply examples/noc5-v2-r2 docs/analysis/artifacts/flowchart-root-cause-0f66f076/E-planapi-autoplace.json samples/goal-flowchart/E-planapi-autoplace
```

## 追加検証　Aの独立読解と採点修正

上表は初回実行時の記録。保存済みA画像（PNG SHA-256 11A77718…FA5CF4A）だけを別コンテキストの実モデルに提示し、readback.json の先頭2問と制御経路の追跡可否を質問した。CLI内のモデル呼び出しとは別の部分検証である。

| 質問 | 画像からの回答 | IRとの照合 |
|---|---|---|
| W入力フリット | rxW → W input unit、64 bit、受信端子名不明 | iuW.rx を特定できず不合格 |
| W入力valid | 両端・幅とも不明 | rxvW → iuW.rx_v、1 bit。標準図の非表示制御線なのでこのViewでは確認不能 |

Allocatorとレジスタの存在は読めたが、経由する接続は追えなかった。非表示の設問は制御Viewで再検証するまで未確認として保持する。表示範囲と設問の自動照合は未実装。

Agent Coreの採点を変更し、全接続設問で正の整数幅と両端を要求した。部分点は順位付け用に残す。端点名の大小文字は既存互換で区別しないため、大文字小文字だけが異なるIDの厳密照合は未対応。モデルの承認とMUST指摘が競合した場合は修正へ戻す。

node --test tests/readback-required.test.js と node --test tests/subagents.test.js で計7件成功。fixtureによる判定検証であり、全問の実画像承認は未達。

## 境界端子の読解実験

標準CLIで node harness/cli.js generate examples/noc5-v2-r2 runs/boundary --auto --view detail:labels=boundary を実行。境界と内部を結ぶ可視の1対1配線に内部端子IDを付ける。全線両端表示の試作ではafifoでラベル場所不足と見出し配置失敗が発生し不採用。

[新画像](artifacts/boundary-labels/preview.png) のSHA-256は5DF2BBC0DABB7D1204640C452A71D79BEB6FFCEB3EADD71C10565F0F0D5CCBF8。別コンテキストで同じ2問を画像から読解。rxW → iuW.rx 64 bit は正答に改善。非表示のvalidは依然確認不能。交差・折点はともに0を維持したが配線長2548→2893、面積790560→846450。表示条件の変更実験であり配置性能比較には使わない。下部の制御資源の孤立も残り総合BLOCKED。限定テスト tests/boundary-labels.test.js 成功。

## CSC-006 作図前の構造確認

node harness/cli.js analyze examples/noc5-v2-r2 runs/noc5-links で analysis.json の semantic_links に12群を出力。semantic-links.json がある入力では宣言した方向、端子集合、物理幅、種別、レジスタの存在を照合する。不一致時は分析を中断する。未指定の回路は未検査。通常のgenerate単独では強制しない。

W→Eの例では入力3の5 bit選択をsxrWが保持し、出力1の1 bit有効情報をgvrEが保持する。両者の添字は独立。出力VC確保はVA、転送時のcredit消費はSA、データ通過はST。隣接リンクからのcinEと上流へのcoutWを同一Netとして扱わない。

仕様とT1〜T4を参考に人手で定義した80件の接続条件が一致。モジュール定義単位であり全階層の展開数ではない。tests/semantic-links.test.js と tests/analyze.test.js の9件成功。等幅の東西入れ替え、段レジスタ欠落、credit幅誤り、旧revisionを拒否。実際の選択値、同時性、競合勝者、RTL動作は未検証。配置候補の採用判断には使用していない。
