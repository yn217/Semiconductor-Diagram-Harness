# NoC5 回路理解・作図工程監査

監査基準: `0f66f0763101ee199330cd49f62bf0daeebfc707` (`astra/quality-targets`, Claude PR #15 の head)。

## 結論

添付図の根本問題を「AIがNoC回路を理解できていない」と断定する証拠はない。一方、ハーネスが回路理解を検証・承認したうえで作図へ進んだ証拠もない。確認できるのは、NoC5作例の Circuit IR と作例作者の `understanding.md` が存在し、エージェントがそれらを読む手段を持つことまでである。

根本原因として裏付けられたのは、回路の意味を承認するゲートの欠落と、作例自身の仮定を実設計の事実と同等に扱いやすい工程である。加えて、View Group は `Input units`、`Allocators`、`Crossbar`、`Output units` というパイプライン段階中心であり、表示対象の制御Netを標準図から落とすため、制御依存に基づく資源近接が必須条件になっていない。

## 対象と証拠の限界

- コミット: 上記監査基準。
- Circuit IR: `examples/noc5-v2-r2/circuit.json`, revision `noc5v2-2`。トップ NOC5 は24 instance / 122 nets / 36 ports。トップの実体は `examples/build-noc5-v2-r2.js` で生成される。
- 説明資料: `specs/noc5-v2-r2.md`, `examples/noc5-v2-r2/understanding.md`, `r2-changes.md`, `docs/circuit-review-r2-axi-noc5.md`。
- 実RTL、 elaboration 済みネットリスト、cycle-accurateシミュレーションはこの作例に含まれない。理解文書には著者の仮定・設計選択が明記され、論文等の出典を読んでいない項目や検索要約のみの項目も残る。従って本監査はこの fixture 内の整合性を評価するもので、実製品NoCの設計正当性を認定しない。
- 添付画像の生成commit、実行manifest、入力IR hashは提示されていない。画像と本コミットの fixture が同一であるとまでは照合できない。

## 回路理解質問への回答（fixture に対するもの）

`IR` は Circuit IR の endpoint / width、`DOC` は作例資料の説明、`UNKNOWN` は当該資料に根拠がない、の意味。実RTLの事実と解釈しない。

| # | 回答と根拠 | 状態 |
|---|---|---|
| 1 | 入力 `rxP` → `InputUnit.ff` → VC demux / `q0,q1` FIFO → VC mux / stamp → `str` → `xbar` → `OutputUnit` → `txP`。対応Netは `rxP`, `xinP`, `xoP`, `txP`。headでは途中にRC/VA/SA依存がある（DOC §2、IR）。 | IR/DOC |
| 2 | 独立VCが詰まったpacketによるhead-of-line blockingを避ける目的と記載（DOC §3、引用S1/S4）。対象設計の原資料での要求根拠はない。 | DOCのみ |
| 3 | 各 InputUnit の `q0`,`q1` がVCごとのFIFO、4 flits × 64 bit は作例パラメータ（builder/detail）。 | IR/DOC |
| 4 | `rc0/rc1` がheadの宛先とrouter座標を比較し、XYの出力portを決定。RC enableも接続される。 | IR/DOC。XYは選択仮定 |
| 5 | 8-bit `coord_in` → `coord` → 全InputUnitの `rc*.coord`。strap/configで与えるのは作者の選択。 | IR/DOC。strapは仮定 |
| 6 | VAはpacketの出力VC予約、SAは各flitのcrossbar出力port競合を裁定（DOC §2、top instance detail）。 | DOC。packet/flit粒度は実装モデル選択 |
| 7 | head flit時にoutput VCを割り当て、tailまで保持するモデル。 | DOCのみ。RTLなし |
| 8 | SA の input arbiters が各入力からVC候補を選び、output arbiters が各出力portへの要求を1つ選ぶ構造。 | IR/DOC。論文に照合済みとレビュー記録あり |
| 9 | 同一出力への競合はoutput arbiterで1要求をgrantし、他は未grantのまま再要求するモデル。RR pointer群がIRにある。勝者順序の詳細はOperationsに記録されたケース限定。 | IR/DOC |
| 10 | 異なる出力portは別output arbiterで並行grantでき、5×5 crossbarで同時接続するモデル。operations.jsonにN→SとW→Eの同時例がある。 | IR/DOC。実RTL未検証 |
| 11 | 2-bit one-hot値でVCごとのcredit可否/返却を表し、カウンタ状態はOutputUnit `cred` に抽象化（IR/detail）。初期値4は作例仮定。 | IR/DOC |
| 12 | 対応VCのcreditが0なら `cred_ok` が立たずSA request/grantを止めるモデル。どのVCだけが止まり、別VCが進めるかは当該接続モデル上の範囲であり、RTL挙動ではない。 | IR/DOC |
| 13 | local modelではInputUnit popから `coutP` boundaryへcreditを返す。相手routerの `cinP` からOutputUnit counterへ入る。1台のIRではrouter間の閉ループは存在しない。 | IR/DOC |
| 14 | `sa.xselP` → `sxrP.d`; `sxrP.q` → `xbar.sP`。 | IR |
| 15 | `sa.gvP` → `gvrP.d`; `gvrP.q` → `ouP.grant`。 | IR |
| 16 | flit / crossbar-select / output-grantをSA→ST境界に揃えて次cycleで使う意図（`str`,`sxrP`,`gvrP`）。 | IR/DOC |
| 17 | SA grantとSTを分ける登録境界は `str`,`sxrP`,`gvrP`。 | IR |
| 18 | 3種類が同cycleのSA結果から登録されるという仕様意図。Operation IRにcycle単位traceはなく、回路モデルだけで実際のサイクル整合を実証していない。 | DOC、実証なし |
| 19 | headはRC/VA、bodyは保持route/VCでSA/ST、tail後にVC releaseというモデル。 | DOC、一般的出典含む。対象RTLなし |
| 20 | tailを受けOutputUnit `vst` のtail入力からVC freeへ進めるモデル。資料ではST到達時のreleaseで、文献のgrant時より1 cycle遅らせる設計選択と記録。 | IR/DOC |
| 21 | FIFO read pointerの更新回路はモデル化されていない。pop端子だけがある。 | UNKNOWN |
| 22 | `ctx` がstate/held port/held VCを保持し、empty/popに応じてrequestを再生成する設計意図は記述される。完全なRTL next-state式やbackpressure時全状態保持は確認不能。 | 一部DOC、全体UNKNOWN |
| 23 | XY routingを仮定するが、ネットワーク全体、routing restrictions、deadlock proofはない。 | UNKNOWN |
| 24 | `iuP`,`ouP`,`va`,`sa`,`xbar`,`sxrP`,`gvrP` はCircuit IRのinstance。`g_in/g_alloc/g_out/g_xbar` は同階層の表示Groupで、RTL階層ではない。 | IR |
| 25 | 8 view（Architecture, Allocation Control, Input Unit detail, Output Unit detail, Crossbar Control, Pipeline, Credit Flow, Operation）は同じIRから作る提案。既存fixtureで承認されたview数ではない。 | 提案 |

## Gate・実行工程の監査

1. `harness/model.js:32` の `inspect()` はschema、ID参照、port direction/kind/width、hierarchy、group membership、placementを検査する。状態機械の意味、資源の役割、control dependencyの妥当性を判定しない。
2. `harness/orchestrator.js` は `IR_CHECK` 後に通常のgenerateへ進む。理解証拠、source mapping、独立した回路理解判定、承認済みIR hashのPLAN gateはない。`ai` adapterも交換形式未実装でBLOCKED。
3. Agent Designer は `read_circuit`、`read_understanding`、`analyze` を呼べる。`read_circuit` は全netを返し、controlも含む。`analyze` は配線事実・反復・hubをまとめるが、意味理解を採点しない。`read_understanding` は作者文書をそのまま渡すのみ。
4. `harness/agent/loop.js` はDesignerに「Understand→Concept→Layout」と指示するが、理解レビュー結果がなければPLANを禁止する状態遷移はない。独立Reviewerは画像とreadback質問を評価するので、source-backed circuit understandingの代替にはならない。
5. 最新の保存済み `noc5-v2-r2-run1/2` はmanifest上BLOCKED。run2は12/12 model calls、2案ともplan reject（hidden boundary ID、およびgroup frame衝突）でcandidate image未生成。したがって添付の図をこのmanifestの成果と断定できず、このrun群は理解が成功した証拠でもない。

## 添付図の原因仮説と確度

**確認済み:** 制御NetはIRにあるが標準図の可視Netではない（`model.js:visible`, `docs/32-view-planning.md`）。`understanding.md` §4 は制御Netを省く一方、Allocator/credit/VC stateを重要資源として示している。groupも主にpipeline stageで分ける。これにより線を消した後の機能的な結び付きは、図上の接続ではなくGroup配置や脚注に依存する。

**強い原因仮説:** 回路の接続構造を入力にした配置は可能だが、「この図で何を理解させるか」「どの制御依存を表示するか」「何をまとめて何を展開するか」を承認済み成果物にするGateがない。そのため、資源列挙＋data-net wiringはできても、資源がなぜ協調するかが図へ反映された保証がない。Figure の孤立したallocator、select/grant registerの列、長いcontrol-only注記はこの不足と整合する。

**未確定:** 添付画像とこのrevisionの画像同一性、回路意味を理解したがレイアウトへ反映できなかったのか、理解自体が不十分だったのか。画像生成commit/input hashがなく、run2に画像もないため帰属不能。

## 配置に先行する回路理解合格後の構想案（まだ描画・採点していない）

これらは図面候補ではなく、理解成果物を受けた後に比較する異なる分割方針。いずれもN/E/S/W/Lの同型port対応を維持し、制御Netを消しても配置判断に利用する。

1. **Port-local tiles + central fabric:** 各方角のInput/Output、VC FIFO/state/creditを近接させ、中央に5×5 Crossbar。VA/SAは二段のallocator構造として別viewに展開。Select/grant registersはST境界のport laneへ対応配置。
2. **Data plane + allocation plane:** Architecture viewは5つの入力buffer tiles、Crossbar、5出力VC/credit tilesだけを表示。制御viewでVA（per-input VC requests → per-output VC grants）とSA（per-input VC arbitration → per-output arbitration）をrequest/grantの結合で表示。内部arbiter arraysは同型配列としてaggregateし、詳細viewで展開。
3. **Physical compass / crossbar-center:** Crossbarを中心にN/E/S/Wを対応辺、Localを第五枝に置く。各入力tile内の2 VC FIFO/route/stateを階層化し、周辺の出力credit/VC stateを隣接link側へ配置。credit returnを隣router境界への独立loopとして示す。

採用案はまだない。Circuit understanding reviewerがUNKNOWNを含む必須項目を承認し、各案のCircuit IR occurrence mapping・表示/集約/省略根拠・独立readbackを用意してからレンダリングする。

## 変更要求の優先順位

1. **P0 / Understanding Gate:** source classification + evidence URI/line or IR endpoint mappingを持つ理解artifact、独立レビュー、UNKNOWNの扱い、承認IR hashを実装。schema/width gateと別の判定にする。
2. **P0 / View Planning:** purpose、階層、functional groups、control dependencies、aggregate-to-occurrence mapping、display/omit rationaleを表すView Planを配置前に生成・レビューし、孤立資源・脚注へ退避した重要接続を拒否する。
3. **P1 / Fixture provenance:** NoC5はsynthetic benchmarkとして明記し、RTL claimを避ける。実RTLを用いる場合はsource revision・elaboration・trace根拠を別fixtureとして固定。
4. **P1 / Diagram evaluation:** 同じapproved IR/View Planから異なる構造的な3候補を生成。独立画像readbackとsource-backed functional questionを別々に評価。NoC5専用座標や名前条件は不可。

## 受入基準

- 推論と出典確認済み事実を区別し、出典不明のrequired behaviorはUNKNOWNとなる。
- independent circuit reviewerが図面を見る前に理解artifactを検証し、IR hash承認なしではlayout toolが動かない。
- View Planに全表示/省略資源とnet、aggregate occurrence mapping、表示理由があり、隠れた必須control dependencyがない。
- 少なくとも3つの異なるview/layout構想を比較し、作図候補を実画像で別コンテキストレビューする。
- NoC5以外に適用可能な仕組みで、名前・座標に結び付いた例外なし。
