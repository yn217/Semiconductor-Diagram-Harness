# DMA2　上位の4動作は生成、全階層は差戻し

62末端資源。標準の[上位SVG](diagnostics/DMA2/base.svg)と[転送SVG](diagnostics/DMA2/Copy.svg)。[発行](diagnostics/DMA2/Launch.png)・[書込み競合](diagnostics/DMA2/Contest.png)・[完了](diagnostics/DMA2/Complete.png)も同一配置。

![基本図](diagnostics/DMA2/base.png)
![チャネル1](diagnostics/DMA2/Copy.png)
![幅変換のELK比較図](diagnostics/Stream/elk/base.png)

## 読図結果とClaudeへの受入条件

- 配置と階層。標準は上位とRetireが成功。Issueはcount、cookie、base、Streamはaddr等で配線不能。既存ELKでは両方とも幾何検査を通り、比較分を含めて8/8動作を画像化できた。標準でも全4定義を同じ接続で通すこと。
- 上位は配線長3187、交差12、曲がり16、充填率14%。点線の共有ポートと上下2系統は識別できる。Stream 0から書込み側への長い下降線と右上の余白が残る。RAMとPair FFの距離、264 bit経路の長さを配置比較に含める。
- レンダラー・検査。AGU 1右の8と48が同じ高さに並び、縦に横切るB応答の幅を誤読しやすい。各幅を対象線の直線部に沿わせ、隣の線から識別できること。hard_gateは合格だがmissingArrowsは2。欠落か短区間の省略かを端点ごとに報告してほしい。
- 記号・動作。Streamの上下半分と+16は読める。MUXは一般の矩形で、制御線を消すとPhase FFが孤立する。動作時のみ位相と待機中の保持点を示し、低位→高位の間に別チャネルが入らないことを判別可能にする。
- Skill・モデル。176 bitと264 bitはメタデータ込み。数字だけでは16 GB/sの制約も応答待ちも伝わらない。共有出口に実効上限と2拍占有、戻りに可変待ちを表示する。仕様の逆順B例で早期完了と誤読しないこと。

## 再現と判定範囲

追加のPNG目視レビュー（base/Contest）は [DMA2・NOC5独立画像レビュー](../../astra/dma-noc-visual-review-2026-12-13.md) を参照。

評価元は main 8a59010。評価ブランチのルートで依存導入後、未使用の出力先で実行する。

```powershell
node samples/astra/dma2.mjs
node harness/cli.js generate samples/results/DMA2 runs/DMA2-v1 --auto
$env:ENGINE_COMMIT = '8a59010'
node samples/astra/review-design.mjs DMA2 runs/DMA2-isolate
```

[仕様](spec.md)・[資源](inventory.md)・[階層](hierarchy.json)・[ネット](connections.csv)・[動作の期待順序](operations.json)を基準に固定する。[CLI結果](validation.json)と[定義単位の結果](manifest.json)は別判定。diagnostics 内は既存APIで各定義を独立生成し、失敗時のみ既存ELK tunedで比較した。elk 配下は標準出力に含めない。各画像と同名のSVGを併記し、生成時に基本SVGの描画本体が各動作にそのまま含まれることを確認した。画像の存在は接続保証やRTL検証の合格を意味しない。修正後は同一入力ハッシュで再実行し、失敗定義、違反数、生成できた動作、目視で追える経路を比較する。
