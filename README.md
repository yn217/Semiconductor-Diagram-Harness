# Semiconductor Diagram Harness

半導体設計者が実務で使える階層型マイクロアーキテクチャ図を、AIで生成・検査・改善する基盤。

**複雑な回路を簡単な回路に見せるのではなく、複雑な回路のまま理解しやすくする。**

フローチャートや製品紹介用の概略図ではなく、実在するハードウェア資源、データパス、階層、機能グループ、バス幅、帯域、レイテンシー、物理配置を扱う。制御線は標準表示から除外する。

## 文書
- [議論・要求の整理](docs/00-design-decisions.md)
- [作図仕様](docs/01-diagram-spec.md)
- [データ・性能・物理仕様](docs/02-data-physical-spec.md)
- [ハーネス実装仕様](docs/03-harness-spec.md)
- [品質評価・標準図集](docs/04-quality-benchmarks.md)
- [開発計画](docs/05-roadmap.md)
- [AI Skill](skills/architecture-diagram/SKILL.md)
- [エージェント指示](AGENTS.md)

## ローカルで試す

Node.js 24 と npm を使用。リポジトリ直下で各行を実行する。

```sh
npm ci
node harness/cli.js generate examples/vector runs/vector-01
node harness/cli.js generate examples/cache runs/cache-01
node harness/cli.js validate runs/cache-01
node harness/cli.js check-layout examples/cache runs/cache-01/layout.json runs/check-01
node harness/cli.js registry --check
node harness/cli.js generate examples/detail runs/vector-auto --auto
node scripts/compare-placement.js samples/placement
node --test tests/*.test.js
```

`--auto` は placement.json（手置き）を使わず、構造認識に基づく自動配置と最適化ループで生成する（[28-placement-engine](docs/28-placement-engine.md)）。`compare-placement.js` は手置きと自動配置を同じ条件で比較する。`check-layout` は外部の layout.json をレイアウトエンジンを通さずに判定する。どの経路でも、描画結果の Hard Gate（[30-hard-gate](docs/30-hard-gate.md)）を品質評価より先に適用する。判定対象は、接続の再構築による IR 照合、異なる Net の接触、記号貫通、SVG 上の文字衝突である。違反がある図は成果物にしない。既存の layout.json は `node scripts/hardgate-check.js EXAMPLE LAYOUT [SVG]` で単体検査でき、全作例と PoC の一覧は `node scripts/hardgate-report.js` で作る。`registry --check` は仕様書と Rule Registry（`rules/registry.json`）の差分（規則の追加・削除・重複・無届けの本文変更・数値範囲の矛盾）を検出する。

`runs/cache-01/index.html` を開くと、同じ図の上で基本図・Read・Write・Retry を切り替えられる。出力先は毎回新しい名前にする。**判定は3段階:** 必須規則の FAIL・入力異常・成果物の不一致は FAIL（終了コード1）。FAIL はないが未検査の必須規則が残る場合は BLOCKED（2）。必須規則がすべて PASS か対象外なら PASS（0）。FAIL の場合も成果物は出力し、`review.md` に不合格の規則と対象 ID を一覧で出す。規則ごとの判定方法と未実装の検査器は [検査エンジンの実装状況](docs/27-validator-status.md) を参照。

| 独自の作例 | 確認する点 |
|---|---|
| [H1: L2 4バンク・深さ5階層](docs/25-h1.md) ・ [全展開](docs/previews/h1-full.svg) ・ [部分展開](docs/previews/h1-partial.svg) | 同一定義の4インスタンス、106葉の展開、バンク別FF経路の照合 |
| [4レーン積和](docs/26-vector-detail.md) ・ [図](docs/previews/detail-diagram.svg) | 係数の4分岐、4か所の帰還、2段の加算木、ビット幅の変化 |
| [ゲート回路とFF段数](docs/24-gates.md) | 32ビット並列演算、上1・下0のSEL、3段と2段が合流する負例 |
| [SRAM 2バンク](docs/23-performance-physical.md) | 同時要求と排他要求の帯域差、端子方向による迂回、中継FF候補 |
| [3階層 Tile](docs/21-hierarchy-spec.md) | 2つの Tile から同じ MAC 定義を開き、親側ネットと内部配線を対応付ける |
| [Broadcast](docs/previews/broadcast.svg) | 係数バスを4個の乗算器へ分岐し、接続点と動作番号を表示 |
| [Reduction](docs/previews/reduction.svg) | 加算器の同じ辺に2入力を取り、部分和と最終和を区別 |
| [Vector](docs/previews/vector.svg) | 座標指定なしで20資源を配置し、4レーンの演算を並列表示 |
| [Cache](docs/previews/cache.svg) ・ [Read](docs/previews/cache-read.svg) | タグとデータの並列読み出し、裏側に保持する hit 制御線 |
| [NoC](docs/previews/noc.svg) | 4方向の入力 FIFO からスイッチまで |
| [MAC](docs/previews/mac.svg) | 2レーンの積和演算と加算結果の保持 |

![Cache の読み出し動作](docs/previews/cache-read.svg)

入力の作り方、保存済みの図の再利用、検査範囲は [試作版ガイド](docs/19-prototype.md) を参照。座標指定を省略すると自動配置・自動配線を行う。既存の配置を部分的に固定することもできる。作例は未承認で、Phase 1 の完了判定は保留中。

[共有バス・端子指定の仕様と作例](docs/20-fanout-port-spec.md) に回路入力、分岐経路、検査方法をまとめた。CLI 0.2 で既存の作例を再生成する場合は新規の出力先を使う。

## 帯域と物理配置を比較する

`node harness/cli.js generate examples/memory runs/memory-01` の実行後、`runs/memory-01/performance.html` を開く。2バンクが同時に読み出す場合の帯域不足と、3通りの配置による配線長・中継FF候補の差を確認できる。[入力条件と計算式](docs/23-performance-physical.md) を参照。計算には仮定値を使用している。

## 配置の調整結果を見る

生成先の `quality.html` に調整前と採用案、配線長・外接面積・交差・動作矢印の空き、各案の除外理由をまとめる。`quality.json` には ID ごとの警告と計測値を記録する。手動の固定座標は動かさない。[測定方法と試作結果](docs/22-layout-quality.md) を参照。

## 階層図を開く

`node harness/cli.js generate examples/tile runs/tile-01` を実行し、`runs/tile-01/index.html` を開く。図中の **Tile 0 → MAC pipeline → Accumulate** と進むと、累積値の帰還経路を確認できる。上部の階層名から親図に戻れる。

[親子端子・階層別の配置と動作の仕様](docs/21-hierarchy-spec.md) ・ [最上位図](docs/previews/cluster.svg) ・ [Tile 内部](docs/previews/tile.svg) ・ [MAC 内部](docs/previews/macPipe.svg)

## 自動配置を使う

`examples/vector` は回路と動作だけを持つ。出力された `runs/vector-01/index.html` で基本図と Compute を比較できる。候補の座標と計測結果は `manifest.json` の `attempts` に記録する。自動配置の限定テストは `node --test tests/auto.test.js`。

## 詳細仕様（第2回レビュー追記）
- [06-compact-layout-spec](docs/06-compact-layout-spec.md)
- [07-datapath-flow-spec](docs/07-datapath-flow-spec.md)
- [08-hierarchy-grouping-spec](docs/08-hierarchy-grouping-spec.md)
- [09-physical-layout-spec](docs/09-physical-layout-spec.md)
- [10-symbol-library-spec](docs/10-symbol-library-spec.md)
- [11-routing-spec](docs/11-routing-spec.md)
- [12-operation-overlay-spec](docs/12-operation-overlay-spec.md)
- [13-golden-reference-spec](docs/13-golden-reference-spec.md)
- [14-rule-compliance-spec](docs/14-rule-compliance-spec.md)
- [15-external-references](docs/15-external-references.md)
- [16-data-schema-spec](docs/16-data-schema-spec.md)
- [17-implementation-test-spec](docs/17-implementation-test-spec.md)
- [18-requirements-traceability](docs/18-requirements-traceability.md)

- [19-gate-level-pipeline-spec](docs/19-gate-level-pipeline-spec.md)


- [20-complex-diagram-review](docs/20-complex-diagram-review.md) — 実画像レビュー・複雑回路受入仕様


- [21-deep-instance-hierarchy-spec](docs/21-deep-instance-hierarchy-spec.md) — 深い階層の早期必須評価


- [22-algorithm-benchmark-catalog](docs/22-algorithm-benchmark-catalog.md) — FIFO・Handshake・JPEG等の実用回路評価


- [23-flow-control-benchmark-spec](docs/23-flow-control-benchmark-spec.md) — FIFO・Credit・Backpressure重点評価


## 追加サンプル62件
- [FIFO/flow control 16件](samples/specs/flow-control-extended.md)
- [Memory/interconnect 12件](samples/specs/memory-interconnect.md)
- [Clock/power/CDC 10件](samples/specs/clock-power-cdc.md)
- [CPU/gate/DSP 14件](samples/specs/cpu-gate-dsp.md)
- [Peripheral/system 10件](samples/specs/peripheral-system.md)
全件PLANNED。docs/24に従い登録・独立レビューする。


- [25-structural-layout-quality](docs/25-structural-layout-quality.md) — MAC/L2画像レビューに基づく構造認識・配置改善（優先）

## 現在のClaude開発Goal
- [複雑な半導体回路図生成ハーネスの構築](docs/claude-goal-complex-diagrams.md) — View Planning、Interface Bundle、階層・配置配線・FF段数・品質検査の継続開発指示。

## Astra開発・評価Goal
- [複雑回路の評価・仕様改善・独立レビュー](docs/astra-goal-complex-diagrams.md) — Claudeの実装と分担し、評価サンプル、期待値、画像レビュー、修正要求を担当する。

## Astra複雑回路評価の途中成果
- [MCS1 multichannel subsystem proposal](samples/astra/multiclock-noc/README.md) — 階層・帯域・CDC・フロー制御を含む評価用設計契約。承認済み仕様や生成図ではない。
- [MCS1 階層Circuit IR](samples/astra/multiclock-noc/circuit.json) — 7階層モジュール、239本のNetを構造検査済み。現状は自動配置・配線が失敗するため、生成図や視覚品質PASSはない。
- [MCS1 CLI生成レビュー](samples/astra/multiclock-noc/generation-review-2026-12-13.md) — 21候補の失敗、再現コマンド、対象IR hash、未検査規則を記録。
- [HostBridge単体図の視覚レビュー](samples/astra/multiclock-noc/hostbridge-visual-review-2026-12-13.md) — 生成PNG/SVG、検査状態、余白と制御経路表示の限界を記録。
- [親境界マップ](samples/astra/multiclock-noc/hierarchy-boundary-map.json) — 親Circuitの境界Netと全インスタンスポートの機械監査。
- [FIFOモジュール内部マップ](samples/astra/multiclock-noc/fifo-module-maps.json) — 非同期/同期FIFO再利用定義の端子・Net対応監査。HostBridge子マップ内で4個を結合済みだが、MCS1全体には未elaborate。
- [HostBridge内部マップ](samples/astra/multiclock-noc/hostbridge-internal-map.json) — 4個の非同期FIFOとVC選択・Local入出力アダプタを56本のNetで接続。NOC3内部と完全なMCS1 Circuit IRは未完成。
- [ResetController内部マップ](samples/astra/multiclock-noc/reset-controller-map.json) — 共通リセット要求とhost/router別リリース同期の階層を監査。NOC3内部と完全なMCS1 Circuit IRは未完成。
- [NOC3内部マップ](samples/astra/multiclock-noc/noc3-internal-map.json) — N/E入力、Local経路、VC別FIFO、仲裁、route decode、3×3クロスバー、creditを接続した構造草案。プロトコル同値性と完全なMCS1 Circuit IRは未確認。

- [L2C v2 r4 accept済み入力・作図構想・Plan検証・A/C実行probe](samples/astra/l2c-v2-r4/README.md) — 24 resource/110 Net top view、A auto route failとC detail-driven geometry rejectを区別。A/B/Cは未完了。
