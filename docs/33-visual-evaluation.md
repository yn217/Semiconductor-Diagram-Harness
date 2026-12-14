# 視覚品質の評価と Pareto 選択

Hard gate（docs/30）は、図が正しく描けているかを判定する必要条件である。
読みやすさは保証しない。
この文書は、読みやすさを数値で比べるための計測値と、配置候補の選び方を定める。
計測は Layout だけを読み、Circuit IR は変えない（`harness/visual.js`）。

## 計測値

`evaluate`（`harness/quality.js`）の `metrics` に、次の値を加えた。

| 名前 | 内容 | 良い向き |
|---|---|---|
| `ink` | 配線の描画面積。線幅 × 長さの合計（Visual Ink） | 小 |
| `ambiguousLabels` | LBL-001 の帰属条件のどれかに反するバス幅ラベルの数（Label Ambiguity） | 0 |
| `peakDensity` | 40 px 四方の区画に入る配線長の最大値 ÷ 40（局所的な配線の集中） | 小 |
| `detours` | 長さが端点間のマンハッタン距離を max(24 px, 25%) より超える配線の数（LAY-002 と同じ基準。Feedback も数える） | 0 |
| `straight` | 曲がりのない 1 本の線分で描かれた配線の割合（Port Alignment の代用） | 大 |
| `asymmetry` | 対称性。Member の型の構成が同じ IR グループの組のうち、配置が平行移動の写しにも左右の鏡像にもなっていない組の数。比べるのは、グループの中心を原点とした箱の中心の位置（8 px 単位）。箱の大きさは比べない | 0 |
| `missingOpArrows` | 動作（`operations.json`）が参照する Net のうち、ずらした動作矢印を置けない配線の数。OVL-002、OP-002、SQ-008（MUST）の原因になる | 0 |
| `repeatMismatch` | 繰り返し構造の不一致。Member の型の並びが同じ IR グループを同じ構造の繰り返しとみなし、Member の枠からの相対位置と、配線が各 Member に出入りする向きが、最初のグループと異なるものの数 | 0 |

既存の値（総配線長 `length`、交差 `crossings`、曲がり `bends`、面積 `area`、縦横比、矢印の余地不足、近すぎるグループ）はそのまま残す。

二重線の Bundle は `ink` が増えるため、この指標では良く評価されない。
Indexed Bundle の単線表示は `ink` を減らす。

## Pareto 選択

配置候補の選び方を、次のように変えた（`harness/auto.js` の `choose`）。
1. 総配線長、交差、曲がり、面積、縦横比、矢印の余地不足、近すぎるグループ、曖昧なラベル、迂回、`ink`、`repeatMismatch` の 11 軸で、ほかの候補に支配されない候補（Pareto front）を求める。
2. MUST 違反の原因になる量（`missingOpArrows` と、LBL-001 に当たる `ambiguousLabels` の和）が少ない候補を最優先する。
3. 次に Pareto front の中から、迂回の少ない候補、次に繰り返し構造の不一致の少ない候補を選び、同数なら従来の重み付きコストが最小の候補を選ぶ。
4. 構造化配置の係数探索（座標降下）でも、同じ量に重み `missing_operation_arrow`（`config/placement.json`、3000）を掛けてコストに加える。探索の最良解にこの量が残る場合は、列間隔 `gapX` {60, 76, 92} とピン間隔 `pitch` {32, 48} を同時に変えた候補も試す。1 つずつ変える座標降下では、この組み合わせに届かないため。

動作が参照する Net は、`harness/run.js` が `operations.json` から Module ごとに集め、配置の前に表示用のメタデータとして渡す（`markOperationNets`）。Circuit IR は変更しない。
3. 条件を満たす星形の配置（LAY-001）を優先する規則は、従来どおり最優先とする。

これにより、面積だけが小さく交差が増える候補が、すべての軸で勝る候補より優先されることはなくなる。
重み付きコストは Pareto front の中の順位付けにだけ使う。

## L2C での値（2026-12-13）

| 項目 | 個別 Net 表示（`after-comb`） | Indexed Bundle 表示（`after-indexed`） |
|---|---|---|
| `ink` | 9,010 | 6,444（−28%） |
| `ambiguousLabels` | 0 | 0 |
| `peakDensity` | 3.46 | 2.05 |
| `detours` | 0 | 0 |
| `straight` | 0.09 | 0.45 |

L2C の上位図では、Pareto 選択の導入前後で選ばれる配置は変わらない（`samples/l2c/after-comb.layout.json` と一致）。

## 未実装

- 対称性は `asymmetry`、繰り返し構造の一致度は `repeatMismatch` として実装した（Pareto の評価軸）。Lane 単位の LC-001 の計測は docs/31 に別にある。
- Signal Traceability（信号を目で追う難しさ）と、動作の理解しやすさ。
- 生成時間と再現性の記録。
- 機械評価と画像レビューの突き合わせ。現在は生成担当が画像を確認しているだけである。

## 関連する描画規則の変更（2026-12-13、DMA2 の対応）

- **レジスタの文字（CMP-001）:** 文字を箱の中心から右へ 2 px ずらし、左下のクロック記号と重ならないようにする（`textDx`、`harness/layout.js`）。箱の幅は変えない。右の余白は 3 px 以上を保つ。描画（`render.js`）と検査（`quality.js`、`rules.js`）は同じ値を使う。
- **バスラベルの位置（LBL-001）:** 自動配置では、従来の位置（各線分の 0.5、0.35、0.65）をすべて試した後に、0.2、0.8、0.12、0.88 も試す。従来の位置で合格するラベルの位置は変わらない。
- **並列バスの名前:** `base 80` のような名前は、同じ Instance の組の間にある並列バスを区別するためのもの。並列でない分岐には付けず、幅だけを書く（`label_sinks`、`harness/model.js`）。
- **ピンの整列（VIEW-004）:** 接続先に合わせてピンを整列すると、箱がコンパクトな高さの 1.5 倍を超える場合は、整列しない。
- **配線の強調表示:** 動作矢印を置けない場合の代替表示で、番号の位置を推奨位置の後に 1 px 刻みで探す。

## 生成時間（2026-12-13）

`node harness/cli.js generate` は、Module の図ごとの生成時間（配置探索、配線、評価を含む。単位 ms）を出力先の `timing.json` に書く。時間は計算機によって変わるため、ハッシュで比較される成果物（`quality.json` など）には含めない。DMA2 の実測値（開発機）は、DMA2 13.2 s、Issue 17.9 s、Stream 7.5 s、Retire 2.4 s。
