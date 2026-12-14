# L2C 設計レビュー用図面の評価

**差戻し**。150末端資源、深さ3。標準方式で描画できたのはLookup、Miss、Evict、Installの4定義。上位でcmd3またはcmd1が配線不能。個別に開くとBankのallocate、ArraysのtagWrite1でも失敗する。以下の比較図は設計承認に使えない。

[上位SVG](diagnostics/L2C/elk/base.svg)・[Bank SVG](diagnostics/Bank/elk/base.svg)・[Refill SVG](diagnostics/L2C/elk/Refill.svg)

![補充の診断図](diagnostics/L2C/elk/Refill.png)
![バンクの診断図](diagnostics/Bank/elk/base.png)

## 設計者が読み取れる範囲

- 520 bitの補充がBank 2に入り、144 bitの応答がクライアント1へ戻る順序は追える。補充、追い出し、書戻しは同一配置。ReadHitはreq0、ReadMissとConflictはin1に注記の空きがなく生成不可。全階層では7/18動作のみ画像化。
- 上位で入出力とメモリの点線区分は有効。並びが2、3、0、1で、外周の560 bit線と144 bit線を対応付けるには端から逆にたどる必要がある。上端と下端を折返しに使い、中央のBank間では200と520の太線が交差する。論理上の4並列と共有1ポートの差は見えるが実効帯域は読めない。
- Bankは1276 bitの検索を局所化できる一方、560 bitの更新線が下端全幅を戻る。要求FFとメモリの形状差が小さい。点線は機能単位を示すが、5段の遅延目標と2 wayの物理近接性は上位だけでは確認できない。

## Claudeへの改善要求と受入条件

1. 配置・配線。4 bankの要求、応答、補充、下位発行を端子順も含めて協調配置する。全7定義で自動配線完了、全端点一致、外周経路の総長と最長ネットを比較可能にする。
2. レンダラー・接続。比較方式は上位HG-002が8件（req0のY座標316.5→316）、Arraysも8件、Bankは2件に加えquery矢印がcommit線に接触（HG-005）。端子と折点を同じ格子にそろえ、全違反ゼロを要求。検査の閾値は緩めない。
3. 動作説明。番号を置けない区間は外部引出しを許し、上位6件を含む全18件を同じ基本図上で生成する。競合時は敗者の保留を識別できること。
4. Skill・データモデル。ピーク線幅、実効ペイロード、最短段数と可変待ちを別々に参照可能にし、上位からBank、Arraysの該当端子を追えるようにする。1要求元16 GB/sと2要求元合計32 GB/sを混同させない。

## 再現と判定範囲

評価元は main 8a59010。評価ブランチのルートで依存導入後、未使用の出力先で実行する。

```powershell
node samples/astra/l2c.mjs
node harness/cli.js generate samples/results/L2C runs/L2C-v1 --auto
$env:ENGINE_COMMIT = '8a59010'
node samples/astra/review-design.mjs L2C runs/L2C-isolate
```

[仕様](spec.md)・[資源](inventory.md)・[階層](hierarchy.json)・[ネット](connections.csv)・[動作の期待順序](operations.json)を基準に固定する。[CLI結果](validation.json)と[定義単位の結果](manifest.json)は別判定。diagnostics 内は既存APIで各定義を独立生成し、失敗時のみ既存ELK tunedで比較した。elk 配下は標準出力に含めない。各画像と同名のSVGを併記し、生成時に基本SVGの描画本体が各動作にそのまま含まれることを確認した。画像の存在は接続保証やRTL検証の合格を意味しない。修正後は同一入力ハッシュで再実行し、失敗定義、違反数、生成できた動作、目視で追える経路を比較する。
