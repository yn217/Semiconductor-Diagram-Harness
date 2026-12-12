# 29. 外部配置配線ライブラリ比較 PoC（v0.11 着手分）

v0.11 指示 §4 に基づき、外部ライブラリを実際の Circuit IR に適用した。
生成物は独自エンジン v0.10 と同じ条件で計測・描画した。
条件は、同一 IR、同一フォント、同一レンダラー、同一の指標（`harness/metrics.js`）と同一のルール判定（`harness/rules.js`）である。

- 再現: `node scripts/poc/run-all.js samples/poc`（4作例、約2分）
- 成果物: `samples/poc/<example>/`
  - 各方式の SVG/PNG、Layout JSON、計測値
  - Graphviz 独自 SVG（`*.native.svg`）
- 一覧: [samples/poc/table.md](../samples/poc/table.md)、[samples/poc/metrics.json](../samples/poc/metrics.json)
- 評価回路
  - Vector MAC（`detail`）
  - L2 簡易 Cache（`cache`）
  - H1（`h1`）
  - FF 段数比較回路（`gates`。3段 FF の4経路）

**位置付け:** この PoC は外部ライブラリの比較評価である。
独自エンジンの廃止や外部ライブラリへの移行は行っていない。
通常の生成経路（`harness/`）は外部ライブラリを一切 import していない。

## 1. 依存関係の記録

ライブラリはすべて `devDependencies` に入れた。通常の実行環境には影響しない。

| ライブラリ | 版 | ライセンス | 最終公開 | 実行形態 | 依存 |
|---|---|---|---|---|---|
| elkjs | 0.12.2 | EPL-2.0 OR GPL-3.0-or-later | 2026-11 | 純 JS（GWT 変換） | なし |
| libavoid-js | 0.5.0 | LGPL-2.1-or-later | 2026-11 | WASM | なし |
| webcola（libcola/libvpsc の JS 移植） | 3.4.0 | MIT | 2022-06（更新停滞） | 純 JS | d3-dispatch, d3-drag, d3-timer, d3-shape |
| @hpcc-js/wasm-graphviz（Graphviz 14） | 1.32.1 | Apache-2.0 | 2026-12 | WASM | なし |
| OR-Tools CP-SAT | 9.15 | Apache-2.0 | — | Python（`runs/.venv`、npm 外） | numpy, pandas, protobuf, absl-py ほか |

ライセンス上の注意:
- EPL と LGPL はどちらも弱いコピーレフトである。
- 本番依存にする場合、改変したライブラリは公開する必要がある。
- WASM や JS として同梱する場合は、ライセンス文書の同梱が必要になる。
- 本番依存へ移すかどうかは、採用判断のときに別途確認する。

OR-Tools のセットアップ:

```
python -m venv runs/.venv
runs/.venv/Scripts/python -m pip install ortools
```

Python がない環境では `run-all.js` は CP-SAT 行を省略する。

## 2. 実験した構成

| スクリプト | 構成 |
|---|---|
| `scripts/poc/elk.js` | ELK Layered + ORTHOGONAL、INCLUDE_CHILDREN（グループ＝Compound Node）、Port 側面固定。`tuned` はゲートの Port 位置固定、Feedback 辺の模型順、後段圧縮 |
| `scripts/poc/graphviz.js` | dot、cluster、`splines=ortho` |
| `scripts/poc/libavoid.js` | 独自エンジンの配置を固定し、配線だけを libavoid で行う。複数 Sink の Net は Junction 経由の Hyperedge |
| `scripts/poc/cola.js` | libvpsc の Solver によるグループ単位の 1 次元圧縮（元の上下左右の順序を制約にする）。`overlap` モードは `removeOverlaps` |
| `scripts/poc/ortools.js` + `cpsat_align.py` | CP-SAT で各ブロックの y と SEL の入力 Port 間隔（16/24/32）を決める。目的は直線配線の最大化と図の高さの最小化。配線は libavoid |

## 3. Hard Gate を通した結果

v0.11 の追加指示（不正な候補は品質比較の対象にしない）に合わせ、次のいずれかがあれば `legal=false` とした。
- 接続の欠落、矢印の欠落
- 幾何検査違反（RT-001 矢印先端、LAY-003 文字衝突など）
- 異なる Net の共有セグメント（RT-002）
- 枠の重なり、ラベルの帰属誤り
- 描画失敗

| 作例 | 独自 hand | 独自 auto | ELK base | ELK tuned | Graphviz | 独自配置+libavoid | VPSC 圧縮+libavoid | CP-SAT+libavoid |
|---|---|---|---|---|---|---|---|---|
| Vector MAC | 合法 | 合法 | 不正 | 不正 | 不正 | 不正 | 不正 | 不正 |
| L2 Cache | 合法 | 合法 | 不正 | 不正 | 不正 | 不正 | 不正 | 不正 |
| H1 | 合法 | 合法 | 不正 | 不正 | 不正 | **合法** | 不正 | 不正 |
| FF 段数 | 合法 | 合法 | **合法** | 不正 | 不正 | 不正 | 不正 | 不正 |

**外部ライブラリをそのまま使って、全作例で合法になった方式はない。**
面積や曲がりの値は、合法な候補どうしでのみ比較する。
不正な候補の値は参考値である（詳細は table.md）。

注意: 「合法」は現行の検査器による判定である。
v0.11 の画像レビューで指摘されたとおり、現行の検査器は描画結果から接続を再構築していない。
文字衝突の検査も SVG の実描画領域を見ていない。
このため「合法」は正しさの保証ではない（§6）。

## 4. 機能別の所見

| 機能 | ELK | libavoid | libvpsc (WebCola) | CP-SAT | Graphviz |
|---|---|---|---|---|---|
| 階層グラフ・Compound Node | ○ グループ枠を保つ。ただし全体が左→右の一方向になる | — | △ グループを剛体扱い | — | △ cluster |
| 四方向 Port・Port 位置固定 | ○ FIXED_SIDE / FIXED_POS | ○ Pin 位置と方向 | — | ○ 変数として扱える | **×** ortho は Port を無視（SEL の上辺から入る、5 Net で出発点が分裂） |
| 直交配線・障害物回避 | ○ | ○ 高速（40〜140 ms） | — | — | ○ ただし Port 無視 |
| 複数 Sink への分岐・Broadcast | △ Sink ごとの別ルート | ○ Hyperedge で共通幹線（Vector MAC の Coeff 幹線は良好） | — | — | × |
| 異なる Net の分離 | ○ | **×** 異なる Net を同じ縦線に寄せる（Vector MAC で RT-002 違反 2〜3 件。Acc 2/Acc 3 の出力が短絡して見える） | — | — | ○ |
| Feedback | △ ループ周りに曲がりが増える | ○ | — | — | × 平行線で箱の中へ |
| Reduction Tree | △ | — | — | — | △ |
| 配置圧縮 | △ | — | △ 順序制約つきで面積 −8%、ただし曲がり増。`removeOverlaps` は順序を壊す | ○ Vector MAC で高さ −22%（SEL 間隔 32 を選択） | 面積は最小だが不正 |
| FF 段の列揃え | **○** gates で FF1〜FF3 が列に揃い、違反 0 | — | — | 制約で表現できる | △ |
| 実行時間 | 0.5〜0.8 s | 40〜140 ms | 10〜20 ms | 16〜160 ms（最適解） | 0.1 s |
| 再現性 | 決定論的 | 決定論的 | 決定論的 | `num_workers=1`、seed 0 で決定論的 | 決定論的 |

### 主な発見

1. **ELK を一律の Layered で使うとフローチャート状になる。**
   - H1 では Issue と Arbiter が巨大な縦長の箱になり、曲がりは 204 本に達した。
   - 一方、規則的なパイプライン（FF 段数比較）では FF 段の列揃えが最も良かった。
   - 構造に応じた方式選択（v0.11 §5）の根拠になる。
2. **libavoid の Pin は 1 本の接続しか受けない。**
   - 2 本目以降は斜め線になる。
   - 複数 Sink の Net は Junction（Hyperedge）にする必要がある。
   - さらに、異なる Net を同一線上に寄せることがある。
   - 配線器として採用する場合は、RT-002 を Hard Gate にし、Net ごとに別チャネルを強制する後処理が必須になる。
3. **SEL の入力 Port 間隔を 32 にすると、RAM→SEL が直線になる（CP-SAT が最適解として選択）。**
   - ただしレンダラーは SEL を固定寸法で描くので、現状では下側入力の矢印が記号に届かない。
   - これは v0.11 §6（記号寸法と Port の協調最適化）を実装する根拠である。
   - 実装は gates.js とルール GATE 系の変更を伴う。
4. **Graphviz の ortho は Port を無視する。** 半導体ブロック図には使えない。比較基準として残す。
5. **WebCola は 2022 年以降更新がない。**
   - 本番に使うなら、VPSC の解法（順序制約つき二次計画）を独自実装するほうが保守上安全である。

## 5. 採用候補（未採用。次段で Hard Gate を通して判断）

| 候補 | 用途 | 条件 |
|---|---|---|
| CP-SAT による Port 整列と記号寸法の選択 | SEL 等の Port 間隔と行の y を同時に決める | SEL 可変高の描画対応。Python 依存（または JS 実装への置き換え） |
| ELK の FF 段の列揃え | パイプラインが主体の回路の初期配置候補 | 構造認識が「パイプライン主体」と判定した場合のみ。全回路に適用しない |
| libavoid の Hyperedge 配線 | Broadcast 幹線の候補生成 | 異なる Net の共有を禁止する後処理と RT-002 Hard Gate |
| VPSC 型の順序制約つき圧縮 | Graph Compaction パス | 独自実装を推奨 |

## 6. 画像レビュー（v0.11 追加指示）で判明した検査器の不足

レビューで見た 3 枚（ELK、独自配置+libavoid、CP-SAT+libavoid）は PoC 出力である。v0.10 の正式出力ではない。
ただし、指摘された欠陥の一部は現行の検査器で FAIL になっていない。
v0.12 の最優先課題として次を扱う。

- 描画結果（Layout と SVG）から Net の連結成分を再構築し、IR と照合する検査
  - 異なる Net の T 字接続、不正な接続ドット、Port 端点の一致、Sink の未接続
- 配線の記号貫通、記号内部の Junction や矢印、斜め配線の Hard Gate 化
- SVG の実描画領域（Transform、Stroke、Marker、Font Metrics）による文字衝突の検査
  - 文字と文字、配線、矢印、Junction、記号、グループ名の組み合わせ
- Lane 一致度の再定義
  - 現行の `lane_consistency` はブロックの相対配置だけを見ており、配線経路、曲がり位置、ラベル位置を比較していない
  - そのため、libavoid の Vector MAC でも構造は 1.0 と出る場合がある
- 上記を再現する負例と、正常な Broadcast や合法な交差の正例
- 不正な候補を最適化ループと上位 3 候補から除外し、合法な候補がなければ生成失敗とする
