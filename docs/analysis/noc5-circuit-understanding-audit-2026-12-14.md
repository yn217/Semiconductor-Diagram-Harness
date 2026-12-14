# NoC5 v2-r2 回路理解・作図反映監査

日付: 2026-12-14  
対象: PR #15 head `f956f409599e3a92c3ce2277abfef2a6a12e9a66` の `examples/noc5-v2-r2`。後続のpixel comparisonで、添付画像は `samples/label-split/noc5-v2-r2-after.png` と画素単位で一致することを確認した。この画像は `e22875342f0be1fcf3eeabb3a7208c7bea5eaf79` で追加され、PR #15のCircuit IR blob (`cf763408533f528b8841a7dbfe9724ae679b98c6`) と同一。ただし、独立したagent run IDや再生成コマンドの詳細は当該画像と結び付いていない。
状態: **回路の意図は理解資料とCircuit IRから相当部分を説明できる。一方、対象RTLとの一致は未検証で、生成AIが理解を作図に反映した証拠は不足。**

## 結論

「AIは回路を理解していない」と画像だけからは断定できない。PR #15には、Circuit IR生成前に書かれた`understanding.md`があり、BW/RC/VA/SA/ST/LT、VC状態、Credit、Select/Grant、同時転送を説明している。独立回路レビューもr2のモジュール・Netを追跡し、複数シナリオを検証した。

ただし、理解資料の一部は一般文献をNoC5固有の事実に使っており、設計者の選択・推定・未確認項目が混在する。実行ハーネスには独立したCircuit Understanding Gateがなく、実モデルrunはCircuit IR/understandingを読んだ後もCONCEPT段階に留まり、候補図を作れずBLOCKED。したがって、証拠が示す主な欠陥は **意味理解の有無よりも、根拠・仮定・Unknownを独立検証し、承認済み理解をView/Planへ引き渡す工程がないこと**である。

添付図はpixel一致により `label-split` after artifactとcommitへ対応付けられ、対応するr2 Circuit IRも特定できた。一方、独立したAI agent run IDや完全な中間planは見つからず、どのAI推論が当該画像を生んだかは未確定。画像上の孤立配置はView/配置の問題を示すが、作図AIが理解できなかったことの証明ではない。

## 追加の画像レビュー（今回提示された5-port図）

ユーザー添付PNG (SHA-256 `2D8AFD39CE79A87801DA71C2E384AD7786562C8E3EFB129A960F303B9FF3D627`, 2048×2536) と、リポジトリPNG `samples/label-split/noc5-v2-r2-after.png` (SHA-256 `11A777188F441F12587A7BF12924EDB5C8F18F8D429D12D493F24CBD7FA5CF4A`) をデコードして画素比較し、全画素一致を確認した。画像の生成commitは `e228753`。`docs/38-appendix-sizing.md` はこのafter画像を、長いdetailを箱からnotesへ移す `boxDetail`/`detailNotes` による自動配置結果として記録している。NOC5 frameは旧版1753×1050からafter版1004×1248へ変化し、同資料はIRを変更していないとする。従って、添付図とNoC5 v2-r2 Circuit IRの対応は確認できたが、保存manifestに個別run ID/完全な再現コマンドはなく、実RTL由来でもない。以下の所見は画像と保存済みIR/仮想仕様に基づく監査であり、RTL同等性の証明ではない。

- 図は5方向のRX/TX、方向別Input/Output Unit、中央の5×5 Crossbarを主な横一列のデータ経路として表す。各Input Unitには「2 VC × 4 flits」、各Output Unitには「output VC state」と記載される。
- VC Allocator、Switch Allocator、Router coordinateは左下の別Groupに置かれ、中央下には方向ごとのCrossbar Select RegとGrant Regが10個の矩形として縦積みされる。図面上にこれらの制御接続はなく、長い下部テキストが「Control only (wires hidden)」として関係を列挙する。
- 各Registerのport、接続先、対応flit/cycle、SA→STの境界は図から直接追えない。したがって、列挙された接続説明を回路図自体が表現できているとは評価できない。
- 画像下半分の大部分をRegister列と説明文が占める一方、5方向の反復資源、allocator、出力credit stateとのまとまりが視覚的に結ばれていない。64-bitラベルも方向ごとに反復される。
- これは「AIが回路機能を理解していない」ことの証明ではない。registerとallocatorを個別資源として認識し、表示対象にした形跡はあるが、意味・制御依存・周期対応をViewへ表現した証拠が見当たらない。**理解不足、理解結果の未引継ぎ、抽象度の選択失敗は、画像だけでは切り分けられない。**

この画像で確定できる表示上の問題は、重要な制御関係が線ではなく文章に退避していること、反復RegisterのGroup化/局所配置がないこと、Main datapathとcontrol viewの目的・階層が区別されていないこと。label/detail splitは箱の幅を抑えnotesへ全文を移す変更であり、これらの意味関係や表示抽象度を改善するものではなかった。画像は保存済みPR #15 r2 after artifactと同一だが、AI run1/run2や現行Claude HEADで生成した図とは扱わない。

画像とCircuit IRの対象関係は確定したため、各Unit/Reg/Allocatorの資源一覧・Net接続は `examples/noc5-v2-r2/circuit.json` を照合元にできる。これはViewが各端子とNetを正しく描いたことの証明ではない。個々の可視線・非表示制御依存に対するimage-to-Net endpoint対応とcycle traceは未検証なので、**図面上の接続正確性と周期整合は依然UNKNOWN**。今回、この図の再生成や配置案作成は行っていない。

## 監査した証拠と限界

| 対象 | 確認事項 | 限界 |
|---|---|---|
| `specs/noc5-v2-r2.md` | 5 port、2 VC、深さ4、64-bit flit、単一flitでなくhead/body/tailを含むrouter契約、r2追加 | 仮想仕様。実設計RTLではない |
| `examples/noc5-v2-r2/understanding.md` | IR生成前の回路説明、T1–T6 trace、source分類、Unknown/guess | 著者自身の理解記録。独立Gate通過ではない。r1記述がr2で上書きされず一部残存 |
| `examples/noc5-v2-r2/circuit.json` | NOC5 24 instance/122 net、InputUnit 18/42、OutputUnit 5/10、VcAlloc 20/70、SwAlloc 20/70。接続と端点 | 抽象IR。実RTLとの等価性は示さない |
| `docs/circuit-review-r2-axi-noc5.md` | 独立レビュー担当が各moduleの端点・幅と動作traceを照合。NOC-1..9等を分類 | 文書に記録された静的IRレビュー。RTL simulation/formalではない |
| `examples/noc5-v2-r2/readback.json` | 図だけからNet ID/幅/方向を答える画像読解質問 | 回路意味・状態遷移の独立審査ではない |
| `samples/agent-runs/noc5-v2-r2-run1`, `run2` | 実AI call、状態遷移、plan/reject、時間・回数制限のmanifest/log | どちらも最終候補なし。図の品質比較には使えない |
| `docs/agent-core-status.md`, Issue #38 | CSC-001..009は未接続、意味理解artifact/source-map/独立review/hash gate不足 | 状況記録はPR #15のコード監査。未実装をPASSと読まない |
| 添付PNG | `samples/label-split/noc5-v2-r2-after.png` と全画素一致。artifact追加commit `e228753`、回路blob `cf763408...` | run ID、SVG/Layout Planとの対応、Netごとのendpoint描画検証は未特定 |

PR #15の`understanding.md`は「r2節がr1本文より優先」と明記するが、r1記述（旧count、未配線とした端子、以前のsource状態）が先頭に残る。これは読者・後段AIに古い理解を混入させる文書品質上の問題。

## 25項目チェック

区分: **Spec/IR** = 仮想設計契約またはIRで確認、**Review** = 独立したIR trace、**Unknown** = 根拠不足。一般的なNoC知識は設計固有の証拠として扱わない。

| # | 問い | 回答・判定 | 主な根拠 |
|---:|---|---|---|
| 1 | Flitは入力から出力までどこを通るか | **Spec/IR/Review:** RX valid/FF → VC decode/demux → VC FIFO → headのRC → per-VC state → VA → SA → `str` flit registerとSelect/Grant register → 5×5 crossbar → OutputUnit/TX FF → TX。Body/Tailは保持したroute/VCを再利用する契約。 | `understanding.md` §2、§2a T1/T2。independent review NOC-1..5 |
| 2 | Virtual Channelの目的 | **Spec:** 物理port内で独立した論理buffer/state/creditを持たせ、異なるpacketが同一リンクを共有できる契約。特定trafficでのデッドロック回避保証は別途必要。 | `understanding.md` [S1,S4] + `specs/noc5-v2-r2.md`; applicability is not RTL-verified |
| 3 | VC FIFOの位置 | **IR/Review:** 各InputUnit内にVCごとのFIFO `q0/q1`。5 input × 2 VC、4 flit × 64 bit。 | `circuit.json`, `understanding.md` IR cross-check |
| 4 | Route Computationの入力と結果 | **Spec/IR:** head flit destinationとrouter coordinateを比較しXY順に出力portを選ぶ。RC enable/stateはInputUnitにある。 | `understanding.md` T1, `circuit-review-r2-axi-noc5.md` NOC trace |
| 5 | Router coordinateはどこで使うか | **IR/Review:** `coord_in` → `coord` → 各InputUnitのRC比較入力。8-bit strapはこのfixtureの設計選択。方向軸の物理座標向きは未規定。 | `readback.json`、understanding §2a、circuit review |
| 6 | VAとSAの違い | **Spec/Review:** VAはhead/packetが出力VCを確保する段階、SAは毎flitが出力crossbar/link転送機会を得る段階。両者は別々のseparable allocatorとしてIRにある。 | `specs/noc5-v2-r2.md`; `circuit-review-r2-axi-noc5.md` NOC-2, NOC-3 |
| 7 | VAはpacket単位かflit単位か | **Spec:** packet/headに対する出力VC予約。単一flitだけの旧fixtureとは異なり、r2はhead/body/tailのstate/holdをモデル化。 | `specs/noc5-v2-r2.md`; understanding §2 |
| 8 | SAは何を選択するか | **Spec/IR:** input-side stageが各inputからVC/requestを選び、output-side stageが各outputへの競合を調停。許可に必要なoutput VC creditも確認する。 | `understanding.md` §2 / IR cross-check; circuit review NOC-3 |
| 9 | 同一outputへ複数要求が来た場合 | **Review:** output-side arbiterがwinnerを一つ選び、他requestはgrant/popなしで保持。RR pointer stateをIRで追跡。 | `understanding.md` T4; independent review NOC-7 |
| 10 | 異なるoutputへ並列転送できるか | **Spec:** 別input/outputを使う最大5 transfer/cycleを許す。共通inputまたはoutput競合は同時grantできない。 | `specs/noc5-v2-r2.md`; understanding parallel section |
| 11 | Credit管理単位 | **Spec/IR:** output portごとに2 VC分のcounter。値域0..4、3-bit相当。各VCを独立に数える。 | `understanding.md` IR cross-check `cred/cnt*`; `readback.json` |
| 12 | Credit=0でどこが止まるか | **Spec/Review:** 該当output VCのSA許可が止まり、そのrequestのpop/TXを止める。別output/VCへは波及しない設計意図。 | `understanding.md` T3/T4、Review NOC-3 |
| 13 | Credit Returnの経路 | **IR/Review:** InputUnitのpopに伴うcreditが`cout`から隣接routerへ戻る。受信routerでは`cin`→OutputUnit counter increment。これに対し送出側counter decrementはSA grant時。 | `understanding.md` T3、`readback.json`, Review |
| 14 | Crossbar Select Regの入出力 | **IR/Review:** SAのoutput-select (`xsel*`)が方向別` sxr*`に登録され、次段でcrossbar `s*`へ入る。1 input選択の5-bit表示。 | `readback.json`; independent review NOC-5 |
| 15 | Grant Regの入出力 | **IR/Review:** SA grantが`gvr*`へ登録され、OutputUnit `grant`に渡る。TX valid/credit state updateとの結合はNet traceで確認するが、実RTLのFF/enableはない。 | `readback.json`; independent review NOC-5 |
| 16 | Select/Grant Regがなぜ必要か | **Spec/IR:** SA決定からST/TXへ進む間、flit・crossbar select・output grantを同じ転送に対応させるパイプライン境界。具体的なタイミング保証はfixture契約。 | `specs/noc5-v2-r2.md`; Review NOC-5 |
| 17 | SA/ST境界はどこか | **Spec/IR:** `str`がflit、方向別`sxr*` select、`gvr*` grantを保持し、次cycleのST crossbarへ渡す。 | `understanding.md` T1 §2a, Review NOC-5 |
| 18 | Flit/Selectのcycle整合はどう保証されるか | **IR/Review:** 同段のSA decisionからflit/select/grantを並行registerするモデル。独立reviewはconnectionを確認したが、RTL edge semanticsや実時間simは未確認。 | `understanding.md` T1; `specs/noc5-v2-r2.md` |
| 19 | Head/Body/Tailで制御はどう変わるか | **Spec:** HeadでRC/VA、Body/Tailはheld contextを再利用しSA/STを通る。Tail後にoutput VC reservationをreleaseしinput VCをidleへ戻す。 | `understanding.md` §2, T2; source classification [S1] |
| 20 | Output VC割当てはいつ解除か | **Spec/Review:** Tail flit処理後。 | `understanding.md` T2; cited router paper in §2b; IR tail/free nets |
| 21 | Input FIFO read pointerはいつ更新か | **IR/Review:** FIFO pop信号はSA grant時だけ有効になる。内部pointerの具体的なFF更新回路・edgeはFIFO abstractionの外で**Unknown**。 | `specs/noc5-v2-r2.md`; `circuit-review-r2-axi-noc5.md` NOC-1/5 |
| 22 | Backpressure時にどの状態を保持するか | **一部Spec:** grantなしのFIFOはpopせず、head/VC contextと要求が保持され、ST/TX launchしない。すべての物理FFのhold/enable実装は**Unknown**。 | `understanding.md` T3/T4; `specs/noc5-v2-r2.md` |
| 23 | Deadlock回避の設計 | **Unknown:** XY routing/2VCを定義するが、traffic assumptions、routing theorem、escape VC/proofをこのfixtureは提供しない。一般論からdeadlock-freeと宣言しない。 | `understanding.md` §5 assumptions/unknowns; no RTL/formal proof |
| 24 | 実Instanceと機能Groupの違い | **IR:** VcAlloc, SwAlloc, InputUnit, OutputUnit, crossbar/register/FIFOはfixture内の回路資源/階層instance。5方向の反復や図の機能Groupはそれらを説明するView groupingであり、論理接続の削除ではない。 | `circuit.json`, `understanding.md` IR cross-check |
| 25 | 説明に必要な図の種類 | **監査提案:** architecture overview、InputUnit/VC state詳細、VA/SA allocation、OutputUnit/Credit、crossbar/register pipeline、credit/backpressure、operation viewを同一IRから別Viewとして作る。図数は利用目的で固定しない。 | `understanding.md` §4–5と添付の不足。提案であり確認済み仕様ではない |

## ハーネス段階ごとの診断

1. **回路理解資料:** 存在する。r2 understandingはIR前に書かれ、source claim・自己推論・Unknownを区別しようとしている。ただし一般文献から採った挙動、fixture固有の設計選択、RTL確認済みの事実が同じ資料内に同居する。source locatorが各instance/netへ完全に結び付いていない。
2. **Circuit Understanding Gate:** **未完成。** PR #15 `docs/agent-core-status.md`は、`inspect()`を構造検査、Hard Gateを図の接続再構成と分類。CSC-001..009はコードから呼ばれずNOT_CHECKED。understanding/source-map/circuit-review artifact、独立circuit reviewer、approved IR hash gate、負例検査がないと記録。Issue #38はOPEN。
3. **Agent task flow:** `read_understanding` toolは存在しrun logで呼び出されるが、agent statusにはTask state `UNDERSTAND`/`VERIFY_CIRCUIT`がなく、INGEST/MODEL/IR_CHECK/REVIEW等の固定処理とCONCEPT/PLAN側の作図ループがある。understandingを読んだ事実は独立審査・承認とは異なる。
4. **実モデルログ:** run1は20分枠内で240秒call timeoutによりBLOCKED。run2は40分枠・mediumで7.5分後に12/12 call上限、2 planが境界ID/Group overlapでREJECTED、候補図0。ログで主に見える出力は概念/座標plan修正で、回路理解レビューを通過した記録ではない。どちらも添付PNGの生成runではない。
5. **View/配置:** 添付図は制御・状態資源とデータパスの関係が薄く見え、Select/Grant register群も機能ごとに結び付いていない。設計説明ではそれらを各port方向のcrossbar select/grantとSA→ST境界に結び付ける。しかし添付画像とrunが同定されていないため、AI conceptが正しかったのにplan/engineで崩れたのか、plan以前に誤解があったのかは未判定。
6. **Renderer/Overlay:** r2 understandingはcontrol netsを重要な情報としつつ「図では隠せる」としている。レビューではoperation Overlayがhidden control netsを参照できず、data pathからcredit/grantを追えない課題が報告される。非表示wireと配置・operation意味の消失を区別する契約が不足。
7. **Quality gate:** PNG readback questionsはport/net tracingを検査するが、VC allocation/state hold/credit causalityの理解を評価しない。生成図の視認性、回路semantic correctness、動作意味は別判定にすべき。

### PR #15 のplacement情報経路をソースで追跡

対象はPR #15の現head `0f66f0763101ee199330cd49f62bf0daeebfc707`。`harness/model.js:10`の`visible()`は`data`、`address`、`bundle`だけを可視Netとする。`harness/placer.js:23`の`edgesOf()`がこの述語で配置グラフを作るため、そこから外れるcontrol Netは一般のlayered placementの辺にならない。`placer.js:429-430`の`connected`/`isolated`もこの辺集合から作られ、control Netしか持たないInstanceは孤立扱いになる。さらにgroup内では`placer.js:477-482`がcontrol-only memberを枠内に残す一方、内部配置の`inner`辺も可視辺のみである。これにより、そうした資源は制御対象との接続・近接を配置へ伝えられず、宣言順等に依存した位置になり得る。

例外的に`harness/xbar.js`は全Netを使って配列とhubの構造を認識するが、コメントどおり幾何と配線は可視Netだけを使い、データハブ以外の制御hubを上側へ積む。したがって「制御接続が完全に失われる」ではなく、**一部テンプレートの構造分類には使うが、通常のplacement辺・描画経路には使わない**が正確な判定である。制御線を描かずに意味的近接を保つ独立制約の入力は、確認した経路には存在しない。

これはNoC図でAllocator/Registerが関係する回路から離れて見えることに対する、実装上の根拠を示す。ただし添付PNGに対応する`layout.json`/candidate manifestがなく、当該画像がどのtemplate/candidateを選んだかは不明であるため、このコード経路だけを当該PNGの唯一の原因とは断定しない。AIの回路理解ができていたかという問いも別で、保存済みAI runは候補生成前にBLOCKEDだった。従って、確認できた因果は「placementが制御依存を一般に最適化していない」であり、「理解済みのAI構想をExecutorが壊した」までは証明できない。

### Real-AIの作図構想と独立照合

保存済みの `samples/agent-runs/noc5-v2-r2-run1` と `run2` を、添付PNGから独立して確認した。両runとも実モデル呼出しを含むが、添付PNGの生成元ではない。

| Run | AIが書いた構想 | 実行結果 |
|---|---|---|
| run1 | N/E/S/W/L の5つの反復Port rowを設け、各rowに InputUnit/OutputUnit、共有要素として coordinate、VC allocator、switch allocator、crossbar を配置する案。 | 5回目のmodel callがtimeout。候補0、Reviewer 0。構想を図に変換・検証できずBLOCKED。 |
| run2 | 5つのPort rowに加え、共有hub columnとして coord/VA/SA/xbar を置く案。 | 2つのlayout planが、存在しないboundary IDとgroup-frame/module overlapでREJECTED。12/12 calls、候補0、Reviewer 0。 |

これらのconceptを、別のレビュー担当が本監査の結論と添付画像を見ずにCircuit IRと照合した。結果は **PARTIAL**。5系列の `iuP`/`ouP`/`sxrP`/`gvrP` と共有 `coord`/`va`/`sa`/`xbar` の存在、および `coord.q`→各InputUnitの接続はIRに合致した。これは少なくとも回路の反復資源と共有資源の上位構造をAIが認識した証拠であり、「回路構成を全く把握していない」とは言えない。

一方、左右対称な配置、最短hub経路、空き配線チャネル等はconcept上の配置仮説にすぎず、図がないため確かめられない。`VA/SA ↔ IU/OU` という要約も、方向ごとの実際の接続端点を示さず、対称接続と誤読され得る。allocator内部、Input/Output Unit内の状態、credit条件、Select/Grant registerとflitのSA→ST cycle対応を各claimからInstance/Net/state/cycleへ追う証拠表も出力されていない。上位Viewで省略すること自体は許容されるが、意図的な抽象化か理解不足かを区別する根拠は不足する。

従って、今回の実行証拠が示すのは「上位構造の部分理解は見られるが、意味・状態・サイクル理解が独立承認され、Diagram Intent/Viewへ確実に渡った証拠はない」という点である。保存PNGの出自は特定できたが、run1/run2は候補図も画像レビューも0件であり、この図の生成に使われたAI conceptと画像との因果関係は切り分け不能。NoC5 RTLもリポジトリで見つからず、Cycleの主張は仮想仕様/reference modelの範囲を越えて認定しない。

### Understanding → Concept → Plan の実行証跡

PR #15 run2 の保存`state.json`では、順に`read_circuit`、`read_understanding`、`analyze`、`measure`、`write_concept`がすべて`CONCEPT`状態で実行され、その後`plan_patch`が`PLAN`へ遷移している。`harness/agent/tools.js`の`read_understanding`はMarkdownをそのまま返し、`write_concept`は自由文を`concept-N.md`へ保存するだけである。`harness/agent/task.js`の状態遷移は`CONCEPT -> PLAN`を許し、独立した`UNDERSTAND`/`VERIFY_CIRCUIT`状態、review verdict、承認済み理解hashを要求しない。これは理解資料を「読んだ」記録であって、理解の独立承認を実行時に強制した証拠ではない。

一方、run2のConceptはN/E/S/W/Lの5反復行と共有`coord`/`va`/`sa`/`xbar` hubを認識し、`concept-1.md`と2つのPlanのintentはその方針を引き継いでいる。これは回路の上位構造がPlan意図へ反映された具体的証拠である。ただしNet単位の依存、Select/GrantとFlitのSA→ST時相、Credit条件をPlan制約へ対応付けた証拠はない。

実行失敗は回路意味の拒否ではなく、描画前のPlan契約・幾何制約である。`cand-1`は外部portを複数の`boundary_rxvN`等に分けて指定し、`plan-result.json`で未知Instance IDとして拒否された。`cand-2`は実在する統合boundary IDへ修正したが、`g_xbar`枠と`coord`/`va`/`sa`資源および`g_alloc`枠の重複で拒否された。`harness/planapi.js`の該当検査はInstance IDの存在とGroup frame重複を検出するが、Circuit理解claimと各配置/Group判断の対応を検証しない。したがって今回の因果判定は、**部分的な構造理解とConcept→Planの自由文引継ぎは確認、意味理解の承認は未実装、Planの構造化・Executor実行は失敗**である。これは添付PNGを生んだrunの特定ではなく、保存済み別runの工程評価である。

## 根本原因の評価

- **回路知識がない:** 現時点では断定できない。understanding.mdは相当詳細だが自己生成物であり、審査済み理解証拠ではない。
- **IRが不十分:** 主要資源・Net・width・階層はr2で充実し独立review済み。ただしbehavioral assumptionsと実RTLの結び付きがないため、実設計の証拠として不十分。
- **理解結果がViewへ届かない:** 強い証拠あり。10個の方向別select/grant registerとallocator/control依存を、各port/path/SA→ST関係の中で見せるのではなく縦積み・孤立させている図があり、control netsはViewで非表示。`read_understanding`があってもplanに必須semantic constraintsを渡す/検査するGateが確認できない。
- **配置/Rendererだけが原因:** 未確定。添付画像のartifact provenanceは分かったが、対応するView/Layout PlanやAI runがない。従って位置調整のみの修正を着手する根拠は不足。

## 既存成果を使う改善境界

- **Codex評価:** understandingの各claimを`[source/spec/RTL/model/assumption] + source locator + resource/net/state ID + confidence`へ対応付け、各Unknownを保つ。回路理解reviewは生成AIの`understanding.md`をそのまま読まず、原資料から独立回答する。
- **Claude実装候補:** #38 CSC-001..009と既存Agent Coreを再利用。独立understanding reviewとsource map、Circuit IR hash approvalをPLAN前のGateへ接続する。新規IR群の追加やEngine書換えは、既存契約調査・小PoC・#48境界合意前に始めない。
- **View契約:** 制御線を非表示にしても、座標/近接/機能Group/動作因果のsemantic dependencyは配置入力から残す。Select/Grant registerはcrossbar port/SA outputと対応付ける。Group表示・省略は別Viewに保持しNet/Instance IDの対応を失わない。
- **添付画像再評価:** PNG、r2 Circuit IR blob、artifact commitは同定済み。SVG/View/Layout Planとrun IDは未回収。次の比較では同じIRを固定し、QFR-002/003/009に沿って全中間成果物のhashと画像読解結果を保存する。

## 再現・作業範囲

PR #15 run commandは`docs/agent-core-status.md`記載の `node harness/cli.js agent examples/noc5-v2-r2 samples/agent-runs/noc5-v2-r2-run1 --model command --reviewer command --max 2 --max-calls 12 --time-ms 1200000`。run2も同資料と保存manifestに記録。保存されたrun1/2、understanding/readback、independent review、Circuit IRを読み合わせた。追加で添付PNGと保存済みafter PNGの全画素比較、Circuit IR blob比較を行った。今回、新たな図生成・全テスト・RTL simulationは行っていない。run1/2はBLOCKEDであり、このafter PNGを生成したAI runは未特定。

関連資料: PR #15 `docs/agent-core-status.md`, `docs/circuit-review-r2-axi-noc5.md`, `examples/noc5-v2-r2/understanding.md`, `readback.json`, `specs/noc5-v2-r2.md`; #38 Circuit Understanding Gate; QFR-007/008/009.

## QFR-007 current-state cross-check

After the audit snapshot, `origin/main` advanced to `bc7a0df` and added `docs/quality-first-recovery.md`. Its QFR-007 repeats the need to separate structural understanding, semantic understanding, View transfer and layout/rendering evidence; QFR-008 explicitly says to reuse existing Gate/IR/Plan contracts rather than create parallel artifacts. The implementation under review remains separately on draft PR #15 at `0f66f0763101ee199330cd49f62bf0daeebfc707`; PR #47 remains open at `d8773de22bd852abb4c0ffa5b11085caf4298494` and targets that Claude branch. Issue #38 is still open with all listed acceptance criteria unchecked. The current `main` tree does not contain `harness/agent` or the archived `samples/agent-runs/noc5-v2-r2-run1` path, so the audit's agent-flow findings are evidence about the PR #15 snapshot, not a claim about a production Agent Core already shipped on main.

This cross-check means the audit is a completed diagnostic input for QFR-007, not completion of the Circuit Understanding Gate or QFR-007 acceptance. Current acceptance still requires an implemented independent review and approved-IR gate, and a traceable demonstration that approved understanding affects View/Plan. No new drawing was generated and no runtime/test claim was added.

## Exact-source revalidation and independent gate verdict

Revalidated against PR #15 head `f956f409599e3a92c3ce2277abfef2a6a12e9a66`, fetched as a Git object for read-only inspection. The attached file at `codex-clipboard-e338b0e1-731e-4938-a675-61a2f0179987.png` and `samples/label-split/noc5-v2-r2-after.png` have different PNG byte hashes but identical dimensions (2048 × 2536) and identical decoded RGBA pixels. The v2-r2 Circuit IR at that revision has five module definitions: top NOC5 (24 instances, 122 Nets), InputUnit (18/42), OutputUnit (5/10), VcAlloc (20/70), and SwAlloc (20/70). No `.sv`, `.v`, `.vhd`, or `.vhdl` RTL files exist in that commit.

An independent source review, performed without reading this audit first, returned:

- **CONDITIONAL** for planning an architecture overview of this synthetic fixture, limited to resources, hierarchy, connections, and stage annotations explicitly supported by its spec/IR. The fixture's behavior is not approved by that verdict; unsupported behavior must remain UNKNOWN.
- **NOT APPROVED** for production-router claims, RTL equivalence, signoff, or cycle-accurate Operation Overlay. There is no RTL or simulation trace, and `operations.json` does not bind control/state events to Circuit Instance/Net/Port IDs.

The independent review also matched the 25 questions to the exact v2-r2 source: per-VC FIFO placement, coordinate-to-Route-Compute wiring, distinct VA/SA resources, select/grant register endpoints, and top-level input/crossbar/output paths are present in the IR. Behavior claims such as head/body/tail allocation, credit gating and return, loser hold, parallel grants, and pipeline alignment are fixture-level spec/model claims, not implementation-verified facts. FIFO pointer implementation, exact active-edge timing, cycle alignment, and deadlock-freedom remain UNKNOWN. The full itemized table above should be read with these evidence classes; it is not an RTL signoff.

This revalidation confirms the screenshot's source version and resolves the earlier candidate-comparison ambiguity: the current `samples/astra/noc5-pr15-35fe122` target-view candidates use a different 51-Net fixture and are not geometry alternatives for this 122-Net v2-r2 image. No production diagram or Operation Overlay was approved because the circuit-understanding verdict is conditional for a fixture-only overview and not approved for operational behavior.

## 2026-12-15 fixture-only view concept comparison

To compare structural compositions without implying behavioral approval, three explicitly labeled, manually authored view-concept renderings were generated from the exact v2-r2 source snapshot in `samples/astra/noc5-v2-r2-target/`. Each mapping records all 122 top-level Nets and 248 endpoints; 20 data Nets are drawn individually and 102 control Nets are represented only by indexed summaries. This is a concept-level mapping, not verification that every visible line's geometry is a complete electrical schematic.

An independent reviewer received only the three PNG images (no source, titles, or candidate intent) and assessed visual readability:

- Candidate A (shared fabric): **CONDITIONAL**; aligned lanes and crossbar are clear, but lower allocator/control labels crowd one another.
- Candidate B (compass ports): **FAIL**; port tiles, allocator area, arrows and labels overlap, making endpoints ambiguous.
- Candidate C (separated data/control planes): **PASS for visual legibility only**; clean parallel lanes and group separation, with excess vertical whitespace.

Candidate C is only the most legible visual concept in this comparison; it is not an approved view or a finding of circuit correctness. The reviewer was not asked to validate function, endpoint mapping, stage/cycle alignment, or whether control grouping reflects a real architecture. No input/resource behavior was inferred from geometry. The drawings remain synthetic-fixture concept artifacts, not production drawings, RTL diagrams, or operation views. Reproduction command and evidence limits are in the target directory README.

This updates the earlier “no redraw” status precisely: a small, manual concept comparison now exists, while a formal/approved diagram and behavior overlay remain unstarted. No RTL/simulation evidence or Gate implementation was added. The Circuit Understanding Gate acceptance criteria in Issue #38 remain open.

## 2026-12-15 current-source check: what “Gate” means

Rechecked the current `main` snapshot (`bc7a0df`) and the open Claude implementation PR #15 (head `0f66f0763101ee199330cd49f62bf0daeebfc707`). The repository has several mechanisms called gates, but the current implementation does **not** contain the pre-drawing Circuit Understanding Gate required by Issue #38:

| Mechanism | What current code checks | What it does not establish |
|---|---|---|
| `harness/gates.js` | Logic-symbol signatures/pins, SEL's 0/1 truth-table metadata, and DFF domain metadata; `pipeline.js` compares declared register counts along paths. | Understanding why resources exist, whether a process step was mistaken for hardware, protocol/state correctness, or source-backed behavior. This is a symbol/pipeline utility, not a circuit-understanding gate. |
| `harness/hardgate.js` HG-001..008 | Reconstructs drawn geometry/connectivity and compares visible wiring to the Circuit IR; checks orthogonality, endpoints, shorts, rendered SVG and text collisions. | Whether the Circuit IR is true to source or semantically understood. It treats the Circuit IR as its expected graph. |
| `harness/rules.js` | Structural/visual rules such as G01 schema/IDs, G03 endpoint widths, ARCH-003 control-net visibility policy and FLOW-001 visible data paths. Some rules explicitly leave control-only resources for reviewer confirmation. | Independent review of original sources, approved semantic claims, state/cycle evidence, or an approved IR hash before planning. |
| PR #15 Agent Core (`harness/agent/tools.js`, `task.js`) | `read_understanding` returns `understanding.md`; `read_circuit` exposes IR; drawing/apply and layout validation have their own contracts. | No `UNDERSTAND`/`VERIFY_CIRCUIT` state, independent circuit-review verdict, source-map artifact, or approval/hash gate before `CONCEPT` → `PLAN`/drawing. Tool registration defaults to no task-state restriction, and `plan_apply`/`draw_apply` do not declare an understanding-approved prerequisite. Reading the prose is not approval. |

These observations are static source inspection; they do not claim a runtime test. The concise finding is that **structural and geometric checks exist, while evidence-backed semantic understanding and its enforcement before drawing remain absent**. This narrows the repair target for #38: add the review/approval contract at the pre-PLAN boundary and test that unresolved mandatory claims prevent planning/drawing. It does not justify replacing the existing symbol, pipeline, or Hard Gate code.

The same code inspection also confirms an upstream reason why control resources can look detached: `harness/model.js:visible()` returns true only for `data` and `address`; placement/rendering and the Hard Gate use that filter. `harness/rules.js:ARCH-003` then expects zero visible control routes and permits control-only resources to remain, explicitly delegating their adequacy to a reviewer. `docs/01-diagram-spec.md` likewise makes standard views datapath-centered and hides Ready/Valid/Enable/Select/Clock/Reset. As a result, the current standard policy can omit allocator, grant, select, credit and ready connections even when those relationships are needed to explain a router. This is a confirmed view-policy/validation cause, separate from whether the AI understood the circuit. A corrective contract belongs in View Planning and QA: keep all control dependencies available for placement and semantic grouping, then require each view to declare which control relations are shown, summarized, or intentionally omitted and why. Do not silently relax the standard rule or draw every control net; evaluate per-view intent and required relationships.

## 最小View/配置受入ケース（fixture構造のみ）

To make that follow-up falsifiable without inventing router behavior, use the pinned synthetic `noc5v2-2` input and verify the top-level structural control relations already present in its Circuit IR. For each `P ∈ {N,E,S,W,L}`, the 8 IDs `sareqP_0`, `sareqP_1`, `crokP`, `sagntP`, `xselP`, `xselrP`, `gvP`, `gvrP` form 40 explicit Nets. For example, `sareqN_0` is `iuN.sa_req0 → sa.rq0_0`; `crokN` is `ouN.cred_ok → sa.cr0`; `sagntN` is `sa.gnt0 → iuN.sa_gnt`; `xselN → sxrN.d → xselrN → xbar.s0`; and `gvN → gvrN.d → gvrN.q → ouN.grant`. These are structural endpoint facts in the fixture, not proof of cycle behavior.

Acceptance proposal for existing View/plan contracts (not a new parallel IR):

1. Same Circuit IR and one saved Layout ID produce a datapath view and an allocation/control view. Switching displayed relations does not move node rectangles, ports, groups, or the base data routes.
2. The datapath view may omit the 40 control wires only if its omission map retains every Net ID, endpoint pair, and reason; all underlying control dependencies remain available to semantic grouping and layout planning.
3. The allocation/control view shows or explicitly summarizes the above SA request/credit/grant and SA→ST select/grant-register relations. A summary must preserve P/index membership and exact Net/endpoint mappings; it must not imply that distinct Nets are electrically joined.
4. A geometry-only PASS cannot approve the view if `sa`, `sxrP`, `gvrP`, or the related output/input resources are semantically isolated. The independent readback must identify which allocator receives requests/credit eligibility, and which registered select/grant reaches crossbar/output, from the image without explanatory footer prose.
5. A mutation deleting one relation, changing a port/index, or assigning a false endpoint must fail the source/IR comparison; a geometry-only change must not change circuit-understanding approval.

The source-only endpoint portion is reproducible with `node samples/astra/noc5-v2-r2-target/verify-control-relations.mjs`; it passed for 40 unique control Nets, source/destination port kinds/directions/widths, and the seven documented N-port examples. The current repository cannot execute the full acceptance case end-to-end: main has no View IR/Agent Core understanding approval flow, and Issue #38's source-review/hash gate is unimplemented. The local concept images are not evidence that this case passes.
