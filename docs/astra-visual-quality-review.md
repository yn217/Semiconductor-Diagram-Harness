# L2・DMA・NoCの作図比較

評価元 main は `8a59010`。回路入力は各作例の circuit.json と operations.json をそのまま使った。基準画像は従来レビュー、目標画像は以下から参照できる。目標図の本体は指定座標と直交経路から独立スクリプトで直接SVGを出力する。JSONの記録は配置座標・端子・経路の再現用。各図に対応する intent.json は相対関係の試案であり、既存エンジンの受理形式は規定していない。

| 回路 | 基準 | 直接SVGの目標案 |
|---|---|---|
| L2 | [標準失敗とELK](../samples/results/L2C/review.md) | [上位](../samples/results/L2C/visual/L2C/base.svg)・[Bank内部](../samples/results/L2C/visual/Bank/base.svg)・[競合](../samples/results/L2C/visual/L2C/Conflict.png) |
| DMA | [標準上位とELK下位](../samples/results/DMA2/review.md) | [上位](../samples/results/DMA2/visual/DMA2/base.svg)・[幅変換部](../samples/results/DMA2/visual/Stream/base.svg)・[転送](../samples/results/DMA2/visual/DMA2/Copy.png) |
| NoC | [上位ELKと下位標準](../samples/results/NOC5/review.md) | [方角配置](../samples/results/NOC5/visual/NOC5/base.svg)・[受信部](../samples/results/NOC5/visual/Ingress/base.svg)・[送信部](../samples/results/NOC5/visual/Egress/base.svg)・[競合](../samples/results/NOC5/visual/NOC5/Contest.png) |

## L2の比較

[縦列](../samples/results/L2C/visual/L2C/candidate-vertical.png)・[横列](../samples/results/L2C/visual/L2C/candidate-horizontal.png)・[2×2](../samples/results/L2C/visual/L2C/candidate-grid.png)・[周辺配置](../samples/results/L2C/visual/L2C/candidate-peripheral.png)・[実測](../samples/results/L2C/visual/L2C/comparison.json)

| 方式 | 長さ | 中間折点 | 内部交差 | 外周区間長 | 問題 |
|---|---:|---:|---:|---:|---|
| 現行自動 | — | — | — | — | 全候補で cmd1 または cmd3 が配線不能 |
| 既存ELK | 8451 | 72 | 15 | 4105 | 8斜線 |
| 縦列＋libavoid | 4646.72 | 32 | 24 | 0 | 交差が残る |
| 横列＋libavoid | 9247.60 | 54 | 18 | 309.43 | 異ネットの同一路線7件 |
| 2×2＋libavoid | 5135.04 | 50 | 18 | 0 | 入出力の回り込み |
| 周辺配置＋libavoid | 9380 | 60 | 18 | 346 | 折返し・外周 |
| 縦列・直接SVG | 4556 | 8 | 12 | 0 | 縦長の共有器と交差12件が残る |

長さは中心線のマンハッタン長。中間折点には同一直線の途中点を含む。交差は異ネットの区間内部同士、外周はノード外接矩形の外に完全に出る区間を数えた。ELKと試作はネイティブの描画尺度が異なるため長さと面積の直接比は参考値。候補4種と直接SVGは同じ1150×770キャンバス。面積を変えず、箱面積率は17.5～20.4%。文字余白やチャネル局所混雑の自動計測は未実施。

縦列のBank番号を正順で揃える。要求と応答は直線、補充は上から、コマンドは下へ通す。横断する箇所は白い間隙と線色で非接続を示す。直接作図で22ネットを保存している。上位とBank内部はそれぞれ6種類の動作を生成。Bankの更新線をRAMに直接戻し、Miss unitとRefillを上下に揃えた。

端子順と障害物間隔を組み替えて同じ縦列で9回自動配線した。正順は交差24、逆順は36、中央2端子の入替は26。障害物の余裕10、18、26では各順序の結果が同じだった。この比較は端子順の影響を分離する。標準方式の失敗がどの内部判定で起きたかは追加調査が必要。試した反復は有限候補の再配線であり、配置・端子・配線の共同探索には拡張の余地がある。

## DMAとNoCの画像評価

- DMAは二つのチャネルに同じ並びを使い、共有ポートを中央へ置いた。48 bitの発行と8 bitの完了応答は紙面の左右で離れた。StreamではPair FFから128 bitを2本、アドレスを別経路で取り出す。Phase FFをMUXの上、Ready FFをSkidの下に配置した。
- NoCはNを上、Wを左、Eを右、SとLocalを下とし、各方向で送受信を隣接させた。中央に5×5 Crossbarと出力仲裁器を置いた。競合図の緑実線は許可、橙破線と停止記号は待機。返却クレジットそのものは基本図で非表示。再開の1拍差とバックプレッシャーの個別状態は詳細ビューの追加が必要。
- 目標図のCorrectnessは各スコープの資源と表示ネットの全分岐、幅、指定端子への接触を照合。Complianceは独立した中心線検査の範囲で斜線、部品貫通、異ネットの正長共有がゼロ。端点接触、文字の外接矩形、全ルールを含む標準Validatorの合格判定は未実施。Readabilityは画像を確認し、見分けやすさと残る箇所を記載した。

## Claudeへの変更要求

1. **P0 配置・端子・配線**。順序付き反復配列と端子の並び、方角、各ネット群の配線領域を配置意図として保持する。全4 Bankと22ネットを維持し、候補の混雑と外周長を見て端子順を再探索する。L2で配線失敗と外周を解消し、NoCでN/S/E/Wと送受信の近接を満たす。
2. **P0 描画と検査**。太線を対数で抑え、正確なbit数を残す。端子・折点の同一格子化、線幅を含めた接触検査、幅ラベルと周辺線の重なり検査を追加する。DMAの8と48の対応が数値・色を問わず単独で追え、L2の交差を接続と誤読しない。
3. **P1 記号・動作**。制御対象の近接、選別器の記号、状態別の選択表示を利用する。L2の12動作でブロック位置と基本配線を共有する。NoCの競合・待機・再許可を色と線種で区別する。必要なCreditとGrantだけを別ビューで表示する。
4. **P1 Skill・IR**。線幅数値、ペイロード帯域、レイテンシー、近接制約を別軸にする。仕様書やRTLに未記載の物理値は付けず、3回路の既存仕様を基準にする。候補間で部品数、端点数、ネット幅と非表示制御ネットが一致することを機械確認する。

## 再開

評価ブランチで依存を導入し、下記を実行する。本体修正を取り込んだ後は各従来レビューのCLI手順で同じIRを再生成する。標準結果を目標図、既存ELK、今回の端子順実験に照らし、未解決項目を更新する。現時点のDMA・NoCは直接目標図までで、これらの配置案を自動配線する方式と反復比較は次の実験となる。

```powershell
node samples/astra/visual/plates.mjs
node samples/astra/visual/compare.mjs
```

[開発ブランチの再評価と追加の配置・配線実験](astra-visual-quality-recheck.md)
