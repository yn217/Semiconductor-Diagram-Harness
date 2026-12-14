# NoC5 回路理解と Gate の監査

日付: 2026-12-14

対象リビジョン: `examples/noc5-v2-r2/circuit.json` (`noc5v2-2`)、付属の `understanding.md`、`r2-changes.md`、credit reference model、保存済み Agent Core 実行ログ
範囲: ユーザー提示の NoC5 図と回路理解工程の監査。RTL 実装の正しさを認定するものではない。

## 結論

このリポジトリには NoC5 r2 の Circuit IR、説明文書、5イベントの credit reference model はあるが、対象ルーターの RTL はない。したがって確認できるのは「r2 のモデルと IR が何を表現しているか」であり、実チップ設計の動作やサイクル正当性ではない。`UNKNOWN` は不足を意味し、NoC の一般知識で埋めていない。

回路理解が失敗したと断定できる証拠はない。一方、作図前に独立した回路理解レビューを通過したことを示す実行証拠もない。現在の harness は Circuit IR の構造・接続検査と理解文書の受け渡しを行うが、機能・状態・サイクル理解を合否判定する Gate を実行時に強制していない。提示画像では実在の反復資源は描かれているが、制御線を隠した結果、Allocator と Register の機能関係を画像自体から検証しにくく、詳細を下部の長文に押し出している。

## 証拠と限界

| 証拠 | 確認できること | 確認できないこと |
|---|---|---|
| `examples/noc5-v2-r2/circuit.json` | 5-port、2-VC のモジュール、Instance/Net/Port、幅、接続、階層。NOC5 は 24 Instance / 122 Net / 36 Port。 | RTL の実装、クロック動作、実測タイミング、未記述の機能。 |
| `examples/noc5-v2-r2/understanding.md` §2a T1–T6、`r2-changes.md` | 仕様として意図したモデル動作、シナリオ経路と仮定。 | 記述どおりの RTL 実行。 |
| `examples/noc5-v2-r2/model/credit-stall-reference-model.mjs` と trace | Credit=0 の VC0 を止めつつ VC1 を進め、credit return 後に VC0 を再開する参照モデルの挙動。 | cycle-accurate simulation や RTL 観測。ファイル自身も bounded reference model と明記。 |
| `samples/noc5-v2-r2/operation-overlays/credit-stall/agent-core-credit-wait-jsonl/` | 実行ログ、concept、Overlay が残る。実行は fixture (`real_ai:false`) で、基本図を `adopt_candidate` で再利用した。 | この実行が画像の作図担当による独立した理解・作図を証明すること。 |
| 添付された画像 | 10個の方向別 SA→ST register が縦並びで、制御資源の関係が図中で追いにくいこと。 | 画像の生成 commit、入力 Circuit IR、生成コマンド。添付に対応する manifest/hash は確認できない。 |

`rg --files` で `examples/noc5-v2-r2` と `samples/noc5-v2-r2` 配下に `.v`、`.sv`、`.vhd`、`.vhdl` は見つからなかった。よって以下の「既知」は r2 モデル/IR の内部整合を指し、RTL で独立検証済みという意味ではない。

## 25項目の理解監査

凡例: **IR** = Circuit IR の構造から確認、**Model** = `understanding.md` / reference model が述べる動作、**UNKNOWN** = 根拠不足。Model 項目は RTL で未検証。

| # | 質問 | 監査回答 | 根拠・確度 |
|---:|---|---|---|
| 1 | Flit は入力から出力までどの回路を通るか | `iuP.rx` → `ff` → VC decode / demux → VC 別 `q0/q1` FIFO → 選択 VC の head → `xmux` → `stamp` → `str` → `xbar` → `ouP` → `tx`。Head は RC/VA を通るモデル。 | IR、Model T1 |
| 2 | Virtual Channel の目的は何か | 1本の物理ポートを複数の独立な packet buffer/state で共有するモデル。独立性・デッドロック特性の保証は RTL 未確認。 | Model §§1–3 |
| 3 | VC FIFO はどこにあるか | 5つの各 InputUnit 内に VC0/VC1 の FIFO (`q0`, `q1`)。 | IR `InputUnit` |
| 4 | Route Computation は何を入力に何を決めるか | 各 `rc{v}` が FIFO head `h` と router coordinate `coord` を読み、enable `rcen{v}` 時に5方向の port code `rcp{v}` を出す。XY routing はこのモデルの設計選択。 | IR、Model §3/T1 |
| 5 | Router Coordinate はどこで使うか | 上位 `coord` register が `coord_in` を保持し、各 InputUnit の RC に配る。 | IR `NOC5.coord`, `iuP.coord`; `readback.json` |
| 6 | VC Allocation と Switch Allocation の違いは何か | モデルでは VA は packet 用 output VC の確保、SA は各 flit の crossbar/output 使用権。 | Model §§2–3/T1–T2; `VcAlloc`, `SwAlloc` |
| 7 | VA は packet 単位か flit 単位か | モデル上は head flit で1回要求し、割り当てた output VC を packet 中保持。 | Model §2/T1–T2。RTL 未確認。 |
| 8 | SA は何を選択するか | Input-side arbiter が input port ごとに VC request を1つ選び、output-side arbiter が output port ごとに input request を選ぶ。勝者の select/output VC を使う。 | IR `SwAlloc.ia*`, `oa*`; Model §3 |
| 9 | 同じ出力方向に複数入力が要求した場合 | その出力の output arbiter が1つに調停する。T4 は W が勝ち N は grant/pop なしで保持という例。Pointer nets/registers あり。一般的公平性は未証明。 | IR `oa*`, `opq/opn`; Model T4 |
| 10 | 異なる出力方向への転送は同時可能か | 5×5 crossbar と出力別 grant を持つ設計であり、モデル文書は異なる出力への並列転送を想定する。全組合せの同時転送能力は IR だけからは証明できない。 | IR `xbar`; Model §2; RTL/網羅シミュレーションなし |
| 11 | Credit は何単位で管理するか | 1 credit を downstream VC buffer の1 flit slot とするモデル。各 OutputUnit は VC ごとに counter を持ち、初期値4はモデル仮定。 | Model §§2–3/T3; IR `ouP.cred`; `understanding.md` assumptions |
| 12 | Credit=0 で何が停止するか | モデルではその output VC を使う当該 SA request の適格性が止まる。credit のある別 VC は進められる例をreference traceが示す。Router全体の停止とはしていない。 | `crokP`→SA、Model T1/T3、credit reference model。RTL 未確認。 |
| 13 | Credit Return の経路は何か | Flit が InputUnit FIFO から pop されると `pop.credit`→`coutP`。隣接 router の `cin`→OutputUnit `cred.inc`。Router 間の link は単体 IR の外側。 | IR InputUnit/OutputUnit; Model T3 |
| 14 | Crossbar Select Reg の入出力 | `sxrP.d` が SA の `xselP` を取り、`sxrP.q`=`xselrP` が `xbar.sP` を駆動。 | IR、`readback.json` |
| 15 | Grant Reg の入出力 | `gvrP.d` が `gvP`、`gvrP.q` が OutputUnit `grant`。1-bit grant/valid 相当のモデル。 | IR、`readback.json` |
| 16 | Select/Grant Reg が必要な理由 | Model は flit、crossbar select、output grant を SA→ST 境界で揃えて登録する設計を述べる。 | `str`, `sxrP`, `gvrP`; `r2-changes.md` NOC-5。RTL timing proof なし。 |
| 17 | SA と ST の境界 | InputUnit の flit register `str`、上位の方向別 `sxrP` と `gvrP`。 | IR、`r2-changes.md` NOC-5 |
| 18 | Flit と Select の cycle 整合 | 設計文書は対応する register 群で1-cycle後の ST に整合すると主張する。setup/clock/reset など物理タイミング保証は **UNKNOWN**。 | Model T1、NOC-5。RTLなし。 |
| 19 | Head/Body/Tail の制御差 | Head は RC/VA、Body は保持中の route/output VC を再利用して SA/ST、Tail は送出後に VA/VC を解放するモデル。Head-tail の詳細制御は **UNKNOWN**。 | Model T1/T2、`ft{v}`; head-tailの遷移は定義不足。 |
| 20 | Output VC 割当てはいつ解除か | Tail が OutputUnit に到達したとき `dec.tail`→`vst.tail`→`vc_free`→VA free 入力。入力側状態は tail pop で idle へ。 | Model T2、IR。正確なRTL cycleは未検証。 |
| 21 | Input FIFO Read Pointer の更新 | **UNKNOWN**。IR は FIFO `pop` port までを表し、FIFO 内部 pointer/更新回路は抽象化されている。 | IR InputUnit `q{v}` |
| 22 | Backpressure で保持される状態 | Model上は SA grant がなければ `pop` せず、FIFO head と `cx` の held context を保持する。link ready/valid の伝播、全段の hold 条件は **UNKNOWN**。 | Model T2/T4、IR `q{v}.pop`, `cx{v}`; boundary handshake omitted |
| 23 | Deadlock 回避設計 | **UNKNOWN**。XY route choice の記述だけでは channel-dependency proof、VC class、循環待ちの不在は示されない。 | understanding/model に証明なし |
| 24 | 実Instanceと機能Groupの違い | Circuit IR の Instance は port/net を持つ資源。Group/表示GroupはView上の分類メタデータで電気的資源ではない。`sxrN`等10個のregisterはこのモデルで実際に宣言されたInstanceであり、概要Viewで集約しても対応表を保持する必要がある。 | circuit.json、schemas、docs/32 VIEW-001/IFB-005 |
| 25 | 説明に必要な図はいくつか | 固定数は **根拠なし**。用途により architecture、input/output detail、allocation/control、crossbar/pipeline、credit flow、operation view に分ける候補。 | docs/38 §2; 提案であって必須数ではない |

## 実行時 Circuit Understanding Gate の実態

| 要求/機能 | 現状の証拠 | 判定 |
|---|---|---|
| 構造と接続の検証 | `harness/model.js::inspect()` が schema/reference/hierarchy/endpoint/width/connectivity を検査。 | **部分実装**。Circuit IR の構造整合性であり、回路意味の理解ではない。 |
| CSC-001..009 | `docs/36-circuit-semantic-checks.md` が規範を定義。`docs/agent-core-status.md` は checker 未実装、NOT_CHECKED と記録。 | **未実装**。文書に規則があるだけでは Gate でない。 |
| 理解文書の入力 | `harness/agent/tools.js::read_understanding` は `understanding.md` を返すだけ。 | **資料供給のみ**。各主張の出典ID、照合、判定はしない。 |
| Diagram concept | `write_concept` は任意文字列をファイルに保存。Runtime の concept check は ribbon/bundle/interface を宣言したのに出力にない場合など限定的。 | **自由記述の記録**。機能グループや制御依存の正しさは検査しない。 |
| 作図前の独立承認 | `docs/38-diagram-architect.md` は accepted revision を前提とするが、`Task` の状態は `CONCEPT→PLAN` から始まり、understanding/review state がない。承認IR hash gateも確認できない。 | **Runtime enforcementなし**。Policyと実行状態機械が不一致。 |
| 可視化で制御資源が孤立した場合 | `ARCH-003` は control-only resources を許容し、review確認事項としている。`FLOW-001` は可視Netの孤立と端点を調べる。 | **意味関係の保証なし**。制御Net非表示時の配置近接・因果理解を検査しない。 |
| 保存実行ログ | `credit-wait-jsonl` の概念は「既存CLI図を固定し5状態を生成」。`real_ai:false`、`adopt_candidate` を実行し、画像作図ではない。 | **NoC動作図の試験**であり、回路理解や現在の基本図を設計した証拠ではない。 |

このため結論は「Codex/AIに回路理解がない」ではなく、「理解の根拠・独立承認が作図前に記録/強制されず、画像の表現に反映されたかを監査できない」。

## 添付図の原因仮説

| 観察 | 根拠 | 最も近い工程 |
|---|---|---|
| N/E/S/W/L の Select Reg と Grant Reg が個別の縦列になる | 10 Instance は IR に実在する。図の表示はそれらを宣言順に展開。 | View Planning: 集約表示が選択されていない。 |
| VA/SA/coordinate が主データ経路から離れて見える | それらを接続する制御Netは Circuit IR にあるが、標準図で非表示。画像下部に制御接続文が列挙される。 | View Planning/Control View: 必須制御依存を配置に使うか、複数Viewへ分ける工程が画像から確認できない。 |
| 大型 crossbar の直下に register 群を積む | その並びは機能/出力単位のまとまりより、資源展開に近い。 | Diagram concept/Layout plan: 画像生成runと concept の対応が未特定で、因果の確定はできない。 |
| Router Coordinate は RC を駆動する | IR の `coord` register は5×2のRCにファンアウトする。 | ただし添付画像がその回路revisionかは未確認。 |

### 画像生成とRun証跡の対応

`samples/noc5-v2-r2/operation-overlays/credit-stall/agent-core-credit-wait-jsonl/concept-1.md` は「既存の CLI 図をimmutable baseとしてcredit traceの5状態を生成する」という内容で、回路の機能構成案ではない。対応する `agent-operation-script.json` と `tool-log.json` は `adopt_candidate` の後にOverlayを作っている。これは今回の画像作成者/commitを特定する証拠ではない。添付画像の元manifestとCircuit IR hashがないため、画像由来の因果判断は仮説にとどまる。

## 作図を再開する前の条件

今回の audit 自体は静的な r2 model/IR の整合レビューで、RTLに対する独立回路理解承認ではない。従って正式なNoC5再作図・Overlay品質修正は開始しない。

1. RTLまたは採用する一次仕様/設計定義を取得し、対象 revision と hash を固定する。これが入手できなければNoC5は「reference modelの範囲でのみ作図」と明記する。
2. Understanding成果物に、各主張、evidence source/ID、仮定、unknown、追跡Net/Instance、cycle根拠を対応づける。
3. 別Reviewerが Circuit IR だけでなく、回路仕様/RTLを独立に読んで回答を照合する。共通IRの追認だけを独立レビューとしない。
4. 回路理解を承認した後、Diagram Intent/View Plan を作り、3つ以上の構造的に異なるView/layout conceptを比較する。現段階では図の描画を意図的に保留する。
5. 制御専用資源が可視図で関係を読めない場合、長文captionだけで済ませず、Overview/Allocation/Credit/Pipeline等のView選択または制御関係の局所表示を検討する。Overviewで反復Instanceを集約する場合は全Instanceとの対応を保持する。

## 改善要求の分類

| 層 | 必要な改善 |
|---|---|
| Circuit Understanding | Source claim ↔ Instance/Port/Net/State/Cycle の evidence map。UNKNOWN伝播。独立レビュー結果と対象hashを保存。 |
| Gate/Coordinator | PLANへ進む前に accepted understanding artifact と revision hash を必須化。CSC未実装はPASSにせずBLOCKED/NOT_CHECKED。 |
| Semantic Grouping/View Planning | `sxr{P}`/`gvr{P}` 等を出力Port別の「SA→ST境界レジスタ群」として集約するView候補。IR Instance対応は保持。 |
| View/Control policy | 非表示Netも配置依存に残す。制御専用資源の孤立、機能的関連のCaption置換を検出。 |
| Diagram Architect | Input VC lanes、per-output arbitration/credit、crossbar、register boundaryを分ける複数View意図を回路理解承認後に提案。 |
| Evidence/provenance | Screenshotごとに生成commit、IR hash、concept/view/layout hash、CLI command、reviewer resultを紐付け、今回のような出所不明状態をなくす。 |

## 後続のView候補（未作図）

以下は IR の実在Instance/Net関係に基づく構造候補であり、レイアウト完成図や採用案ではない。回路理解の承認前なので描画・採点はしていない。

| 候補 | 構造 | 確認すること |
|---|---|---|
| A: 5-port data spine | 左の5 ingress/InputUnit群、中央の5×5 crossbar、右の5 OutputUnit/egress。VC0/VC1 FIFOは各InputUnitの下位Viewへ展開可能。 | 基本的なflit経路、同型Port反復、単一共有crossbar。 |
| B: Crossbar + per-output control clusters | Crossbarを中心に置き、各出力方向ごとに output arbiter、credit/VC state、grant registerを近接配置。入力側のVC state/VA requestは別側に置き、hidden control dependencyも配置に使う。 | `oaP` が選ぶ出力と `ouP`, `gvrP`, `sxrP` の関係、creditがどのSA requestを抑止するか。 |
| C: Port-centric replicated slices | 各PortをIngress VC buffers/state/RC/VA-SA request と Egress VC state/credit/LT に分けた繰返しclusterとして配置し、5×5 crossbarを中央macroとして共有。方向別register/arbiterはPort単位の群として集約し、詳細Viewで展開。 | 方向の対称性、Ingress/Egress境界、物理link credit returnが隣接Router側へ出る境界。 |

3案はいずれもCircuit IRを変えず、View上の集約とInstance対応を別に扱う。独立した理解承認後、Diagram Intentを確定してから比較生成へ進める。

NoC5固有の座標やInstance ID特例を要求しない。まず既存 Issue #38 の Circuit Understanding Gate と #48 の責務境界に結びつける。
