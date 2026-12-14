# NOC5　5方向ルーターの独立レビュー

92末端資源。上位は標準方式でoutS、headW等を配線できず差戻し。IngressとEgressは標準で描画。上位の既存ELK比較案は幾何検査を通り、下位を合わせた6/6動作が画像化できた。

[上位SVG](diagnostics/NOC5/elk/base.svg)・[通過](diagnostics/NOC5/elk/Transit.png)・[並列](diagnostics/NOC5/elk/Parallel.png)・[競合SVG](diagnostics/NOC5/elk/Contest.svg)・[再開](diagnostics/NOC5/elk/Resume.png)

![競合の比較図](diagnostics/NOC5/elk/Contest.png)
![送信部](diagnostics/Egress/base.png)

## 読図結果とClaudeへの受入条件

- 配置・配線。5本ずつの入出力と中央のスイッチは区別できる。W入力とL入力は上下端から長く回り込み、出力端子も右から左へ折り返す。NはWより下、S出力はN出力より上。方向と端子の対応を配置制約にし、同一方向の送受信を同じ辺に置けること。全20本の上位データネットを維持し標準生成で全定義を通す。
- 階層・記号。入力図の幅/高さは0.304、充填率9%。入力RRとCredit FFが上部に孤立する。出力図はVCごとの点線と3 bit帰還を読めるが、上下で演算順が反転する。繰返し回路の端子順と向きをそろえ、MUXと比較器を形で判別可能にする。
- 動作・レンダラー。ContestはWとLの双方に同じ色の①が付く。凡例を隠すとどちらがpopされたか不明。勝者の転送、待機側の保持を線種と記号でも区別し、ResumeではVC0返却と再許可の1拍差を同一配置で示す。非対象の制御線は表示しない。
- モデル・Skill・検査。標準の制御省略でOutput RR、Delta、Pack permitの関係が失われる。非表示端子への参照と動作時の選択表示が必要。5並列の30 GB/sと1出力への集中時の6 GB/s、最短2拍と残数待ちを区別できること。幾何合格だけで上記の読図を合格にしない。

## 再現と判定範囲

追加のPNG目視レビュー（base/Contest）は [DMA2・NOC5独立画像レビュー](../../astra/dma-noc-visual-review-2026-12-13.md) を参照。

評価元は main 8a59010。評価ブランチのルートで依存導入後、未使用の出力先で実行する。

```powershell
node samples/astra/noc5.mjs
node harness/cli.js generate samples/results/NOC5 runs/NOC5-v1 --auto
$env:ENGINE_COMMIT = '8a59010'
node samples/astra/review-design.mjs NOC5 runs/NOC5-isolate
```

[仕様](spec.md)・[資源](inventory.md)・[階層](hierarchy.json)・[ネット](connections.csv)・[動作の期待順序](operations.json)を基準に固定する。[CLI結果](validation.json)と[定義単位の結果](manifest.json)は別判定。diagnostics 内は既存APIで各定義を独立生成し、失敗時のみ既存ELK tunedで比較した。elk 配下は標準出力に含めない。各画像と同名のSVGを併記し、生成時に基本SVGの描画本体が各動作にそのまま含まれることを確認した。画像の存在は接続保証やRTL検証の合格を意味しない。修正後は同一入力ハッシュで再実行し、失敗定義、違反数、生成できた動作、目視で追える経路を比較する。
