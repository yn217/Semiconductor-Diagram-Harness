# View Planning と Interface Bundle

Circuit IR から直接配置配線する構成では、上位階層の情報量を制御できない。
L2 の上位図では、4 Bank への 56 本の Net を個別に描くため、Issue と Arbiter が Port 数だけで縦長になり、図の大部分を配線が占めた。
そこで、回路構造の認識と配置の間に View Planning を置き、何をどの粒度で描くかを View IR として確定する。

```text
Circuit IR → 回路構造認識 → View Planning → View IR → 配置 → 配線 → 描画 → 接続・規則・視覚品質検査
```

| 層 | 役割 |
|---|---|
| Circuit IR | 実際の回路構造。View Planning は変更しない |
| View Planning | 表示モード、Interface Bundle、展開状態を決める（[harness/view.js](../harness/view.js)） |
| View IR | 図面上の表現。Circuit IR と同じ形のモジュールに、対応表（`view_ir`）を付けたもの |
| 配置・配線・描画 | View IR だけを入力にする。既存のエンジンをそのまま使う |
| 検査 | View IR と Circuit IR の対応（IFB 規則）と、描画結果の Hard Gate（[30-hard-gate](30-hard-gate.md)）の両方 |

## 規則

VIEW-001 MUST: View Planning は Circuit IR を変更しない。View IR は別データとして保存し、各 View Net・View Port から Circuit IR の Net・Port への対応表を持つ。
VIEW-002 MUST: 表示モードを View IR に記録する。少なくとも Detail（全 Net 個別）、Interface（接続先ごとの Bundle）、Functional（機能分類ごとの Bundle）、Partial Interface Expansion（指定 Bundle だけ個別表示）を同じ Circuit IR から生成する。
VIEW-003 MUST: 上位階層図の標準表示では Interface 単位の集約を優先し、全 Net の個別表示は詳細確認用として残す。View Planning は元の IR にない資源（Arbiter、MUX、Crossbar、Demux など）を追加しない。
VIEW-004 SHOULD: 論理階層図の Instance 寸法は表示内容（文字、表示 Port 数）から決める。Port 数だけを理由に極端な縦長・横長にしない。物理 Macro 寸法を表す図は別扱いとし、その旨を記録する。縦横比は表示モードを考慮した品質評価とし、Hard Gate にしない（Detail 表示は詳細確認用として残す）。
VIEW-006 MUST: 外部 Port 群を実在の回路ブロックのように描かない。IR が `external_ports: true` と宣言した interface Instance（階層を持たず、データ Port がすべて同じ方向）は外部 Port の集合として、View IR で Port ごとに五角形の Port 記号へ分ける。各 Port は接続先のデータ経路の高さに整列させる。元の Instance と Port への対応は `instance_map` に保持し、IFB-005 の往復検査は Circuit IR の Instance に戻して行う。隠れた制御 Net（SEL の選択信号など）は Circuit IR のまま保持し、描かない。宣言のない interface Instance は、名前や型から推測せず回路資源として描く（RX Interface などは実在の受信回路でありうる）。
VIEW-005 MUST: 動作 Overlay は View IR 上の基本図を変更しない。Overlay の参照先が Bundle の Member Net である場合は、その Bundle を強調し、元の Net ID を記録する。

IFB-001 MUST: Interface Bundle は Stable ID、名称、Source Instance、Destination Instance、Member Net（ID、名称、幅、方向）、機能分類、Protocol、Clock Domain、Bandwidth、Latency、展開状態を持つ。不明な属性は TBD または Unknown とし、推測で埋めない。
IFB-002 MUST: Bundle は表示上の集約であり、Circuit IR の Net を結合しない。表示対象の各 Net は、個別の View Net として描くか、ちょうど 1 つの Bundle の Member にする。欠落と重複登録を禁止する。
IFB-003 MUST: Member Net は全員が Bundle の Source Instance から出て、Destination Instance だけに入る。端点の異なる Net を 1 つの Bundle に入れること（誤結合）を禁止する。
IFB-004 MUST: 逆方向の信号を同じ Bundle に入れない。逆方向を含む場合は方向別の Bundle にするか、双方向 Interface として明示する。
IFB-005 MUST: すべての Bundle を展開した結果は、Circuit IR の表示対象 Net の集合（Source Port と Sink Port の組）と一致する。View Port は Circuit IR の Port にちょうど 1 対 1 または多対 1（Bundle Port）で対応する。
IFB-006 MUST: Bundle の線は通常のデータバスと異なる線種（中抜きの二重線）で描き、ラベルは構成 Net 数を示す。合計ビット幅を物理バス幅や帯域として表示しない。線幅は上限を持ち、線幅からビット幅を読ませない。

IFB-007 MUST: Indexed Interface Bundle。1 つのハブが規則配列（同じ module_ref の Instance 3 個以上、外部の駆動元と受け手が同じ）の各 Member と 1 本ずつ、同じ幅・同じ向きの独立 Net でつながるとき、`--view indexed` ではそれらを 1 本の幹線と Member ごとの Tap で描く。表示だけの束であり、電気的な共有バスではない。
- View IR は Channel ごとに Net ID、幅、向き、ハブ側 Port、Member と Member 側 Port、Channel 番号（配列内の Member の順）を記録し、Circuit IR と照合する。Net の結合、削除、端点の変更をしない。
- 幹線も Tap も、1 Channel の幅で決まる通常の単線で描く（二重線にしない。2026-12-13 の 2 回目のレビューで二重線を廃止）。幹線には Bundle 記号（斜線）を付け、ラベル `N × Wb`（Channel 数 × 1 Channel の幅）を幹線に沿って 1 回だけ書く。各 Tap には Channel 番号 `[n]` を、その Member に面した側に、全 Member で同じ相対位置に書く。Tap の分岐点には白抜きの菱形を描き、電気的な接続点（黒丸）と区別する。
- 向きは論理の向きで示す。Member からハブへ向かう束は、矢印をハブ側の端に 1 つだけ描き、Tap には描かない。
- 個別 Net 表示（`detail` など）と切り替えられる。指標は表示ごとに分けて報告する。

## 機能分類の根拠

Functional モードの分類は Circuit IR の階層から求める。
Bundle の端点が下位モジュールの Instance である場合、その Port から下位定義の内部へ接続をたどり、最初に到達する子 Instance を分類とする。
L2 では、Bank 入力の tag・data・miss が lookup、refill・writeback が service、ticket・address が context に分類される。
Port 名からの推測は行わない。
分類できない Net は Unknown とする。

Request・Response・Refill のような設計者の命名は IR に含まれないので、自動では付けない。
付ける場合は入力の `interfaces.json` で Bundle を明示的に宣言する（同じ IFB 規則で検査する）。

## 既存規則との関係

| 既存規則 | 関係 |
|---|---|
| RT-003（異なる Net を一本に見せない。束ねる場合は bundle ID と構成 Net、展開対応を保持） | IFB-002・IFB-005・IFB-006 はこの規則の「束ねる場合」の具体化。Bundle は二重線と Net 数ラベルで単一バスと区別する。RT-003 の線幅単調性の検査は Bundle を対象外とし、別に IFB-006 で検査する |
| GRP-005・HIER-001（親子 Port の対応） | 集約した Port は、View IR の対応表を通じて子定義の境界 Port に対応付ける |
| DH-004（概要、部分展開、全展開を同じ IR から生成） | Instance の展開状態と Interface の展開状態は独立。VIEW-002 は Interface 側 |
| LAY-004（文字実測と Port 数から最小枠） | VIEW-004 は Port 数を減らす手段（集約）を View Planning 側に置く。寸法の計算式は変えない |
| OP-001・OP-006（基本図の固定） | VIEW-005 は Bundle の Member を参照する Overlay の扱いを追加する |

## 使い方

```text
node harness/cli.js generate examples/h1 runs/h1-interface --view interface
node harness/cli.js generate examples/h1 runs/h1-functional --view functional
node harness/cli.js generate examples/h1 runs/h1-partial --view interface:expand=ifb_issue_bank0
```

`--view` を付けない場合は従来どおり Detail（全 Net 個別、配置は placement.json）で生成する。
`--view` を付けた場合は自動配置を使う。
手置き配置の端子指定は Circuit IR の Port を参照しており、集約後の View Port には対応しないためである。
View IR は `view.json` に保存する。

## L2 上位図の候補比較

`node scripts/view-compare.js h1 samples/view/h1` で再生成する。
結果は [samples/view/h1/table.md](../samples/view/h1/table.md) にあり、各候補の SVG、PNG、layout.json、view.json も同じ場所に保存している。
全候補で Hard Gate は LEGAL、IFB 違反は 0 件である。

| 候補 | 描いた配線 | 面積 | VIEW-004（Port 数で伸びた箱） |
|---|---:|---:|---|
| A 個別 Net（手置き） | 56 | 587,798 | issue 33:1、arb 28:1、各 bank 5.8:1 |
| A 個別 Net（自動配置） | 56 | 443,555 | issue 33.6:1、arb 28.5:1、各 bank 6.3:1 |
| B Bank ごとの Bundle | 8 | 47,479 | なし |
| C 機能別 Bundle（lookup・service・context） | 24 | 192,723 | issue 13.9:1、arb 11.8:1 |
| B に bank0 の展開を加えたもの | 20 | 156,275 | issue 11.5:1、arb 9.7:1、bank0 6.3:1 |

B で Issue と Arbiter が縮んだのは、表示 Port が 28 から 4 に減り、寸法の計算式（`boxSize`）がそのまま小さな値を返したためである。
文字サイズと Port 間隔は変えていない。

C と部分展開では、Issue と Arbiter がまだ縦長である。
Port をすべて 1 辺に並べ、Bank を縦一列に置いているためである。
これを解消するには、Port Group、四辺 Port、Bank の二次元配置（D）が必要である。

### D: Bank Array の二次元配置

D は自動配置の候補の一つとして実装した（`harness/auto.js` の `bankArray`、`bankArrayPlan`）。
- **対象の判定:** 同じ定義（module_ref）の Instance が 4 個以上あり、すべてが同じ駆動元の集合と同じ受け手の集合を持ち、ほかの Instance がすべてその駆動元か受け手である場合に、Bank Array とみなす。Instance 名や作例名は使わない。
- **配置:** ceil(√n) 列の格子に、generate_index（なければ宣言順）の行優先で並べる。駆動元は格子の左、受け手は右の縦中央に置き、列の間は配線用の通路として 1.6 列分あける。行の間隔は、最も背の高い Bank と、行の間を通る配線の本数から決める。
- **Port:** 複数の箱とつながる側の Port は、相手の箱の高さにそろえる。同じ高さに相手が並ぶ場合、出力側では遠い列への配線が行の間を通るよう中央寄りに、入力側では近い列からの配線が外側を回るよう外寄りにずらす。こうすると、2 つの配線群が同じ水平の通路を取り合わない。
- **配線順:** 遠い列に入る配線を先に引く（plan の `route_first`）。
- **ルーター:** 遠い列に入るには曲がりが 4 回必要なため、自動配置に限り、より単純な形が見つからないときだけ 4 回曲がる経路を探索するようにした。この変更で cache の structured 候補も配線できるようになったが、選ばれる配置はどの作例でも変わらない。
- **選択:** 自動配置では他の候補とコストで比較し、勝ったときだけ選ばれる。H1 では Interface 表示でも Detail 表示でも選ばれない。比較表には D を固定した結果を載せる。

| 候補 | 描画配線 | 面積 | 曲がり | 交差 | Hard gate | 伸長（VIEW-004） |
|---|---|---|---|---|---|---|
| B-interface（縦一列） | 8 | 47,479 | 0 | 0 | LEGAL | なし |
| D-array2d-interface（2×2） | 8 | 97,524 | 8 | 0 | LEGAL | なし |
| D-array2d-detail（2×2、個別 Net） | — | — | — | — | 生成失敗 | — |

#### 櫛形テンプレート（Bank Array を 1 行に置き、ハブを上下に置く）

L2C（4 Bank、2 Requester、`examples/l2c`）では、上の D は使えない。Bank 以外の Instance がすべて駆動元か受け手である、という条件を満たさないためである。そこで 2 つ目のテンプレートを追加した（`harness/comb.js`）。
- **対象:** 同じ定義の Instance が 3 個以上あり、外部の駆動元の集合と受け手の集合が全 Instance で同じもの。ほかの Instance は、最初に届くハブ（駆動元または受け手）の鎖として扱う。
- **配置:** 配列を 1 行に詰めて並べ、ハブを上下に分ける。IR で同じ機能グループに属するハブは同じ側に置き、ハブの多いグループを上、残りを下にする。グループの所属は変えない。各側で、駆動元のハブと受け手のハブの境目を配列の中央に置く（ハブを四隅に置かない）。各ハブの鎖は、上流を外側の左、下流を外側の右に置く。
- **Port:** 配列の Instance は、上側のハブとの Port を上辺に、下側のハブとの Port を下辺に置く。ハブの配列向きの Port は配列に面した辺に、Bank 番号の順に置く。3 個以上の Port は 24 px 間隔とし、ハブは文字の寸法で決まる（Port で引き伸ばさない）。
- **配線チャネルの割当（詳細配線の前）:** ハブと配列をつなぐ Net ごとに、ハブ行と配列行の間に専用の水平トラックを割り当て、経路を確定する（plan の via）。トラックは系統（ハブ）ごとの帯にまとめ、Refill と Command、Request と Response を混ぜない。帯の順序は交差数が最少になるものを選ぶ。同じ系統の中では、互いに交差しない順にトラックを並べる。バス幅ラベルは、各 Bank に接する短い縦線に置き、全 Bank で同じ位置にする（plan の `label_segment`）。
- **記号:** Fill demux（1:4）と Memory arb（4:1）は SYM-007 により台形で描く（docs/10）。Bank dispatch（2:4）と Response（4:2）は長方形のままである。
- **配列の枠:** 配列の Instance を囲む破線の枠（`<module_ref> array (N)`）を描く。Layout の `array_rects` に入れる表示専用の枠で、IR のグループではない。見出しは配線の間に置けなければ、枠の左に余白を取って置く。
- **ハブの伸長:** 試作したが削除した。直線化のためにハブを数倍に伸ばすと可読性が落ちるとのレビュー（2026-12-13）を受け、VIEW-004 の例外も取り下げた。
- **同じ型の葉 Instance の配列:** `module_ref` を持たない葉 Instance も、同じ型（例: `memory`）で 3 個以上あり、外部の駆動元と受け手の集合が一致すれば配列として扱う（`harness/array.js`）。名前ではなく接続の一致で判定する。L2C の `Arrays`（Tag 0/1、Data 0/1）がこれに当たる。
- **流れによる上下の割当:** ハブの側を決める機能グループがない（どのハブもグループを共有しない）ときは、駆動元のハブを上、受け手のハブを下に置く。各側では、配列への Net が最も多いハブを配列の中央の真上（真下）に置き、他のユニットを外側に詰める。
- **ブリッジ:** 出力（または入力）が上下両側のハブ系統に届く鎖の Instance（例: 上の Set decode と下の Req align の両方に入る入力）は、配列と同じ高さで配列の横に置く。駆動側なら左、受け側なら右とする。
- **ブロードキャスト:** ハブから配列の全員へ行く 1 本の Net（例: Set アドレス）は、Indexed Bundle と同じく専用トラックの幹線から各 Instance へ垂直に分岐する。実際に共有された Net なので、分岐点には接続ドットを描く。
- **IR グループの優先:** 配列の Instance が IR のグループ（例: Way 0、Way 1）に属するときは、表示専用の配列の枠を描かない。
- **探索:** 配列の間隔 2 通り × トラック間隔 2 通り × 行間 2 通り × Bank の Port 順 4 通りの 32 候補を作り、既存の配置コストで他の候補と比べる。動作矢印の余地は配置コストに入れない（OP-003）。

L2C の上位図の結果（`samples/l2c/`）を示す。修正前は Astra の再評価画像で、標準生成では失敗している。そのため同条件の数値比較ではない。

| 項目 | 修正前（Astra の再評価、30ff8f5） | 櫛形テンプレート |
|---|---|---|
| 標準生成 | cmd3 の配線失敗 | 上位図は成功。Bank の下位図は失敗 |
| 外周を回る配線 | 6 本以上 | 0 |
| 曲がり | — | 40 |
| 交差 | — | 16（白い切れ目で非接続を表示） |
| 面積 | 272,314 | 211,098 |
| 総配線長 | 2,282 | 3,948 |
| Hard gate | — | LEGAL |

Indexed Interface Bundle 表示（`--view indexed`、IFB-007、`samples/l2c/after-indexed.*`）は、同じ 22 本の Net を 4 本の幹線（Request 4 × 200b、Refill 4 × 520b、Memory command 4 × 560b、Response 4 × 144b）と Bank ごとの Tap で描く。個別 Net 表示と同じ櫛形テンプレートで配置する。

| 項目 | 個別 Net 表示 | Indexed Bundle 表示 |
|---|---|---|
| 交差 | 16 | 8 |
| 曲がり | 40 | 20 |
| 総配線長 | 3,949 | 2,821 |
| 面積 | 211,098 | 207,666 |
| 幅の数値ラベル | 22（200・144・520・560 を各 4〜5 回） | 幅は幹線ごとに 1 回（4 個）と単独 Net 6 個。Tap は [n] |
| 色 | 系統ごとの色分け | 単色 |
| Hard gate / IFB-001〜007 | LEGAL | LEGAL / 違反なし |

Bundle 表示の残る課題：Refill の幹線ラベル `4 × 520b` が幹線の上に置けず、ハブからの縦線の横に付く。上下とも、外側の幹線から下りる Tap が内側の幹線と交差する（各側 4 か所）。視覚的な評価指標（Visual Ink、Label Association など）は未実装で、配置候補の選択は従来のコストのままである。

総配線長の 2,282 は Astra の記録値で、計測方法が同じかは確認していない。
交差は 16 である。Fill demux、Memory arb、Bank dispatch、Response の 4 つのハブが 4 つの Bank すべてとつながるため、接続は K4,4 を含み、交差を 0 にはできない（K4,4 の交差数は 4）。
ユーザーが示した目標図は交差がないが、Response が Memory arb から受ける、Bank dispatch の線が配列の枠に向かうなど、回路と異なる。
また目標図では Memory arb と Mem Q が Memory interface の枠の外にあるが、IR ではこの枠に属するため、図でも枠の中に置いている。

2026-12-13 のレビューで指摘され、未解決のもの：
- Bank の下位図（`module Bank`）は自動配置で配線できず、CLI の生成全体は失敗する。→ 2026-12-13 に解消。ルーターに端子近傍のトラックを使う段（`harness/router.js`）を追加し、`Arrays` は上記の型の配列・ブリッジ・ブロードキャストで配置できるようになった。L2C の全階層が標準 CLI で生成できる。ただし規則の FAIL が残る（下記）。
- L2C 全階層の生成で残る FAIL（2026-12-13）:
  - **OVL-002/OP-002/SQ-008（上位図）:** Admission と Completion の `in0`・`in1`・`out0`・`out1` は長さ約 65 px で、隣の配線と 16 px しか離れず、片側をバス幅ラベルが占める。そのため 6〜12 px ずらした動作矢印を置けず、配線強調で代用している。配線強調はこの MUST を満たさない（検査器の判定は正しい）。基本図の配線間隔の問題である。
  - **CMP-001（上位図）:** Mem Q の幅 89 > 88。
  - **LBL-001:** Bank の `refilled`、Arrays の `tagWrite1`、Miss の `input` のラベルが交差点に近い。
  - **Bank の下位図:** Lookup の箱が縦に伸び（VIEW-004）、面積が大きく交差が 6 ある。
- 配線チャネルの容量を配置前に見積もる処理、独立した Graph Compaction は未実装である。
- 配置候補の選択は重み付き和のままで、Pareto 比較は未実装である。
- Memory interface の枠が横に長い。IR のグループ構成のまま描いているためである。
- 改善の確認は L2C だけで、DMA・NoC・Async FIFO などでの比較はしていない。

H1 の 4 Bank では、D は B より面積が約 2 倍、曲がりが 8 回多い。
Bank が 4 個なら縦一列の方が小さく、D の利点は出ない。
D が効くのは 8 個や 16 個の Bank を持つ L2 で、そのような作例はまだない。

Detail 表示の D は配線できなかった（`issue_bank3_address`）。
Bank ごとに 7 本の配線が列の間の通路を通るが、ルーターが 1 つの通路に用意する並行トラックの数が足りない。
手置きのビアや個別の座標では直さず、未解決事項として残す。

画像は生成担当が確認しただけで、独立した画像レビューは実施していない。

#### Reduction Tree テンプレート

加算器木のような In-tree（各 Instance の出力先が高々 1 つの Instance）で、入力が 2 つ以上の Instance を 2 個以上含む回路に使う（`harness/tree.js`）。
- **配置:** 根からの深さ優先順で葉を 1 列に積み、内部の節点はその入力の高さの平均に置く。列は深さで決め、左から右へ並べる。IR のグループが変わる所で葉の間隔を広げる。
- **Port:** 入力を左辺、出力を右辺に置く。入力 Port は、入ってくる配線の高さの順に並べ、配線を交差させない。
- **探索:** 列の間隔 2 通り × 行の間隔 2 通りの 4 候補を作り、他の候補と Pareto 選択（docs/33）で比べる。
- **結果（`examples/reduction`、2026-12-13）:** 木の候補は面積 88,146、総配線長 581、曲がり 12、交差 0、迂回 0。修正前の自動配置（`center`）は Input 3 の配線が LAY-002（MUST）に反していた。選ばれたのは `structured` 候補（面積 109,650、曲がり 6、迂回 0）で、LAY-002 の FAIL は解消した。木の候補が選ばれなかったのは、曲がりが 6 多く、重み付きコストが高いためである。

#### Switch テンプレート（入力列・中央の交換器・出力列）

同じ定義の Instance が 3 個以上ある配列が 2 つあり、同じハブの集合を共有する回路（NoC Router の Ingress × 5 と Egress × 5、Crossbar と Allocator など）に使う（`harness/xbar.js`）。
- **判定:** ハブへ向かう Net が多い配列を入力列、ハブから来る Net が多い配列を出力列とする。構造の判定には制御 Net も使うが、描くのは表示対象の Net だけである。
- **配置:** 入力列を左、出力列を右、データ経路のハブ（やり取りするビット数が最大のもの）を中央に置き、制御のハブをその上に積む。境界 Port は各列の外側に置く。Instance の順序は宣言順とする。
- **Port と配線:** Member の Port はハブに面した辺に、ハブの Port は Member の順に並べる。曲がる Net ごとに縦のトラックを割り当てる。
- **検査:** この候補は LBL-001 を満たすことも採用条件とする。
- **結果（`examples/noc5`、Astra の NOC5、2026-12-13）:** 修正前は上位図の配置で失敗していた。Switch テンプレートの候補は交差 0、曲がり 0、面積 190,629（`samples/noc5/after-xbar.png`）。その後、制御専用のグループ Member をグループの枠内に置く修正（`harness/placer.js`）で汎用の `structured` 候補も成功し、交差 0・曲がり 0・面積 157,815 と全軸で上回ったため、Pareto 選択（docs/33）でそちらが選ばれる（`samples/noc5/after-selected.png`）。
- **残る課題:** Output RR は制御線を通常図で省くため、配線のない箱に見える。Crossbar の箱は 5 本の行に合わせて縦長である（VIEW-004、SHOULD）。Ingress の下位図に LAY-002 と動作矢印の FAIL がある。

#### 並列レーン テンプレート

分岐器（例: VC demux）が 2 つ以上の IR グループ（レーン）へ 1 本ずつ Net を出し、各レーンが 1 つの合流器（例: VC MUX）へ戻る構造に使う（`harness/parallel.js`）。
- **配置:** 分岐器を左、レーンを上下に同じ間隔で並べ、合流器を右に置く。分岐器より前の鎖と合流器より後の鎖は同じ高さに並べる。
- **レーン内:** 各レーンの入口を同じ x に置く。レーンの出力 Net を読むだけの Instance（例: XY compare）は、駆動元の右下に置き、レーンの配線が合流器へ直進するようにする。全レーンで相対位置が一致する。
- **結果（NOC5 の Ingress、2026-12-13）:** この候補は交差 0、迂回 0、曲がり 8、面積 233,730 で、2 本の VC レーンが同じ形に揃う（`samples/noc5/ingress-lanes-candidate.png`）。最初は Pareto 選択で、より小さい汎用の候補（面積 178,640、曲がり 4）が選ばれた。その候補では、レーンへの入り方が VC 0 と VC 1 で異なっていた。繰り返し構造の一致度 `repeatMismatch`（docs/33）を評価軸に加えた後は、レーンの揃った候補が選ばれる（面積 215,514、曲がり 8、`samples/noc5/ingress-auto.png`）。

## 現時点の範囲と未対応

- 外部 Port 群の分割（VIEW-006）は Detail 表示でも行う。分割すると手置き配置（Circuit IR の Port を参照）が使えないため、自動配置で生成し、manifest.json に記録する。Mask combine では Launch の縦長の箱が 8 個の入力 Port 記号になり、Result も出力 Port 記号になった。Port 群の点線枠は付けていない。枠の見出しが先頭の Port を経路からずらす配置上の制約があるため、Port 名に群の名前を含めている（例: Launch q0）。
- 集約の対象はトップモジュールの図だけである。下位定義の図は従来どおり Detail で描く。
- 既定の生成（`--view` なし）は Detail のままである。L2 の既定を Interface に切り替えるかどうかは未決定である。
- `VIEW-004`（SHOULD）は Detail の L2（Issue、Arbiter、Bank）を FAIL として記録する。レビューで指摘された欠陥と一致する。SHOULD なので全体判定は止めない。Mask combine の Launch は VIEW-006 で Port 記号に分けたため、対象外になった。
- VIEW-002・VIEW-003・VIEW-005 の検査器は未実装である。動作 Overlay は Member Net の参照を Bundle に置き換えて描き、元の参照は動作ごとの `overlays/op-ID.members.json` に記録する（基本図の view.json には入れない）。Bundle 全体が強調されるので、指定した Member Net だけの強調は未対応である（VIEW-005 は部分対応）。
- `VIEW-003` と既定の表示が食い違っている。VIEW-003 は上位図の標準表示を Interface 集約としているが、既定の生成は Detail のままである。既定を切り替えると既存の出力が変わるため、確認待ちとする。
- 階層境界 Port の集約は親側だけである。Bank の下位図は 14 個の境界 Port を個別に描く。
- Port 数による巨大化への対策は Interface Port だけを試した。Port Group、四辺 Port、Port 順序の最適化、接続先に応じた側面選択、選択的な Port 展開は未比較である。
- ゲートレベルの矢印方針は GL-007 で決めた。FLOW-001 は図ごとの矢印方針（`arrow_policy`）に従って判定する。
- 選択 Bank の内部展開と Bundle の組み合わせ（E）、物理配置制約を考慮した配置（F）は未実装である。D は Detail 表示で配線できない。
- Protocol、Bandwidth、Latency は IR にないので TBD とする。

#### 制御専用の資源の説明（#11、第一段階）

基本図は制御線を描かない。そのため、データ配線を 1 本も持たない資源（例: NOC5 の Output RR、Input RR）は孤立して見える。その場合、凡例に `Control only (wires hidden): 資源 ↔/←/→ 接続先` を 1 項目ずつ加える。接続先は Circuit IR の制御 Net から求める（5 件以上は省略）。配置と配線は変えない。制御線を実際に描く制御専用ビューは未実装。

#### 鏡像テンプレート（#21、候補のみ）

型の構成が同じ 2 つの IR グループが互いに Net を渡し合う構造（例: 非同期 FIFO の書き込み／読み出しクロックドメイン）を左右の鏡像に置く。グループに属さない共有資源（RAM）は中央の列に置く（`harness/mirror.js`）。
- **鎖の分割:** グループ内は最長経路で段を決める。複数の鎖が合流する点（full / empty の比較器）では鎖を切り、その合流点は相手ドメインから入力を受ける同期の鎖の末尾に付ける。
- **配置:** どの鎖も中央から外へ向かう。ポインタは RAM の隣、同期 FF は相手ドメインの隣になる。
- **結果（`examples/afifo`）:** 交差 7、迂回 2（`samples/afifo/mirror-candidate.png`）。選択されたのは汎用の `right` 候補で、交差 2、迂回 1（`samples/afifo/selected.png`）。目視では鏡像の方が構造を追いやすいが、現在の評価指標には左右対称性がない（docs/33 の未実装項目）。そのため、選択の規則を個別に変えることはしない。
