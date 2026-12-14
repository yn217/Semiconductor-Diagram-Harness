# P0 独立評価　L2・Vector MAC・Gate

対象は [66970c4](https://github.com/yn217/Semiconductor-Diagram-Harness/commit/66970c4ef1db841694d6e790d34660590b9ae345)。Windows、Node 24.18.0、Arial、seed は null。CLI の --auto で全例を座標指定なしで生成した。各ディレクトリに元の SVG、PNG、layout.json、manifest.json、validation.json を抜粋保存した。完全な実行ディレクトリは下のコマンドで作る。既存の手置き図は集計に含めていない。

## 判定の内訳

|対象と入力|上位資源 / 宛先数|配線長 px / 曲がり / 交差|回路と画像の照合|規則判定と未解決の必須件数|視覚レビュー|
|---|---:|---:|---|---|---|
|[L2](../../../examples/h1/circuit.json) [PNG](h1/preview.png)|6 / 56|5586 / 0 / 0|4バンクの7入力・7出力を確認。要求IDとアドレスは各3段|[BLOCKED 114](h1/validation.json)|上位図の縦長を要改善|
|[Vector MAC](../../../examples/detail/circuit.json) [PNG](detail/preview.png)|36 / 41|4648 / 31 / 3|4分岐、4帰還、2段の加算木、下側の独立入力を確認|[BLOCKED 114](detail/validation.json)|基本図の短絡は再現せず。動作図に対象外の強調あり|
|[Gate](../../../examples/gates/circuit.json) [PNG](gates/preview.png)|30 / 36|2681.5 / 22 / 0|4列路のFF各3段、32ビット、上1・下0を確認|[BLOCKED 111](gates/validation.json)|段整列は良好。矢印と幅表示が過密|

いずれも終了2。HG-001〜008 は各図で PASS。RTLや実チップとの一致は未確認。回路の正解は [H1](../../../docs/25-h1.md)、[積和](../../../docs/26-vector-detail.md)、[Gate](../../../docs/24-gates.md) の仮想仕様と入力IRに限定する。3図の PNG、Reduce の PNG、既存 libavoid の PNG および加工した負例3図の該当箇所を目視した。自動検査と独立目視の両方が必要。承認図はない。

## Claudeへの修正要求

### A01　重大　非表示の配線を描画済みと判定する

[元図](detail/diagram.svg) の右端で42 bit加算器からASRへの sum を確認する。[負例 PNG](negative/hidden.png) ではそのグループだけ opacity を0にした。配線、終端、幅が消え、二つの資源が分断される。既存の hardgate-check は LEGAL を返した。同じ配線を下に24 px平行移動した[対照例](negative/shift.svg)は HG-007 が2件で拒否した。

受入条件は HG-001、HG-007 の実表示での判定。元図を受理し、透明な祖先、display none、完全クリップで接続が消えた例を不合格か明示的な検査不能にする。動作図の減光は保持する。未知のSVG表現を黙って通さない。

### A02　重大　Reduce で帰還まで強調される

[Reduce PNG](detail/op-Reduce.png) の各 Acc から左下へ戻る線を参照。入力の [Reduce](../../../examples/detail/operations.json) の先頭は pair0 と pair1 の a/b だけを指定している。番号1は加算木側に出るが、4本とも帰還の支線まで橙色。例として [SVG](detail/op-Reduce.svg) 内の net-total2.sum2.prev と net-total2.pair1.a はともに trace-total2。分岐点 (625.5, −454.5) の下の水平帰還部 y=−438 は加算木への経路に含まれない。OVL-002 は PASS。基本図の線0.30、文字0.78、説明矢印0.82は指定範囲内だが、宛先の選択性を証明しない。

受入条件は同一座標で Reduce では共有区間と pair 側だけ、Accumulate では共有区間と prev 側だけが強調されること。分岐点が折れ線の途中にあっても扱う。全宛先への係数同報では4枝とも強調する。動作番号の個数だけで判定しない。

### A03　重大　真理値・幅の文字変更を描画検査が見逃す

- [選択値の負例](negative/select.png) は右側の choose だけ上0・下1。正例は上1・下0であり、上側 pairA が High。GL-004、GL-006 と対応させ、端子位置の推定に加えて表示値と実際の入力対応を比較する。Vector MAC の上0・下1は正例として残す。
- [幅の負例](negative/width.png) は Bank 0 右側 bank0_outrefill だけ 576 を 512 に変更。RT-003、RT-006 と対応させ、表示する数値自体を接続先ごとに照合する。左の入力512、右の出力576は正しい。将来の束表示は本数と幅を区別する。

いずれも単体 hardgate-check が LEGAL。現在の HG-007 の記述は線幅・経路・矢印位置・分岐点が対象で、表示内容の意味照合には規則の追加または対象拡張が必要。保存済みのハッシュと違うことを検知する validate とは別の、初回レンダリング時に必要な検査。加工図に対して全規則が PASS したという意味ではない。

### A04　高　L2上位図の高さが端子数で決まる

[配置](h1/layout.json) の issue は39×1312、arb は46×1312、bank0 は48×304 px。交差・曲がりはゼロでも、上端と下端の比較にスクロールを要する。CMP-001 の PASS と表示粒度の良否は別。全展開106葉、部分展開54葉・非表示52葉は [計測](h1/expansion.json) で確認した。階段状の迂回は今回の上位図では再現しない。

受入案は4バンクの両側に計8束を表示し、各束の7メンバーを展開して56本と端子・向き・幅が一致すること。展開していないバンクには内部用の空白を取らない。詳細表示の56本は削らない。単一の箱の長短比4超を上位論理図の要レビュー候補とする。対象mainには --view がないため束の実測は保留。

### A05　中　ゲート記号と表示方針

Launch は50×384 px。右側 choose は14×32 px。12個のD型FFは段ごとに縦に整列し、[3合流点](gates/pipeline.json) は MATCH。ゲート間も含む36経路で矢印、幅32を反復表示している。例は inv0a → term0。ゲート間の矢印を原則省く Claude Goal と、矢印を検査する HG-007 が両立するよう、表示モードで必要な終端表現を宣言し、接続そのものを引き続き検査する。反転丸との混同を防ぎ、基本図と動作矢印は別に扱う。MIL-STD-806B §5.1、5.2、5.6の特徴形状は確認したが、寸法の重ね合わせ、D型FFのANSI/IEEE原図、Bypass条件、未採用記号は未検査。規格準拠は未判定。

## 既存の接続欠陥の再現

[既存 libavoid PNG](../../poc/detail/detail-libavoid.png) の下側加算器 pair1 は total2 と total3 が同一点 (738.5, −482) に入る。HG-003 が3件、HG-005 が6件、HG-006 が1件、HG-008 が5件。自動版は (738.5, −490) と (738.5, −474) の別端子。正例を維持し、同一入力への短絡は必ず拒否する。既存の pins 版は斜線22件、Graphviz版は HG-008 が33件。いずれも過去の比較図に対する検査の再実行であり、外部配置器の再実行ではない。[各検査の実引数、ファイルハッシュ、先頭12件の診断](negative/observed.json) を参照。

## 再現と再開

評価ブランチのルートで実行する。元のエンジンは 66970c4。mainの更新時は新しい出力先を使い、変更された画像を優先して比較する。

```powershell
npm ci
node harness/cli.js registry --check
foreach ($id in 'detail','gates','h1') {
  node harness/cli.js generate "examples/$id" "runs/p0/$id" --auto
  Write-Output "$id exit=$LASTEXITCODE"
}
node samples/astra/replay-p0.mjs runs/p0 runs/p0-negative
```

評価用スクリプトは負例の作成と既存CLIの呼び出しだけを行う。正例の検査結果と負例を比較し、予想外の LEGAL を含めて記録する。図のハッシュは各 manifest、負例のハッシュは observed.json にある。保存した抜粋は再生成先に使わない。

次は A01〜03 の修正後に同じ負例を再評価する。並行して P1 の Credit、Backpressure、FIFO と、深い階層での選択展開を評価する。P2 は未実施。
