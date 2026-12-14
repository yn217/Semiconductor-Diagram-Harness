# P1　L2 インターフェース集約の独立評価

2026-12-13。対象は Claude の公開ブランチ [cd83824](https://github.com/yn217/Semiconductor-Diagram-Harness/commit/cd8382430eb140a3d5d21c5ac444c3b79404ab9a)。main 66970c4 に未統合。Node 24.18.0、Windows、Arial、--auto、seed null。検査197規則、登録のずれ0、[総合判定](validation.json) は BLOCKED。CLI 終了2。承認保留。

![銀行別の束表示](preview.png)

Rendered-image findings for the base and operation overlays are in [visual-review.md](visual-review.md).

## A04 の再評価

[旧版の上位図](../p0-66970c4/h1/preview.png) と同一入力。実線の二重線8本、各7ネットで、56本のID、物理幅、方向、112端子の対応を照合。発行と応答を分離できている。4バンクの折り畳み時の巨大化は改善した。機能別・一部展開の数値は [Claude の比較表](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/cd83824/samples/view/h1/table.md) による。部分図は同ブランチの [PNG](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/ecb7bf4/samples/view/h1/B-partial-bank0.png) を目視した。個別配線への展開とバンク内部の階層展開は別。後者と束表示の併用は未検査。

|上位表示|配線数|配線領域 px²|Issue長短比|
|---|---:|---:|---:|
|詳細・自動|56|443555|33.6|
|バンク単位|8|47479|3.7|
|機能単位|24|192723|13.9|
|bank0 両方向だけ個別|20|156275|11.5|

面積の約89%減は表示粒度の変更を含む。画像全体の面積減少率ではない。[SVG](diagram.svg) の viewBox は653×266。PNGは1306×532で、Arbiter右端 x=649 から右枠 x=1286 までの約637 px は本体領域で空白。長い凡例が横幅を決めている。**中・CMP-001、VIEW-004**。束だけの図では不要な凡例を省き、必要な説明は折り返す。文字を縮めず、配線領域・表示領域双方の寸法と右余白を比較する。cd83824 で VIEW-004 が SHOULD になったので、MUST失敗数だけでは旧版と比較しない。

## 負例と受入条件

[評価データ](results.json) は View IR のコピーを一項目ずつ変え、既存の viewCheck と bundleDrawingCheck に渡した結果。通常の生成で誤結線したという意味ではない。保存後のファイル改変検知も別の検査である。

|優先度|場所と変更|観測|期待|
|---|---|---|---|
|重大 B01|port_map の issue.bank0_tag を同じ issue の if_bank1 へ変更|legal|IFB-005 で拒否。同じ資源内でも元の宛先、方向、対応束を照合|
|重大 B02|net_map の ifb_issue_bank0 の先頭だけ issue_bank1_tag に交換|legal|IFB-002/005 で拒否。描画配線、束定義、逆引き表の全メンバー集合を相互照合|
|高 B03|左上 ifb_issue_bank0 のラベルのみ 7 nets → 6 nets|違反0|IFB-006 で拒否。表記形式と実数の双方を確認|
|対照|同じタグ幅を40→12、方向を逆向きへ個別変更|IFB-003、004で各1件拒否|維持|

正例は元の8束と全端子対応を受理すること。上記の各負例を単独で拒否し、該当IDを診断すること。表示器や検査器は変更していない。

![Read時の対象](op-Read.png)

**高 B04・VIEW-005、OVL-002**。Read の左上、右上の2束だけが強調される。[別ファイル](op-Read.members.json) は各方向 tag、data の2本を正しく記録し、[Refill](op-Refill.members.json) は1本ずつ。画像上は「7 nets」のみで、7本全使用と区別できない。動作図の注記に対象名と使用数を表示し、Read は2/7、Refill は1/7、基本図の位置は不変とする。旧 ecb7bf4 と新 cd83824 の基本PNGは SHA-256 が同一。動作参照の分離は確認した。

## 再現

評価ブランチのルートで npm ci 後、下記を実行する。エンジン変更を含まないスナップショットで実行し、元の成果物は上書きしない。

```powershell
git fetch origin harness-v0.12-view
New-Item -ItemType Directory -Force runs | Out-Null
git archive -o runs/snapshot.zip cd83824 harness config rules schemas docs scripts examples/h1 package.json tests
Expand-Archive runs/snapshot.zip -DestinationPath runs/check-cd83824
Push-Location runs/check-cd83824
node harness/cli.js registry --check
node harness/cli.js generate examples/h1 runs/h1 --auto --view interface
node ../../samples/astra/p1-cd83824/probes.mjs
Pop-Location
```

次回は B01〜04 の変更箇所を再評価し、バンク内部展開と組み合わせた図を確認する。
