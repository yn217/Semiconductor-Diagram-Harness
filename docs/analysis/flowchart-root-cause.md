# フローチャート化の根本原因：独立調査（初版）

調査日: 2026-12-13  
調査ブランチ: `astra/complex-evaluation` (`9e24859`)  
比較対象: GitHub `main` `8a59010`; Claude開発ブランチ `harness-v0.12-view` `7db6dc7`  
範囲: 静的コード・入力IR・既存のPNG/JSON記録を確認。全回路の再生成・全テストは実施していない。

## 結論

現時点で最も強い証拠は、**図のフローチャート的な見え方が一層だけで生じていない**ことを示す。

1. 入力例が、回路設計ではなく説明したい処理・信号経路を軸に構成されている例がある（Circuit IR／サンプル作成）。
2. 配置エンジンは表示対象のデータ・アドレスNetからDAG状の層を作り、左から右へ配置する。フィードバック辺を除いた最長路で層を決める（Layout）。
3. 制御Netは描画だけでなく、配置・構造認識に渡すNet集合からも除外される（View／配置入力）。
4. Rendererは専用記号の一部を除き、`switch`、`compute` 等も色付き矩形で描く（記号／Renderer）。
5. 現行のHard Gateと大半の自動規則は接続・幅・重なり・幾何を検査するが、「共有ハードウェア資源の関係を設計者が読めるか」「処理工程を資源に誤変換していないか」は自動判定しない（Validator／Reviewer）。

従って、配線の色や折点を直すだけでは根本解決にならない。ただし、提供されたスクリーンショットすべてについて元IR・実行記録・対象コミットまで復元できていないため、各画像の直接原因を断定する段階ではない。以下では、確認済みのコード・fixtureと、画像からの仮説を分離する。

## 1. フローチャートとハードウェア構成図の判別

フローチャートは処理順・条件分岐を主語にし、各段階を箱と矢印で並べる。ハードウェア構成図は、実在する記憶素子・演算器・MUX・仲裁器・共有資源・ポート・状態保持・階層と、それらの接続・並列性・帰還を主語にする。データ経路が実回路として直列なら直列表示は妥当であり、直列配置そのものを不合格とはしない。

論理ゲート図は機能記号・端子・論理接続を具体化する。データパス図は幅・選択・演算・保持の流れを抽象化する。動作Overlayは同じ静的構成の上に特定動作を重ねる。これらと、処理順だけを図示するフローチャートは、目的・抽象度・保持する情報を明示して区別する必要がある。

### 5段階の原因判定

| 段階 | 判定 | 根拠と確信度 |
|---|---|---|
| 1. 回路理解・Circuit IR | **寄与あり。ただしAIの回路理解失敗とは未確定。** 合成fixtureや処理経路中心の入力は、実資源・共有関係・状態・制御依存を十分に記述していない。 | H1 builderとNoC/MAC fixtureから確認。これらはRTLから抽出した回路ではないため、LLM生成段階の欠陥とは帰属できない。 |
| 2. View Planning | **制御依存の除去を確認。** `visible()` がdata/addressだけを残し、表示用wireの選別と意味・配置グラフの選別が共用される。 | `harness/model.js`、`placer.js`、`structure.js`のコード経路で確認。制御Netを隠す仕様を、構造情報まで落とす実装になっている。 |
| 3. Layout Planning | **既定配置の強い寄与を確認。** 非feedbackの有向辺から最長路rankを作り、rankごとにX列を割り当てる。共有資源・Bank array等の認識結果は候補方式の選択に使われていない。 | `harness/placer.js` と `docs/27-validator-status.md` で確認。入力が正しい場合も、処理順の列が図の第一印象を支配しやすい。 |
| 4. Executor・Renderer | **資源記号の抽象化が寄与。** `compute` / `switch`等の多くは汎用矩形。既存の配置・配線処理は経路を整えるが、資源の意味や欠落した関係は復元しない。 | `harness/render.js` の型別描画から確認。記号変更だけで原因全体が解ける証拠はなく、配置を固定した単独比較Cも未実施。 |
| 5. Validator・Reviewer | **検出の空白を確認。** 接続完全性・幅・重なり・経路長などは検査するが、表示目的と資源関係を画像から読み戻してIRに照合する品質ゲートは限定的／未実装。 | Rule Registryと `docs/27-validator-status.md` から確認。Hard Gate合格は意味的に適切な構成図であることを保証しない。 |

**総合判定:** この証拠範囲で最も直接に実装上確認できる原因は、(2)制御依存を配置グラフから落とすことと、(3)DAG rankを主軸にする既定配置である。(1)入力IRの抽象度・出所も大きく寄与するが、添付画像の元IRが揃わず、AI生成能力の問題とはまだ断定できない。(4)記号と(5)評価は問題を見えやすく、または見逃しやすくする寄与要因であり、配線色・Router重みの調整を根本修正と扱うべきではない。

## 2. 画像／入力の由来と観察

| 対象 | 確認できた証拠 | 確認結果と限界 |
|---|---|---|
| NoC “Four directional inputs” | main `8a59010` の `examples/noc/circuit.json`、`runs/astra-p2-noc-current-main-8a59010/`（IR、layout、SVG、PNG、manifest、validation） | 図は4方向RX→FIFO→中央switchまでの部分図。IR switchには4本の入力データPortだけがあり、出力Portがない。Router全体図ではなく、入力部分図であることがタイトルからしか分からない。VC、RC、VA/SA、出力port、credit loopもIRにない。生成条件は `runs/.../manifest.json` に `placement:auto` と記録。Validationは186項目中40 PASS、71未実装、30 manual、21 input_missing等でBLOCKED。 |
| L2 “partial / depth 5” | main `docs/25-h1.md`、`examples/build-h1.js`、`examples/h1/circuit.json`、`examples/h1/placement.json`、`samples/placement/h1-auto.png` / `h1-hand.png`、`docs/previews/h1-partial.svg` | H1仕様は明示的に「仮想構成」「完全な機能モデルではない」とする。Bank内tag/data/miss/refill/writeback等の各channelを一つの直列leaf pathとして生成し、親ではissue→bank→arbを接続。画像は非常に縦長の反復帯で、資源の並列関係・内部Bank機能を隠し、flow-like に見える。これはfixtureのモデル化と表示階層の影響が強い。ただし添付のL2スクリーンショットがこのH1画像そのものかは確認できない。 |
| MAC “Two parallel lanes” | main `examples/mac/circuit.json`, `examples/mac/operations.json`, `docs/previews/mac.svg` | `source` と `assumptions` はsynthetic/illustrativeを明記。RAM、FF、MACのlaneとreductionが主で、制御・選択、詳細な乗算器構造などは示されない。従って図が簡略なpipeline説明に見える一部は、入力抽象度・情報範囲の選択による。添付画像のrun metadataは未特定。 |
| AXI Crossbar / DMA2 / L2C / NOC5 | Claude branch `7db6dc7` とPR #15の例、`examples/{axi-xbar,dma2-v2,l2c-v2,noc5-v2}` | `understanding.md`と新IRがあるが、これらはmain `8a59010`には含まれない。添付画像と1:1対応するrun/PNG/IR hashは今のところ特定できない。AXI XbarではDesigner候補c1-c3の計画ファイルは存在し、コミット時ログには3案unroutableとある。 |

### Claude候補 `7db6dc7` の追加照合（P0比較）

これは最新候補の既存成果物を読み直したもので、独立に生成・検査を再実行した結果ではない。

| 回路／画像 | 同定できた情報 | 視覚上の読み取りと含意 |
|---|---|---|
| L2C-1 Detail / Indexed | [独立評価記録](../../samples/astra/l2c-review-7db6dc7/review-2026-12-13.md)、同一IRコピー、Detail/IndexedのSVG/PNG/Layout/quality/validationあり。CLIは`examples/l2c`に対し`--auto`と`--view indexed`。indexed mono画像も保存。 | DetailはBankを横一列に置き、4転送系統をそれぞれ個別配線。Bankと共有仲裁器の物理的関係は現れるが、中央通路の配線密度・幅ラベルの反復で追跡しづらい。IndexedはBank列、BundleのN×Wとmember indexを持つが、トランク交差・長経路・図面積が増加。配置差だけで「フローチャート」問題を解くのではなく、View粒度・共有資源・信号群の同時設計が必要。これは実施済みのD（同一IRでDetail/Indexedを比較）に該当する。 |
| NOC5 top `after-selected.png` | `examples/noc5-v2`は5-port/2-VC、92 netsの階層IR。画像は5行のRX→Input Unit→Crossbar→Output Unit→TXを中心とするoverview。`understanding.md`はVA/SAを独立2段構造として強調対象に指定。 | 概要図としての行構造は合理的だが、画像ではCrossbarが中央の大箱、Output RRが単一箱となり、VA/SA段・VC別状態・credit帰還が見えない。図タイトルが「Mesh router」なので、詳細設計図として読むと欠落に見える。全階層生成と階層内部図の品質は別々にレビューすべき。標準図のcontrol非表示が、見せたい資源関係も間接的に隠している。 |
| DMA2 `top.png` | PR #15のCLI sample。2-channel、16 outstandingの概要図。`samples/dma2/`には`issue/stream/retire`等のoperation PNGもある。 | Descriptor/AGU、R/B ID経路、Stream、Read/Write RR、Retireの関係を保ち、単純な一本鎖ではない。ただし複数の処理名が横方向に並び、上位overviewだけでは実機資源の内部構成は分からない。operation overlay/下位module図と合わせれば目的を定義できる。 |
| MAC `mac-auto.png` | mainのsynthetic 2-lane例。 | SRAM→FF→MAC→shared add→sum FFの直列は、このfixtureが実際に表すデータ経路として正しい。一方、詳細MAC subsystemの目標を満たす複雑度はない。資源が実在して直列なら直列図をフローチャートと呼ぶべきでなく、問題は共有・帰還・選択・状態の欠落と抽象度の不一致である。 |
| MCS1 dual-clock NoC subsystem | 7db6dc7 CLIで再生成。入力 `circuit.json` hash `49f6e354…f9e3515`、7 definitions、239 nets、root/7 child image artifacts。独立レビューと全runは [`candidate-7db6dc7/`](../../samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/) に保存。 | 古い `4b78624` のno-feasible-placementからは改善してrootと子図を生成したが、status FAIL（LAY-002 MUST 1、SHOULD 3、66 unimplemented）。rootは数個の巨大な階層block＋長いwraparound接続で、overviewと内部図の役割が明示されない。NOC3は実資源が存在する一方、横長な反復selector/queue/crossbarとcontrol-only footerが支配。内部図はflowchart風に見え得るが、見え方の一因はcontrol View filteringと箱集約であり、信号方向だけでなくView/abstractionが原因。operations.jsonが空のため動作図未作成。 |

この追加確認により、前節の「添付画像と完全な生成記録がない」という限界は変わらないが、候補版の評価PNG・入力はPR内のAstra archiveで特定できる例がある。個々のユーザー添付画像とのSHA256対応は依然として未確認。

**注意:** mainのNOC例、H1例、MAC例は合成fixtureであり、実設計RTLの自動抽出結果ではない。そこに現れる簡略化を直ちに「LLMのCircuit IR生成能力」と解釈してはならない。逆に、実務品質の複雑回路を代表するGoldenとして扱うこともできない。

## 3. 層別の原因と根拠

| 層 | 確認済み事実 | 原因判定 |
|---|---|---|
| 回路理解／Circuit IR | main NOCとMACのsource/assumptionsはsynthetic。H1 builderは信号channelごとの直列パスを構成。H1はissue、bank、arbの間の幅変換や共有動作の詳細モデルではない。 | **高確度（作例に限る）:** 入力に書かれていない資源・仲裁・選択・状態は、配置器が正しく復元できない。生成例の不十分さをIR生成AIに帰属させる証拠はない。 |
| IRスキーマ／意味 | `docs/16-data-schema-spec.md` はInstanceのtype、ports、nets、groups等を定義する一方、resource role/protocol operation/shared ownershipや、概念上のprocessing stageと物理資源を区別する意味モデルは限定的。H1の `type` はmemory/register/compute/fifo等の基本区分。 | **有力仮説:** Graphの形は保持しても、そのノードがどのRTL資源で、どの機能を共有するかを十分強制できない。 |
| View／制御接続 | `harness/model.js` の `visible(net)` はdata/addressのみ。`harness/placer.js` の `edgesOf()` もvisibleを使い、`structure.js`も同様。 | **確認済みの構造的欠落:** control Netは表示だけでなく配置・構造認識のグラフからも消える。制御専用資源は孤立扱いとなりheaderに移される場合がある。制御線を隠す要件と、資源の意味関係を捨てる実装が混同されている。 |
| Layout Planning／placer | `harness/placer.js` はvisibleな非feedback辺から有向層を構成し、層の順にx列を割り当て、層内重心法と端子整列でy位置を決める。 | **高確度（既定自動配置）:** 処理順を視覚的に強く表す力学が組み込まれている。共有・bank・入出力方向を認識する構造解析は存在するが、main `docs/27-validator-status.md` は構造認識を現状layout strategyに使わないと記す。 |
| 配線最適化 | `docs/28-placement-engine.md` と `harness/auto.js` はwire length、bend、crossing、area等の目的関数/候補探索を説明。 | **副次要因:** 配線・幾何の改善は読みやすさの一部だが、誤ったresource graphやrank制約を修正しない。 |
| 記号／Renderer | `harness/render.js` は一般ノードを矩形描画し、memory/fifo/moduleに内枠等を付ける。専用回路記号は `n.gate` の一部に限定され、`switch`や`compute`が資源機能別の専用記号とは限らない。 | **確認済み:** 箱と矢印の見た目を強めるが、単独では主因でない。むしろMUX/arbiter/crossbar等を抽象箱のまま描くと理解材料が減る。 |
| Skill | repo `skills/architecture-diagram/SKILL.md` とAGENTS/docsには「処理順のために資源を直列化しない」「no flowchart」等がある。 | **確認済み:** ルールは存在するが、入力fixtureとlayout codeが強制しない。指示を足すだけでは実装結果に反映された保証がない。 |
| Validator／Reviewer | Hard Gateは描画接続のIR一致、短絡、衝突等を主に判定。`docs/27-validator-status.md` に意味的な多くの手動・未実装規則が残る。NOC runはBLOCKED。 | **確認済み:** 接続正常・幾何品質と、図がどの回路資源を意味しているかの読解品質は別問題。現状の検査はフローチャート性を不合格にするものではない。 |

### L2の指摘別仮説

- Tag/Data、Miss/Refill/Writebackが横列に見える: H1 fixtureでは異なるchannelを同じ7-port bank module内に並べ、親で独立Netを対応付ける。情報はあるが、並列アクセス・way選択・write arbitration等の関係を見せるネットワークではない。
- Issue/Arbiterが巨大に見える: H1のrootには文字ラベル付きswitch型資源が各1個ある。実装内部の具体的port数に応じた内部回路ではなく、抽象の共有端点として描画される。実際のハードウェアがこの抽象度でよいかは設計意図次第。
- Bank 2/3などの折畳み空白: mainのH1文書には、collapsed instance縮小・階層横断の協調配置が未実装と記録される。該当画像のlayout JSON未特定のため当該空白への直接因果は未確定。
- 過剰な階層枠: H1は複数のwrap階層（lookup/arrays/tag等）を実際のModuleとして生成。仕様上の階層はあるが、視覚的に全階層を同時に枠描画することが適切かは別のView決定。

## 4. 原因切り分け実験 A–F

| 実験 | 状態 | 証拠／結果 | 次の有効な実験 |
|---|---|---|---|
| A 現行IR＋現行配置 | 実施済（既存成果物＋MCS1 targeted recheck） | main NoC/H1とClaude `7db6dc7` のL2C Detail、NOC5、DMA2画像を確認。MCS1は7db6dc7 CLIで再生成し、hash/全階層/validation/PNGを保存。L2C詳細比較は`../../samples/astra/l2c-review-7db6dc7/`、MCS1レビューは`../../samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/`。 | 添付画像ごとのハッシュ・run manifestと対応づけ、同一commitで必要例を再生成する。 |
| B 現行IR＋AI直接配置 | 部分実施 | mainにDesigner直接配置機能なし。Claude branchにはLayout Plan契約があり、AXI Designer候補c1-c3は生成されたが、保存ログで3案unroutable。これは計画→Executor経路の失敗で、同一IRの成功画像比較ではない。 | 同一IR・同一viewのrender成功候補を作り、plan/Executorの差分を記録。 |
| C 現行IR＋別記号/描画 | 未実施（色のみ部分比較） | indexed color/monoは同一回路の配色比較だが、symbol mapのみを変えた実験ではない。Rendererの矩形偏重はコードから確認。 | L2/NoC同じIR・Layoutのままsymbol mapのみ差し替え、接続・寸法・配置固定で比較。 |
| D 現行IR＋別View/階層 | 実施済（View比較、階層比較は不足） | Claude L2C-1のDetail/Indexedは同一IRでPNG/SVG/Layout/quality reportを保存。IndexedはDetailよりbendは減るが、交差・長さ・面積は悪化し、Hard Gateは両方FAIL。折畳み階層については同一IR/manifest hash付きの完全な比較を未特定。 | 同一IRのBase/expanded/collapsed Viewを保存し、collapse枠の実寸と内部詳細の発見性を比較。 |
| E 制御依存をLayoutへ保持 | 未実施（コード上の欠落を2版で確認） | main `8a59010`とClaude `7db6dc7`双方で`visible`はdata/address/(View IRのbundle)のみ。control NetはCircuit/Projected IRに残っていても`edgesOf`および構造認識の入力から除外。画像比較は未実施。 | semantic/control graphを保ったままrendererだけwireをfilterする候補を別ブランチで比較。ただし今回の調査では実装しない。 |
| F 独立レビュー済み修正IR＋同じ作図 | 未実施 | H1は仕様上限定fixture。Claude L2C2/NOC5は新しいunderstanding/IRだが、RTL検証のない仮定があり、独立修正Goldenと同義ではない。 | RTL/一次資料で独立確認し、資源・接続差分をレビューしたGolden IRを用意してAと同一rendererで比較。 |

**原因切り分け上の要点:** Aの入力Graphが期待構成から異なる場合、A–Eで配置のみ変えても回路知識の不足は評価できない。Fは意味IRの修正を含むので、Aと同一IRの幾何比較とは別枠で評価する。

## 5. 外部の公開図との比較

以下は図面のライセンス取り込みではなく、構造表現を比較する参照。高位アーキテクチャ図、バックエンド構成図、NoCマイクロアーキテクチャ図は抽象度が異なるため、単純に見た目を模倣しない。

- OpenPiton論文のシステム図はtile、cache、DRAM、memory controller、NoCの接続関係を高位で示し、別図でL2 cache内部を説明する。システム接続と内部構造を1枚に混ぜず、階層の表示目的を分ける参考になる。[OpenPiton paper](https://mmatl.github.io/files/2016-open-piton.pdf)
- XiangShanのBackend overviewはDecode/Rename/Dispatch/Schedule/Issue/Execute/Writeback/RetireとROB等を設計資料内で説明する。処理段を示しながら、ROB、Issue Queue、RegFile、Function Unitsなど実資源名を保持する点が比較対象。[XiangShan Backend design](https://docs.xiangshan.cc/projects/design/en/kunminghu-v3/backend/)
- NoC router論文はinput buffers、VC allocator、switch allocator、crossbarとcredit/flow-controlの責務を別資源として説明する。四入力を中央switchに束ねた図は、これらの内部関係を表現するrouter図とは目的範囲が異なる。[NoC router architecture paper](https://www.mdpi.com/2079-9268/9/1/11)
- AMD AXI Interconnect Product Guideはcore diagramを通じてAXI interconnectの構成を提示する公式資料。図が高位interface図か内部設計図かを明示して比較する。[AMD PG059](https://docs.amd.com/r/en-US/axi_interconnect/Product-Specification?contentId=wMj6Va6m5pILqykkO0Y4PQ)

参照図の用途・表示範囲は当該文書の説明を基に記録した。図面のデータ抽出・再利用はしていない。

## 6. 根本改善要求の優先順位

1. **P0: 回路理解とIRの出所を識別する。** AI生成IR、RTL/論文検証済みIR、fixtureを別ラベルにする。各Instanceに実資源role/source_ref、Netにmeaning/parallelism/control-dependency、共有関係とstate retentionを持たせ、understanding→IRの対応・不足・仮定を検査可能にする。処理概念を物理資源として生成する前に、RTL module/instance/register/memory/operator/mux/arbiter/controllerのどれか明示する。
2. **P0: 制御依存をgraphから消さない。** Viewは表示Net集合と配置・意味解析用全Net集合を分ける。隠れたcontrol netもMUX/Arbiter/Schedulerの位置・resource relation・group決定に利用可能にする。制御線非表示を資源・関係の消失にしない。
3. **P0: Layout rankの支配を抑える。** DAG最長路で作る列を既定真実にせず、主要資源、bank array、shared resource、feedback、fan-in/out、物理近接、端子・route channelを使った異なるfloorplan候補を生成する。Graph structure recognitionの結果を配置方針へ接続し、構造別候補がどう選ばれたかログに残す。
4. **P1: 表示Viewを複数の設計目的に分ける。** System context、functional datapath、internal detail、control/operation overlay、RTL hierarchyを切替可能にし、表示レベルと含まれる/畳まれる資源数を明記。階層枠はresource roleを補助する時だけ表示する。
5. **P1: Symbol libraryを役割と端子形状に結ぶ。** MUX/DEMUX、Arbiter、Crossbar、RAM、FIFO、Comparator、Adder/Multiplier、Registerの記号とport semanticsを型別に定義。generic boxは明示的な抽象ブロックとしてラベルし、内部構造を示すと誤認させない。
6. **P0: 意味と読解を独立レビューする。** 画像のみのReviewerに実資源・共有・並列・feedback・bank index・Net endpointを読み取らせ、IRと照合して誤答を記録。Crossing/bend/area scoreやHard Gate PASSを、hardware-diagram品質PASSの代理にしない。

受入条件: 同一仕様について (a) fixture/AI/RTL由来が明確、(b) 資源・接続・非表示制御依存を保持、(c) 複数の構造的floorplanを同一IRから比較、(d) 画像のみReviewerが主要共有・並列・帰還を正しくreadback、(e) review指摘に応じて配置レベルを戻して再計画、を確認する。個別図への座標埋込みだけで合格にしない。

## 7. 再現情報と未確認事項

- main NOC run: `node harness/cli.js generate examples/noc runs/astra-p2-noc-current-main-8a59010 --auto`（記録済み成果物、再実行はしていない）。Git revision `8a59010`; outputに `circuit.json`, `layout.json`, `placement.json`, `structure.json`, `manifest.json`, `preview.png`, `validation.json`あり。
- H1比較画像: `samples/placement/h1-auto.png`, `h1-hand.png`; source `examples/h1/circuit.json`, `placement.json`; generator `examples/build-h1.js`; 本調査中に再生成していない。
- Claude candidate P0 L2C-1: `../../samples/astra/l2c-review-7db6dc7/`（PR #24）。CLI command とinput copyは隣接する`review-2026-12-13.md`にあり。Detail/Indexed双方はBLOCKED、視覚不合格。7db6dc7の後続コミットで作られた`after-indexed.png`（コミット46f45af）は配色変更用の追補で、P0 archiveのrun outputsと同じartifactとはみなさない。
- Claude candidate overview PNG: `../../samples/dma2/{top,issue,stream,retire}.png` と `../../samples/noc5/after-selected.png` (NOC5 selected after `bd329f`, source commit `examples/noc5-v2`). PNGを見た。これらに対応する完全なrun manifestはsamplesディレクトリに残っていない。`samples/noc5/before-no-feasible-placement.txt` は失敗ログ。
- MCS1 latest-candidate recheck: engine `7db6dc7`, input hash `49f6e354…f9e3515`, command/metrics/independent PNG readback in `../../samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/independent-review.md`. Rendered hierarchy but failed `LAY-002` and three SHOULD rules; current run is distinct from the earlier no-feasible-placement at `4b78624`.
- MAC: `../../samples/placement/mac-auto.png`; main fixture `examples/mac`. 最新Claude 7dbで実行した複雑Vector/MAC/Gateのrun別レビューは`../../samples/astra/p0-vector-mac-gates-7db6dc7/`にある。
- 公開資料: 上記リンク。OpenPiton/XiangShan/NoC/AMD資料は抽象度と目的を記録。画像のピクセル単位指標は測定していない。
- 未確認: 添付3画像の各SHA256、生成commit、manifest、IR hash、View/operation選択、実行CLI、Renderer版。Claude branch新4作例の生成run記録とReviewer readbackの完全な紐付け。実RTLとの回路接続照合。
- 検査: フルテストは未実行。静的コードと既存画像/JSONを限定確認。実装変更なし。

## 8. ClaudeへのIssue要求

実装追跡Issue: [#32](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/32)。まず (1) 全Net意味グラフをView filteringから独立させる設計、(2) 構造解析をLayout candidate generationにつなぐ契約、(3) resource-roleを含むIR source traceability、(4) image-only reviewer readbackとIR照合、の実装案と互換影響を合意する。配置・配線の重み調整や個別L2座標編集は、この根本層の計画後に評価する。

## 9. Diagram Planning / AI直接作図の追加実験（2026-12-13）

開始時にGitHubで確認した調整状況: Issue #32はopenで、この分析に対する実装要求として全Net意味graph保持、構造的に異なるfloorplan比較、fixture/AI/RTL由来区別、image-only readback、L2以外への再現を受入条件にしている。PR #33（Agent Core仕様）とIssue #34もopenで、いずれも仕様/実装未完了。PR #33はCircuit Understanding Gateと自律再計画を要求するが、Diagram Planningをplacement APIへ結ぶ汎用View/constraint schemaはまだ独立の受入対象ではないため、Issue #32との統合が必要。

### 同一L2C-1 Circuit IRに対する方式比較

入力は `samples/results/L2C/circuit.json`、revision `L2C-1`、SHA-256 `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3`。以下は同一モジュール階層とNet集合を基準にした調査だが、図面目的・表示抽象度が違う比較は品質の優劣を決める同条件ベイクオフではない。

| 方式 | 実験 | 正確性証跡 | 画像レビュー／結果 | 何を切り分けたか |
|---|---|---|---|---|
| 現行Engine自動配置 | top-level 14 resource / 22 Netを `--auto` 生成 | 21候補はすべて画像描画前に失敗。主に`cmd1`/`cmd3`のroute失敗、一候補で`ret`/`mem`の重なり。 | 比較画像なし。良し悪しの視覚判定は不可能。 | 現行配置・配線パイプラインがこの複雑な接続を実行可能な配置にできない事実。処理順が見た目をどう作るかはこのrunだけでは評価不能。 |
| Diagram Planを先に書き、CodexがSVG描画 | top-level overview。14資源、22 Netを4 indexed family＋6 singletonで表現。 | 22/22 NetをMember mapで一対一対応。Bundleは表示上の抽象で、電気的分岐ではない。 | 独立画像のみレビューは「概要図として条件付き受入」。Request/RefillはArray境界で止まり、Bank側portの接続は対応表を読む必要あり。詳細図としては不合格。 | 表示抽象度を選ぶ工程で線の過密を減らせる。ただし完全な個別接続図の代替ではなく、トップ階層の接続を読むには表を併読する必要がある。 |
| Circuit IRから直接SVGを記述 | Bank module内の9 instances / 19 Nets、ReadHit/ReadMissRefill/DirtyEviction overlay | endpoint IDの全数対応、直交経路、宣言したinstance境界へのterminal座標を検査。これはID・座標検査のみで、短絡なし、端子順、RTL/プロトコル正確性の証明ではない。 | 更新後画像を別の画像専用Reviewerが確認。条件付き受入の説明図草案だが、fillとrefill/returnが交差し接続有無が曖昧。`@rsp`/`@cmd`は名前付きだが行先は図外。設計用として不合格。 | 手で表現と幾何を決めても19 Netの一覧描画だけでは読解性を得られない。直接SVGの利点・汎用性も未証明。 |
| AI構想＋現行Engine実行（Hybrid） | top-levelの同じPlan v2をproduction CLI/placementへ渡す | Plan内のbundle semantics、scope、symbol evidenceはplacement schema/APIの入力契約にない。CLIはDiagram Planを受け取らず、View bundleを保持する実行モデルもない。 | validな同目的・同表示のEngine画像を生成できず、視覚比較不能。 | Planが自然言語やJSONにあるだけではEngineの配置構想へ届かない。plan→placementの実行adapterが未実装。 |

再現コマンド、候補画像、review、source auditは [`samples/astra/l2-diagram-planning/`](../../samples/astra/l2-diagram-planning/) に保存した。比較の詳細は [`comparison-v2.md`](../../samples/astra/l2-diagram-planning/comparison-v2.md)、直接描画Bankのレビューは [`detail-v1-review.md`](../../samples/astra/l2-diagram-planning/detail-v1-review.md) を参照。

### 結果の解釈

この実験で「AIが回路図を設計できる」とは結論しない。直接図はLLMが作図意図と座標を記述した候補だが、既存Agent Coreの自律実行ログではなく、固定座標・固定pathを含むCodex作成スクリプトである。Engine候補は画像を出さず、overviewとBank detailは目的・抽象度が異なるため、3方式の見た目を同じ問題の勝者選定として比較できない。

ただし、次の境界は実証された。

1. `Circuit IR → placement → router`だけでは、同じNet集合をどの階層/抽象度で見せるか表現できない。Diagram Planningが担うべき「誰に何を伝え、何をbundleまたは展開するか」がproduction APIに接続されていない。
2. 直接描画でも回路要素を矩形化しNetを各pathとして列挙するだけなら、作図者側に表現選択・資源関係・route corridorの同時設計が必要。座標自由度だけでフローチャート的な発想は消えない。
3. topology bijectionは図面の読みやすさや回路意図の正しさを保証しない。画像のみReviewerが読み取ったendpoint/共有/並列/feedbackを、IRから独立に照合する品質段階が引き続き必要。
4. control wire非表示と制御依存の消去を分離する根本要求は、現行 `visible()` がdata/addressのみを返し、placer/structureがそのフィルタを使うコードからも確認できる。隠したcontrol依存をfloorplanへ入れる対照画像はまだ作っておらず、視覚効果の因果実験は未完了。

### 5段階原因の更新判定

| 段階 | 現在の証拠 | 判定 |
|---|---|---|
| 1 Circuit IR | synthetic fixtureの限界、source/assumption不足、resourcesとprocessing conceptsの混同可能性は確認済み。L2C-1についてはNet経路の正誤を独立したRTL/仕様Goldenと照合していない。 | **問題候補、原因帰属は未確定。** 仕様/RTL出典付きGoldenと、AI理解結果の独立回路レビューが必要。 |
| 2 View Planning | production pathに目的・抽象度・bundle member mapping・detail drilldownの契約がない。直接planは概念を保持できるがproduction engineに渡せない。 | **Diagram Planning欠落を確認。** View選択が処理順配置と分離されていない。 |
| 3 Layout Planning | control依存除去、DAG longest-rank列、構造認識結果未使用をコードで確認。 | **直接的な実装原因として最も強い。** 構造の異なるcandidate生成・選択が必要。 |
| 4 Executor/Renderer | EngineはPlanを受けず、generic switch/computeは矩形寄り。直接SVG候補もroute交差・外部port visibilityに失敗。 | **制約要因だが単独原因ではない。** 直接描画もplanning qualityなしでは十分でない。 |
| 5 Validator/Reviewer | endpoint対応やHard Gateはreadback可読性と表現抽象度を検査しない。独立画像reviewでは今回も残留問題を指摘。 | **品質合格の検出漏れを確認。** connectivity PASSとdiagram usabilityを別statusにすべき。 |

### 次に必要な比較実験

- 同一IR・同一view・同一scopeで、(A)現行Engine、(B)表現方法を選ぶDiagram Plan＋固定座標の直接Executor、(C)同Planを受け取るproduction Engine adapterを比較する。各方式でrender可能な場合のみ、画像品質を比較する。失敗前のEngine candidateは視覚比較に混ぜない。
- 固定座標を使わず、Bank array/共有resource anchor/route zone/端子方向の**相対制約**だけでL2とDMAまたはNoCを構想し、同じplan executorが扱えるか試す。L2専用座標や回路名に基づく分岐を入れない。
- 既存Net graphを固定したまま、symbol mapだけを変えるC実験、同じlayoutでcontrol依存をsemantic graphに戻すE実験、目的の違うoverview/detail/operationのView実験を個別に行い、IR・View・Layout・Renderer要因を混ぜない。
- Reviewerには画像だけを渡し、主要resource・共有・bank index・parallelism・feedback・外部endpointを読み戻させる。別工程でreadbackをCircuit IR/仕様と照合する。

これらは未実施であり、今回の直接描画結果をもって汎用Diagram Architect、Visual Planner、production planning supportが存在すると扱わない。

## 10. 座標なしDiagram Planの横断契約チェック（2026-12-13）

前節の次の実験として、同じ形式の宣言PlanをL2、DMA、NoCに作成し、ソースIR参照を検証した。契約と手順は [`samples/astra/diagram-planning-contract/`](../../samples/astra/diagram-planning-contract/) に保存している。

| Circuit | 構造意図 | IRとの対応検査 | 描画 |
|---|---|---|---|
| L2C | 14資源、4-bank反復配列、4種類のindexed interface、shared memory/response resource、相対的な機能Group/配線領域 | 22/22 Netを重複なしで表現。bundle memberのBank index、source/sink、widthをL2C-1 IRから解決。 | 未実行 |
| DMA2 | 18資源、2並列channel、5種類の反復資源、shared read/write fabric、channel単位の個別interface | 20/20 Netを重複なしで表現。ticketの2 sink、channel index、widthをDMA2-1 IRから解決。2本のrelease control Netはhidden semanticとして保持。 | 未実行 |
| NoC5 | 14資源、N/E/S/W/Localの5 input/output unit、共有VA/SA/Crossbar、外部boundary-port group | 92/92 Netを重複なしで表現。20 data Netを4 indexed family、72 control Netをhidden semanticで保持。方向index、端点、幅をnoc5v2-1 IRから解決。 | 未実行 |

三つのPlanはx/y座標を持たず、同じJSON Schemaと検査コードで `PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY` となった。Index検査はmemberが接続する**すべての**反復配列endpointとboundary group endpointに適用し、外部endpointはhidden controlを含む全Netでport direction/kind/widthと照合する。これは「同じ宣言契約を三種類のfixtureへ適用し、Net同一性・端点・幅・index・外部境界portを保持できる」という限定的な証拠である。構造上の関係や`layout_intent`が妥当か、配置可能か、図が読みやすくなるかは検査していない。資源roleもfixture名/portに基づく記述で、RTL/protocol確認ではない。

この結果はIssue #32 Acceptanceの「個別座標なしでL2と別回路に再現」のPlan schema段階を部分的に満たす。一方、同Issueの「構造的に異なるfloorplanを生成・比較」「production Hard Gateと独立画像readback」は未達のまま。production CLIにPlan inputがなく、今回作成したPlanをplacement、pin assignment、router、rendererへ渡せていない。よって、前節の直接作図候補と合わせても、AI構想＋Engine方式の成功や汎用性は証明していない。

再現コマンド: `node samples/astra/diagram-planning-contract/validate-plans.mjs`。結果は [`artifacts/relative-plan-validation.json`](../../samples/astra/diagram-planning-contract/artifacts/relative-plan-validation.json)。

## 11. VMAC8描画後のNet経路照合（2026-12-13）

最新のVMAC8候補 `candidate-245352e-r3` について、Circuit IRのNet端点と生成 `layout.json` のroute sink/端点座標を個別に照合した。これは画像から電気接続を推測する検査ではなく、描画レイアウトがIRのデータNet endpointを保持しているかを調べる限定監査である。

| 検査 | 結果 |
|---|---:|
| Circuit IR data Net | 67 |
| 期待される独立route segment（fanout sinkごと） | 82 |
| layout.json route segment | 82 |
| route endpoint座標不一致・欠落 | 0 |
| datapath viewで非表示のcontrol Net | 3 (`lane_enable`, `bank_select`, `acc_clear`) |

fanout Netはsinkのinstance/port IDとroute終点を、単一sink Netは両端のport座標を照合した。外部boundary portは`boundary_<port-id>.<port-id>`の座標キーに解決した。結果として、この成果物について**電気接続の欠落・誤接続は再現できなかった**。従って、視覚上の交差・追跡困難を接続不良と断定しない。3本のcontrol Netが表示されないのはこのdatapath viewの可視化方針であり、Circuit IRから消えたわけではない。ただし、それらの依存関係が配置にどう反映されているかは、この照合だけでは分からない。

画像評価の不合格は別に残る。独立レビュー記録どおり17 crossing、83 bends、route length 14,079 px、`weight_broadcast>mul1.weight`の158 px対126 px detour、反復lane score 0であり、特に共有係数配布と右側のreduction/feedbackが追いにくい。この実験は「現行描画に接続欠陥がある」という主張を支持せず、「トポロジーを保っても図の構想・配置・配線が読みにくさを生む」という原因候補を強める。

再現入力: `samples/astra/complex-vector-mac/artifacts/candidate-245352e-r3/circuit.json` と `layout.json`。集計はNode.jsでNetごとのroute数・sink ID・port座標を照合した。固定スクリプト化・自動回帰化は未実施。なお、これは合成VMAC8 fixtureの自己整合性検査であり、RTLや独立Goldenに対する回路意味の正確性を証明しない。

## 12. L2Cの回路意味と記号意味の欠落を照合（2026-12-13）

L2Cの `spec.md`、Circuit IR、production symbol rendererを照合した。これは「IRが既に単なる処理工程列なのか」という仮説を確認するためのソース監査である。

| 資源 | 仕様上の役割 | Circuit IR表現 | 現行記号選択 |
|---|---|---|---|
| `issue` / Bank dispatch | 2要求元から4 Bankへ配分。同じBankへの競合はround-robinで保留 | `type: switch`、2 data input・4 data output。競合制御の信号・状態はtop-level IRに明示なし | `switch`用の汎用矩形 |
| `reply` / Response | 4 Bankの応答を2要求元へ選択。同じ要求元への競合を調停 | `type: switch`、4 data input・2 data output。調停方針は仕様文にあるが、IR instanceに明示なし | `switch`用の汎用矩形 |
| `mem` / Memory arb | 4 Bankの560-bit要求から1 packet/cycleを選択 | `type: switch`、4 data input・1 data output。仲裁意味やポリシーはIR instanceに明示なし | `switch`用の汎用矩形 |
| `fill` / Fill demux | 520-bit refillをBankごとに分配 | `type: switch`、1 data input・4 data output | `switch`用の汎用矩形 |

確認したコードでは `harness/render.js` の `symbol()` がgate以外の資源を `n.type` の色で塗った矩形として描く。Arbiter、Demux、MUX、Switchの形状を識別する分岐はない。`harness/gates.js` も `DFF` と `SEL` 等のgate記法が中心で、一般Circuit IR上の資源意味を象徴記号へ渡す仕組みではない。従って、この例のフローチャート感を「IRが処理列にしかなっていない」とだけ説明するのは誤りである。IRには共有資源、Bank反復、fanout/merge関係がある。しかし、異なる機能を同一の `switch` 型へ潰し、描画時にも矩形へ収束させる表現情報の不足が確認できた。

同時に、仕様から記号を見た目で推測してはならない点も明らかになった。`issue`/`reply`/`mem` は仕様では調停動作を持つが、IRのポートだけでは固定優先/round-robin等の動作、grant/hold、内部状態が十分に表現されない。`fill` はポート数からDemux相当のfanoutを推測できるが、それでも選択条件やvalid配布は明示されない。ゆえに、rendererが名前だけからArbiter/MUX/Demuxを描き分ける変更は不正確になり得る。

### この監査から必要となる汎用契約

- Circuit IRに、物理資源種別（例：round-robin arbiter、demux、mux、crossbar、queue、RAM）と、その根拠・確度を保持する。`switch`のような広義typeだけをsymbol意味の根拠にしない。
- 回路動作の決定的な意味（arbitration policy、選択/分配規則、状態保持、共有、並列動作）と、図上のsymbol semanticを別フィールドにする。未指定は未指定として可視化する。
- Diagram Planは各表示対象について「実資源を表示」「配列を集約」「機能Groupとして括る」「detailへ展開」のどれかを明示し、group/array symbolが隠すIR memberとNetを可逆に対応付ける。
- Symbol rendererはsemantic classと根拠に基づき形状・端子グループを選び、未検証の資源に特定回路記号を割り当てず、明示的なunknown/abstract表示を使う。
- 受入では image-only readbackだけでなく、読戻した資源クラス・共有関係・配列index・Net対応を元IRと照合する。Overviewと展開図の責務を別に評価する。

この結果は「Circuit IRの生成品質が十分」という意味ではない。`spec.md`を元にこのIRを作ったagent/手順・ログは今回特定しておらず、`switch` typeへの集約がIR生成時に起きたのか、fixtureのモデル制約で起きたのかは未確定。従って原因は**IR schema/meaning loss と generic renderer の組合せ**まで確認、生成過程の帰属は未確認、と判定する。再現・参照箇所は `samples/results/L2C/spec.md`、`samples/results/L2C/circuit.json`（ids `issue`, `reply`, `mem`, `fill`）、`harness/render.js` の `symbol()`、`harness/gates.js` の `symbolPlan()`/`gateSymbol()`。

### 他fixtureへの波及確認

同じIR `type: switch` の過負荷はL2固有ではない。DMA2 topにも `Read RR`/`Write RR`（仲裁）と `R ID`/`B ID`（ID steering）が同じ型で存在する。NoC5の `Crossbar 5x5` も `switch` 型で、同一の汎用矩形描画へ到達する。3 fixtureのtop-levelでswitch型はL2C 4/14、DMA2 4/18、NoC5 1/14。これは各回路仕様全体に対する網羅調査ではなく、比較用top fixture内の数である。機能の異なる仲裁・steering・crossbar・分配資源が一つのtype/renderer branchへ流れるため、L2専用座標修正ではなく、IRのsemantic classとevidence付きsymbol/view contractを汎用化する必要がある。DMA2の仕様根拠は `samples/results/DMA2/spec.md`、NoC5の設計前提は `samples/astra/noc5-7db6dc7/artifacts/top/circuit.json` の `source`/`assumptions` にあるが、こちらはresearch-based synthetic fixtureである。

## 13. Gate SIMD8 slice scaling probe（2026-12-13）

P0のgate-level評価について、既存のpruned-slice診断を新しい出力先で再実行した。再現コマンドは `node samples/astra/gate-simd8/probe-pruned-slices.mjs samples/astra/gate-simd8/artifacts/slice-scale-probe-final-994c93f`、実行Engine commitは `994c93f12e1119fbffc6cfd47d02c25c71ddde2b`。fixtureはsyntheticでRTL確認済みではない。

| bit-slice数 | instance / Net | 描画 | 結果 |
|---:|---:|---|---|
| 1 | 16 / 18 | SVG・PNGあり | FAIL。RT-006 MUST（`a_in0`/`b_in0`、`a_q0`/`b_q0`の端子近傍干渉）。186規則中38 pass、69 unimplemented、29 manual、21 input_missing等。 |
| 2 | 30 / 34 | なし | 自動配置不可。複数candidateで`a_q0`または`b_in0`のroute失敗、`b_q0`のlabel space不足も発生。 |
| 4 | 58 / 66 | なし | 自動配置不可。2-sliceと同種の`a_q0`/`b_in0` route失敗。 |
| 8 | 114 / 130 | なし | 自動配置不可。8-bit元設計は画像を出せず、独立画像レビューに進めない。 |

1-sliceの独立image-only reviewは「単一slice datapath図としてConditional PASS」。FF・AND/OR/XOR/INV・MUXと概略段順は読めるが、最終registerの`FF?`表記とcontrol wire非表示によるMUX select経路の不可視が残る。表示範囲とタイトルは修正版で1-sliceに一致する。レビューは [`one-slice-review.md`](../../samples/astra/gate-simd8/artifacts/slice-scale-eval-994c93f/one-slice-review.md)、画像は [`one-slice.png`](../../samples/astra/gate-simd8/artifacts/slice-scale-eval-994c93f/one-slice.png)。機械結果は [`summary.json`](../../samples/astra/gate-simd8/artifacts/slice-scale-eval-994c93f/summary.json)。

旧2/4-slice入力には、`Launch.a1`、`Sink.y1`など接続先portを削除した後もNet端点が残る不整合があった。これはprobe変換側の入力破損であり、ハーネス障害の証拠には使えない。scriptを修正し、slice数に合わせてLaunch/Sinkのportも絞る、タイトルへ表示slice数を反映、出力先の引数指定と既存出力拒否、実Git commit記録、出力衝突時に古いvalidationを読まない処理を追加した。修正版入力は端点構造上well-formedで、2/4/8-sliceはその後の配置・配線段階で失敗した。

### 原因分離の結論と限界

- 旧2/4-sliceの`missing or reused port`はpruner起因。ハーネスの性能評価には利用しない。
- 修正後の2/4/8-slice route failureは現在の自動配置・配線経路の限界を示す。ただし、その原因がnetlistの交差構造、pin assignment、placement、routerのどれかはこのdiagnosticだけでは切り分けていない。
- 1-sliceのみ視覚レビュー可能だが、8-bit全体の図品質は未評価。P0のGate評価は未完了であり、このprobeを合格サンプル、RTL正確性、実用ALU図として扱わない。

### Router失敗の隔離計測

配置とRouterの失敗を分けるため、`samples/astra/gate-simd8/diagnose-router-rejections.mjs`でEngine一式を別ディレクトリへコピーし、コピー内の`findRoute()`だけに候補棄却カウンタを挿入して2-slice/8-sliceを再実行した。production sourceへの変更はない。詳細ログ・再現コマンドは [`router-rejection-eval-e802bd1/`](../../samples/astra/gate-simd8/artifacts/router-rejection-eval-e802bd1/) に保存した。

| bit-slice | 検査対象failed route calls | route候補 | obstacle棄却 | crossing余裕棄却 | 同方向wire重複 | 短segment |
|---:|---:|---:|---:|---:|---:|---:|
| 2 | 18 | 16,400 | 11,286 (68.8%) | 2,469 (15.1%) | 1,405 (8.6%) | 1,099 (6.7%) |
| 8 | 20 | 20,795 | 16,067 (77.3%) | 2,150 (10.3%) | 1,420 (6.8%) | 1,136 (5.5%) |

対象routeは`a_q0`、`b_in0`、`b_in1`。自動配置candidate summaryは`a_q0`/`b_in0`/`b_in1`のroute失敗と`b_q0`のlabel-space失敗を報告する。各candidate routeの棄却は上記のいずれかに分類され、obstacle collisionが最大要因だった。2-sliceで最大53件、8-sliceで最大80件のoccupancy wire entry（group境界予約を含む）がroute searchに存在し、obstacle数はそれぞれ30、114だった。

コードでは`structuredPlan()`がgroup・layer・pin alignmentを含む配置を作った後、`layout()`が逐次`findRoute()`を呼び、Routerはlimited elbow/track candidatesを障害物と既存wireのclearanceに照らして探索する。よって今回のsynthetic gate fixtureでは、**配置で利用可能な通路を残せていない状態と、有限候補だけを探索するRouterの協調不足**がroute failureに直結する、という因果証拠を得た。配置単独またはRouter単独が根因だとまでは分離していない。L2/VMACやRTL由来回路でも同様にinstrumentして汎用性を確認する必要がある。

### L2CでのRouter棄却要因の隔離計測（2026-12-13）

Gate SIMDの計測スクリプトをL2C fixtureにも適用し、使い捨てコピー内の`findRoute()`にのみ棄却カウンタを追加した。fixtureは14 instances/22 Nets、入力`circuit.json`のSHA-256は`74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3`。計測元Engineは`fa5a4c2c66ce0dba5701c02dd0073ba5f41fac3c`。生成コマンドと全ログは[`router-rejection-eval-fa5a4c2/`](../../samples/astra/l2-diagram-planning/artifacts/router-rejection-eval-fa5a4c2/)に保存した。

| 棄却理由 | 候補数 | 割合 |
|---|---:|---:|
| obstacle collision | 14,255 | 80.7% |
| crossing clearance | 644 | 3.6% |
| short segment | 2,339 | 13.2% |
| parallel wire overlap | 242 | 1.4% |
| non-orthogonal | 183 | 1.0% |
| **合計** | **17,663** | **100%** |

失敗route searchは`cmd3`が5回、`cmd1`が15回。全placement candidateが失敗し、画像は生成されなかった。spread structured案の一つでは別途`node overlap ret mem`も起きた。Gate SIMDでもobstacle collisionが最大要因だったため、異なる合成fixtureで「配置後にRouterが利用可能な経路候補を見つけられない」現象は再現した。一方、これはplacementとfinite-candidate routerの協調状態を計測したもので、placement単独またはrouter単独の根因を証明しない。Group境界の占有予約や既存wireも障害物側の条件に含まれる。RTL由来の回路への一般化、画像品質の評価、候補経路数と品質の関係は未確認である。したがって視覚品質の結論には使わず、現行実装では作図まで到達できない再現可能な失敗として扱う。


## 14. Direct-authored L2C overview from a coordinate-free Plan（2026-12-13）

Production Engineの座標・Routerを使用せず、既存の相対Diagram Planから独立してSVGを直接作図した。これは明示的に**overview abstraction**を選択し、4個のBankをascending-indexのBank Arrayとして表示、4種類のtransfer familyをArray境界に集約する実験である。PlanやCircuit IR、production sourceは変更していない。画像・再現方法・制約は[`direct-plan-overview/README.md`](../../samples/astra/l2-diagram-planning/artifacts/direct-plan-overview/README.md)に記録した。

作図scriptはplanの全22 Netを照合し、4 indexed familyに16 Net、6 singletonに残り6 Netを割り当てて、合計22/22のonce-only coverageを検査した。各bundle memberのBank endpoint index、Net ID、source/sinks、widthをsidecar JSONに保存した。入力Circuit IRのhashは既存Planのhashと一致する。これは**sidecarと作図入力の対応検査**であって、imageそのものからNet接続を機械的に証明するものではない。

別のreview contextでPNGだけを見た独立レビューは、architecture overviewとしてCONDITIONAL PASS。Requester queue/Dispatch、4 Bank、Return Q/Fill demux、Memory arb/Mem Q、Response arb/2 requester outputsを読み取れ、4系統はBank Arrayの別面に分離されていた。一方、bundle内の個々のlaneがBank iのどの端子へ終端するかは画像のみでは確認できず、Bank内部回路、Memory arbのpolicy、RTL正確性も判断できない。記号も機能名テキストへの依存が残る。reviewerが見た画像のSHA-256は`42138c7c78c4a81c73ce37d691e602ad258a7a0fce2db014ea37a698313ad0c1`。初回の直接作図はラベル干渉を起こし、採用画像は再作図後の版である。この失敗も、画像生成後の視認性レビューが必要な実例として保持した。

### 現行Engineとの比較の限界

同一fixture hashのL2C top-levelは、`fa5a4c2`に基づく現行production flowで`cmd1`/`cmd3`のroute失敗があり、SVG/PNGを生成できなかった。直接作図では図面が生成できたが、Bank internalsを省いたoverviewであり、既存Engineの失敗出力と等しい詳細度の比較ではない。従って「直接作図の方が品質が高い」と一般化せず、次の限定結論とする。**Planで目的・抽象度・配列を明示して直接合成すると、現在のRouterに制約されず、意味のある上位構成図を生成できる。これをproduction Plan-guided Engineへ接続する契約は未実装であり、詳細回路図への有効性は未検証。**

### 次の切り分け要件

- Circuit IRとlayoutの間でPlanが配置・端子・配線に実効的に使われるproduction pathが必要。coordinate-free validationだけでは配置構想が実行されない。
- OverviewでBank Arrayへ集約したmember/index/Net ID対応を保持し、リンクしたexpanded viewへ可逆展開する必要がある。
- image-only reviewerが追えないendpointをsidecarだけで補えると判定せず、overviewと詳細図で別の受入条件を設ける。
- MUX/DEMUX/Arbiter/Switch/Queueの意味証拠がない場合、名前から確定記号を推測せずneutral symbolを使う。
- 同一Circuit IR・同一scopeでEngine直出力、直接作図、Plan-guided Engineを比較し、endpoint一致と視覚評価を別々に実施する。

この実験ではproduction Engine、Issue #32の完了条件、またはハーネス全体の目的は完了していない。特にAI direct drawingとproduction outputの同等条件比較、NoC/DMA/AXI/Vector MACへの共通方式適用、L2の詳細図評価は残る。

## 15. Bank detail v2: endpoint visibility improved; remaining crossings are missed visually（2026-12-13）

直接作図のBank詳細図v1で指摘された`@fill`の中央交差と外部端点不明を対象にv2を作成した。同じBank Circuit IR（9 instances/19 Nets）から、全19 Netのendpoint IDと端点座標の一致を保ち、`@req`/`@fill`/`@rsp`/`@cmd`の可視terminal glyphを追加した。`@fill` routeは右側専用channelを経由する。Independent image-only reviewerは、外部端点とfill/return trunkの分離を確認し、Conditional PASSと判定した。ただしMiss/Refill/Eviction近傍の混雑は残る。画像hashとレビュー本文は[`direct-bank-detail-v2/image-only-review.md`](../../samples/astra/l2-diagram-planning/artifacts/direct-bank-detail-v2/image-only-review.md)。

続けてsource-auditのroute pointから中心線交差を独立に数えたところ、38 segmentに**14箇所のcross-Net intersection**が残った。`evict`と`dirty`はそれぞれ`read`、`line`、`slot`、`pending`、`release`、`refilled`と交差し、さらに`line × read`と`read × refilled`があった。v1の15箇所に対する低下は1箇所のみ。これは人手座標調整の前後差で、良い設計品質の証拠ではない。交差点とNet pairは[`geometry-audit.json`](../../samples/astra/l2-diagram-planning/artifacts/direct-bank-detail-v2/geometry-audit.json)、再現できる測定器は[`audit-direct-routes.mjs`](../../samples/astra/l2-diagram-planning/audit-direct-routes.mjs)。

この差は独立image-only reviewerを否定するものではない。reviewerは画面で主要経路の読める印象を正しく報告したが、個々の線中心交差を14件として列挙しなかった。従って目視レビューと機械判定は両方必要であり、image-only Conditional PASSだけでdiagram acceptanceを確定してはならない。今回の直接作図にも現行Engineにも、productionの交差/clearance feedbackを配置へ戻し、交差座標・Net pair・severityを報告する汎用機能が不足している。

この検出器は折点・マンハッタン長も計算するが、blocks/text/pin clearanceは計測せず、network-wide品質の単一合否には使えない。今回の独立Netに対して14交差は未許容のためv2詳細図は不採用。Acceptance要求は、endpoint ID bijection/orthogonalnessに加えて意図しないcross-Net centerline intersectionをゼロとし、線幅clearanceを確保、また同じIRのPlan-driven renderingで画像再レビューすること。接続品質・図の読みやすさ・回路/RTL正確性は別判定に保つ。


## 16. VMAC8でのPlan横断適用とendpoint index transformの欠落（2026-12-13）

Coordinate-free Diagram PlanをL2/DMA/NoCに続き、異なる構造のVMAC8へ適用した。`vmac8-v1` synthetic fixtureは67 instances/70 Nets。Planは9 repeated arrays（8本のlane arraysに加え、4-entry/2-entry reduction levels）、6 indexed familyで48 Net、19 singleton、3 hidden control Netを宣言。4 fixtureのPlanを一括検査した結果は`PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY`で、全 fixtureの全Netを一度ずつsource endpoint/widthと照合した。Plan、生成手順、VMAC-only validation、全fixture validationは[`diagram-planning-contract`](../../samples/astra/diagram-planning-contract/README.md)配下にある。

### 実験で確認した現在のSchema制約

VMACの`acc_feedback_i`はlane iのAccumulator Qから、同一laneの`accaddi.feedback`と、隣接pair reducerの`reduce_l0_floor(i/2).a|b`の2 sinkへfanoutする。`i=1`の場合、lane/accumulator array endpointsはindex 1だがreducer array endpointはindex 0/port bである。これを8-member `indexed_bundle`としてmember index=iで宣言した初回検証は`accumulator_feedback/acc_feedback1 index does not match every indexed endpoint`で拒否された。Plan contractのfamily indexは、memberが参照する全repeated-array endpoint indexと同じであることを暗黙前提にしており、正当な`floor(i/2)`と`i mod 2`のmappingを保持できない。

回路のNet接続を変えずにfeedback familyだけsingletonへ展開すると70/70検査を通過する。従って現在確認できる問題はfixtureのトポロジー欠損ではなく、**Plan schema/validatorのendpoint-index表現不足**である。cross-index fanoutを1本のNetとして抽象表示する場合は、endpointごとのmember mapping、または宣言的なindex transformとsink-port mappingが必要。誤ったbundle表示を強いるのではなく、現行Planでは8 Netを個別保持する。これは図面の近接性、表示品質、readabilityが改善することをまだ示していない。

### 判定範囲

- 4種類の合成回路に対する座標なしPlanのsource mapping/array/interface契約は再利用できる証拠を得た。
- VMAC8のfeedback fanoutと階層reductionに対するindex-transform表現は未対応で、Planが個別線へ劣化する箇所が特定できた。
- production CLI/EngineはPlanを読み込まず、配置・配線・Rendererへ実行していない。VMAC8のPlan画像、detail view、AI-directとの同条件比較、独立視覚評価は未実施。
- AXI fixtureへの適用は未実施。よってハーネスの汎用性や利用可能品質の結論ではない。


### Endpoint-specific index mapを用いた契約拡張（2026-12-13）

同一family memberの全array endpointに同じindexを要求していたvalidatorへ、任意の`member_index_endpoint`と`endpoint_array_index_map`を追加し、VMAC8 accumulator feedbackのfanoutを実際にindexed familyとして表現できるようにした。各Net memberはlane indexの所有endpointを明示し、すべてのrepeated endpointについてarray id/indexを列挙する。validatorは端点がそのNetのsource/sinkに実在すること、array参照が有効であること、Circuit IRに記録されたarray indexとdeclared indexが一致することを検査する。従来Planではこの追加情報を必須にしないため、L2/DMA/NoCは変更せず通過した。

VMAC8の8 feedback Netは`acc_feedback_i`ごとに`acc_i.q`と`accadd_i.feedback`を同一lane indexへ、`reduce_l0_floor(i/2).a|b`をpair indexと該当portへ個別に対応づけた。Plan内の`mapping_note`は説明文であり、式自体をvalidatorが解釈するわけではない。`check.mjs`がfixture固有の隣接lane/reduction期待値を独立に確認し、Plan validatorは宣言値と実Net/array endpointを照合する、という責務分離である。4 fixtureの全matrix validationとVMAC8 topological checkerはpassした。再現・成果は[`diagram-planning-contract`](../../samples/astra/diagram-planning-contract/README.md)。

この拡張はcoordinate-free contractとendpoint mapの検査能力を広げるが、production layoutへPlanを渡していない。したがって、feedback bundleを正しく理解して表示できること、図面が読みやすくなること、index formulaの意味が任意設計でも正しいことまでは証明しない。production Plan executor、同じmapからのoverview/expanded detail生成、独立画像レビュー、AXI適用は残る。

## 17. VMAC8で表現抽象度の異なる図を対にした評価（2026-12-13）

VMAC8の同一Circuit IR (`vmac8-v1`, SHA-256 `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`)から、相対Planを参照する直接作図のarchitecture overviewを追加した。production CLI/Engine出力との抽象度差を明記し、図の目的である概要把握と個別端点確認を分けて評価した。overviewは8つのlane tileを反復配列として示し、共有Weight FF、Scheduler、activation/residual SRAM array、同一lane feedbackの存在、(0,1)/(2,3)/(4,5)/(6,7)のpair sum、2段のgroup sum、final 43-bit sum、scale/saturate、Result FIFOを配置した。production detailは67資源と全laneを個別展開する。

作図scriptはPlanの7 indexed family (56 Net)、11 singleton、3 hidden control Netを照合し、sourceの全70 Netを1回ずつcoverageする。sidecarは各Net ID、幅、source/sinks、endpoint index mapを保存する。独立image-only reviewはoverviewを**architecture overviewとして採用可**とし、lane反復、共有Weight、balanced reduction、retire pathが一読できるとした。ただしAccumulator feedbackは名前だけでloopが描かれず、個別Mux/Multiplier/FF端点やlane配線は画像から追えないため、pin-level detailの代替にはできない。レビューは[`direct-plan-overview/image-only-review.md`](../../samples/astra/complex-vector-mac/artifacts/direct-plan-overview/image-only-review.md)。

同じレビュー文脈でproduction detail画像は**Conditional accept as detail**。全8 laneのSRAM/MUX/MUL/Product FF/Accumulator ADD/FFとfeedback、reduction treeは表示されるが、非常に大きいcanvas、繰返しの長いlane行、右側の収束配線により個別reduction枝を追うのに労力が要る。機械結果も206規則中41 pass、MUST 1件 (`LAY-002` weight_broadcast→mul1.weight detour)、SHOULD 2件 (`RT-010`, `LC-001`)、17 crossing、83 bend、14,079 px wire。両者は目的と情報量が異なり、同等条件の品質比較ではない。レビューと画像は[`direct-plan-overview`](../../samples/astra/complex-vector-mac/artifacts/direct-plan-overview/README.md)に保存した。

### 原因分離への意味と残り

- 同一topologyを、expanded instance-per-resource viewとrepeat-array architecture viewの双方で表現可能であり、画像が処理工程だけに限定されるわけではないという例を得た。意味的な表示抽象化が、膨大なlane繰り返しを概要向けに圧縮しつつ、回路詳細viewを別に残せることを示す。
- ただし直接作図は手設計SVGであり、generic rendererやproduction Diagram Plan executorが同じView IRから複数抽象度を生成できる証拠ではない。現在のPlan自体もscope/abstractionの多くが自由記述で、arrayを一つのdrawableに集約する具体的な可逆展開契約を持たない。
- Overview側はAccumulator feedbackの図示を欠く。次の改良では、loopを見せて概念図が意味を過度に省いていないか再確認する。detailの17 crossingと83 bendsはrouting/placement協調の問題であり、overview採用をもって解決済みと扱わない。
- 次の比較は同一scopeのdetailを固定し、production engine、直接作図、Plan-guided renderingでNet/endpoint preservationとimage qualityを別採点する。さらにNoC/DMAまたはAXIに同じrepeat-array abstractionを適用し、VMAC/L2固有の手調整を排除する。

## 18. NoC5で共有Switchと方向配列のOverview表現を試す（2026-12-13）

L2/VMACで作成したcoordinate-free Diagram Planの考え方を5-port NoC Routerへ適用した。Planの`input_array`/`output_array`と4 indexed flit families（ingress、crossbar input、crossbar output、egress）を参照する独立SVGを直接作図し、N/E/S/W/Localの5方向lane、共有5×5 Crossbar、別枠のVA/SA/credit/coordinate関係要約を示す。rendererと成果は[`NoC5 direct overview`](../../samples/astra/noc5-7db6dc7/artifacts/direct-plan-overview/README.md)。

### Source mappingとprovenance

Planは`noc5v2-1`、14 instance/92 top-level Netの保存済みartifact Circuit IRを参照し、SHA-256は`cd9678652e8e1cab4a0a776da37aabb57f76ee87c38eb022f8ec0f54572dc921`。既存CLIレビューは元入力`examples/noc5-v2/circuit.json`のhashを`719c383f...`と記録するが、その元ソースは現在のcheckoutにない。直接作図は保存artifact IRをsource of truthとしており、original inputからの再生成ではない点を明記した。

作図scriptは全92 Netを一度ずつcoverageし、20 data Netを4つの5-member/64-bit indexed familiesに割当て、72 control Netの全endpointをsidecarに保持する。4方向port familyのsource/sinkとindex対応を確認した。四方向のdata mappingは個別に図示されるのではなく、方向順laneとarray-family labelで表現し、厳密なNet ID対応はsidecarにある。これはartifact IRとの対応検査であり、RTL/Protocol正当性の証明ではない。Synthetic assumption（2 VC、4-flit input buffer、allocator方針等）も前提として表示/記録し、sign-offを主張しない。

### 独立image-only判定と比較範囲

別review contextでPNGだけを見た独立reviewはdirect overviewを**PASS as overview**、保存されたproduction Engine previewを**CONDITIONAL as detail**とした。ReviewerはN/E/S/W/Lのingressから対応InputUnit、shared crossbar、対応OutputUnit、egressまでの順序を読み取れ、5×5 selectable crosspoint matrixを恒久接続ではないとする注記も理解した。制御/creditの役割要約も確認できたが、個別crossbar選択配線、VC/arbitrationとcreditの正確なsignal pathはどちらの画像でも視覚的に追えない。Engine図は機能stage/resource labelが多い一方、制御配線は隠れ、allocatorは離れた位置にある。両画像は抽象scopeが異なるため品質の優劣比較ではない。reviewed PNG hashesと詳細は[`image-only review`](../../samples/astra/noc5-7db6dc7/artifacts/direct-plan-overview/image-only-review.md)。

### 原因切り分けへの意味と残課題

- 同一のpreserved Circuit IRを、全Netを独立配線する方式以外に、repeat-port arraysとshared switch resourceを中心とするarchitecture overviewとして表現できた。よって回路情報を保持しつつ図面表現の抽象度を選ぶ実験はNoCにも転用可能である。
- 現在はSVGを直接構成した手作業scriptで、production Diagram Plan executorではない。Planはproduction rendererに配置/端子/route-zoneの構想を実行させていない。Diagram Architect/Visual Plannerの責務が汎用ハーネスで自動化された証拠ではない。
- control viewはrole-level relation summaryであり、72本それぞれの物理wire表示ではない。crossbar matrixも選択可能素子の概念記号で、内部結線/VC muxingを表示しない。機械coverageとimage-only reviewを合わせてもRTL correctness、arbitration policy、deadlock/timing/physical correctnessを確定できない。
- 次はNoCのcontrol/detail viewで各要求・grant・credit endpointを画像から辿れるかを別scopeで試し、Plan-guided production executorとの契約を定義する。あわせてDMA/AXIでも同一のarray abstractionを試し、NoC固有の図手書きによる成功を汎用性と混同しない。

## 19. DMA2で並列Channelと共有Read/Write資源をOverview化（2026-12-13）

NoC5に続き、DMA2 fixtureのcoordinate-free Planを参照して直接作図した。2本のChannel rowを明示し、各ChannelのDescriptor queue、AGU、Stream、Retire、Done endpointをindexごとに並べ、共用Read fabricとWrite fabricを個別の資源として表示した。ticketのfanoutはStreamとRetireへ点線で示し、2本のrelease control Netは個別endpointをsidecarに残してrelation summaryにした。図・renderer・sidecar・レビューは[`DMA2 direct overview`](../../samples/astra/dma2-7db6dc7/artifacts/direct-plan-overview/README.md)。

### 接続照合と独立画像レビュー

入力Circuit IRは`DMA2-1`、18 instances/20 Net（18 data、2 control）、SHA-256 `394fdb406f494544b141b6b61cc7569213799e023f36bfcfe5c5b6fe94015a9e`。Plan validatorはresource/array/index/Net mappingについてpass。独立rendererは全20 Netを一度ずつカバーし、両Channelのdescriptor、read request、ticket fanout、read data、write beat、write ack、completion、releaseのendpoint対を追加確認した。これはsidecarとCircuit IRの照合であり、pixel端点・protocol・RTL correctnessの証明ではない。

PNGのみを別contextでreviewした初版では、direct viewは**Conditional PASS as architecture overview**、production base previewは**Conditional PASS as Engine detail**だった。direct imageには中央のreturn/ack経路の混雑とRetire blockを通過するack routeがあった。専用gapを使うread-request/ack route、Read request/data/Write beat/Write ackの色とlegend分離、ticket fanoutを物理線からindexed relation annotationへ変える再設計を行った。更新PNGは別image-only reviewで**PASS as architecture overview**、Engine viewは**Conditional PASS as detail**となった。さらに最終端点照合で、IRにない逆向きR beat Q/R ID steering矢印を発見・除去した。最終PNG (`A587DB1A…78AF8ED`)をimage-only再レビューし、矢印方向とOverview PASSを再確認した。両者は別scopeで同等条件比較ではない。production fixtureの既存metricsは3,187px length、12 crossing、16 bend、14% fill、hard gate true、missing arrows 2で、Issue/Stream child viewはその実行で配置不能。これらmetricsは新しい直接作図に適用されない。レビュー対象hashと途中版の不採用理由は[`review record`](../../samples/astra/dma2-7db6dc7/artifacts/direct-plan-overview/image-only-review.md)。

### 横断可能な結論と残件

- L2/NoCの同型Bank/Port arrayに対し、DMAでは「indexを保つ並列Channel」と「両Channelから共有されるread/write fabric」という異なる回路構造のsemantic groupingが可能だった。これはBank Array固有座標の再利用ではなく、Diagram Planが表すべき関係の候補である。
- 初版で検出したwire/block collisionは、色や端子文字の修正ではなく、read-request route gapとack回避経路の再配置で修正できた。一方、最終passはOverviewに限り、細部のticket routeをannotationへ抽象化した上での判定である。抽象化と個別Net表示の選択はView purposeに従い、詳細図で配線を隠してはならない。
- Ticketはfanout data、releaseはhidden controlとして別の意味を持つ。制御線を隠す場合も、配置関係・状態管理資源の理解に必要なrelationshipが失われないView contractが要る。
- 次のgeneric acceptanceは、同一PlanとIRからoverviewとexpanded detailを生成し、family/index/端点を可逆に展開し、個別route crowdingをplacementへfeedbackすること。個別図の座標調整や直接SVGだけでは自動的なDiagram Architect/Visual Plannerの実装を示せない。

## 20. AXI4 4×4で多対多の5独立Channelを概要抽象化（2026-12-13）

AXI4 4×4 synthetic fixtureにcoordinate-free PlanとDirect Plan overviewを追加した。source Circuit IRは`axi4x4-v1`、78 resources/181 Nets/40 top-level payload ports、SHA-256 `741661acfe086ba0dee9cb371b4d15a3ac982ad9fad655cf471ca310c95ead3d`。Plan rendererと成果は[`AXI4 overview`](../../samples/astra/axi4-crossbar-4x4/artifacts/direct-plan-overview/README.md)、既存Engine評価は[`baseline evaluation`](../../samples/astra/axi4-crossbar-4x4/artifacts/candidate-8a59010b/evaluation.md)。

### 2D endpoint index表現の制限

AW/AR/Wは4 Managersから4 targetsへ、B/Rは4 targetsから4 Managersへ接続する5つの4×4 relation matrix。80個のcross-target Netは全て独立している。1 Netがsource側array indexとsink側array indexを同時に持つ。現行Plan schema/validatorは、interface family内のmember `index`を重複不可とし、`member_index_endpoint`一端のindexと一致させるため、index 0..15を持つ単一familyとして4×4を表せない。Planを検証に通すためAW/AR/Wを各Manager 4-member row family、B/Rを各target 4-member column familyへ分割した。各memberにはsource/sink双方のarray id/indexを`endpoint_array_index_map`へ記録し、validatorは両endpointを実NetとArray indexに照合する。結果は20 family×4 member=80 Net。この構造はvalidator側の制約を避ける明示的workaroundであり、汎用の二次元Array契約ではない。次のcontractではtuple index `(manager,target)` または2軸のfamily-keyとmatrix glyphを定義し、Net IDから可逆展開できる必要がある。

Plan matrixのsource endpoint/name/index/widthと全181 Netのpartitionを検査し、`check.mjs`のtargeted topology/reference-model checkerも`PASS_TOPOLOGY_AND_REFERENCE_MODEL_ONLY`。4 previous Planを含む5-fixture matrix validationもpassした。これらはsynthetic payload IR上の整合性であり、VALID/READY handshake、RTL、同ID response order implementation、unaligned width semantics、throughput/timingを証明しない。

### Diagram overviewと独立レビュー

Production auto placerは21 candidateすべてでroute/overlap failureしPNGを生成せず、既存`evaluation.md`のBLOCKED判定は維持される。別方式としてDirect SVGに5個のindexed 4×4 matricesを描いた。各点は独立top-level Net relation candidateであり、電気的join、同時grant、単一physical central crossbar instanceとして解釈しないと図中に記した。Manager/Target 0–3の反復resource groups、128/64-bit width差、6 resourceのDECERR groupを概要として表示し、Net ID/両endpoint indexはsidecarに保持した。非matrixの101 Netは図面では個別配線されずsidecar/資源要約にとどまる。

別review contextでPNGのみの独立レビューを行い、**PASS as architecture overview**。5 channel familyの方向/幅/index、repeat group、target widthsと別DECERR pathが判読でき、重大な重なりなし。DECERRの細かい経路は文章要約であり、個別 arbitration、cycle behaviorやpixel-to-Net attachmentは見えない。これはoverview scopeに限る合格で、production Engineと同等scopeの比較でもなく、Operation overlay/detail図でもない。Reviewed PNG hash `89d314f7eccbfe342a17ddd42ba83ba7b185598925476f02afeed20e84ff5292`、レビューと画像は同artifact directoryに保存した。

### 切り分けへの意味と残件

- AXIの多対多関係はNoC/VMACの1D repeated arrayより明確な二軸identityを要求する。配列抽象化だけでなく、source/sink双方のindex keyとview上のmatrix表現を持つ必要が具体化した。
- Direct overviewが画像化できても、Engineのrouting失敗を修正したことにはならない。配置/Routerが行列候補を物理配線にする能力、矩形boxと配線を協調配置する能力はBLOCKEDのまま。
- 次の検証では同一Planからoverviewとdetailを生成し、5 channelの各Net/endpointをmatrix cellから可逆展開し、AW-order W association、per-target arbitration、ID return、width conversion、DECERRを別views/operationsで画像読解する。生の5 matricesだけで複雑回路のすべてを説明したとはしない。

## 21. L2配置候補の比較単位を「配置」から「表現方式」へ拡張（2026-12-13）

### 観察の出所と範囲

ユーザーが提示した4枚のL2候補に対する画像レビューでは、水平・垂直・格子・周辺配置の差があっても、どの案も「各Circuit IR resourceを矩形化し、個々のNetを後段Routerで結ぶ」という作図モデルを共有していると指摘された。これは画像についての設計仮説であり、当該4画像の生成manifest、Circuit IR hash、配置metadataをこの追記では再照合していない。ゆえに候補間の定量差や生成条件は主張しない。

### 更新する問題モデル

候補の主軸を座標形状だけにすると、候補数を増やしても「何を1つの図形として描くか」「同型resourceをArrayで表すか」「bundleをどの階層で個別展開するか」「何をoverview/detail/operation viewに残すか」は固定されたままになる。配置とRouterだけの改善はこの選択肢を探索できない。

従って次の候補比較は二段階に分ける。

1. **表現候補:** architecture overview（Bank Array＋indexed family）、同型Instance Array＋明示的interface bundle、Bankごとに局所展開するdetail、個別Netを全展開するdetail、同じ配置を使うoperation overlay。
2. **幾何候補:** 各表現ごとに水平、垂直、2×2、staggered、非対称共有資源配置を比較する。各図で端子面・端子順、bundle幹線・分岐点、配線領域を配置と同時に選び、router後の交差/混雑を配置へ戻す。

各表現候補は同一source IRと同一view purposeの範囲で比較する。overviewと全展開detailの読みやすさを単一順位に混ぜず、相補的なview pairとして評価する。全展開detailではNet omission/short/additionを禁止し、overviewではbundle memberから個別Net/端点/index/幅を可逆展開できることを別々に検査する。Bundleは表示上の集約であり、電気的joinを意味しない。

### 因果切り分けと受入条件

次の実験は、単に複数レイアウトを出すのではなく、Diagram Architectが目的・抽象度・集約単位・symbol evidenceを含むcoordinate-free Planを作り、Visual Plannerがgroup/port/channel/relative constraintを加え、ExecutorがそのPlanを実行できるかを確認する。Direct SVGはこのPlanを可視化する参照経路として使えるが、production Engineによる実行経路がなければ「ハーネス機能完成」とは扱わない。

- L2同一IRから上記のうち少なくとも3つの**異なる表現方式**を生成し、各々を独立画像レビューへ渡す。配置形だけ異なる3候補では受入条件を満たさない。
- 一案はoverviewと展開detailを対応付け、bank/member/index/端点/幅を往復照合する。個別線を省略した情報はどの表・sidecar・別viewで確認できるか図面から分かるようにする。
- 各resourceの記号・名称はCircuit IRと根拠資料に結び付ける。Arbiter、MUX、DEMUX、Switchの内部が未確定なら未確定と表示し、記号を推測で置き換えない。
- Image-only readbackでは図を生成したPlan、IR、対応表をレビュー側に見せず、view purposeに必要な資源、共有関係、並列性、主要な方向・index/widthを読み戻す。後段で読み戻しをIR/member mapに照合する。
- 不合格理由を表現選択、資源意味、端子/配線協調、Renderer、情報密度、またはreadbackに分類する。位置や色だけの修正を根本原因修正としない。
- AXI/NoC/DMA/VMACのいずれかでL2固有座標なしに同じPlan contractを再利用し、別の回路familyへの適用性を確認する。

### 現時点で未実施

上記は比較・受入仕様であり、4画像の生成metadata再取得、同一scopeの複数表現生成、AI直接作図とPlan-guided Engineのmatched comparison、あるいは自律的な表現選択の実装を意味しない。既存L2 direct overviewは一つのarchitecture overview候補、既存Engineは当該top-level回路をrenderできず、同条件の品質比較は未成立である。Issue #32/#34の実装追跡へこの表現選択段階と受入条件を引き渡す。

## 22. Bank Array macroと個別カードのoverview表現比較（2026-12-13）

同一L2C-1 Circuit IR（SHA-256 `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3`）から、4 Bankを一つのBank Array macro glyphと4つのindexed rowで表すoverview候補を追加した。Generator: `samples/astra/l2-diagram-planning/render-bank-array-macro-overview.mjs`; artifact: [`direct-array-macro-overview-v1`](../../samples/astra/l2-diagram-planning/artifacts/direct-array-macro-overview-v1/README.md)。候補画像 SHA-256 `CA952171C62771E0D8C26BC6B6CF54412A768666FC7288B658D77E9787AA3E7A`。

Rendererのtargeted auditは全22 source Netを一度ずつ対応付け（16 members across four indexed families、6 singleton Nets）、family member indexがBank 0..3と一致することを確認した。`net-mapping.json`はNet ID/source/sinks/widthを保持し、bundle strokesは電気的joinではない。これはsource/endpoint照合であって、RTL/protocol correctness証明ではない。

盲検のimage-only reviewは**conditional pass as architecture overview**。Bank 0..3と主要resource/転送方向が把握でき、明白な重なりはないが、各NetのBank端点・個別port配線は図だけでは復元できずsidecarが要る。幅表記`4 × 520`等はmember countとbits/memberの意味を一読で明確にする余地がある。したがってimplementation detail viewの合格ではない。

この候補は既存の4-card indexed-bundle overviewと同じL2C-1/22 Net/overview purposeに対する表現差（4 resource cards対macro glyph）を追加する。既存個別Net配置候補は同じtop-level graphを個別配線する第三の表現として比較資料に残るが、layout reportのcrossing/length数値を異なる抽象図の品質順位に混ぜない。3候補のいずれも単独PNGのblind reviewを記録したが、同一Reviewerによるpairwise blind rankingや、AI選択・Plan-guided production renderingはまだない。既存Engineのtop-level失敗も解消していない。[比較記録](../../samples/astra/l2-diagram-planning/representation-comparison.md)ではscope差、readbackと不確実性を分けている。三方式を同一source/Net集合から比較したが、個別Net図とoverviewは異なる情報粒度であり、完全な同scope bake-offとはみなさない。

## 23. Gate-SIMD8をEngine外で直接作図した比較（2026-12-13）

Gate-SIMD8 synthetic fixture（`gate-simd8-v1`、Circuit IR SHA `de8737f2ffebdbc60f472d3222db770c8859b5030f99e2fd94b4026b701e4a25`）は114 instances/130 Nets/8 independent bit slices。Production CLI on `7db6dc7` は2+ slicesで自動配置・配線不能となりPNGを出さなかった（`a_q0`/`b_in0`など）。縮小scale probeも2/4/8 slicesでno-image、1 sliceだけの画像はタイトル誤記と非表示select controlにより不合格。詳細はGateの既存evaluationを参照。

同じ全8-slice IRからproduction Engineを通さず、8行の反復回路図を直接構想した。14 resources/bit（A/B FF、AND/OR/XOR/NOT、4 candidate FF、3 SEL、output FF）、各bitのローカルfanout、shared `op0`/`op1` alias、posedge FFを表示。renderer auditは114/114 instance、130/130 Net、128 data Netのsource/sink座標、fanout branch端点を確認し、既存`check.mjs`はport方向/width、bit isolation、selector topology/truth table等をPASSした。2 control Netは24 SEL端点へ同名aliasで表現し、source hashと全端点は`net-map.json`に残す。PNG SHA `491A410ECB97D63D69AF175DC2C78041E9D0847FFC31272E49DD70F251B8F13C`。

盲検image-only reviewerは**PASS for readability as an 8-bit repeated Boolean pipeline schematic**。8 slices、FF、4 Boolean gates、2 selector levels、output FFを読み取れ、切れや重大な重なりはない。SEL alias/NOT operandの小ささは残る。加えて`operations.json`から5段階のfixed-base overlayを生成し、別のblind reviewで全5枚PASS。第4段階は全candidate経路表示で単一の演算動作ではないことを明記し、誤読懸念を解消した。これは既知のsynthetic IRを使った直接構成図がEngine失敗時にも読める画像を作れる実例であり、個別route配置だけが唯一の作図手段ではない。一方、固定手書き座標であり自動Diagram Architect/Plan-executor比較ではないため、回路理解品質や汎用性の証拠ではない。RTL照合、別fixture適用も未実施。出力、画像レビュー、targeted reproductionは[`direct-schematic-v1`](../../samples/astra/gate-simd8/artifacts/direct-schematic-v1/README.md)。

### 5段階への限定的な因果更新

| 段階 | Gate-SIMD8から言えること | なお不明なこと |
|---|---|---|
| Circuit IR | fixtureに8独立bit topology、14資源/bit、shared selectorsが明示され、構造check可能。 | これはsynthetic authoringであり、実RTL由来の理解精度を示さない。 |
| View/Diagram Plan | bit-slice array＋局所回路を選ぶと全候補を一画像内で読める。 | その表現選択をAIが自動決定したわけではない。 |
| Layout/Executor | 手設計相対配置では全経路を収容。既存auto pathはno-image。 | Engine内の一因はsource-level route failureだが、他回路へ同じ配置を一般化できるかは未確認。 |
| Renderer | AND/OR/XOR/NOT/FF/SELの形を分けることで単純矩形列を避けた。 | 標準シンボル準拠度とSymbol Library統合は未評価。 |
| Reviewer | 画像only readbackで概略回路が読めた。 | 画像読解だけではNet exactness/RTL correctnessを検証しない。 |

次はこの繰返しslice＋function-array表現を座標指定なしのPlanで記述し、別のbit-sliced/parallel datapathへ渡せるか確認する。既存overlayは同じbase SVGを変更せず、5段階のNet選択を追加できたが、fixture固有の座標描画である。generic Planから同じbase/overlayを再生成し、別circuit familyでも全Net対応と画像readbackを維持するまで、ハーネスの完成とは扱わない。

## 24. Gate-SIMD8 coordinate-free Plan contract probe (2026-12-13)

Generated `samples/astra/diagram-planning-contract/gate-simd8-overview.json` from the same Gate-SIMD8 fixture (`gate-simd8-v1`, source SHA-256 `de8737f2ffebdbc60f472d3222db770c8859b5030f99e2fd94b4026b701e4a25`) using `build-gate-simd8-plan.mjs`. Targeted command: `node samples/astra/diagram-planning-contract/build-gate-simd8-plan.mjs` followed by `node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/diagram-planning-contract/gate-simd8-overview.json`. Result: `PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY`; 114/114 resource roles, 130/130 source Nets (128 across 16 indexed eight-member data families, two hidden controls), eight heterogeneous bit-slice function groups, fourteen homogeneous resource arrays, zero singleton Nets, and no absolute coordinates. Generated validation output is in `samples/astra/diagram-planning-contract/artifacts/relative-plan-validation.json`.

This confirms the current Plan contract can state repeated-bit-slice intent without coordinates and retain exact Net identities/indexes. It also exposes a modeling limit: one heterogeneous slice contains 14 unlike resource types, but the schema requires each `array` to contain one resource type. The representation therefore needs fourteen per-resource arrays plus eight independently declared functional groups; the concepts overlap in membership but there is no first-class `repeated_heterogeneous_group` construct. Route-zone declarations express relative channel intent only and do not solve pin assignment or geometry.

This is not Plan-driven rendering, a production Engine input, image-quality evidence, or proof that an AI selected this abstraction. The readable direct schematic remains manually planned and fixture-specific. The next experiment should consume this Plan to emit the same base diagram and fixed-geometry operation overlays, then use another source circuit to test generality. Do not count this contract-only PASS as Diagram Planning or harness completion.

## 25. Coordinate-free Diagram PlanとClaude Layout Planの実行境界（2026-12-13）

`origin/harness-v0.12-view`（確認時tip `7bbc388`）のDiagram Architect仕様とExecutor入口を、評価branch `5006b12`の座標なしPlan contractと照合した。

### 確認事実

- Claude側 `docs/38-diagram-architect.md` は、Layout Plan作成前に `diagram-concept.md` を作るDiagram Architectと、A（自動Engine）、B（AI直接SVG）、C（concept + Layout Plan + Executor）の比較を定義する。L2Cは独立Circuit Understanding accept後の評価対象として記載。
- Claude側 `docs/35-ai-layout-plan.md` と `harness/planapi.js` の `layout-plan/0.1` は、各Instanceの中心座標 `blocks`、relative constraints、端子 `ports` 等を持つ実行可能な幾何配置Plan。CLIには `plan-apply INPUT PLAN.json NEW_DIR` がある。
- 本評価の `diagram-planning-experiment/0.1` は view purpose/scope/abstraction、resource roles、functional groups、homogeneous arrays、indexed interfaces、相対relation、route zonesを座標なしで宣言する。検査器はsource Net mappingと契約を検査するだけで、production CLIのplan-apply入力ではない。

### 判定

二つのPlanは別の層・別のschemaである。座標なしPlanから `layout-plan/0.1` を作るadapter/translator、またはExecutorへDiagram Planを直接渡すCLI入口は、今回確認したbranchの仕様・code pathには見当たらなかった。したがって、Diagram Architect conceptやcoordinate-free PlanがLayout Plan/Executor/Routerを制約しているという統合証拠はない。これは「描画の品質が必ず悪い」という判定ではなく、現行証拠で上流の抽象度/Bundle/配線領域の意図が実行層まで伝わったと主張できない、という契約の切れ目である。

### Claudeへの実装要求（優先）

1. `diagram-concept`/coordinate-free Diagram Planから実行可能なLayout Planを導くschema/versioned adapterを定義する。図のscope、抽象化、同型Instance/array、Bundle membership/index、symbol evidence、function group、hidden semantic/control relationを失わず、必要な配置・端子・channel案へ展開する。
2. 変換結果にsource IR hash、元Plan hash、生成Layout Plan hash、変換診断を記録する。変換が曖昧・未対応の意味を黙って捨てずBLOCKED/REJECTEDとする。
3. A/B/Cを同一accept済みIR、同一view purpose/scopeで実行し、各経路の機械的Net/endpoint/width検査とblind image readbackを分ける。CでPlanが無視された候補を検出する差分証跡を設ける。
4. L2Cでは少なくともoverview（Bank Array/Bundle）とexpanded detail（個別端点）を同じIRから生成し、可逆なmember対応を検査する。Bank arrangement差だけでなく表現思想の違いを含める。

この調査はbranch上のschema/CLI/document inspectionであり、plan-applyへ座標なしJSONを実行投入するnegative runtime testではない。次の実証はadapterなし入力の明示的拒否、およびadapter経由PlanがExecutorの配置・端子・配線に効くpositive traceの両方である。Production codeは変更していない。

## 26. Accepted L2C r4 A/C execution probe: Router failure vs detail-driven geometry rejection (2026-12-13)

The latest fetched Claude development ref `origin/harness-v0.12-view` at `7bbc388` contains an independently reviewed r4 L2C fixture (`docs/circuit-review-r4-l2c.md`: accept at the IR/static-review level, not RTL verification). A verbatim evaluation copy is preserved under [`samples/astra/l2c-v2-r4`](../../samples/astra/l2c-v2-r4/README.md); top module L2C2 has 24 instances/110 Nets and full hierarchy 86 instances/303 Nets. This avoids conflating the earlier small `L2C-1` 14-resource/22-Net sample with the materially richer accepted fixture.

The new coordinate-free Plan covers the top-level 24/24 resource roles and 110/110 Nets: nine indexed families, 66 hidden control Nets, and 14 singleton data/state Nets. Targeted contract validation passed, but it produces no image and is not production `plan-apply` input.

### Method A (production auto)

On a clean linked worktree at development HEAD `7bbc388`, after installing locked dependencies, `node harness/cli.js generate examples/l2c-v2-r4 runs/astra-l2c-r4-auto --auto` returned FAIL with no SVG or PNG. Across 53 candidate attempts, common route errors included `no automatic route t_memwr`; other examples were `t_b1rsp`/`t_b0mrq`. The `comb` variants also raised `Cannot read properties of null (reading 'pins')`. Full output is preserved under [`engine-baseline-7bbc388`](../../samples/astra/l2c-v2-r4/artifacts/engine-baseline-7bbc388/README.md).

### Method C (concept + one coordinate Layout Plan)

A manually translated vertical-Bank plan was sent through the actual `plan-apply` command. After adding explicit coordinates for the eight visible boundary-port nodes, it was **REJECTED before routing/rendering** with 37 overlap errors (12 box-to-box; 25 group-frame overlap/intersection). The exact input plan, `plan-result.json`, and diagnostic SVG are preserved. An earlier rejected draft omitted boundary nodes; it is not treated as a candidate.

A targeted size probe using the production `boxSize` implementation shows why the concept's compact blocks cannot fit under its current text contract. `boxSize` in `harness/layout.js` computes width using `width(n.label)` and `width(n.detail || '', 11)`; `planapi.js` uses that exact function while validating placement. Measured values on this accepted source:

| Resource | Width × height | Source of large measured text width |
|---|---:|---|
| `issue` (Bank dispatch) | 1784 × 34 px | Long policy prose in `detail` |
| `reply` (Response arb) | 599 × 34 px | Arbitration behavior prose |
| `rs0`, `rs1` (response FIFOs) | 903 × 34 px each | Queue-contract prose |
| `rp_issue` (dispatch RR pointer) | 563 × 34 px | State behavior prose |

This is direct code-and-runtime evidence that explanation text in the IR affects symbol geometry and can block the Diagram Architect's intended relative placement before routing. `docs/38-diagram-architect.md` §4/§5.6 says explanatory detail should be moved out of the box and must not cause excessive width, so specification and implementation diverge here. The fix belongs in the display/layout contract (short visible label/summary separated from preserved behavioral detail), not in weakening overlap checks or rewriting the accepted circuit description. The automatic and C failures occur at different pipeline stages: A gets as far as routing; C fails during dimension/overlap validation. Thus, not every visible defect can be corrected by Router or coordinate candidate search.

This is not a completed A/B/C comparison. Method B direct SVG for accepted r4 is still missing; A and C emitted no reviewable image, no blind image readback was possible, and no visual pass is claimed. The prior L2 direct overview was based on L2C-1 and is not same-revision evidence. The next implementation request should fix detail-driven dimensions and add a regression fixture for the exact measured resources; then repeat C, capture B for this exact IR/scope, and obtain independent image-only readback. Production source remains unchanged by this evaluation.

The Windows-linked test worktree also had `git ls-files --eol` result `i/lf w/crlf` for `examples/l2c-v2-r4/circuit.json`: Git-blob SHA-256 851fb76b… and physical-worktree SHA-256 d8ea25ec… differ because of line-ending conversion. The C1 plan-result.json records the latter. The evaluation copy preserves Git blob bytes. Reproduction records both commit and byte policy; do not mistake this hash delta for a semantic IR edit.

## 27. Method B direct-SVG probe and blind readback (2026-12-13)

`render-direct-overview.mjs` authored an SVG directly from the accepted r4 IR and coordinate-free Diagram Plan, bypassing the production placement Engine and router. Reproduce from repository root with `node samples/astra/l2c-v2-r4/render-direct-overview.mjs`. The artifacts, hashes, exact Net sidecar, limited validation and review are in [direct-overview-r1](../../samples/astra/l2c-v2-r4/artifacts/direct-overview-r1/README.md). This is an evaluation probe, not production code.

### Mechanical checks

- 24/24 source resources represented; no resource-box overlaps.
- 110/110 source Nets partitioned once: 30 family members, 14 singleton Nets, 66 hidden control Nets.
- These checks do **not** validate visible route endpoint geometry. Bundle paths are conceptual group-boundary glyphs; several do not trace mapped source Nets to actual pins. Validation explicitly records this limitation and rejection.

### Independent image-only review

The reviewer received only `diagram.png`, without source IR, sidecar, plan or task context. Result: **REJECTED**. The grouped hardware sections and repeated Banks read clearly as architecture, but individual indexed destinations are not traceable, the dispatch glyph terminates at the array boundary, bank-select connections are absent, Response arbiter-to-FIFO appears bidirectional, and FIFO-to-output paths are unclear. Crossings and labels clutter memory/response sections; substantial top whitespace compresses the architecture. This shows a source Net partition PASS and non-overlapping resource boxes can coexist with a visually misleading, incomplete schematic.

### Updated A/B/C inference

- A (production automatic) fails in routing and emits no image.
- B (direct SVG) emits an image but fails independent visual/connectivity readback.
- C (concept + Layout Plan + Executor) is rejected during geometry validation before routing/rendering.

This is not a side-by-side visual comparison because A and C have no images. The one B failure rules out the simple claim that removing the current Engine is sufficient. It does **not** determine whether circuit interpretation, planning, pin-level geometry, direct drawing discipline, or reviewer feedback caused B's failure. Future evaluation must check Net-ID-to-endpoint route geometry separately from IR coverage and require blind image review before acceptance. No production code was changed.

## 28. Method B direct-SVG R2: cleaner overview still fails endpoint readback (2026-12-13)

R2 replaced repeated width text with a legend, separated six transfer colors, made the response arbiter fan out to two response queues, and moved status boxes clear of payload paths. The script generated 24/24 source resources and retained a 110/110 Net partition. See [R2 artifacts](../../samples/astra/l2c-v2-r4/artifacts/direct-overview-r2/README.md).

An independent reviewer received only the PNG and rejected it. It recognized the diagram as a hardware architecture overview, but dispatch and refill routes terminate at the Bank Array boundary without showing which Bank receives each member. Read/ack lines similarly start at the array boundary without visibly identifying source Banks. Admission branches around select/dispatch remain difficult to trace, and the shared response route does not show a clear requester-specific member mapping. No text overlap was reported in this later pass. The reviewer also noted a clipped admission subtitle and misleading `Bank2` sublabels; those were corrected, and the final image-only review was repeated, retaining the routing/index criticisms.

This R1→R2 sequence separates two issues: R1 annotation clutter was partially improved by the legend and spacing changes, but R2 still fails because an overview macro boundary hides the very index-to-instance relationships the reader needs. The next view should use a coordinated paired representation from one source IR: (1) a compact architecture overview that explicitly declares array-level abstraction, and (2) an expanded bank-interface detail that routes each index to a named bank with its own port anchor. Reusing the overview macro as if it were the detailed schematic is insufficient. The direct authoring experiment is not complete until both views pass endpoint checks and independent readback.

## 29. Focused Bank Request detail view: endpoint-aware routing passes one family (2026-12-13)

Following the R2 failure at the Bank Array abstraction boundary, a detail sheet was created for all four `bank_requests` Nets using the same accepted r4 source. The renderer is `samples/astra/l2c-v2-r4/render-bank-request-detail.mjs`; output and reproduction are in [bank-request-detail-r1](../../samples/astra/l2c-v2-r4/artifacts/bank-request-detail-r1/README.md).

### Source and geometry evidence

- Four named Nets: `t_b0req..t_b3req`, `issue.req0..req3` → `b0..b3.req`, each 200-bit data with exactly one sink.
- The renderer checks each source Net endpoint, verifies declared source/output and sink/input data ports and widths, confirms each route starts/ends at its declared coordinates, checks pairwise orthogonal segment crossings, and checks resource-box overlap.
- Targeted execution: `node samples/astra/l2c-v2-r4/render-bank-request-detail.mjs` → `PASS_ENDPOINTS_PORT_CONTRACTS_WIDTHS_AND_ROUTE_CROSSINGS`; four Nets, zero route crossings, zero box overlaps.
- Blind image-only review passed: all four lines were traced to the matching Bank indices; no visible crossings or ambiguity. The open dispatcher-region area was judged useful routing space. Review record includes the PNG SHA-256.

### What this does and does not show

This is concrete evidence that manually planned, endpoint-aware orthogonal routing for one indexed interface can be both machine-checked and visually readable without the production placement Engine. It does not yet prove a reusable planner can derive those routes, does not cover the other five bank-facing interface families, does not validate full requester control fanout, and does not repair/reject the array-boundary architecture overview. The accepted flowchart-root-cause report should now treat representation scope as an explicit view contract: macro overview plus same-IR detailed interface sheets, with exact member-to-port mapping in each detailed view.

At the time of this section, the other five family views were still pending; §30 records their completion and independent reviews. The remaining evidence gaps are overview acceptance, missing controller/control views, and validation on another circuit family.

## 30. Same-IR indexed Bank interface detail set: six independent views pass (2026-12-13)

The failed R2 macro overview did not expose member-to-Bank endpoints. Rather than routing six transfer planes through one crowded sheet, a focused detail view was generated per indexed interface family, using the same ordered Bank row coordinates. Reproduction commands:

```powershell
node samples/astra/l2c-v2-r4/render-bank-request-detail.mjs
node samples/astra/l2c-v2-r4/render-other-bank-interface-details.mjs
```

The per-view SVG/PNG, Net maps, targeted validation and blind reviews are under `samples/astra/l2c-v2-r4/artifacts/`:

| View | Exact indexed Net family | Width | Image-only review |
|---|---|---:|---|
| Bank Request | `issue.req[i] → b[i].req` | 200 | PASS |
| Refill | `fdemux.o[i] → b[i].fill` | 520 | PASS |
| Ack | `akdemux.o[i] → b[i].ack` | 8 | PASS |
| Memory Read | `b[i].mrq → mrd.i[i]` | 48 | PASS |
| Writeback | `b[i].mwb → mwr.i[i]` | 560 | PASS |
| Bank Response | `b[i].rsp → reply.rsp[i]` | 144 | PASS |

Across the detail set, the 24 bank-facing family Nets and eight visible singleton/boundary/queue Nets are drawn (32 source data Nets total across sheets). The renderers check exact Net endpoint names, port direction/kind/width, assigned route anchors, crossings among displayed data paths and resource-box overlaps. `review.json` is bound to the rendered PNG SHA-256; separate blind reviewers confirmed the numbered endpoints and direction on the exact images. No full regression suite was run.

### Root-cause consequence

This is the first positive direct-authoring evidence for endpoint-aware, indexed bank routing across several transfer types. It shows a useful representational rule: preserve a compact architecture overview, then expand dense repeated interfaces into separate, aligned detail sheets that share the same Bank geometry. It does not prove that an AI/Executor can derive the sheet set or route plan generically; coordinates and port anchors are still manually authored for this one synthetic L2 fixture.

R2 and R3 overview candidates were rejected, and the detail set omits requester head fanout/control nets, readiness/backpressure relations, pointer feedback, arbitration grants, and Bank internals. R4 has since passed at macro overview scope; see §32. Therefore the complete L2 view package is still incomplete. Next work should cover missing control/state relations in a separate view and apply the same contract to NoC or DMA before claiming harness generality. Production Engine/Router code remains unchanged.

## 31. Control/state Net inventory (2026-12-14)

`build-control-topology.mjs` reads the accepted r4 top-module Circuit IR and emits [`control-topology.json`](../../samples/astra/l2c-v2-r4/control-topology.json). Targeted run: `node samples/astra/l2c-v2-r4/build-control-topology.mjs` → `PASS_ALL_CONTROL_NETS_CLASSIFIED_ONCE_WITH_ENDPOINT_PORT_CONTRACTS`.

All 66 control Nets were assigned exactly once to four source-topology categories: requester queue/response flow (22), per-Bank admission/service (36), round-robin state enable (4), and memory-interface flow control (4). For each Net the artifact retains its source Net ID, indexed role, source/sink port references and width; the script verifies that the endpoints exist, port kinds are control, directions agree with top-level boundary convention, and widths match. This makes previously hidden control relations auditable without pretending they have already been made readable on a drawing.

This is source-graph classification, not simulation, behavior proof, or image review. The four broad categories are inferred from endpoint/resource names and should be checked against the r4 assumptions and behavioral contract before a control diagram claims protocol semantics. The missing control/state view remains open.

## 32. Overview representation experiment R3 rejected, R4 accepted at macro scope (2026-12-14)

R3 and R4 use the same accepted source revision and preserve the same six per-Bank detail sheets. R3 still drew congested requester head branches, stacked Bank-array endpoints and a detached response annotation. Its exact blind review and rejected PNG are preserved under [`direct-overview-r3`](../../samples/astra/l2c-v2-r4/artifacts/direct-overview-r3/README.md).

R4 changes the representation contract: the repeated Banks are an explicit macro in the overview, with separate `REQ[0:3]`, `FILL[0:3]`, `ACK[0:3]`, `MRQ[0:3]`, `MWB[0:3]`, and response interfaces. A note says member `i` maps only to Bank `i`; D1–D6 expand those indexed connections. The renderer verifies 24 indexed source Net IDs, endpoint pairs, widths and port contracts, plus ten additional visible data edges (request FIFO fanouts, response egress and memory data boundary paths). Reproduce with `node samples/astra/l2c-v2-r4/render-overview-r4.mjs`; static outcome is in [`R4 validation`](../../samples/astra/l2c-v2-r4/artifacts/direct-overview-r4/validation.json).

The independent blind reviewer passed the exact R4 PNG SHA `1c8fe897daacc790f732f696b48b884f0cd380757c4805f65afcd64b617b0b18`, specifically as a macro-level architecture overview used alongside the six endpoint-expanded detail sheets. R3's findings led to changes in interface separation, requester branches, response label placement and View Contract spacing. This establishes one viable **multi-view representation for this L2 fixture**, not a generic Diagram Architect or planner. It is not a complete pin-expanded schematic. Automated resource-box overlap analysis was not run; top-level requester input boundary arrows are omitted; the 66 control Nets are inventoried but not drawn. Prior hand-authored Plan-overview passes exist for DMA2 and NoC5 (§§18–19), but they do not show a reusable automatic planner or executor. The production placement Engine and Router remain unchanged.

## 33. Cross-fixture evidence: representation transfer versus automation (2026-12-14)

An audit of the existing direct-Plan artifacts finds three distinct synthetic circuit families with accepted overview-level image reviews:

| Fixture | Source topology check | Overview representation | Blind review and limit |
|---|---|---|---|
| DMA2 | 20/20 source Nets mapped with two channel indices, exact endpoints and widths | Two parallel channel rows; shared read/write fabrics; ticket fanout summarized; controls summarized separately | PASS as overview. Hand-authored Plan-guided SVG; no operation overlay or protocol signoff. |
| NoC5 | 92/92 top-level Nets accounted for; 20 data members grouped and 72 controls retained in the sidecar | Five ordered port lanes, shared 5×5 selectable Crossbar, role-level control summary | PASS as overview. Switch internals and individual control routes are not visible; the production Engine detail is conditional/BLOCKED. |
| L2C r4 | 24 indexed Bank Net members plus ten displayed data edges checked against source ports and widths; six detailed interface sheets separately endpoint-checked | Bank Array macro with explicit indexed ports, plus aligned endpoint-expanded sheets | PASS as overview paired with detail sheets. Control view and requester boundary arrows are absent. |

The DMA2 and NoC5 source and reviews are preserved in [`DMA2 overview evidence`](../../samples/astra/dma2-7db6dc7/artifacts/direct-plan-overview/README.md) and [`NoC5 overview evidence`](../../samples/astra/noc5-7db6dc7/artifacts/direct-plan-overview/README.md). They support a bounded conclusion: **manual representation planning can avoid a single unrolled rectangle-and-route view across different architectures**. They do not establish that a shared agent role, schema, or production executor can select and render those representations. Each overview was produced by a fixture-specific script, and in NoC5 the source is a synthetic artifact whose original generation input is unavailable in this checkout.

Therefore, current evidence shifts the next root-cause experiment toward the missing Plan→Executor contract: define the view's explicit member-to-macro mapping, detailed-view links, visible-edge mapping, omitted-control inventory, and endpoint-check semantics in one schema; then consume that schema with a shared executor on L2, DMA2, and NoC5. Keep distinct image scopes and don't compare an overview pass against an Engine detail image as if they were equal. A positive manual image is not proof that current Circuit IR or placement is fixed, and no production harness implementation has yet been changed by these experiments.

## 34. Plan-consuming L2 overview probe (2026-12-14)

The previously reviewed R4 PNG was regenerated with a changed data source in the experiment script: `render-overview-r4.mjs` now reads `overview-plan.json` instead of independently listing the six Bank interface Net families. It verifies Plan source hash/revision/module, confirms that its interfaces + singleton Nets + hidden control Nets partition all 110 source Nets exactly once, resolves each indexed member through the declared Bank array, and derives the family Net ID list and bit width from the Plan and Circuit IR. Ten additional drawn data edges must be accounted for by Plan interface/singleton membership and pass endpoint/width/port checks. The targeted Plan validator separately reports 24 resources/110 Nets for this Plan; its saved report is [`plan-validation.json`](../../samples/astra/l2c-v2-r4/plan-validation.json).

Reproduce with `node samples/astra/l2c-v2-r4/render-overview-r4.mjs`. It reports `PASS_PLAN_DRIVEN_BUNDLE_SELECTION_AND_SOURCE_ENDPOINT_WIDTH_PORT_CHECKS`, 110/110 Plan membership, 24 indexed members, and ten additional displayed edges. The output PNG hash is unchanged (`1c8fe897daacc790f732f696b48b884f0cd380757c4805f65afcd64b617b0b18`), so the existing blind image review still applies to the exact same pixels.

This improves Plan-to-render data flow for the tested view, but it is not a generic executor: positions, symbol shapes, labels, colors, family presentation roles and route coordinates remain explicit in the L2 script; detail-sheet links remain presentation constants; the control routes remain hidden. The visual renderer still lacks an automated resource-box-overlap check, and the coordinate-free contract does not encode a complete view-set schema that can generate both overview and detail sheets. The next meaningful experiment is to consume the same Plan schema for an existing DMA2 or NoC5 overview without copying its fixture-specific edge lists, then determine what shared presentation contract is still missing.

## 35. Latest production View Planning: indexed semantics exist, but L2 placement still fails (2026-12-14)

An audit of the latest pushed production branch `origin/harness-v0.12-view` at `7bbc388e6e82cfa056b8ef7bc0d7ffef39d423b6` corrects an earlier broad statement in this report: production now has a View Planning stage (`docs/32-view-planning.md`, `harness/view.js`, and CLI `--view`). This is newer production code than the historical experiments above. The experiment worktree remains read-only at that commit; this evaluation branch does not modify it.

### View IR isolated from placement

Using the accepted L2C r4 fixture, `inspect(circuit, automatic(revision))` followed by `planView(circuit, source, parseView('indexed'))` was run directly, without invoking placement, routing, rendering, or validation. The result has 32 projected resources, 92 drawable Nets, and six inferred indexed bundles containing 24 unique source Net IDs. The families map in index order to the corresponding `b0..b3` ports:

| Hub | Net family | Width | Channels |
|---|---|---:|---:|
| `fdemux` | fill → `b[i].fill` | 520 | 4 |
| `issue` | request → `b[i].req` | 200 | 4 |
| `mrd` | `b[i].mrq` → memory read arbiter | 48 | 4 |
| `mwr` | `b[i].mwb` → memory write arbiter | 560 | 4 |
| `reply` | `b[i].rsp` → response arbiter | 144 | 4 |
| `akdemux` | ack → `b[i].ack` | 8 | 4 |

Each bundle member retains its exact source Net ID, Bank index, Bank port, hub port, direction and width; the 24 IDs are unique. The builtin indexed View IR therefore already represents an important part of the desired abstraction without electrically merging the independent Nets. However, `interface` and `functional` infer zero bundles for this same fixture; only `indexed` recognizes these arrays. This is a present capability with a narrow recognition contract, not evidence that the entire desired Diagram Architect exists.

### CLI rendering failures after planning

Targeted CLI runs were attempted against this exact fixture and commit:

```powershell
node harness/cli.js generate examples/l2c-v2-r4 runs/astra-r4-view-indexed-20261214 --view indexed
node harness/cli.js generate examples/l2c-v2-r4 runs/astra-r4-view-interface-20261214 --view interface
node harness/cli.js generate examples/l2c-v2-r4 runs/astra-r4-view-functional-20261214 --view functional
```

All three end with `FAIL` / `no feasible placement`; no reviewable PNG is produced. Indexed attempts include automatic route failures for `t_isp`, `ixb_issue_Bank2_out`, `ixb_mwr_Bank2_in`, and `ixb_mrd_Bank2_in`, along with candidate failures on a null pin set. Interface/functional attempts fail on routes including `t_memwr`, `t_b1rsp`, and `t_b0mrq`, and have the same null-pin candidate failures. Since the isolated `planView` call succeeds and creates correct bundle mappings, these outcomes localize the observed block to placement/pin assignment/routing on the tested L2 fixture; they do not indicate a failure to infer the indexed View IR. They do not identify which single later-stage algorithm is the sole cause.

### Corrected root-cause interpretation

The old hypothesis that production lacked View Planning is no longer current. The actual distinction is:

1. Production can infer and encode six useful indexed Bank interfaces for this L2 fixture.
2. The generated View IR has not yet been shown to yield a rendered image on this fixture through the production layout/router.
3. The manually authored R4 overview Plan is a separate evaluation schema and renderer; production `--view` does not consume that coordinate-free Plan or its paired-detail contract.
4. The direct R4 image's blind visual PASS does not validate the failed production route or prove a shared Plan-to-Executor pipeline.

Accordingly, a claim that representation planning is wholly absent is unsupported. A more precise gap is the missing bridge from a valid representational choice to geometry that the production placer/router can realize, plus limited cross-view orchestration and view-specific completeness. Future root-cause conclusions must distinguish Circuit IR, inferred View IR, geometry/pin assignment, routing, rendering, and image review. No full test suite was run, and no production source was changed.

A targeted follow-up explains one class of candidate errors more precisely. In `harness/comb.js`, `combPlan` returns `null` if any non-array instance is not reachable from the inferred array hubs through visible Nets. The r4 projection has four requester boundary/control-only instances (`rdy0`, `rsv0`, `rdy1`, `rsv1`) that are intentionally not connected in the visible data-path graph. They remain unplaced by this Bank-array template in all four tested view modes (`detail`, `interface`, `functional`, `indexed`). `auto.js` then sends the null candidate to `layout`, which reads `plan.pins`, producing the recorded `Cannot read properties of null (reading 'pins')` candidate failures. This is a candidate eligibility/error-handling defect around hidden control-only nodes, not proof that indexed bundle mapping itself is malformed. The check was isolated by calling `arrayOf` and reproducing the template's visible-net reachability condition; no code was changed.

## 36. Blind review iteration: Bank-select dead ends found and corrected (2026-12-14)

A fresh image-only review of the previously accepted R4 overview returned **CONDITIONAL**: requester fanout junctions looked crowded, response outputs crossed the egress frame, and indexed swatches were small. R5 filled the actual request fanout junctions and enlarged the response group to include requester endpoints. A second blind review remained conditional because `4 × 200b` / `4 × 144b` notation could be read as depth or payload width, and the control scope was not prominent. R6 clarified the scope and FIFO notation, but an independent PNG-only review **rejected** it: the visible Bank-select blocks appeared to be dead ends, with no route showing how PA[7:6] reached dispatch.

R7 adds the two selector control Nets to the overview using dashed, labeled 2-bit routes. `render-overview-r7.mjs` now verifies `t_sel0: bs0.sel → issue.sel0` and `t_sel1: bs1.sel → issue.sel1` against Circuit IR endpoint, direction, kind, width and the Plan's hidden-semantic inventory before drawing. The renderer also preserves the prior check of all 110 source Net Plan classifications, six four-member indexed families (24 exact independent Net IDs), ten other visible data edges, and Bank index/port/width mapping. Reproduce with `node samples/astra/l2c-v2-r4/render-overview-r7.mjs`; the targeted result is `PASS_PLAN_DRIVEN_BUNDLE_SELECTION_AND_SOURCE_ENDPOINT_WIDTH_PORT_CHECKS`. PNG SHA-256: `d1eb209870985dc468e2e0e992e4bf11522e2daa886b1250e090541a8ce26b53`.

A new independent reviewer given only the R7 PNG returned **PASS** for a data-path architecture overview: both select routes trace to separate dispatch inputs; the closely spaced arrowheads are a minor density issue. Review records and rejected/conditional comparison candidates are under `samples/astra/l2c-v2-r4/artifacts/direct-overview-r{4,5,6,7}/`.

This is direct AI-authored SVG composition outside the production placer/router. It demonstrates that a representational omission (control dependency) can make a clean overview misleading, and that the correction requires diagram semantics plus endpoint checking, not just placement. It is still an L2-specific composition: Bank members remain abstracted; D1–D6 carry indexed endpoints; 64 of 66 control Nets are not drawn; external request boundary arrows and Bank internals are not shown. Geometry-overlap automation and cross-fixture execution are missing, so this does not yet prove a reusable Diagram Architect or complete controller drawing.
The R7 renderer also serializes the two select-route waypoints and checks that each route is orthogonal and begins/ends on the visible source/destination block boundaries. This strengthens the specific geometric evidence for the added control edges; it is not a general pixel-to-Net geometry verifier.

## 37. Generic diagram-planning rules proposed from the L2 review loop

The R4–R7 sequence suggests the following candidate rules for a reusable Diagram Architect / Visual Planner skill. These are proposals derived from three independent circuits' earlier overview experiments and the L2 R7 blind review; they are not yet validated as production behavior.

1. **Declare the view contract before drawing.** State whether the artifact is a data-path overview, controller architecture, expanded schematic, or operation overlay; identify represented hierarchy, abstraction boundaries, and intentionally omitted controls.
2. **Do not leave visible decision resources semantically dangling.** If a selector, arbiter, or scheduler is shown, display the control dependency needed to understand its effect on the visible datapath, or explicitly absorb it into a labeled macro. A port/box that appears to be a functional resource must not visually terminate without a reason.
3. **Preserve indexed identity when abstracting repeated links.** Declare each independent member Net, index, exact source/destination ports, direction, width, and detail view. A bundle is a visual grouping, never an electrical join. Draw true fanout junctions distinctly from crossings.
4. **Disambiguate units and containment.** For queues, specify depth and payload bits per entry; keep requester outputs inside their declared egress group or draw the boundary explicitly.
5. **Check the visible geometry as well as the source mapping.** Every explicitly drawn path should be tied to its declared endpoint anchors. Source-Net coverage can pass while the image remains unreadable or misleading; an independent image-only review is still required.
6. **Keep overview and detail acceptance separate.** A macro overview can be accepted only with an explicit scope and linked endpoint-expanded detail views; do not call it a complete design schematic.

### Proposed cross-fixture acceptance gate

Before claiming these as general harness rules, execute the same Plan-to-view contract without fixture-specific connectivity rewrites on one additional repeated-array design (DMA or NoC), and one non-array parallel design (Vector MAC or Gate-SIMD8). For each, require exact once-only Net classification, endpoint/index/width checks, geometry anchors for displayed paths, no misleading visible dead ends, and a blind image-only review bound to the PNG hash. A failure should identify whether the missing general mechanism is representation planning, route geometry, resource symbol semantics, or view-set validation. Until that experiment passes, the rules above remain learning candidates rather than a validated shared skill.

## 38. Cross-fixture R2 semantic relation review (2026-12-14)

Two fresh image-only reviews were run against new direct-authored overview variants, leaving prior R1 images untouched:

| Fixture | Source-mapped R2 change | Targeted checks | Independent image review |
|---|---|---|---|
| DMA2 | Draw `release0/1` as separate dashed Retire-i → AGU-i semantic links, labeled 3-bit and explicitly “not physical routes” | Renderer classifies 20/20 Nets; checks both release endpoint pairs, control kind, width, and pin directions | CONDITIONAL: relation is clear; long read-return/write-beat routes, row crossings, and small labels still impair tracing |
| Vector MAC | Draw external 16-bit `weight_input` entering Weight FF; add per-lane ACC FF→ACC ADD feedback glyphs | Renderer classifies 70/70 Nets; checks weight boundary endpoint/width and all eight 40-bit feedback Net endpoints; `check.mjs` passes for 67 instances/70 Nets | CONDITIONAL: weight input and feedback are visible; loop is a symbolic summary; detailed circuitry/control remains abstracted |

Reproduce with `node samples/astra/dma2-7db6dc7/render-direct-plan-overview-r2.mjs` and `node samples/astra/complex-vector-mac/render-direct-plan-overview-r2.mjs`; targeted VMAC topology check: `node samples/astra/complex-vector-mac/check.mjs`. The PNG hashes, mappings, and blind-review records are in each `artifacts/direct-plan-overview-r2/` folder. No full test suite was run, and no production source was changed.

### Cross-fixture implication

The R2 observations are consistent with the L2 R7 finding (§36): a diagram can be geometrically clean yet semantically misleading when a required control, boundary, or feedback relation is absent or shown as a loose annotation. This supports the candidate planning rule that every visible resource relation needed to interpret the declared view must either be drawn as a checked relation or be explicitly declared outside scope. The evidence is still bounded: DMA2 controls are schematic relation glyphs, VMAC feedback is symbolic, and both drawings are hand-authored overview SVGs outside the production Executor. Blind review supports visual interpretation only; source checks support the listed topology claims. Neither demonstrates generic automatic Diagram Planning.

## 39. Diagram Architect / Visual Planner boundary for Agent Core (2026-12-14)

PR #33 (`docs/semiconductor-agent-core.md`, SAC-003/005/006) and Issue #34 already require circuit understanding, specialist roles, self-replanning, and an existing Engine tool. They do not yet define the handoff between **Diagram Architect** and **Visual Planner** at a field level. The R2 reviews reinforce why the boundary matters: source correctness alone did not make the signal relations legible, and a visual glyph can clarify semantics without claiming a pin-level route.

### Proposed responsibility split

| Stage | Decides | Must preserve | Output contract |
|---|---|---|---|
| Circuit Understanding / Reviewer | What resources and relations are evidenced by RTL/specification; what remains assumed | Source references, resource-vs-process distinction, endpoint/width truth | Approved Circuit IR + source map + review findings |
| Diagram Architect | What question the sheet answers; hierarchy, abstraction, resource grouping, array/bundle choice, shown/omitted relations, symbol semantics, overview/detail/operation-view set | Circuit IR connectivity and resource identity; every abstraction must have a declared expansion or omission | View Contract / Diagram Plan, independent of coordinates |
| Visual Planner | Relative macro placement, per-family routing regions, port side/order, channel reservation, candidate floorplans; when to return for regrouping or abstraction change | View Contract, exact Net membership, indexed correspondence, electrical non-join semantics | Geometry-independent Floorplan Plan with candidate alternatives and evidence |
| Drawing Executor | Convert an accepted Plan to geometry and SVG/PNG using the existing Engine or direct authoring candidate | Resource shapes, ports, Net topology, explicit relation-vs-route distinction | Render plus coordinate/endpoint manifest |
| Diagram Reviewer | Read the rendered image without relying on the author narrative; compare visible readback to View Contract and source map | Independent review context and image hash | Findings and verdict separated from mechanical validation |
| Coordinator / Learning | Enforce gates, budgets, retries, manifest and candidate Skill lifecycle | Policy, approvals, immutable accepted Circuit IR | Reproducible run record; unverified learning remains a candidate |

### Handoff invariants to test

1. **Diagram Plan cannot invent hardware.** Each drawable is either a source-mapped resource, a labeled boundary/interface, or an explicitly non-electrical annotation. It cannot turn a procedure verb into an instance.
2. **Abstraction does not modify circuit meaning.** A Bank Array or lane template has a complete, ordered mapping from every represented member/index to the original independent Nets. Visual grouping is not an electrical join.
3. **Shown relation is typed.** A physical Net route, semantic relation glyph, bundle spine, and explanatory annotation are different render objects. Each carries a `relation_kind`; only an electrically mapped route claims endpoints/pin geometry.
4. **Planning order is reversible.** If a route demand exceeds channel capacity, pin crowding or visual readback fails, Planner may return to resource grouping, view scope, or abstraction. It must not be constrained to Router-only repair.
5. **View completeness is declared.** A view lists required resource/relationship facts and omissions; Reviewer readback checks those facts. Overview and detailed schematic acceptance remain separate.
6. **Candidate comparison is structural.** Candidates must differ in view representation or resource/group topology as well as coordinates; a 100-seed sweep of one flawed view plan does not count as 100 design ideas.

A minimal Diagram Plan object could contain: `view_id`, `purpose`, `hierarchy_scope`, `resource_drawables[]` (source refs, role, symbol, grouping), `relation_drawables[]` (Net IDs or semantic refs, kind, index map, width, direction, visible/hidden reason), `abstraction_map[]` (drawable→source resources/Nets), `required_readback[]`, `declared_omissions[]`, `detail_views[]`, and `acceptance_contract`. The Visual Plan can then add `macro_groups[]`, `relative_placement[]`, `port_assignments[]`, `routing_channels[]`, `candidate_family`, and `capacity_diagnostics` without changing the Circuit IR.

These are proposed contracts, not currently implemented capabilities. Existing R2 direct SVG work remains fixture-authored; the renderer-side source and glyph-geometry checks are validation prototypes, not a reusable Planner. No production code change is implied by this section.

## 40. L2 operation-view coverage audit (2026-12-14)

The r4 `operations.json` contains eight operation narratives (97 step references). `audit-operation-view-coverage.mjs` resolves each step ID against every Circuit IR module, then partitions it against the R7 top-level Plan's displayed and hidden Net sets. Reproduce with `node samples/astra/l2c-v2-r4/audit-operation-view-coverage.mjs`; detailed source/Plan hashes and per-step endpoint, width, module and scope are in [`operation-view-audit`](../../samples/astra/l2c-v2-r4/artifacts/operation-view-audit/README.md).

All 97 step references resolve uniquely to one Net in the seven-module Circuit IR. However, the R7 overview can display only 0–8 of the steps per operation; 2–14 steps per scenario belong to child modules, and the MSHR-full scenario also uses four hidden control steps. Thus the 8 scenarios cannot be honestly portrayed as operation overlays on the single R7 overview. They require a stable-base multi-view set (top view plus relevant child detail sheets), with a cross-view correspondence contract and control/state representation for the scenarios that depend on it.

This audit does **not** verify step-to-step port adjacency, data/control causality, cycle timing, or rendered images. Existing `operations.json` is an ordered narrative over uniquely named Nets, not yet a machine-validated execution trace. The missing next artifact is an operation-view Plan that binds each step to `(module, resource path, Net ID, endpoints, conditions, order/parallel relation, view IDs)` and is validated against the IR before any overlay is rendered. The bank detail overlay experiment in the older L2C-1 fixture is not interchangeable with r4; it cannot satisfy the current r4 operation-image requirement.

The operation-view audit was followed by one targeted current-main CLI run (`main` merge base `8a59010`): `node harness/cli.js generate samples/astra/l2c-v2-r4 samples/astra/l2c-v2-r4/artifacts/engine-auto-8a59010 --auto`. It failed without SVG/PNG: center/right/fold/grid fail on `t_b3mwb`, columns on `t_memwr`, and structured candidates on group/node overlaps. The exact validation artifact is retained under `artifacts/engine-auto-8a59010/`. Therefore no production-generated stable base exists for r4 operation overlays yet; do not claim their absence is solved by the direct-authored R7 view.

## 41. Current-main DMA2 automatic-generation recheck (2026-12-14)

To continue after the L2 production failure without changing the fixture, the current checkout based on main `8a59010` ran `node harness/cli.js generate samples/astra/dma2-7db6dc7/input samples/astra/dma2-7db6dc7/artifacts/engine-auto-8a59010-r2 --auto`. It emitted no image. Center/columns fail `hd0`, right/fold fail `aw0`, grid fails `m_w`; structured candidates fail `g_axi`/`csr` group overlap or `ch1`/`ch0` node overlap. The exact report is retained in [`DMA2 current-main failure`](../../samples/astra/dma2-7db6dc7/artifacts/engine-auto-8a59010-r2/validation.json).

This is not the same connection defect as L2 (`t_b3mwb`/`t_memwr`), but both fixtures show that current production auto mode cannot emit the baseline overview and that structured candidates may fail before routing due group/resource overlap. Because no base SVG/PNG exists, production-path operation overlays are not currently producible for either fixture. Direct-authored overview candidates are separate and remain conditionally reviewed. This adds cross-fixture evidence for a Planner/Executor handoff or structural feasibility gap; it does not isolate one generic root cause.

## 42. Gate-SIMD8 targeted defect injection and checker coverage (2026-12-14)

The accepted synthetic Gate-SIMD8 fixture was copied to isolated negative-case directories and the sample checker was run against three deliberately malformed IR variants. Reproduce with `node samples/astra/gate-simd8/reproduce-connection-defects.mjs`, followed by `node samples/astra/gate-simd8/check.mjs` for the unchanged positive fixture. Outcomes: cross-slice A-net fanout into `and1` is rejected by the bit-index isolation assertion; a width change on `a_q0` is rejected by source-port width comparison; removing `and_q0 → muxlo0.zero` is rejected as an unconnected MUX input. All three expected negative cases were caught, while the baseline passes at 114 instances/130 Nets. Mutated hashes and exact diagnostics are in [`connection-defect-reproduction`](../../samples/astra/gate-simd8/artifacts/connection-defect-reproduction/README.md).

This meets a narrow P0 fixture-checker defect-reproduction item. It is **not** evidence that the production Validator rejects these defects, because the mutations were tested against the sample `check.mjs` and the production CLI does not produce a Gate-SIMD8 image at this scale. The existing direct-authored schematic and five fixed-base overlays have independent image-only PASS reviews, but are not production output or RTL verification. The remaining Gate gap is production-level negative validation and automatic generation of the full repeated circuit.

## 43. Current-main Gate-SIMD8 automatic-generation recheck (2026-12-14)

The full 8-slice Gate-SIMD8 input (`114` instances, `130` Nets; source SHA `de8737f2ffebdbc60f472d3222db770c8859b5030f99e2fd94b4026b701e4a25`) was run through the production CLI at current-main merge base `8a59010`:

```powershell
node harness/cli.js generate samples/astra/gate-simd8 samples/astra/gate-simd8/artifacts/engine-auto-8a59010 --auto
```

Outcome: **FAIL, no SVG/PNG**. Center/grid/columns cannot route `a_q0`; right/fold and most structured candidates cannot route `b_in0`; some structured candidates fail `b_in1`, with a spread candidate also failing `b_q0` label space. The preserved report is [`Gate-SIMD8 current-main failure`](../../samples/astra/gate-simd8/artifacts/engine-auto-8a59010/validation.json). This confirms the production-path limitation independently from the three sample-checker negative cases (§42). The readable direct schematic and five overlays do not establish current Engine generation.


## 44. VMAC fixed-base operation overlays (2026-12-14)

Added missing VMAC operation references for the registered product-to-ACC-ADD links (`product_q0..7`), accumulator feedback at reduction leaves (`acc_feedback0..7`), and result FIFO output (`result_output`). The three operation narratives now resolve 25/32/17 unique top-level Net IDs respectively; the sidecar binds each selected ID to source, sinks, kind, and width. `node samples/astra/complex-vector-mac/check.mjs` passes at 67 instances/70 Nets.

Reproduction, image hashes, and independent image-only verdicts are in [`VMAC fixed-base overlays`](../../samples/astra/complex-vector-mac/artifacts/operation-overlays-r1/README.md). The reviewer saw only the rendered PNGs. After one review cycle, the MultiplyAccumulate overlay removed numbered markers that hid lane text and now receives PASS. IssueOperands and ReduceRetire remain CONDITIONAL due to clipped indexed-width notes / overly prominent outlines and outline overlap with paths. No view is represented as a production Engine result or a verified execution trace. The direct-authored overlays keep the base geometry fixed and preserve exact Net identity in the JSON sidecar; these are still prototypes, not general operation-planning capability.


## 45. L2 same-IR comparison: direct Diagram Plan vs production Engine (2026-12-14)

Rechecked the L2 r4 top-level source (`851fb76b…`) and coordinate-free overview Plan (`6817da65…`) on the evaluation branch after refreshing `origin/main` (`8a59010`, same merge base). The narrow plan validator reports 24/24 resource roles and 110/110 source Net partition coverage. It is source mapping only; the separate R7 render check resolves indexed members and widths, and independently reviewed PNG `d1eb2098…` is PASS. R7 represents the four physical Bank instances as one ordered Bank Array drawable, bundles only indexed interface families, and sends six family sheets to detail. It deliberately does not show 64 of 66 control Nets or Bank internals in the overview.

| Method | Same top-level Circuit IR? | Result | What it establishes |
|---|---|---|---|
| Current production `generate --auto` on main `8a59010` | Yes (24 instances, 110 Nets) | FAIL before image output: route failures include `t_b3mwb`/`t_memwr`; structured candidates also hit group/node overlaps. | Current main cannot produce a visual baseline for this circuit. There is no production image to compare for readability. |
| Direct-authored R7 SVG from the coordinate-free Diagram Plan | Yes | Plan partition 110/110; 24 indexed members mapped; 10 additional drawn edges source-checked; image-only independent PASS. Geometry overlap checker is explicitly `NOT_RUN`; only two control paths are endpoint-anchored. | Purpose/abstraction planning can produce a readable overview plus focused member details outside the production Engine. This is a fixture-specific executor, not a reusable Agent or proof of all-Net routes. |
| Concept-led coordinate Layout Plan C1 passed to `plan-apply` on development snapshot `7bbc388` | Yes, same accepted r4 source | REJECTED before routing/rendering: 37 geometry errors (12 node overlaps, 25 group-frame errors). C1 is a separate earlier development snapshot and is not a current-main run. | A concept translated into coordinates is insufficient when the Engine's symbol geometry/text sizing and group constraints reject it. It is not a visual comparison. |

This cross-check sharpens the root-cause claim: **the planning abstraction has measurable value, but neither “direct SVG” nor “AI intent → current Engine” has yet been compared end-to-end at equal completeness.** R7 shows that grouping four Banks and distributing detail can communicate the overview; it does not prove the current production Engine's renderer is the only constraint, because the Engine emits no image. C1's failure shows a distinct symbol/model contract problem: long behavioral `detail` text affects `boxSize`, even though display text and engineering metadata should be separate. Do not use direct R7's visual PASS as evidence that the current Agent can autonomously design such a Plan; the artifact is an AI-authored, manually encoded fixture script with fixed coordinates.

Rechecks performed: `node samples/astra/diagram-planning-contract/validate-plans.mjs samples/astra/l2c-v2-r4/overview-plan.json` and `node samples/astra/l2c-v2-r4/render-overview-r7.mjs`; R7 hashes and gate states reproduced. The exact current-main failure details remain in [`engine-auto-8a59010`](../../samples/astra/l2c-v2-r4/artifacts/engine-auto-8a59010/validation.json); R7 details are in [`R7 evidence`](../../samples/astra/l2c-v2-r4/artifacts/direct-overview-r7/README.md); C1 provenance/rejections are in the L2 r4 [method comparison checkpoint](../../samples/astra/l2c-v2-r4/README.md).

### Highest-value next experiment

Run three arms on this exact source and declare the same view contract before rendering: (A) production Engine direct from current accepted inputs; (B) a coordinate-free Diagram Plan plus manual direct SVG executor; (C) that exact Diagram Plan through a production Engine adapter. Compare visual readback only when each arm emits an image; separately record plan feasibility and completeness. Current evidence has only B images, A no-image failure, and a different coordinate-plan C1 preflight failure. For an informative C arm, the adapter must accept grouped instance arrays, bundle-to-member maps, semantic-vs-physical relations, display labels separate from detailed metadata, relative placements/port assignments, and detail-view links; it must preserve every independent Net and expose route-capacity diagnostics before accepting coordinates. A successful image still requires blind readback and endpoint/width validation; no sequence of seed variants or cosmetic symbol tweaks substitutes for these structural arms.


## 46. Concept-led placement through current-main auto-router (2026-12-14)

To test the missing “Diagram Plan → production Engine” handoff with an actual current-main run, the vertical-bank C1 concept was translated to the supported `placement.json` shape (32 centers including projected boundary ports, 82 explicit visible port placements, `auto:true`) and sent through `node harness/cli.js generate`. This was a focused L2 experiment, not a full test suite. Reproduce with `node samples/astra/l2c-v2-r4/prepare-current-engine-plan-probe.mjs` then the CLI command in [`Plan/Engine probe`](../../samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/README.md).

First, the canonical C1 coordinates with verbose resource detail stopped on `node overlap rdy0 rq0`; the production `boxSize` measurement for this exact source is `rq0=177×34`, `rdy0=254×34`, and `issue=1784×34` because `detail` text is included in width. The reproduction adapter then created a derived view input with all 86 optional detail fields retained in a metadata sidecar, an identical topology fingerprint (`898ba00c…`), a view-only hidden rectangle for the spanning logical group `g_lower`, and explicit C1 port sides/orders. Those transformations allowed the Engine to get past early symbol and group geometry. With the Fill demux moved west and response egress south, current main still fails before rendering: `no automatic route t_b2fill`; the captured output contains no SVG/PNG. The selected geometry/input and run report are archived in the linked artifact folder.

This is the first same-Circuit-IR-topology experiment in which a Diagram-Architect-style placement reaches the current auto-router after presentation-only changes. It provides evidence for three coupled gaps: (1) detail text is treated as label ink by the symbol sizer, (2) logical functional groups can only become simple enclosing rectangles in this path, and (3) routes are still attempted as per-Net orthogonal paths without an interface-bundle trunk/tap abstraction. It does **not** prove route failure is inevitable for a vertical array, nor that a better floorplan cannot route; no visual result exists to review. The direct R7 overview remains a different abstraction with bundled array relationships and focused detail sheets, and the previous production auto baseline remains a no-image failure on `t_b3mwb`/`t_memwr`.

The next experiment should be structural, not another coordinate seed: allow the Planner to reserve an indexed refill trunk and per-Bank taps or choose the horizontal/partial-expansion view, then compare that rendering against the exact same source map. Keep “not routed,” “route feasible,” “visual readback,” and “source connectivity verified” as separate outcomes.


## 47. Explicit multi-bend refill diagnostic (2026-12-14)

On the C1 current-main probe input, `t_b2fill` (`fdemux.o2` → `b2.fill`, 520 bit) had anchors `[712,110]` and `[1120,738]`; `t_b3fill` (`fdemux.o3` → `b3.fill`) had `[736,110]` and `[1120,968]`. The auto-router failed on these Nets in sequence. Supplying a legal four-bend path for each (exact distinct tracks in [`explicit-fill-route-probe.json`](../../samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/explicit-fill-route-probe.json)) let the Engine advance past both routes; it then failed at `t_b1req`, and emitted no image. Reproduce with the two preparer scripts and CLI commands in the [probe README](../../samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/README.md).

This is direct evidence of a bounded search-shape limitation on the chosen floorplan: `findRoute()` enumerates direct and one-/two-waypoint paths, then fallback forms with at most three intermediate waypoints; the accepted explicit examples require four interior waypoints to route around the repeated Banks and preserve obstacle clearance. The evidence does not say all legal routes need four bends; it shows the tested candidate's accepted route is outside the generated set. Separate fill Nets were given y=130 and y=150 source tracks. Aligning both on y=130 was rejected as `wire overlap`, confirming that interface-bundle display must not become an electrical short and that net-aware separate channels/taps are required. Source file `harness/router.js` was inspected; no production code was changed.

The immediate next unmet relation is `t_b1req`; there is still no full Engine image to independently review. Repeatedly hand-authoring every remaining route would obscure the architectural result, so this probe stops at the first post-refill auto failure. It strengthens the case for global route-channel planning and a Planner feedback loop, but does not prove that the vertical Bank arrangement is inherently infeasible.


## 48. NoC5 operation coverage vs hidden credit control (2026-12-14)

Audited the preserved NoC5 top Circuit/Operation/Layout from candidate `7db6dc7`; no production code or image was changed. Reproduce with `node samples/astra/noc5-7db6dc7/audit-operation-view-coverage.mjs`. The source is 14 instances/92 Nets (20 data, 72 control); the base Layout has 20 routed data Net IDs. The three operations have 4, 8 and 5 unique data-Net references, all resolving to top-level endpoints and present in the base route set. None includes a control Net. Fifteen control Nets match the credit/credit-state family; no explicit credit-return/resume scenario is in the Operation input. The exact source maps and hashes are in [`NoC5 operation audit`](../../samples/astra/noc5-7db6dc7/artifacts/operation-view-audit/README.md).

This is consistent with the independent image reviewer, who could follow the five ingress/egress data rows but could not trace VC arbitration, the allocator, credit use/return, or a blocked-flit resume. The current base Layout has no route for hidden control Nets, so inserting a control Net ID into an operation file cannot create a legitimate drawn overlay. The underlying defect is the missing typed semantic/control relation view in the Diagram Plan→Executor contract, not absence of more data-path operation names. A proper follow-up must bind control relation IDs to module paths, ports and VC indexes, show the no-credit/return/resume state progression on a stable base, and preserve the distinction between semantic control relation and physical Net route. No protocol behavior is independently proven by this synthetic fixture.

## 49. NoC5 credit-return overlay feasibility (2026-12-14)

Ran `node samples/astra/noc5-7db6dc7/audit-credit-relation.mjs` against the same preserved synthetic fixture. The script checked ten exact source/sink pairs spanning `cinE`, `crokE`, west-input requests/grant, east-output grant/select, and the W-to-E data plane. All endpoint checks pass. The three existing operation records still reference zero control Nets and carry no initial credit state or temporal trace. The source assumptions say the output credit counter increments on returned credit and the switch allocator requires credit, but this only supports a role-level relationship; it does not specify a concrete no-credit stall and resumed flit sequence.

Decision: **do not author a temporal credit-return operation image from the current Operation input**. It would imply protocol details not encoded or verified by the fixture. The required missing state/request/VC/grant/data bindings and hashes are in [`NoC5 credit relation audit`](../../samples/astra/noc5-7db6dc7/artifacts/credit-relation-audit/README.md). This is a fixture content limitation, not evidence that the renderer cannot show a semantic overlay. To unblock a faithful overlay, enrich the operation/state model, validate it against module connectivity, then keep control relations explicitly distinct from electrical routes and preserve the base resource positions.

## 50. NOC3 base quality gate and native overlay capability (2026-12-14)

Reviewed the saved NOC3 detail image `samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/modules/m-4e4f4333.png` and its Layout/SVG. The image is **FAIL as an Operation View base**: control resources are laid in a detached horizontal strip, the view is extremely wide, and the hidden-control relationship dump occupies multiple footer rows. This is consistent with the existing candidate independent review; the new check does not recast that base as accepted. The resource and coordinate deficiencies belong to Claude's base-diagram workstream, not a Codex overlay-specific redraw.

A narrow API probe used the saved SVG's exact `<g id="base">` and saved Layout, without invoking the failing automatic-layout CLI. `harness/render.js::overlay` successfully highlighted routed data Net `n_rx_flit`; the output retained the exact base-group markup (SHA-256 `573d41e2880c6e5a1b491e6c232dded244337bc14eff6634868ed8f20c64fc06`). Probe output is `samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/modules/m-4e4f4333.op-probe.svg/png`. This establishes only that the renderer can put a simple data-Net highlight over a frozen drawing. The appended generic “Transfer steps” panel and the rejected base make this a mechanics probe, **not** a design-quality pass or the desired operation artifact.

The same API rejects hidden control refs `north_egress_credit_return` and `east_egress_credit_return` as “unknown, hidden or repeated net”: the Layout contains 23 visible routes, while those control relationships are not route geometries. Separately, `samples/astra/multiclock-noc/artifacts/candidate-7db6dc7/operations.json` is empty and `schemas/overlay.schema.json` permits only time-ordered text steps and `net_refs`. It has no event timestamp, state-variable/instance/port binding, FIFO occupancy/full state, credit value, arbiter grant, or control-relation reference. Thus this saved candidate cannot faithfully generate the requested VC0 stall / VC1 transfer / credit-return / resume overlays. Do not infer those values from the image or hand-authored event prose.

The old MCS-OP08 directly authored SVG is now explicitly marked **REJECTED / superseded** in its README: its earlier image review addressed legibility only and did not satisfy the fixed production-base requirement. Next work is gated on Claude delivering and independently reviewing a corrected NOC3 base. Codex's follow-up should then bind preserved event data to stable Circuit IDs and reuse the same Operation data across multiple states; any missing event-to-Net/Port provenance must remain visibly unresolved. No production engine or schema was changed here.

## 51. VMAC8 current-main P0 automatic-generation recheck (2026-12-14)

Fetched main and verified its head is `8a59010b66d24c9a681e4c7a4c39b48729492add`; the evaluation worktree contains that exact main ancestor. Re-ran `node samples/astra/complex-vector-mac/check.mjs` (PASS: 67 instances, 70 nets, endpoints/widths/lane feedback/reduction) and two fresh `node harness/cli.js generate samples/astra/complex-vector-mac <new-output> --auto` runs against unchanged fixture SHA `a4443b2bd7cf829560026d65842ccd1eeb5774fffdf005723c3e4d2d939b236e`. Both runs returned byte-identical FAIL diagnostics and emitted no image. The artifact README and saved validation are in [`VMAC8 current-main reproduction`](../../samples/astra/complex-vector-mac/artifacts/candidate-main-8a59010/README.md).

The candidate loop reproducibly fails on `acc_feedback0` junction placement, several `acc_feedback*`/`acc_next1` routes, and one uncaught folded-candidate error (`Cannot read properties of undefined (reading 'gate')`). This strengthens the established fact that current main cannot render this exact synthetic 8-lane, accumulator-feedback topology; it does not isolate a single algorithmic cause or establish a general scale limit. There is no PNG, so visual quality remains NOT REVIEWED. The prior `245352e` image does not substitute: it is a different, older engine snapshot and was already independently rejected. Required generic acceptance is an unchanged IR rendered to image, all feedback/reduction endpoints intact, useful failure behavior without an uncaught exception, then independent visual review and transfer to L2/NoC/DMA. This is P0 progress, not completion of the P0 vector-MAC goal.

## 52. Gate-SIMD8 production model inspection negative cases (2026-12-14)

Reused the three existing malformed-fixture mutations but called current main `harness/model.js::inspect(circuit, autoPlacement)` directly, to distinguish pre-placement IR validation from the already documented full-CLI no-image failure. Reproduction: `node samples/astra/gate-simd8/probe-production-inspect.mjs`; exact results and source hash `de8737f2ffebdbc60f472d3222db770c8859b5030f99e2fd94b4026b701e4a25` are in [`production inspect probe`](../../samples/astra/gate-simd8/artifacts/production-inspect-probe/summary.json).

All three are rejected before placement: cross-slice duplicate use of `and1.a` (`missing or reused port`), width mismatch (`a_ff0.q`), and the MUX's removed input (Circuit schema requires a nonempty sink list). This is stronger than the fixture-only checker result and provides a bounded P0 connection-defect reproduction. It does not establish full Validator coverage or validate rendering of malformed circuits. The unchanged 8-slice automatic generation still emits no image; independent visual review of full-size production output remains unfulfilled.


## 53. DMA2 stable-base operation overlay state coverage (2026-12-14)

Reviewed current-main DMA2 (`samples/results/DMA2`, source commit `8a59010`) as a positive overlay-mechanics case. The saved circuit has 62 leaves at depth 2; `circuit.json` SHA-256 is `394fdb406f494544b141b6b61cc7569213799e023f36bfcfe5c5b6fe94015a9e`, and `operations.json` SHA-256 is `7ecf3eda748f3ff9c03ca6124dad51954b8975047f6cca3fc47d1e44a267abdd`. The saved production output renders Launch, Copy, Contest and Complete. Byte-level extraction of `<g id="base">` from all four operation SVGs gives the same SHA-256: `e3d61f0befde96b2fb66e992f61cea4cb16024d1efca8b4c53aff690450eeea1`. This confirms the current path can keep the base geometry fixed while generating several overlays.

Image review of `samples/results/DMA2/diagnostics/DMA2/Contest.png` shows both channel beat paths highlighted, but no selected channel, waiting channel, lock owner, held-beat state, or stall/resume indicator. The data in `operations.json` carries the two beat Net references and descriptive prose only. Scenario C in `samples/results/DMA2/cycle-scenarios.md` is an expected-behavior vector, not a simulator trace; it must not be rendered as observed runtime state. This is therefore a **partial overlay-mechanics pass and state-semantics fail**, independent of the separately recorded base-diagram visual issues.

Recorded as [Issue #45](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/45), with evidence, requested generic state bindings, and acceptance conditions. Source inspection/reproduction entry point: `samples/astra/review-design.mjs`; preserved images and manifest: `samples/results/DMA2/diagnostics/DMA2/` and `samples/results/DMA2/manifest.json`. No RTL simulation or exact runtime arbitration outcome is claimed. Follow-up should reuse the same base and bind winner/loser/lock/stall events to stable Circuit IDs with scenario-versus-trace provenance; it should not hand-author an outcome absent from the input.

## 54. LayerNorm 4-lane current-main placement failure recheck (2026-12-14)

Re-ran the existing 59-instance LayerNorm proposal against fetched main `8a59010b66d24c9a681e4c7a4c39b48729492add`. The topology/reference-model check passes for 59 instances, 99 Nets, 274 ports, five groups and four operations; its documented limits explicitly exclude RTL/timing/approximation verification and rendering. Auto generation still fails across candidates: route failures include `xbuf1_read`, `var_pair1_q`, `mean_q`; structured candidates overlap `normalize_affine` with `xbuf0`, and spread mode overlaps `xbuf1` with `xbuf0`. No image was emitted, so visual quality is **not reviewed**. Input hashes are unchanged from the prior candidate report, making this a reproducibility recheck rather than a new root-cause proof. Current validation, command and limits are recorded in [`LayerNorm current-main recheck`](../../samples/astra/layernorm-4lane/artifacts/current-main-8a59010b-recheck-20261214/evaluation.md) and [Issue #30](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/30). Keep the meaningful shared reduction and four lanes intact; the acceptance target is a renderable unchanged IR with operations, preserved connectivity and an independent visual readback.

## 55. NOC5 Resume overlay semantic Net mismatch (2026-12-14)

Reviewed the current-main `8a59010` NOC5 base, Contest and Resume PNGs directly, then mapped each Resume step to the same top-level Circuit IR and Layout. Reproduce with `node samples/astra/visual/audit-noc5-resume-operation.mjs`; exact IR endpoints, route-presence facts, and hashes are saved in [`Resume correspondence audit`](../../samples/results/NOC5/operation-audits/resume-correspondence.json). The displayed Resume steps reference three rendered data Nets: `headL` (Local input head → Crossbar), `outE` (Crossbar → East egress), and `txE` (East egress → external TX). The last step's prose says “Consume returned credit,” but the referenced `txE` is a data path. The actual `creditE` top-level control Net runs from the router credit-return port to the East egress credit input; it is neither in Resume's refs nor drawn in the base route set. The diagram therefore binds a credit-return explanation to an output-data route and does not visualize the relevant control relation. This is a diagram/Operation IR correspondence defect, not evidence of incorrect RTL or an observed protocol failure; the cycle file remains expected behavior, not simulation.

The direct PNG review still finds the top-level ELK image tall with direction ports not placed compass-wise and long outer loops; standard auto generation fails, so the ELK result remains diagnostic, not an accepted engine result. The targeted mismatch and generic state-ID follow-up were recorded on [Issue #32](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/32). Keep visual layout defects separate from operation semantic binding, and preserve the absence of a credit-return image state as unresolved.

## 56. AXI4 4×4 indexed channel matrix and 2D Bundle contract (2026-12-14)

Reviewed the existing coordinate-free direct Plan overview for the 78-resource/181-Net AXI4 4×4 proposal. The PNG is readable as an **architecture overview**: five 4×4 channel matrices distinguish AW/AR/W/B/R direction and width, repeated Manager/Target resource groups are clear, and DECERR is separated. The existing image-only reviewer verdict is PASS for this scope only. It does not depict internal channel logic or operations, and production auto-placement still fails before emitting an image; no engine success is claimed.

The Plan's five matrices map 80 exact manager↔target channel Nets, but use a workaround of twenty 1D member families because the Plan contract cannot directly represent a 2D `(manager_index, target_index)` member coordinate. All other 101 Net IDs remain in the sidecar. The matrix and sidecar preserve endpoints, but the current representation is awkward and not a general multidimensional Interface Bundle. This is a reusable requirement exposed by a complex AXI sample, not a request to hardcode this fixture's coordinates. [Issue #46](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/46) asks for tuple-indexed members, bijective expansion to exact independent Net IDs, invalid-member rejection, selected-cell detail expansion, and reuse on another many-to-many family. Current artifact scope and limits are documented in [`direct-plan-overview`](../../samples/astra/axi4-crossbar-4x4/artifacts/direct-plan-overview/README.md).

## 57. AXI4 evaluation on Claude's harness-v0.12-view candidate (2026-12-14)

Used candidate PR #15 head `35fe122` in a separate worktree and copied in the same 4×4 AXI Circuit IR/operations hashes used for the current-main evaluation. Its topology/reference-model checker passes, but auto generation still fails before drawing with W-route failures and emits no SVG/PNG. Unlike the current-main candidate list, the PR candidate's listed failures show no decoder overlap; without an image this is only a bounded geometry/placement difference, not proof of a quality improvement. The candidate's new wiring `analyze` command detects repeated manager/target resources but reports 181 wire units / 181 interface units / zero interface candidates for the explicit five-channel 4×4 many-to-many matrix. Its documented candidate logic only groups Nets sharing the exact two instance endpoints. The candidate validation and analyzer reports are recorded in [`AXI4 PR #15 same-IR recheck`](../../samples/astra/axi4-crossbar-4x4/artifacts/candidate-harness-v0.12-35fe122/evaluation.md). This is post-change evidence for [Issue #46](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/46), but not visual acceptance and not a claim that 2D bundle support alone will solve routing.

## 58. NOC5 base-view and Operation Overlay review on harness-v0.12 candidate (2026-12-14)

Re-generated the candidate's saved NOC5 fixture at PR #15 head `35fe12291ab57bba494873472176be7a678ddc8e` with `node harness/cli.js generate examples/noc5 samples/noc5/verification-35fe122 --auto`. The run is **BLOCKED**: 43 pass, 0 explicit MUST failures, 2 SHOULD failures, 75 unimplemented, 30 input missing, 30 manual, and 1 partial. The zero MUST count is not acceptance while most checks are unresolved. The top preview can serve as an architecture overview, but the Ingress/Egress details still separate control resources from their datapaths and contain substantial empty space; hidden control connectivity is relegated to dense prose. The operation SVGs preserve byte-identical base groups across all four states (SHA-256 `c719b890...109b6`), demonstrating geometric reuse, not semantic correctness. In Resume, “Consume returned credit” refers to `txE` (an egress data Net); actual `creditE` control is omitted from operation references and base routed data. Contest highlights both West and Local head data although its caption says Local waits, without showing grant/held condition in the fabric. Findings, command, hashes, image set, scope, and follow-up are in [`NOC5 PR #15 independent review`](../../samples/astra/noc5-pr15-35fe122/independent-review.md). This supports typed event-to-Net/resource/state validation plus control-aware placement; it is not evidence of RTL behavior.

A targeted reproducible binding audit now resolves all operation Net references against their proper top or child module (0 unresolved references), while flagging five state/credit/arbitration claims that cite only data Nets and no typed control/state reference. Run `node samples/astra/noc5-pr15-35fe122/audit-operation-bindings.mjs`; its phrase-based warning logic is a triage aid, not semantic proof or a production validator. The JSON includes each resolved Net's type, endpoint, scope, and top-layout route presence. This strengthens the mismatch evidence while keeping the claim bounded.

## 59. MCS-OP08 fixed-layout native Overlay and hidden-control probe (2026-12-14)

Called the candidate PR #15 production `project`/`render`/`overlay`/`png` functions directly against the saved NOC3 module layout from candidate `7db6dc7` to isolate the Overlay interface from its expensive CLI rebuild. The three-step data-only VC1 view rendered and retained the exact base markup, but independent PNG review still finds the base too wide, dominated by hidden-control footer text, and the selected-data route long. A second operation referencing the real Circuit IR control Net `east_egress_credit_return` is rejected as `unknown, hidden or repeated net ...` because it has no route in the standard datapath layout. Thus the renderer preserves fixed geometry for visible data routes, while this interface cannot reveal a hidden control relation for an operation state. The CLI separately rebuilds/verifies the base and did not reuse the saved layout in the tested historical/current run folders (placement failure or stale/unexpected artifacts); these are not conflated with the direct renderer probe. The MCS-OP08 log has explicit 30 ns hold/return and 31 ns count-update/resume events, but it is a synthetic handwritten model and does not emit Net IDs. Details, exact commands, image, script, audit JSON, and limits are in [`MCS-OP08 fixed-layout Overlay probe`](../../samples/astra/multiclock-noc/artifacts/op08-native-overlay-review.md). Required follow-up is a typed event-to-IR mapping and a control overlay layer that can reveal selected control relations while preserving an accepted base layout.

## 60. Softmax 4-lane same-IR current-main recheck (2026-12-14)

Ran `node samples/astra/softmax-4lane/check.mjs` and current-main `node harness/cli.js generate samples/astra/softmax-4lane samples/astra/softmax-4lane/artifacts/current-main-8a59010 --auto` on revision `smx4x64-v1` (65 instances/102 Nets/300 endpoints/4 groups/4 operations). Structural checker passes within its stated limits; all 21 automatic placement candidates fail and only validation is emitted. Base variants fail on shared/banked paths; structured attempts repeatedly report `no junction for rowmax_next`, with `score_in3` junction failures and a `score_a1 score_a0` overlap. IR inspection confirms `rowmax_next` intentionally fans to two bank registers with separate enable nets, while `score_in3` fans to two banked capture registers and the max tree; topology checker resolves them. The current branch router's `branchRoute` searches a bounded set of junction positions on an existing same-Net parent segment and gives no blocker geometry, so this is a multi-sink route-feasibility failure, not evidence of a missing IR endpoint. Exact obstruction is not known. Older candidate `245352e` also fails without an image, but has different route signatures; no improvement claim is justified. Full commands, hashes, limits, judgments and acceptance conditions are in [`Softmax current-main recheck`](../../samples/astra/softmax-4lane/artifacts/current-main-8a59010/evaluation.md); raw output and prior candidate report/validation are archived. The generated design is synthetic and no RTL/approximation/cycle-level signoff is claimed.

## 61. NOC3 hidden-control placement root cause (2026-12-14)

Audited candidate `7db6dc70fee68006b1a4e4ccb353d70f0f5a9ed8` source against its saved NOC3 IR/layout. In `model.js`, `visible` admits only `data`, `address`, and `bundle`; `placer.js::edgesOf` filters the Circuit IR through `visible`, then `structuredPlan` computes `connected`/`isolated` from those visible edges and assigns isolated resources to the header row. The saved NOC3 IR contains 20 data, 72 control, 1 clock, and 3 reset Nets. Ten resources have no visible data/address/bundle incidence, yet each has 3–13 control-net relationships; all ten are placed at exactly `y=-363 px`. The direct mechanism explains why control resources appear as an isolated top strip after control wires are hidden: their Circuit IR relations are dropped before placement, not merely suppressed at rendering. Reproducible audit script, exact source/layout hashes, per-instance coordinates/Net IDs, limits, and general acceptance request are in [`NOC3 control-resource placement audit`](../../samples/astra/multiclock-noc/artifacts/control-placement-audit-7db6dc7/evaluation.md). This confirms a concrete cause for this candidate/output, but not all branches or fixtures. Required general fix is typed placement-only control relations (with global clock/reset treated separately), preserved independently from visible electrical routes, then verified on NOC plus Cache/DMA/AXI and rendered readback.

## 62. DMA2V2 current-main valid-input placement recheck (2026-12-14)

Re-ran the archived 64-instance/147-Net DMA2V2 fixture against current-main baseline `8a59010b66d24c9a681e4c7a4c39b48729492add`, explicitly using its actual input directory (`samples/astra/dma2-7db6dc7/input`). The valid command fails with no feasible placement across 25 candidates: five basic variants have `hd0`/`aw0`/`m_w` route failures; structured attempts have `g_axi csr` group overlap (19 attempts) or `ch1/ch0` overlap (one attempt). Only validation is emitted, so no image review/readback is possible. The earlier `engine-auto-8a59010` artifact is a separate invalid-input `ENOENT` run and is explicitly excluded; the valid input's raw validation and commands are in [`DMA2 current-main recheck`](../../samples/astra/dma2-7db6dc7/artifacts/engine-auto-input-8a59010/evaluation.md). This confirms a complex integrated placement blocker on current main, not a DMA logic defect or visual-quality verdict. It does not by itself verify the NOC-specific hidden-control placement mechanism across DMA, because no DMA layout was produced.

## 63. Latest PR #15 NOC3 same-IR output comparison (2026-12-14)

Re-generated the saved MCS1 proposal on PR #15 head `35fe12291ab57bba494873472176be7a678ddc8e`. Generation produced all module images but exited FAIL (one MUST, three SHOULD, 66 unimplemented and 30 missing inputs). Compared NOC3's latest `layout.json`, SVG, and PNG with the prior candidate `7db6dc7`: all three artifacts are byte-identical (layout `9f5908dd…dd03`, SVG `f5a77929…e9bc`, PNG `46c1725d…d0493`). The ten control-only NOC3 resources remain at `y=-363 px`. The latest branch's `harness/placer.js` and `model.js` are byte-for-byte unchanged from the prior candidate, retaining the visible-only placement graph and header-row treatment of control-isolated resources. The exact latest candidate recheck, CLI command, full hashes, fail summary and boundaries are in [`NOC3 latest-candidate recheck`](../../samples/astra/multiclock-noc/artifacts/candidate-35fe122-noc3-recheck/evaluation.md). Because its image is byte-identical, the previous independent visual review applies: it found the NOC3 view too wide/repetitive, dominated by control-only footer prose, and insufficient to distinguish credit/arbitration/pipeline relations.

The native fixed-layout renderer probe on this same layout renders visible data overlays but rejects the real `east_egress_credit_return` control Net as unknown/hidden; sample `operations.json` is empty and the synthetic model emits no IR Net IDs. Thus visible-route base reuse is demonstrated, but control revelation and typed event-to-IR overlay are not. No hardware behavior or correctness is claimed. This is a new same-IR result and confirms the root issue persists at the latest reviewed PR head; it does not generalize the visual verdict beyond this fixture.

## 64. Operation Overlay schema is insufficient for control/state views (2026-12-14)

Inspected candidate `35fe122` `schemas/overlay.schema.json` and `harness/render.js::overlay`. Operation records provide only title and ordered steps containing `net_refs`, predecessor IDs, and prose. They have no typed timestamp/event provenance, Instance state, FIFO occupancy/full, Credit count, Arbiter grant/selection, stall reason, or hidden-control relation. The renderer requires each reference to match `layout.routes`, draws route highlights and captions, dims the base, and rejects absent/hidden control routes. This directly explains why the native probe highlights data but rejects `east_egress_credit_return`; adding credit/hold text to a caption would be unbound prose rather than an IR/trace-checked state. Exact source evidence and acceptance requirements are appended to [`MCS-OP08 fixed-layout Overlay probe`](../../samples/astra/multiclock-noc/artifacts/op08-native-overlay-review.md). To meet the requested Operation View, extend the typed operation model and preserve hidden controls as separate non-electrical placement/overlay relations, then show held/credit-return/resume and Local VC0-stall/VC1-forward states over the same accepted base coordinates. This remains a Claude implementation request; Codex changes no renderer/schema code.

## 65. NOC3 base diagram must pass before Operation Overlay review (2026-12-14)

The user reviewed the latest NOC3 base image and confirmed that the isolated top-row control strip remains a base-diagram defect. The displayed resources include per-port ingress-credit return, output arbiters, egress-credit counters, local ready packing, grant acceptance, and reset qualification. Their control wires may be hidden in the datapath view, but their Circuit IR relations must still influence placement. The latest `35fe122` re-render is byte-identical to the earlier rejected NOC3 output, so this is a persistent, reproducible issue rather than an overlay-only concern.

Treat base-diagram acceptance and Operation Overlay acceptance as separate gates:

1. **Base placement gate:** local control resources are positioned adjacent to their actual affected FIFO/selector/arbitration/output resources using typed non-electrical placement relations. Port-specific North/East/Local groups retain their identity. Shared reset qualification is represented as common control without pulling every resource into one cluster. Data/control topology and endpoint sets remain unchanged; hidden relations are never emitted as electrical routes.
2. **Base visual gate:** an independent image reader can locate each control resource and explain its relationship to the datapath without relying on a long footer. The figure has no overlaps, detached control strip, excessive horizontal span, or repeated prose in place of readable resource grouping. A poor base image cannot be accepted merely because an overlay can be drawn on it.
3. **Overlay capability gate:** after the base passes, multiple operation states reuse identical instance geometry and base routes. Overlay events bind to stable Instance/Net/Port/state references and verified trace provenance; selected hidden control relations may be revealed as a distinct semantic layer without changing electrical connectivity or base coordinates.
4. **State/readback gate:** reviewers can identify the active transfer, credit wait/return/resume, VC-specific stall, FIFO state, and arbiter selection from the overlay only when supported by the saved operation input. Unknown state values remain explicitly unavailable, not inferred from captions.
5. **Generality gate:** first repeat the placement relation behavior on one non-NoC complex fixture (Cache, DMA, or AXI) before treating the rule as harness-wide. Record fixture hashes, render command, image review, route/topology checks, and unresolved limitations.

The existing NOC3 audit at [`control-placement-audit-7db6dc7`](../../samples/astra/multiclock-noc/artifacts/control-placement-audit-7db6dc7/evaluation.md) provides the current repro and source mechanism. The OP08 audit at [`op08-native-overlay-review.md`](../../samples/astra/multiclock-noc/artifacts/op08-native-overlay-review.md) provides the separate renderer/schema limitation. Neither gate has passed: the base remains visually rejected and the production Overlay cannot reveal the referenced hidden credit-control Net. This is an acceptance specification and evidence summary; no harness renderer, placement engine, or schema was changed.

## 66. LayerNorm 4-lane same-IR recheck on PR #15 (2026-12-14)

Ran the unchanged LayerNorm `ln4x128-v1` fixture against candidate `35fe12291ab57bba494873472176be7a678ddc8e` (59 instances, 99 Nets, 274 ports, 5 groups, 4 operation definitions). The independent topology/reference-model checker passes within its stated synthetic limits. Candidate `--auto` nevertheless exits FAIL before image output after 13 placement candidates: five basic route candidate failures across four distinct Nets (`beta0_in`, `beta2_in`, `beta1_in`, `xbuf3_read`), four lanegrid overlaps (`boundary_gamma0`/`boundary_x0`), and four structured `no junction for x3_fanout` failures, plus center/right/fold/grid/columns as enumerated in raw validation. Main `8a59010` had 21 candidates and a different failure signature (notably `xbuf1_read`, `var_pair1_q`, `mean_q` and structured `normalize_affine`/`xbuf0` overlap). Circuit/operations hashes are identical. This establishes a changed constraint signature, not an improvement; neither revision emits a PNG, so visual quality remains not reviewed. Full command, exact hashes, comparison and acceptance are in [`LayerNorm PR #15 recheck`](../../samples/astra/layernorm-4lane/artifacts/candidate-35fe122/evaluation.md). The synthetic design remains unverified for RTL, cycle behavior and inverse-square-root implementation.

## 67. DMA2V2 same-IR placement progression on PR #15 (2026-12-14)

Re-ran archived DMA2V2 input on candidate `35fe12291ab57bba494873472176be7a678ddc8e`, identical to main's input hashes (64 instances, 147 Nets, 8 modules). Both revisions fail all 25 automatic candidates without a renderable image. The failure stage changes: current main has 19 structured `g_axi csr` overlaps; PR #15 has no such structured overlap and reaches `aw0`/`aw1` routing for all 16 structured attempts. Its five basic attempts still fail `hd0`; four lanegrid attempts overlap `ch1`/`ch0`; address-write routes fail in every structured attempt. This supports bounded placement-feasibility improvement, not visual or logical quality acceptance. Raw output and exact commands/hashes are in [`DMA2 PR #15 same-IR recheck`](../../samples/astra/dma2-7db6dc7/artifacts/candidate-35fe122/evaluation.md). No SVG/PNG was generated, so visual and operation-view review remain unverified.

## 68. VMAC8 Operation Overlay on PR #15 candidate (2026-12-14)

Re-ran the saved 8-lane Vector MAC fixture on candidate `35fe12291ab57bba494873472176be7a678ddc8e`. The topology checker passes for 67 instances and 70 Nets; the candidate now emits a base image and three operation overlays where the older current-main run did not emit a diagram. This is a candidate-generation improvement, not an accepted drawing: auto validation fails `LAY-002` MUST on a long shared-weight path and `RT-010`/`LC-001` SHOULD on route bends and lane inconsistency (score 19.42/35; 17 crossings, 83 bends, fill 0.08). Independent visual inspection finds the eight lane datapaths and reduction structure identifiable, but the image is extremely wide, has large blank margins, and overlay markers/captions become crowded or too small at overview scale. The three operation files refer to the same base layout hash and display a fixed background, but the events lack timestamps, sampled state and simulation provenance; no RTL behavior is established. A separate second-model review and replay after a layout change remain outstanding. Full command, hashes, exact check counts, image review, limits, and follow-up are in [`VMAC8 Operation Overlay review`](../../samples/astra/complex-vector-mac/artifacts/candidate-35fe122/evaluation.md).

## 69. JPEG proposal performance-narrative consistency (2026-12-14)

The `architecture.md` narrative was stale and claimed the 70-cycle entropy service was the bottleneck with margin. Targeted reruns of `buffer-service-check.mjs` and `cycle-buffer-model.mjs` showed the analysis had already been updated elsewhere: the conservative output service is 104.5 cycles/block (0.812592 target utilization; ~73.84 fps steady-state ceiling), while the finite-buffer target-input/always-ready frame model takes 4,188,120 cycles (59.6927 fps) and misses the 60 fps single-frame deadline. The revised architecture now explains these as different metrics and retains BLOCKED status; it does not claim throughput is proven. This is a proposal consistency fix, not validated hardware behavior. Legal entropy service, markers, exact SRAM ports/handshakes, and sustained multi-frame schedule remain unverified. Details and exact outputs are in [`JPEG proposal throughput consistency audit`](../../samples/astra/jpeg-gray-baseline/consistency-audit-2026-12-14.md).

## 70. MCS-OP08 saved event-to-IR binding audit (2026-12-14)

Added a targeted audit that resolves MCS-OP08's saved synthetic event records to Circuit IR resources, ports, and candidate cross-scope Net paths. It confirms the exact 30 ns E/VC1 held head and credit return, 31 ns count update and same-head dequeue, 72 ns `r2h_vc0.full`, 74 ns VC1 dequeue toward North while that FIFO is full, and an 86 ns Local VC0 dequeue. The audit exposed an unsupported statement in the prior rejected illustration: the event log has no host-ready-change, arbiter-grant-state, or output valid/ready handshake events, so “host ready returns” is not established; only the dequeue is. The map remains proposed because the synthetic model emits no Instance/Net IDs, and no Overlay was rendered against the unaccepted NOC3 base. Exact hashes, ID checks, commands, and limitations are in [`MCS-OP08 event binding audit`](../../samples/astra/multiclock-noc/artifacts/op08-event-binding-audit/evaluation.md). This advances the log/IR crosswalk while keeping RTL behavior unproven.

## 71. JPEG T.83 normative-vector availability and conformance boundary (2026-12-14)

Checked the official ITU T.83 record and contents page after finding that the JPEG proposal's local FDCT corpus is not the normative accuracy corpus. T.83 is still in force; its official record says it includes three disks of generic encoder/decoder compliance data and the publication is available by purchase. Its contents list Annex A procedures, Annex B quantization tables, and Annex E greater-computational-accuracy data. A targeted web search did not find an authoritative, clearly redistributable copy of the associated vectors. This is evidence that the repository does not currently have a justified normative test source, not proof that no authorized copy exists. The 18,688-block local corpus, seeded `FF00` codestream/Pillow decode, and analytical performance checks remain local proposal probes and cannot be called T.83 compliance. Keep JPEG `BLOCKED_PENDING_INDEPENDENT_REVIEW` until an authorized corpus is obtained and applicable Annex procedures are run; other P2 circuits can proceed meanwhile. Details and exact limits are in [`T.83 vector availability audit`](../../samples/astra/jpeg-gray-baseline/t83-vector-availability-audit-2026-12-14.md).

## 72. Gate-SIMD8 production failure versus direct schematic evidence (2026-12-14)

Rechecked the existing `gate-simd8-v1` structural checker: it passes 114 instances, 130 Nets, eight bit-isolated slices, three DFF boundaries, and selector truth table. The saved direct SVG/PNG covers all source instances and Nets; PNG SHA-256 matches the blind reviewer input (`491A410E…B8F13C`), whose bounded verdict was PASS for visual readability as an expanded 8-bit Boolean pipeline. The five fixed-geometry phase overlays also passed image-only review and retain one base geometry. This is meaningful evidence that operation phase overlays can work for a gate-level repetitive datapath when the view is drawn directly. However, the representation is fixture-specific and hand-authored: 128 data Nets are explicit and two shared control Nets use named selector aliases. It is not production Engine output or an automatic generalized layout.

The separate 1/2/4/8-slice production probe on engine `994c93f` emits an image only for one slice; 2, 4 and 8 slices fail placement/routing (`a_q0`, `b_in0`/`b_in1`) or bus-label-space candidates. Thus the successful direct schematic does not validate production placement scaling. Reproduce the structural result with `node samples/astra/gate-simd8/check.mjs`; image checksums, coverage limits, and independent readbacks are in [`direct-schematic-v1`](../../samples/astra/gate-simd8/artifacts/direct-schematic-v1/README.md), while the scale diagnostic is [`slice-scale-probe-final-994c93f`](../../samples/astra/gate-simd8/artifacts/slice-scale-probe-final-994c93f/summary.json). The fixture remains synthetic and not RTL-verified.

## 73. User-attached NOC3 image matched to saved PR #15 artifact (2026-12-14)

Compared the user's attached 3-port/2-VC NOC3 PNG with `samples/astra/multiclock-noc/artifacts/candidate-35fe122-noc3-recheck/modules/m-4e4f4333.png`. Both decode to 4689×1196 pixels and have zero differing pixels (PNG file hashes differ, so this is a decoded-pixel comparison). This ties the latest visual feedback to the exact saved candidate, rather than a similarly named or older top-level subsystem image. The visible issue is therefore reproducible: ten control resources occupy a detached top strip, while their relation to FIFOs, selectors, credit counters and outputs is relegated to dense footer prose. The root cause is corroborated by the source audit in §61: the placement graph filters out control Nets before isolated-node placement. The acceptance requirement in Issue #32 remains: hidden electrical control wires can stay hidden in Base View, but typed local control dependencies must still guide resource placement; a separate control/operation layer may reveal selected controls after the base view passes. This pixel match is identity evidence for the supplied screenshot, not an independent review or a new engine improvement.

## 74. MCS-OP08 empty Operation IR input and schema capability boundary (2026-12-14)

Source audit explains why the saved NOC3 candidate output has an empty `operations.json`: the MCS1 sample directory has scenario Markdown and JSONL model logs, but no input `operations.json` or builder translating either source. Candidate `35fe122` `harness/run.js` uses the explicitly supplied operation file, else `<input>/operations.json`, else `{}`, and serializes that value to the output. It does not consume `operation-scenarios.md`. This is therefore a missing source artifact, not silent loss of parsed operations. However, simply constructing the current basic Operation IR would still be insufficient for OP08: its ordered steps resolve only routed `net_refs` and captions; hidden control Nets have no base routes and are rejected, and the type lacks trace provenance/time, typed state, credit/FIFO/grant/stall fields, and selective control-relation reveal. Existing IR is reusable for data-only path phases after an accepted base, but full OP08 requires a typed event-to-IR model and control overlay capability. Do not translate prose into asserted state values. Evidence, source path, and scope are in [`MCS-OP08 event binding audit`](../../samples/astra/multiclock-noc/artifacts/op08-event-binding-audit/evaluation.md); this diagnosis makes no harness implementation change and produces no image against the rejected base.

## 75. L2C r4 current Claude head automatic-generation recheck (2026-12-14)

Ran the existing accepted-at-modeled-IR L2C r4 fixture through the standard CLI on Claude integration HEAD `0f66f0763101ee199330cd49f62bf0daeebfc707` (package `0.10.0`, Node `v24.18.0`). The input `examples/l2c-v2-r4/circuit.json` has the same Git blob as the prior r4 baseline (`8c5024a1040dca8eb2b6bb7c05ea4bd5f6c7d362`); `harness/layout.js` differs from the earlier `7bbc388` baseline, so this is a meaningful current-code recheck rather than reuse of that engine snapshot.

Command: `node harness/cli.js generate examples/l2c-v2-r4 <absolute scratch output> --auto`. Result: **FAIL, no SVG/PNG**. `validation.json` reports `no feasible placement`; five basic variants fail at route `t_memwr`, structured variants fail on `t_b1rsp`, `t_b2mrq` or `t_b3req`, and comb candidates raise `Cannot read properties of null (reading 'pins')`. Because no layout was produced, all 206 quality rules are `NOT_CHECKED`; this run provides no visual-review evidence and must not be counted as a picture pass/fail.

This confirms that the current integration head still cannot automatically generate the r4 overview. The failure occurs before rendering and does not determine whether the IR's hardware semantics are understood. Existing manually authored overview/detail sheets remain separate evidence: the rejected overview and accepted focused sheets do not make this failed standard CLI path complete. No source changes, L2-specific placement workaround, or full test suite were run. The full CLI validation output was retained in the evaluation worktree at `samples/astra/l2c-v2-r4/artifacts/current-claude-0f66-auto/validation.json`; the run is reproducible with the command above.

## 76. Gate-SIMD8 current Claude head automatic-generation recheck (2026-12-14)

Ran the existing Gate-SIMD8 eight-slice Circuit IR through `node harness/cli.js generate <fixture> <scratch> --auto` on the same current Claude integration HEAD `0f66f0763101ee199330cd49f62bf0daeebfc707` (package `0.10.0`, Node `v24.18.0`). Input `circuit.json` SHA-256: `DE8737F2FFEBDBC60F472D3222DB770C8859B5030F99E2FD94B4026B701E4A25`.

Result: **FAIL, no SVG/PNG**. Auto-placement exhausts its candidates with `no feasible placement`: center/right/fold fail routing `b_q0`, grid fails `and_d0`, columns has `no junction for a_q0`, and structured variants fail `b_in1`. All 206 quality rules are `NOT_CHECKED` because no layout exists. This confirms the production generator still cannot render the 8-slice case at this head; it does not contradict the separately reviewed hand-authored direct schematic, which is not standard auto-generation. The result is a placement/routing failure, not evidence of a circuit-understanding failure. Validation output is in the evaluation worktree at `samples/astra/gate-simd8/artifacts/current-claude-0f66-auto/validation.json`. No code changed and no full suite was run.

## 77. P1 H1 Interface Bundle view on current Claude HEAD (2026-12-14)

Ran the existing `examples/h1` fixture on Claude HEAD `0f66f0763101ee199330cd49f62bf0daeebfc707` (package `0.10.0`, Node `v24.18.0`) using `node harness/cli.js generate examples/h1 <scratch> --auto --view interface`. The CLI exited 1 with **BLOCKED**, but emitted SVG/PNG and machine reports. Input Circuit JSON SHA-256 is `D167B8447DD61E52D919703A317A1C21F2594ED035C2791377691B7B51B723E4`; preview SHA-256 is `56A1FC4FBF11F50E4D4C7A7F3EAD7F9C8AAC8ED62A56FA3B33964918984A1F95`.

Targeted source cross-check against the generated View confirms 8 bundles and 56 unique member Nets; every member exists in the input top-level IR, maps to the expected bundle source/sink ports, and retains its declared width. No duplicates, missing Nets, endpoint errors, or width mismatches. The input/output Circuit JSON canonical hashes match and `view.circuit_hash_unchanged` is true. Reproduction checker and selected artifacts: [`current HEAD interface view`](../../samples/astra/p1-interface-current-0f66/evaluation.md).

Independent image review: the 4-bank overview reads cleanly as Issue → Bank 0..3 → Arbiter, with aligned repeated rows and no obvious crossings/overlaps. It is only an overview: each bundle collapses seven differently named/width Nets to a generic `IF: 7 nets` glyph, and the metadata leaves function/protocol/bandwidth/latency unknown/TBD. The image therefore cannot replace expanded interface sheets. Rule report: 52 PASS, one SHOULD (`LC-001`) failure, 17 N/A, 30 manual, 84 unimplemented, 21 input-missing, one partial; overall **BLOCKED**, with 136 unchecked. This targeted P1 result verifies bundle identity mapping at current HEAD but does not pass full design acceptance or establish complete L2 controller quality. No production source code or full test suite was changed/run.

## 78. DMA2 standard auto-generation and Operation input boundary on current Claude HEAD (2026-12-14)

Ran `node harness/cli.js generate examples/dma2-v2-r2 <scratch> --auto` on `harness-v0.12-view` HEAD `0f66f0763101ee199330cd49f62bf0daeebfc707` (package `0.10.0`, Node `v24.18.0`). It exits **FAIL: no feasible placement**, emits no SVG/PNG, and leaves all 206 checks `NOT_CHECKED`. Basic variants fail routing `hd0`; structured variants fail `aw0`/`aw1`; lanegrid candidates overlap `ch1` and `ch0`. Full `validation.json`, input hashes, and repro are in [`DMA2 current HEAD standard generation`](../../samples/astra/dma2-current-0f66-auto/evaluation.md).

The existing `operations.json` contains three ordered Net-path narratives (9, 14, and 9 steps), not a timed simulation trace. `harness/run.js` maps each row to `net_refs`, caption text, and a linear predecessor. It does not carry cycle/time, typed event/state, queue occupancy, credit, selection, stall, or backpressure values. With base auto-placement failing, the standard path produces no overlays and cannot demonstrate frozen-base consistency. Separately, the direct-SVG DMA2 set has useful independent image review, but current review-7 leaves one major `chan-flow` ambiguity; it must not be counted as a standard CLI pass or as complete Operation IR evidence. These are separate blockers: automatic placement/routing and operation-state input semantics.
