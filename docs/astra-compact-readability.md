# L2の共有器を縮めた可読性実験

上位L2の14資源・22ネット・バス幅と6動作を固定した。フロアプランの評価対象は **記号寸法、端子位置、配線チャネル、画像での読図**。物理面積と配線遅延の入力は未提供であり、図上の寸法には換算していない。Bank下位図と5段のヒット遅延目標は既存のBank図と仕様に保持している。 [Bank内部](../samples/results/L2C/visual/Bank/base.svg) · [回路・帯域・遅延条件](../samples/results/L2C/spec.md)

## 共有器の形と配置

文字の実測アドバンス、2行の高さ、記号の余白、端子数とピッチから箱寸法を計算する。配置で使う配列幅や空きチャネルは別に持つ。2×2案では、横列案で幅840だったFill demuxとResponseがそれぞれ89、88。Bankの幅は67。選択器と分配器は複数端子側が長辺になる台形とし、端子位置から記号輪郭までピンを出した。FIFO・Bankは固有の枠線を用いる。128 KiBの実装面積を示すものではない。

横列、縦列、2×2、中央共有器、周辺共有器、チャネル間隔を変えた案、4辺の向きを変えた案、Bankごとに接続先の近い辺を選んだ2案の計9種を比較した。各形状は間隔・端子ピッチ・同座標端子の順序・配線の障害物余裕を24通り試し、代表図をSVG・PNGとともに保存した。 [設定](../samples/results/L2C/compact-intent.json) · [9種の結果と採否](../samples/results/L2C/visual/compact/comparison.json)

| 候補 | 結果と選定理由 |
|---|---|
| [2×2](../samples/results/L2C/visual/compact/grid.png) | 画像レビュー候補。番号順にBankを追いやすく、4種類の色・凡例・線幅差を確認できる。中央の交差は20箇所。 |
| [チャネル間隔を変更](../samples/results/L2C/visual/compact/channels.png) | 交差20、最混雑区画のネット数は6→4。面積も小さい。標準レンダラーで幅ラベルと枠が1箇所接触。 |
| [横列](../samples/results/L2C/visual/compact/row.png)・[縦列](../samples/results/L2C/visual/compact/column.png) | 共有器は小さくなった。候補内で異ネット接触を解消できず、縦列には見出しの配置問題も残った。 |
| [中央共有器](../samples/results/L2C/visual/compact/central.png)・[周辺共有器](../samples/results/L2C/visual/compact/peripheral.png) | 中央共有器は面積を抑えたが異ネット接触が残る。周辺配置も接触と見出しを解消できなかった。 |
| [端子方向変更](../samples/results/L2C/visual/compact/rotated-pins.png) | 接続の検査を通った。Bank Arrayの見出しを置けず診断図扱い。 |
| [Bankごとに端子方向を選択](../samples/results/L2C/visual/compact/near-face.png)・[縦方向を優先](../samples/results/L2C/visual/compact/near-face-vertical.png) | 今回の候補範囲では2×2案と同じ端子割当・指標に収束。これらを独立した改善件数に数えない。 |

[カラー](../samples/results/L2C/visual/compact/grid.svg) · [単色](../samples/results/L2C/visual/compact/grid-mono.svg) · [読出しヒット](../samples/results/L2C/visual/compact/ReadHit.png) · [バンク競合](../samples/results/L2C/visual/compact/Conflict.png)

## 接続検査と読図の評価

接続、貫通、重なり、文字干渉は選考の必須条件。機械スコアの重みと画像レビューの配点は設定ファイルで独立管理する。機械スコアは各構成の代表案を絞るために使い、構成の最終選定は画像を確認して行う。

| 画像評価項目 | 2×2と横列の比較 |
|---|---|
| 回路構造・データ追跡 35点 | 2×2では共有器と4 Bankの役割を把握しやすい。中央で補充と要求・完了を辿ると視線が交錯する。前回の横列の方が特定Bankの線を直線で辿りやすい。 |
| 局所混雑・グルーピング 25点 | 2×2は中心の2列に交差が集中する。チャネル間隔変更案には改善余地がある。Bank枠は2行別の機能枠として表示し、他の群は余分な枠を省略した。 |
| 形状・反復・コンパクト性 30点 | 2×2は過長な共有器をなくし、Banksを等寸法・等間隔に配置。縦横比は約2.75→1.16。キャンバス面積は約1%減にとどまる。 |
| 物理配置との整合 5点 | 物理制約の入力が無く採点保留。 |
| 文字・ラベル 5点 | 転送種別の凡例と色を入れた。線の途中に置くラベルの位置はまだ揃わず、行をまたぐ経路は目視確認が必要。 |

標準レンダラーへ変換した2×2の `drawingGate` は、枠とラベルを補正してHG-008を2→0件にできた。接続、端子、線幅、配線頂点は維持。**標準CLIはFAIL**で、残る違反はグループ枠の交差（HIER-003/G05）と寸法規則（CMP-001）。標準動作オーバーレイは6件中Writebackのみ生成でき、残る5件は注記の余裕が不足する。画像レビュー用レンダラーで生成した6件は、標準方式の合格とは分けて扱う。 [標準検査結果](../samples/results/L2C/visual/compact/standard-gate/summary.json)

前回の4辺固定案も再評価した。横列・2×2の描画上のHG-008は枠・ラベルのみの補正でゼロ。標準CLIに残る寸法、グループ、迂回、折点、ラベル帰属の指摘は別途対応が必要。 [前回案の標準検査差分](../samples/results/L2C/visual/floorplan/standard-gate/summary.json)

## Claudeとの分担と次の受入条件

Astraは形状・端子配置・読図の比較を継続する。Claudeは記号寸法と配線チャネルの分離、転送群ごとの事前容量割当、見出しと幅ラベルに対する余裕、画像スコアと配線スコアを使った再配置を本体に統合する。2×2の中央交差を減らし、同一の22ネットで標準CLIと6動作を通す。次にNoC、DMA、MACのような異なる構成へ適用する。現状の試作は設定から入力を受け取るが、単一の反復配列と周辺の共有器からなる1対1ネットの上位図が対象。一般的な階層・マルチドロップ・物理配置の最適化は未実装。利用者による確認前のためGoldenには登録していない。

```powershell
node samples/astra/visual/compact-floorplan.mjs
node samples/astra/visual/floorplan-gate.mjs runs/compact-review-local --compact
```

標準検査の出力先は未使用のディレクトリを指定する。どちらもローカルで再現できる。
