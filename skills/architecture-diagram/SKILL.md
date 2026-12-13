---
name: architecture-diagram
description: 半導体設計用の階層型データパス図を、物理配置・帯域・レイテンシーを考慮して生成・改善する。
---

# 作図Skill

対象は実装を検討する半導体設計者。複雑さを維持し、視認性を改善する。

1. docs/00-design-decisions.md と docs/01-diagram-spec.md を読む。性能・物理を扱う場合は docs/02-data-physical-spec.md も読む。
2. 入力から実在資源、階層、データ接続、幅、処理順序、共有/並列/Feedbackを抽出し、未知事項を明示する。
3. Stable ID付きモデルを作る。制御線は標準表示しないが情報は保持する。
4. 実線階層、点線機能Groupを分離する。四方向配置、最小余白、物理近接を優先する。フローチャートは禁止。
5. バス幅に応じた線幅、帯域、Latency、必要なPipelineやMemory属性を表示する。根拠のない値はTBD。
6. 基本図を検査し、固定する。動作説明は半透明Overlayのみで追加し、基本図を動かさない。
7. docs/04-quality-benchmarks.md の全Hard gateを確認する。利用可能なValidatorを実行し、未実装検査は未実施と明記する。
8. SVG/PNG、モデル、仮定、検査結果、未解決事項を提出する。未検査の図を合格と呼ばない。

## ローカル作図手順

1. [試作版ガイド](../../docs/19-prototype.md) と [Cache 入力](../../examples/cache/) を読む。仕様の根拠、対象範囲、仮定を記録する。実回路を作例の値で補完しない。
2. 新しい入力フォルダに circuit.json と必要なら operations.json を作る。新規図は placement.json を省略して自動配置を試す。固定条件がある場合は placement.json に auto を true として centers と via に固定対象を書く。既存の手動配置は保持する。接続形態が未対応なら、捏造や省略をせず対象 ID と制約を報告する。
   同報は1本のネットの sinks に全宛先を記録する。同じ辺に端子が複数ある場合は pins に辺とオフセットを記録する。[分岐・端子仕様](../../docs/20-fanout-port-spec.md) を参照。
3. ルートで初回のみ `npm ci`。続いて `node harness/cli.js generate INPUT NEW_RUN`。FAIL なら診断 ID を手掛かりに入力を見直す。配置の修正では回路を変えず、manifest.json の候補別の交差・配線長・面積を確認する。各実行を別名に保存する。
4. preview.png と入力を照合する。quality.html で調整の効果を見比べ、quality.json の警告を確認する。[配置評価](../../docs/22-layout-quality.md) の部分点を総合判定に転用しない。既存図を使うときは `node harness/cli.js overlay RUN NEW_RUN OPERATIONS_JSON` で動作一覧を指定する。基本図の差分を許容しない。
5. `node harness/cli.js validate NEW_RUN` と validation.json を確認し、review.md に目視所見と未解決事項を残す。終了コード1（必須規則の FAIL）の場合は、affected_ids を手掛かりに入力または配置を直して新しい出力先で再生成する。閾値を緩めて合格させない。終了コード2の候補は未承認。method が manual の規則は独立レビューがなければ未実施と記し、unimplemented の規則は検査器未実装として報告する（[実装状況](../../docs/27-validator-status.md)）。

## 帯域と物理配置

[入力例と計算条件](../../docs/23-performance-physical.md) を参照。要求の同時性・出典・単位を確認して analysis.json に記述する。論理図上の距離を物理長に換算しない。performance.html で不足と未知を区別し、物理案ごとの端子方向と経由点を確認する。中継FF候補を利用者の承認なく回路に追加しない。

## 階層のある回路

[階層仕様](../../docs/21-hierarchy-spec.md) と [Tile 作例](../../examples/tile/) を参照する。親子の端子 ID、方向、種別、幅を照合し、内部から参照する境界に instance_id: null を使う。内部未定義なら black_box を明示する。定義ごとの配置を共有し、動作名は下位定義では「定義ID/動作名」とする。hierarchy.json と下位図も確認し、同一モジュールの別インスタンスで親側ネットの違いを追えることを確かめる。

## 詳細仕様の必須参照
作図前に docs/06〜08、10〜12、14 を確認する。物理配置は09、標準図は13、IRは16、受入は17。基本図でもデータ方向を追えるようにし、処理順序のために資源を直列化しない。全必須ルールの証跡を記録し、NOT_CHECKEDを残したままPASSにしない。


動作説明Overlayでは基本図を減光し、説明矢印を強調する（OP-007〜010）。通常図の色・配置は変更しない。

ゲートレベル図は docs/19-gate-level-pipeline-spec.md を必読とする。古典規格記号、細身SELと選択値、FF段数・合流整合を検査する。

[CLI 0.6 の入力例](../../docs/24-gates.md) に従い、比較する起点・合流点・トランザクション・動作条件・期待段数を明示する。pipeline.md の色と経路表を確認する。未確認の原図やRTLとの一致を保証しない。UNKNOWN の経路を同期済みとして扱わない。


配置時は接続端子のX/Y座標を揃え、直線配線を優先する。配線後も曲がりの多い経路を抽出し、固定前に枠位置・Portを再調整する（RT-009〜014）。


複雑回路の生成・レビューではdocs/20を適用する。独立Lane反復だけで品質達成としない。装飾帯を避け、減光・共有幹線・動作stepの意味を画像レビューする。


深階層はdocs/21を必読。単純例だけで合格とせず、occurrence単位の接続、部分/全展開、階層横断FF、協調配置を検査する。


FIFO、Handshake、JPEG、FFT等の実用回路評価はdocs/22を参照。実装方式と正解IRを先に定義する。


フロー制御回路はdocs/23を参照。通常図と専用flow-control viewを区別し、往復Latency、容量、credit保存則、停止時の保持を検査する。


配置時はdocs/25を必読。直列一律配置を避け、共有資源・bank・feedback・分岐合流に応じた候補を比較。局所階層名、コンパクトな折畳み、規則的な幹線、動作対象のみ強調を徹底する。


## 要求原文・設計意図の必須参照
作図・仕様改訂・レビュー前に [要求原文](../../docs/user-requirements/original-discussions.md)、[設計意図](../../docs/user-requirements/design-intent.md)、[不採用事例](../../docs/user-requirements/rejected-approaches.md)、[作図ハンドブック](../../docs/drawing-handbook/README.md)、[要求トレーサビリティ](../../docs/traceability/requirements-matrix.md) を確認する。原文を短い規則で置き換えない。回路理解と機能分類を配置より先に行い、機械検査と画像レビューとユーザー承認を区別する。既存規範との矛盾は明示し、独断で緩和しない。変更ごとに要求IDと受入証拠を記録する。
