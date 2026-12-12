# 標準図・悪い例と改善例
GOLD-001 MUST: 同一Circuit IRから悪い配置と改善配置を作る。簡略化を比較する負例のみ意図的欠落を許し、差分を明記。
GOLD-002 MUST: 各ケースにspec.md、circuit.json、bad/、good/、overlays/、expected-validation.json、review.md、provenance.mdを用意。SVGとPNGを保持。
GOLD-003 MUST: 比較対象はフローチャート、横長、過大余白、単色、均一線幅、階層欠落、Group欠落、配線追跡困難、動作ごとの再配置、物理無視、過度な簡略化。
GOLD-004 MUST: 改善前後で資源/Net/幅/階層の一致を検査し、面積、交差、曲げ、文字サイズ、追跡性を比較。視覚レビューは別途記録。
GOLD-005 MUST: 最初の3件はCache/NoC/MAC。次にdocs/04の9件を揃え、100件程度は長期候補。小規模だけでなく100/300資源級を含める。
GOLD-006 MUST: 人間が承認した図のみGoldenと呼ぶ。生成モデルの評価用holdoutを分離し、評価対象の正解を生成時に与えない。外部図はライセンス確認後に利用。
受入: 各悪例の期待違反を検出し、改善例が同一IRで合格すること。現時点で画像実物は未作成。

GOLD-007 MUST: docs/20の複雑回路suiteを追加する。単純なLane反復図は基礎fixtureとし、複雑回路の代替としない。
