# 3回路の再評価と配置の実験

回路を増やす前に、L2の配線不具合の切り分け、DMA・NoCの目標配置への自動配線、Claudeの開発ブランチの再評価を行った。3回路とも回路入力のSHA-256が初回と一致した。

## L2のELK比較図で検査違反を切り分け

| 対象 | 元の違反 | 端子だけ補正 | 折点も補正 | 更新線も補正 |
|---|---|---|---|---|
| [L2上位](../samples/results/L2C/visual/elk-snap/L2C/report.json) | 斜線8 | 斜線4 | 0 | — |
| [Bank](../samples/results/L2C/visual/elk-snap/Bank/report.json) | 斜線2・接触1 | 斜線1・接触1 | 接触1 | 0 |
| [Arrays](../samples/results/L2C/visual/elk-snap/Arrays/report.json) | 斜線8 | 斜線8 | 0 | — |

同じELK配置とIRで、傾きの小さい線の横方向または縦方向を0.5 px補正した。Bankの残り1件は、`query` の終点から10 px手前を `commit` が縦断し、太い矢印と接触したもの。交差箇所を4 px手前に移し、矢印と更新線の両端子を保存したまま既存の drawingGate を通過した。 [修正後のBank画像](../samples/results/L2C/visual/elk-snap/Bank/base.png)

Claude側での受入条件は、端子だけでなく直近の折点にも一貫した座標変換を適用し、矢印の描画幅を考慮したのちに接触を回避すること。L2上位とBank、ArraysでHG-002とHG-005がゼロになり、端子や分岐が欠落しないこと。今回の局所補正はELK比較図を対象としており、標準ルーターの配線失敗と長い迂回は別途残る。

## DMA・NoCの目標配置に自動配線

各回路について軸方向の圧縮4案と、障害物の余裕3段階を組み合わせた。各候補の端子を布線時に固定し、DMAの分岐は共通幹線と固定分岐点を使う。端点不一致、斜線、箱の貫通、異ネットの経路重複は候補から除いた。残りは長さ、交差、中間点、外周区間を加重合計して順位付けした。座標と箱寸法の圧縮を同時に行ったため、箱の縮小と間隔の縮小の効果は分離できていない。文字や矢印の描画幅の検査はこの実験の選抜条件に含めていない。

| 対象 | 有効候補 | 手動 → 自動の長さ | 交差 | 視認性の比較 |
|---|---:|---:|---:|---|
| [DMA比較](../samples/results/DMA2/visual/DMA2/hybrid-comparison.json) | 4/12 | 3370 → 3013.7 | 2 → 0 | 左右を85%に圧縮。8 bitと48 bitを識別できる。2チャネルで64 bitの分岐を上下別方向へ回しており、外周区間は612 → 854.25に増えた。 |
| [NoC比較](../samples/results/NOC5/visual/NOC5/hybrid-comparison.json) | 1/12 | 1732 → 1588.22 | 0 → 0 | 高さ87%で20ネットを直線接続。余裕14以上では端子不一致を含み、最短の候補も筐体貫通で除外。方角ごとの送受信を保った。 |

[DMAの自動転送図](../samples/results/DMA2/visual/DMA2/hybrid-Copy.png)・[NoCの自動競合図](../samples/results/NOC5/visual/NOC5/hybrid-Contest.png)

次の受入条件は、文字寸法を固定して余白と配置だけを最適化し、DMAの分岐経路にもチャネル対称性を適用すること。NoCの狭い領域では隣接する仲裁器と端子に必要な間隔を配置段階で確保する。端点不一致を診断に残し、再探索で解消する。

## Claude開発ブランチの同一IR再評価

評価対象は `harness-v0.12-view` の `30ff8f5`。mainは `8a59010` のまま。開発版の結果をmainの結果と混同しないようコミットを実行記録に保持した。

| 回路 | 標準CLI | mainからの変化 |
|---|---|---|
| [L2](../samples/results/L2C/recheck-30ff8f5/manifest.json) | cmd3・cmd1で失敗 | Lookupの中間点22→14。長さ2274.375→2282.375、面積266378→272314。右側に太いバスが集中する。 |
| [DMA](../samples/results/DMA2/recheck-30ff8f5/manifest.json) | Issueのcount等で失敗 | 上位で交差12のまま、長さ3187→3273。8 bitと48 bitが近接したまま。 |
| [NoC](../samples/results/NOC5/recheck-30ff8f5/manifest.json) | outS・headW等で失敗 | 定義ごとの結果と動作図の可否は一致。 |

[Lookupの開発版画像](../samples/results/L2C/recheck-30ff8f5/base.png)・[DMAの開発版画像](../samples/results/DMA2/recheck-30ff8f5/base.png)

## 再現手順

評価ブランチのルートで依存を導入する。

```powershell
node samples/astra/visual/hybrid.mjs
node samples/astra/visual/elk-snap.mjs
```

再評価は開発版コミットを独立したディレクトリに展開し、評価ブランチから `samples/astra/review-design.mjs` と対象3回路の `circuit.json`・`operations.json` を同じ相対パスにコピーした。次を開発版のルートで実行し、全体の検査結果と定義単位の結果を両方保存した。

```powershell
$env:ENGINE_COMMIT = '30ff8f5'
foreach ($id in 'L2C','DMA2','NOC5') {
  node harness/cli.js generate "samples/results/$id" "$id-cli" --auto
  node samples/astra/review-design.mjs $id "$id-isolate"
}
```

目標図と自動実験は基準を具体化した。全階層の標準生成、視認性に関わる規則の網羅、同条件での自動生成の改善確認が完了条件として残る。
