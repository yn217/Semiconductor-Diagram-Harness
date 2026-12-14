# 作図意図と表示情報の仕様案

レビュー対象。採用後に既存View Planningへの接続方法を決める。

Circuit IRは合意済み仕様の全資源・接続・幅・階層を保持する。仕様に不足があればunknownとして根拠と範囲を記録する。Viewは必須と指定した事実をすべて復元できるように表す。分母は意図に登録した必須事実。図に描画したNet本数は保持率に使わない。

## 図種と読者

L0はシステム、L1はアーキテクチャ、L2はマイクロアーキテクチャ、L3はRTL、L4は論理。表の「必須」は省略禁止。「任意・省略」欄は目的が追加されたら必須に昇格する。

|図種・読者|必須情報と読解質問|任意／省略|記号・水準|
|---|---|---|---|
|システム・統合|装置境界、外部接続。通信先はどこか|実装寸法／内部制御|装置とリンク L0|
|チップ・SoC設計|IP、共有資源、外部端子。どこを共有するか|容量／内部論理|IPとバス L0–1|
|階層・RTL担当|実インスタンス、親子境界、ポート対応。定義はどこで再利用するか|パラメータ／内部Net|階層枠 L1–3|
|マイクロアーキテクチャ・回路設計|記憶、選択、共有、帰還。状態はどこにあるか|サイズ／葉ゲート|FIFO・MUX・FF L2–3|
|データパス・回路設計|源、変換、選択点、データ幅、終点。信号はどこへ届くか|選択条件／無関係制御|演算器・MUX・バス L2–3|
|制御・設計検証|条件、制御対象、状態、停止・再開。何が制御を許可するか|タイミング参照／ペイロード詳細|Arbiter・FF・破線制御 L2–3|
|パイプライン・タイミング|データと有効・選択情報の段境界。どこで段をまたぐか|実測遅延／段内論理|FF・段境界 L2–3|
|インターフェース・統合|両端、方向、幅、必要な握手。いつ受理されるか|性能／内部演算|ポート・束 L1–3|
|メモリ・回路設計|容量、Bank/Way、アドレス選択、ポート。どこを選ぶか|帯域／セル回路|RAM・Decoder L1–3|
|クロック・実装|源、MUX、分周、ゲート、Domain。どのクロックが届くか|周波数／データ経路|PLL・ICG L1–3|
|リセット・実装検証|起点、極性、解除と同期。いつ解除できるか|遅延／通常動作|同期FF・Domain境界 L2–3|
|CDC・検証|両Domain、方向、同期方式。境界を何が保護するか|深さ／同域の演算|同期FF・Async FIFO L2–3|
|性能・性能設計|幅、並列数、容量、律速、測定条件。何が帯域を制限するか|レイテンシー／無関係な制御|Queue・経路ラベル L1–2|
|動作・設計検証|対象イベント、成立条件、順序、実資源ID。何が保持・更新されるか|補足時間／非対象の詳細|基本図上のOverlay L2–3|
|エラー・設計検証|検出条件、伝搬先、回復・通知。どこで止まり誰に伝わるか|診断の詳細／通常データ|Comparator・状態FF L2–3|

## Viewの操作

|操作|適用と元IRの追跡|禁止|
|---|---|---|
|Display|元IDと端子を表示|未確認資源の追加|
|Abstract|実階層を代表記号にする。子と境界端子の対応を保持|必要な内部状態や依存が読解不能になる畳み込み|
|Aggregate|同型で対応が証明できる反復。各indexから個別instance/Netへ戻せる|異機能の混同、独立Netの電気的結合|
|Expand|必須の質問に必要な子を展開。親境界と内外の端点を対応付ける|親と子の二重計数|
|Omit|対象外の理由と元IDを残す。隠し制御関係は配置判断に利用可|必須事実の欠落|
|Emphasize|根拠付きで主対象を強調。元IDと表示属性を記録|太線で根拠のない幅・帯域を示す|
|De-emphasize|補助対象。視認性の下限を保つ|薄くして必須経路が消える|
|Reference|詳細図IDと境界対応を記録|参照だけで現在図の必須質問を満たしたと扱う|

一枚で複数の水準を使用できる。選択的詳細化には対象階層と質問IDを付ける。位置は依存・近接、寸法は文字と端子、太さは幅または明示した強調、色は一貫した機能分類に使う。線種は制御や境界の区別、背景は機能領域、実線枠は実階層、記号は回路の機能を示す。透明度は補助経路、ラベルは端点と単位、余白はまとまりと追跡性に使う。Overlayの動作状態は基本図の配色と独立に表す。

## Diagram Intentの入力契約

構造化レコードに source_revision、scope、purpose、reader、structure_claims、operation_claims、data_paths、control_paths を持つ。questions は id・質問・期待事実ID・必須区分を持つ。required_instances、required_nets と各事実の端点・方向・幅を指定する。decisions は対象ID、操作、理由、根拠、必要なら index 対応・参照View ID を持つ。評価条件は必須読解、幾何指標、比較条件を明示する。事実は Circuit IR の階層付きIDに結び付ける。AIは意図候補を提案し、検査で未解決ID、矛盾、必須欠落を拒否する。

既存の docs/32 と view.js のモード、投影、Bundle対応をView実体として使う。Circuit IRは資源とNet、semantic-linksは仕様根拠付きの検査条件、Intentは質問と表示決定、Layout Planは座標・相対配置・端子制約を担当する。Agent Coreの文章のintentは説明として残せる。正確性と根拠が同じ候補の幾何比較にQFRを適用する。View間は別々の質問で評価する。必須項目は全件照合し、画像だけを渡す独立読解で確認する。接続、幾何、読解を別判定とし、他の高得点で必須欠落を相殺しない。

## 作図計画

根拠は specs と examples の同名版。以下は表示契約レビュー用の案。

|対象・View|必須と強調|抽象化・省略・参照|質問|
|---|---|---|---|
|DMA2 v2-r2 全体|ch0/1、CSR、共有AR/R/AW/W/B、R/B Demux|Chan内部は下位図。内部制御を省略|5経路はどこで共有され、戻りはどう分かれるか|
|DMA2 Chan|Fetch、Issue、ROB、WrGen、Retire、release・done|他チャネルとトップ調停は境界参照|どのRがROBへ入り、何がslotを解放するか|
|DMA2 AW/Wと完了|AW Arbiter、順序FIFO、W MUX、full/empty/pop。Status AW/W・Bとdoneの条件を別詳細図に示す|AR/Rの詳細を省略。外部READYは未モデル化|後からAWを承認しても、なぜWの選択がすぐ切り替わらないか|
|NoC5 v2-r2 全体とデータ|各IU/OU、共有Crossbar。詳細では入力FIFO、データとSelect/Grantの段境界|全体図ではIU/OUを折り畳む。VC/Creditを別図へ|入力Wから出力Eの途中の保持境界はどこか|
|NoC5 VC/Credit|VC allocatorと出力VC状態をVC図に展開。Credit図でSA、出力ごとのカウンタ、消費・返却を強調|Crossbar内部を折り畳む。無関係な方角の詳細を省略|Creditがゼロのとき何を止め、どの境界から返るか|
|L2C2 v2-r4 全体|2 requester、Bank Dispatch、4 Bank、応答、memory read/write/fill/ack|Bank[0:3]は独立IDを保持。Bank詳細を参照|PA[7:6]の選択と満杯時の停止はどこか|
|L2C2 Bank詳細|Admission、Tag/Data 2 Way、比較と選択、MSHR、Refill、Write-back|他Bankを省略。MSHR待機順とackによる解放は制御詳細へ|二次Missの合流と新規確保はどう違い、何がWrite-backを解放するか|

## 公開資料の図

|資料|図で確認できる範囲・省略|作図判断の推定と限界|
|---|---|---|
|[OpenSPARC T1 Fig. 1-1](https://www.oracle.com/a/tech/docs/systems/t1-01-opensparct1-micro-arch.pdf#page=29)|CPU群、共有Crossbar、L2 Bank、DRAM Controller、外部IF。内部制御は省略|共有資源を境界と反復の間に配置すると接続が追える。調停条件は読めない|
|[OpenSPARC T1 Fig. 4-1](https://www.oracle.com/a/tech/docs/systems/t1-01-opensparct1-micro-arch.pdf#page=153)|Bank内部へ展開しTag/VUAD、ARB、インターフェースを表示|全体図の一つの箱を別図で展開する選択。制御の全条件や実測遅延は別資料が必要|
|[NVIDIA A100 Fig. 5](https://developer.nvidia.com/blog/nvidia-ampere-architecture-in-depth/)|SM内部の反復計算資源と共有キャッシュ。ゲートや全配線は省略|反復軸に揃えるとローカル資源と共有範囲の区別が読める。ポートレベルの接続は読めない|
|[Garnet Fig. 1(a)](https://projects.csail.mit.edu/wiki/pub/LSPgroup/GarnetPage/garnet_tr08.pdf)|入力バッファ、RC、VC・Switch allocator、Crossbar。ビット配線は省略|競合と転送の資源を示す粒度。個別Credit値やリセット条件は読めない|
|[AMD PG021 Fig. 1-1](https://docs.amd.com/api/khub/documents/wxbB1Swwv1aKm2Q7fI8BOQ/content#page=5)|AXI DMAの機能ブロックと境界IF|統合で必要なIFを外側に出す。実装固有の所有権やFIFO内状態はこの図から推定しない|
|[Intel Cyclone 10 LP Fig. 27](https://www.intel.com/programmable/technical-pdfs/683777.pdf#page=31)|DCFIFOの書込側と読出側のクロック領域|境界を強調すれば接続ドメインは明瞭。同期段数やMTBFは別資料が必要|

|[AMD UG572 BUFGCE Fig. 1/2](https://docs.amd.com/r/en-US/ug572-ultrascale-clocking/BUFGCE-Clock-Buffers)|Fig. 1はI・CE・Oの構造。Fig. 2は同じ端子の時間関係。端子・波形は原文の図キャプションと端子表で照合|ゲートの接続と成立時刻を別図にする。構成図から解除タイミングや配布先までは読めない|
|[AMD PG150 Overall PHY Architecture Fig. 1](https://docs.amd.com/r/en-US/pg150-ultrascale-memory-ip/Overall-PHY-Architecture)|PHYをブロック単位に展開。本文はメモリコントローラのコマンド処理とPHYの責務、分周した領域での接続を明記|PHYの説明では校正と領域境界が必要。コントローラの要求順や仲裁を説明するには別図が必要。専用ブロックの物理近接は本文の設計説明であり、図の座標から推定しない|

OpenSPARCの図は公開PDFの検索結果に含まれる図の説明と本文を確認した。PDF画像取得は失敗したため、視覚的な配置の再確認は未実施。表の主張は資料から確認できた構造と作図上の推定の範囲に留める。

公開例の実装をfixtureへ転記しない。図から確認した範囲と、配置の意図についての推定を表の別列に記録した。Claude側と共通のView・Layout・Renderer責務を維持し、レビュー後に実装の担当範囲を確定する。

## 承認前の具体例と判定手順

NoC5 v2-r2 のCredit図では、問い C1 を「EastのCreditが不足すると、どの調停判断が影響を受けるか」とする。根拠は understanding.md r2 T3。必須資源は ouE/cred と sa。必須接続は ouE/cred_ok → トップの crokE → sa/cr1 の階層対応。抑止は対象出力VCについて評価する。他出力や他VCも停止すると解釈させる表現は不合格。問い C2 では「EastのCreditを消費する信号と戻す信号は何か」を問う。sadecE と cinE の方向をそれぞれ保持し、入力側が上流へ返す coutW とは区別する。

1. 作図前に要求を必須事実の集合へ展開し、資源、Net、端子、幅、方向を照合する。仕様根拠のない事実は未確認とし、AIの補完で埋めない。
2. View決定で必須事実ごとに図中の表現を割り当てる。置換記号なら元の階層と端子、集約なら構成する元IDとindexの対応を添付する。省略理由や別図へのリンクだけでは必須事実を充足しない。
3. 読解時には質問だけを画像とともに渡す。根拠箇所が特定でき、期待する条件、状態、方向がすべて一致した項目を成功とする。部分回答は診断に残し、合格に算入しない。

既存のQFRにある保持率は、Circuit IRと、同じView内の候補比較には従来どおり適用する。異なる目的の図では上記の必須事実が分母となる。この変更を提案する理由は、既存の標準データパス図に非表示のValid設問を与えたNoC5の独立レビューで、図の表示範囲と設問が一致していなかったため。先に意図を決めていれば、データパス図からはValidを別図へ参照し、制御図では必須にできる。

既存の議論は [Issue #32](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/32) と [Issue #34](https://github.com/yn217/Semiconductor-Diagram-Harness/issues/34)。レビューでは、必須事実を分母とする判定、Credit図で必要とした制御情報、3回路の分図の境界を確認する。

[NoC5 Credit図のJSON例](analysis/noc5-credit-intent-example.json) は、必須端点と幅をIRに照合したレビュー用の部分例。配置・描画入力としての採用は承認後に検討する。

[DMA2 AW/W図のJSON例](analysis/dma2-aw-w-intent-example.json) は同じ契約を順序保持へ適用したレビュー例。Net名だけでは「最終ビートを受理した時点でpop」の条件は確定できないため、質問ごとの必須動作と根拠を持たせる。画像読解では矢印が正しくても成立条件が読めなければ、該当質問を未達とする。

[L2C2 Bank DispatchのJSON例](analysis/l2c2-admission-intent-example.json) は、Bank fullがDispatchのpop判断に戻る経路と、要求Queue fullから外部readyを生成する経路を区別する。Bank fullを外部readyへ直結する表示は不合格。Bank[0:3]を集約する場合も要求線と逆方向のfull線のindex対応を保持する。

レビュー前の照合では、NoC5 3件、DMA2 6件、L2C2 18件の必須Netすべてについて、質問からの参照、元IRのrevision、種別、物理幅、source、全sinkが一致した。必須instanceの存在も確認済み。これは意図データの静的な照合であり、図面の目的達成度は承認後に検証する。

## 回路表現の候補を選ぶ

2026-12-15に作図意図と表示情報の基本方針を承認。以下は表現選択の検討案。View Planningの本格実装に先立ってレビューする。

|同じ事実の表現候補|適する問い|意味が保たれる条件|
|---|---|---|
|個別端子・個別配線|この信号はどの資源のどの端子に届くか|方向、幅、端点を図上で追える。分岐点と交差が区別できる|
|番号付き配列と独立Netの束|反復資源の規則と特定indexの対応は何か|両端で同じindexを明示。束と電気的分岐の記号を区別。例外や幅違いは個別表示|
|実資源の記号と一部展開|何を保持し、何が選択されるか|保持資源・選択回路・調停器を見分けられる。展開部の境界と端子を対応付ける|
|関連図と同じID・添字|どの条件で動き、いつ止まるか|主図に構造、詳細図に条件や時系列を配置。現在図の必須質問を別図に送り出す場合は図の目的から再合意|

### 3回路での読み取り比較案

- **L2C2**。全体図ではBankの配列と、要求・満杯通知の二つの逆方向の束を比較する。Bank 2のみ展開する案では両束からindex 2を引き出す。「Bank 2が満杯でも、他のBankが選べるか」は元仕様で対象範囲を確認してから出題する。単一太線で方向が失われたり、Bank fullが外部Readyを直接駆動して見えたりした候補は棄却する。
- **DMA2**。AW Arbiter、順序FIFO、W MUXを別記号で近接させる。FIFOに入るのはAW勝者のチャネル番号。WデータはMUXに入り、FIFO先頭は選択端子へ向かう。制御図に最終Wビート受理からpopへの経路を表示する。AWとWの線を連続した工程のように並べる案と比較し、AWの新しい勝者がWを即座に切り替えると誤読される案は棄却する。
- **NoC5**。入力側Selectと出力側Grantは別の反復軸で表す。同じ方角名だけでペアにしない。W→Eの読み取りでは、入力WのSelectをCrossbar入力側、出力EのGrantを出力側へ照合する。Credit制御図では消費と返却を逆向きの矢印で区別し、カウンタからSAへ届く可否と実データの幅を混同させない。

比較は必須事実を固定し、別の読者に図と質問だけを渡す。回答に加え、判断に使ったラベルまたは端子、配線の区間を記録する。同じ必須回答が得られる場合は、追跡に必要な別図参照、見失った箇所、白黒時の識別性を比べる。上記は候補の選択規則であり、比較画像や読解結果はまだない。

[比較図6枚と独立読解結果](analysis/representation-trial/README.md) を追加。FIFO先頭と最終ビートの関係は両方式で読めた。L2C2とNoC5では停止条件の図中表現が不足するため、既存案を制御図として採用しない。

[脚注を除いたC案の再読解](analysis/representation-trial/README.md#c案の再読解) では、条件を対象の接続に添え、L2C2では外部端点を補うことで、L2C2とNoC5の対象質問を画像だけから正答できた。局所ラベルと外部端点を制御図の設計基準候補にする。

[資源を一度だけ描いたD案](analysis/representation-trial/README.md#d案資源を一度ずつ表示) でも、3回路の対象質問を独立レビュアーが脚注なしで正答した。番号付き配線参照は端点方向と一意な対応を表示する場合に候補とし、全体図での優劣は未確定。
