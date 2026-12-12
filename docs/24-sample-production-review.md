# サンプル作図・登録・独立レビュー手順
対象: samples/specs/ の全候補。先行はFC1〜FC6、JPEG、FFT、FMA、SECDED、CRC、Viterbi、AXI converter、H1〜H3。残りも個別caseとして順次実施し省略しない。
## 作業順
1. case IDを付け、spec.mdに機能、階層、全port/幅/符号、接続、FF/latency、容量、仮定、期待動作を確定。未確定はBLOCKED。
2. 正解IRとreference model/test vectorsを作成。機能検証と作図検査を分離。
3. 基本図、階層概要、詳細、部分展開、全展開を同一IRから生成。単純な箱への置換禁止。規格記号、細身SELと0/1、FF段数、境界port、点線group、四方向、最小曲がり/余白。太いタイトル帯なし。
4. 動作別に基本図を減光し、固定座標で強調矢印を重ねる。制御線は専用viewのみ。正常/停止/再開/例外を該当分生成。Timing chartも添付。
5. 機械検査と画像レビューを実施。未実装検査はNOT_CHECKED。H1〜H3はdocs/21の規模条件を維持。
## 登録
samples/results/<case-id>/ に spec.md, circuit.json, layout.json, manifest.json, base.svg, base.png, hierarchy.svg, partial.svg, expanded.svg, overlays/（SVG/PNG）, timing/（該当時）, validation.json, functional-test.json, review.md を登録。大図は全体PNGと等倍cropも保存。manifestにcommit、生成器版、入力hash、描画設定、再現コマンド。PR本文に画像リンク、検査結果、未解決事項。既存サンプルを無断上書きしない。
## 独立レビュー
生成担当とは別のレビューで元spec/IRと実画像を確認。接続、階層、FF、幅、記号、配線曲がり/交差、余白、文字、減光、処理順、帯域/物理仮定を項目別PASS/FAIL/NOT_CHECKED/N/A。問題は画像名・座標・instance/net ID・仕様ID・修正指示・優先度を記録。docs/04のhard gateと採点を適用。画像未確認でPASS禁止。修正前後の画像と指標を保存し再レビュー。承認済みのみgoldenへ昇格。
## 状態管理
PLANNED→SPEC_READY→GENERATED→REVIEW_REQUIRED→CHANGES_REQUIREDまたはACCEPTED。生成者の自己採点だけでACCEPTEDにしない。初期状態は全件PLANNED。ユーザーがレビューを依頼した時点で登録済みPR/画像を取得して評価する。自動監視を意味しない。


## 追加62件の作業順
samples/specs/flow-control-extended.md、memory-interconnect.md、clock-power-cdc.md、cpu-gate-dsp.md、peripheral-system.md を対象に追加。FC10/13/14/15、MI01/05/07、CG01/06/09、CP03/07、PS08/10を優先し、H1〜H3とJPEG等の既存優先ケースを並行する。各IDを独立成果物として登録し、同型反復や概要図のみで完了しない。作図機能の不足はハーネス側の修正課題とする。参考資料: https://opentitan.org/book/hw/ip/index.html , https://opentitan.org/book/hw/ip/dma/doc/theory_of_operation.html , https://opentitan.org/book/hw/ip/i3c/doc/programmers_guide.html 。追加ケースは独自評価用構成でありOpenTitan RTLの忠実な再現を主張しない。


既存Vector MACとL2 partialの再レビューを優先。docs/25に従い元spec/IRと画像を照合し、回路仕様の欠落と描画不良を区別する。修正前後の画像・指標を登録し、未確認はNOT_CHECKEDとする。
