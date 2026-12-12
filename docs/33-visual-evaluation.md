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
| `repeatMismatch` | 繰り返し構造の不一致。Member の型の並びが同じ IR グループを同じ構造の繰り返しとみなし、Member の枠からの相対位置と、配線が各 Member に出入りする向きが、最初のグループと異なるものの数 | 0 |

既存の値（総配線長 `length`、交差 `crossings`、曲がり `bends`、面積 `area`、縦横比、矢印の余地不足、近すぎるグループ）はそのまま残す。

二重線の Bundle は `ink` が増えるため、この指標では良く評価されない。
Indexed Bundle の単線表示は `ink` を減らす。

## Pareto 選択

配置候補の選び方を、次のように変えた（`harness/auto.js` の `choose`）。
1. 総配線長、交差、曲がり、面積、縦横比、矢印の余地不足、近すぎるグループ、曖昧なラベル、迂回、`ink`、`repeatMismatch` の 11 軸で、ほかの候補に支配されない候補（Pareto front）を求める。
2. Pareto front の中から、迂回の少ない候補、次に繰り返し構造の不一致の少ない候補を選び、同数なら従来の重み付きコストが最小の候補を選ぶ。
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

- 対称性（繰り返し構造の一致度は `repeatMismatch` として実装。Lane 単位の LC-001 の計測は docs/31 に別にある）。
- Signal Traceability（信号を目で追う難しさ）と、動作の理解しやすさ。
- 生成時間と再現性の記録。
- 機械評価と画像レビューの突き合わせ。現在は生成担当が画像を確認しているだけである。
