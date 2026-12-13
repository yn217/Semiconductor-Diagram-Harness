# AI 作図計画（Layout Plan）と自律再配置ループの契約（2026-12-13）

PR #17（ARP-001〜010）と PR #27（AFH-001〜007）の要求を実装するための、具体的な入出力契約。要求そのものは両 PR を正とし、本書は実装者（Sonnet 系エージェント）とレビュー担当（Opus）が共有する形式を固定する。既存の MUST 規則は緩和しない。

## 0. 役割
- **Designer（AI）:** Circuit IR を読み、Layout Plan を書く。回路理解、機能分類、配置方針、端子面と順序、グループ位置、候補の狙いを判断する。
- **Executor（ハーネス）:** Layout Plan を検証し、そのとおりに配置、配線、描画、機械検査を行う。計画にない配置判断を勝手に加えない（配線経路の探索とラベル位置の探索は Executor の責務）。
- **Reviewer（独立 AI）:** Designer とは別のエージェントで、最終 PNG を見て構造化レビューを返す。Designer の説明文を読まない。
- **Coordinator（ハーネス）:** 反復、予算、候補の保存、比較、最終判定。

## 0.5 回路の調査（IR と作図の前提、MUST）
接続を並べただけの「枠と線」の図にしないため、IR を書く前と Layout Plan を書く前に、対象回路を調査する。
- **調べる対象:** 公開仕様（例: AMBA AXI、JEDEC HBM）、教科書、論文、オープンソース RTL（例: PULP の axi_xbar、OpenPiton）の構成。出典を必ず記録する。
- **成果物:** `examples/<回路>/understanding.md`。次を書く。
  1. 回路の目的と、設計者がこの図で確認したいこと（例: AXI xbar ならチャネル別の経路、ID によるレスポンスの戻り、AW と W の順序）。
  2. データの流れと処理順序。並列に動く部分と、競合する共有資源。
  3. 主要な構成要素ごとに、なぜ存在するか、標準的な実装方式は何か。
  4. 図で強調すべき構造（反復、帰還、クロックドメイン、パイプライン段）と、省略してよいもの。
  5. 調べても分からなかった点。推測した点は推測と明記する。
- **IR との照合:** IR の各資源と Net が understanding.md のどの要素に対応するかを示す。対応しない資源、または understanding.md にあって IR にない要素は、理由を記録する。
- **Layout Plan との関係:** Layout Plan の `intent` は understanding.md の 4 の項目を参照して、何を見せるための配置かを書く。
- 調査なしに書いた IR は fixture として扱い、実 AI の結果と区別する。

## 1. Layout Plan（Designer の出力、JSON）
```json
{
  "schema": "layout-plan/0.1",
  "circuit_revision": "<IR の revision>",
  "module": "<module id>",
  "candidate_id": "c1",
  "parent": null,
  "restart": "cold | warm",
  "strategy": "rows | columns | grid | lanes | clusters | stacked | asymmetric | ...",
  "intent": "この案の狙い（1〜3 文）",
  "risk": "失敗するとしたらどこか（1〜2 文）",
  "blocks": { "<instance id>": { "x": 0, "y": 0 } },
  "relative": [ { "a": "<id>", "rel": "left_of | right_of | above | below | aligned_x | aligned_y", "b": "<id>", "gap": 40 } ],
  "groups": { "<group id>": { "dx": 0, "dy": 0 } },
  "ports": { "<instance id>.<port id>": { "side": "left|right|top|bottom", "order": 0 } },
  "channels": [ { "x": 0, "y": 0, "w": 0, "h": 0, "for": ["<net id>"] } ],
  "view": { "mode": "detail | functional | interface", "expand": ["<id>"] },
  "modules": { "<module id>": { "blocks": {}, "relative": [], "groups": {}, "ports": {} } }
}
```
- `blocks` は中心座標（px）。全インスタンスを含むか、`relative` で決まるものを除いて含む。座標は候補の成果物であり、回路専用のコードではない（AFH-002）。
- `relative` は `blocks` に座標のないものを決める制約。矛盾した場合は Executor が対象 ID 付きで拒否する。`gap` は 2 つの箱の辺と辺の最小距離（既定 40 px。これより離れてよい、近づけない）。`left_of` / `right_of` は x 軸、`above` / `below` は y 軸だけを決め、`aligned_x` / `aligned_y` は中心の x / y を揃える。もう一方の軸は `blocks` か別の `relative` が与える。
- `modules` はトップ以外のモジュールの配置。値は `blocks` / `relative` / `groups` / `ports` だけを持ち、意味と検証はトップレベルの同名項目と同じ。エントリのあるモジュールはその配置で固定され（自動配置しない）、エントリのないモジュールは従来どおり自動配置になる。未知のモジュール ID、トップ、ブラックボックス、未知の ID・ポート、論理項目は REJECTED。サブモジュール内の経路失敗は UNROUTABLE となり、`diagnostic.svg` にモジュール名が入る。
- `ports` の `order` は同じ辺の中の並び順（0 が上または左）。offset は Executor が 16 px 間隔で決める。
- 論理を変える項目（Net、幅、階層所属、方向）は持たない。持っていれば拒否する（ARP-001）。

## 2. Executor の CLI
```
node harness/cli.js plan-apply INPUT_DIR PLAN.json OUT_DIR
```
- 出力: 通常の generate と同じ成果物（preview.png、diagram.svg、layout.json、validation.json）と `plan-result.json`。
- `plan-result.json`: `{ candidate_id, status: "RENDERED|REJECTED|UNROUTABLE", errors: [{ id, message }], ir_sha256, plan_sha256, metrics }`。
- REJECTED: 計画の検証エラー（未知の ID、論理項目、矛盾した制約、重なり）。
- UNROUTABLE: 配置はできたが配線できない。`e.diag`（失敗した Net、端点、障害物、既存配線）を `diagnostic.svg` として残す。診断図は結果ではない。
- IR の sha256 が操作の前後で同じであることを検査する。

## 3. Review（Reviewer の出力、JSON）
docs/34 の形式に次を加える。
```json
{
  "reviewer": "<agent>", "preview_sha256": "...", "verdict": "approve | changes",
  "readback": [ { "net": "<net id>", "from": "<図から読んだ始点>", "to": "<終点>", "width": 64, "correct": null } ],
  "findings": [ { "target": "<id>", "where": "画像上の位置", "issue": "...", "severity": "MUST|major|minor", "cause": "仮説", "level": "L1..L6", "request": "..." } ]
}
```
- `readback` は画像だけを見て答える（AFH-005）。`correct` はハーネスが IR と照合して埋める。正答率を manifest に記録する。
- `level` は ARP-003 の修正レベル。L3 以上なら、次の候補は配置からやり直す。

## 4. ループ（Coordinator）
1. Designer が構造的に異なる候補を 3 つ以上書く（ARP-004）。
2. Executor が各候補を実行する。
3. Reviewer が描画できた候補を匿名・順不同でレビューする。
4. Designer が findings を読み、L1/L2 は同じ候補の修正として、L3 以上は新しい cold 候補として次の候補を書く。同じ原因での L1/L2 の修正は 2 回まで。
5. 5 反復または時間の上限で止める。採用は、MUST の FAIL が 0 で、Reviewer が approve し、readback の正答率が最も高い候補。該当がなければ BLOCKED とし、最良候補と未達事項を報告する。

## 4.5 配線失敗の扱い（2026-12-13 追加、MUST）
端子を動かして再実行するだけの手探りを禁止する。
- **構造化診断:** UNROUTABLE の `plan-result.json` は `routing_failure` を返す: `failed_net`、`cause`（destination_port_congestion / source_port_congestion / channel_full / blocked_by_block / no_escape）、`blocking_nets`（失敗経路を塞いでいる既存配線の Net ID）、`region`（矩形と、最寄りのブロック・グループ ID）、`channel_demand` と `channel_capacity`（その領域を通る必要のある Net 数と、通せる本数の推定）、`suggested_levels`（L1〜L6）。診断図にも同じ情報を描く。
- **配線構想を先に:** Designer は枠を置く前に、主要チャネル（例: AXI の AW/W/AR と B/R）の概略経路、端子面、端子順序、配線領域を Layout Plan の `channels` と `ports` に書く。枠はその構想に合わせて置く。
- **Router 側:** 配線順序指定と排他的チャネルに加え、Rip-up and Reroute（塞いでいる既存配線を外して再配線）と、混雑の交渉（negotiated congestion）を検討する。独自実装を広げる前に、既存ルーター（例: libavoid、ELK のルーティング）で賄えるか調査して記録する。
- **配置へ戻る:** 同じ領域の混雑で 2 回失敗したら、端子変更（L2）を止め、ブロック・グループ・全体配置（L3〜L5）へ戻る。完全破棄、非対称、千鳥、斜めオフセットを候補にする。
- **改善の帰属:** Executor の機能追加後は、以前失敗した同じ Layout Plan を再実行し、どの機能がどの失敗を解消したかを記録する。回路 r2 による変化と混同しない。

## 4.6 Coordinator による強制（MUST）
Designer の自己申告に頼らない。Coordinator は次を状態として保持し、超過した操作を拒否する: 反復回数、候補数、実行時間、原因ごとの修正回数、状態遷移。原因の同一性は Designer の付けた名前ではなく、診断の `failed_net` の領域と `cause` で判定する（名前を変えて上限を回避させない）。上限到達時は別戦略への移行を要求するか、FAIL/BLOCKED にする。

## 4.7 失敗の層の区別
失敗ごとに、AI の構想不足、Skill 不足、Executor の操作不足、Router 不足、回路仕様不足のどれかを記録し、その層を直す。すべてを独自アルゴリズムの追加で解決しない。判断基準は「ハーネスを改修しなくても、新しい回路図が描けるか」である。

## 5. 証跡（ARP-008、AFH-007）
`runs/<run>/manifest.json` に候補ごとに次を記録する: 親、戦略、cold/warm、構造署名、IR と計画の hash、画像、指標、レビュー、readback の正答率、棄却理由、時間、モデル名、人間の介入回数（0 であること）。

## 6. 受入（最初の目標）
- 開発に使っていない回路 1 つ以上（例: AXI interconnect）を含む 3 回路で、人間の指示なしにループが 1 回以上の L3 以上の再配置を行い、独立レビューで改善を確認する。
- fixture（既存 IR）と実 AI が書いた IR の結果を区別して記録する。
- 既存の自動配置（A 方式）との比較を同じ IR、同じ予算で残す（AFH-004）。
