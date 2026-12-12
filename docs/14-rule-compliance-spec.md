# ルール遵守・検査証跡
QA-001 MUST: 全仕様のルールID、重要度、適用条件、検査方法、担当、期待値を機械可読registryに登録。仕様変更時に同期検査。
QA-002 MUST: 実行ごとに全適用ルールのPASS/FAIL/NOT_APPLICABLE/NOT_CHECKEDを記録。N/Aには根拠、PASSには証跡が必要。必須FAIL/NOT_CHECKEDで合格禁止。
QA-003 MUST: 証跡はrule_id、artifact hash、validator version、対象ID、実測値、期待値、理由、修正指示を持つ。AI自己申告のみを機械検査としない。
QA-004 MUST: 修正後は影響ルールと全Hard gateを再実行。最終成果物hashに紐付かない旧PASSは無効。
QA-005 MUST: 意味レビューと幾何検査を分離。視覚レビューは独立担当/別コンテキストを使用し、入力仕様と画像を比較。判断不能はNOT_CHECKED。
QA-006 MUST: 反復上限・時間・費用を超えたらFAIL/BLOCKED、未解決一覧と最良候補を保存。ルールの無断緩和は禁止。
QA-007 MUST: 90点は初期候補閾値。Hard gate優先、SHOULD違反は理由付きで記録。設計上の帯域不足と図の誤りを区別。
例: {"rule_id":"CMP-001","status":"FAIL","measured":{"padding_left_px":18},"expected":{"max_px":5},"affected_ids":["read_arbiter"],"evidence":"geometry.json"}
受入: 必須ルール未登録、未実行、古いhash、根拠なしN/Aをそれぞれ拒否。