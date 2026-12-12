# 実画像レビューと複雑回路の受入仕様
対象: ユーザー提示 Vector tile / Four independent MAC lanes、Coefficient broadcast / Four parallel multipliers（2026-12-12）。画像のみのレビューであり、元RTL/IR・基本図・SVGは未取得。
## 観察
- 1枚目は20資源の独立4レーン、各5資源の直列接続。2枚目は13資源（Weight FF、4組のRAM/MUL/P）、共有broadcastと局所入力の合流。直線配線、点線Group、機能色、幅ラベル、動作番号は良好。
- 1枚目は同じ直列構造の反復で、2枚目も同じ分岐の反復。交差、複数共有資源、Feedback、複数階層、選択経路、FF段数比較を十分に試せない。単純な回路を複雑に見せる必要はないが、これだけで品質合格にしない。
- 両図とも基本配線・枠が濃く、淡い橙の説明矢印より目立つ箇所がある。基本図の減光が十分でない可能性。元基本図がないため減光率と座標不変は未検査。
- 1枚目の縦配線間隔、2枚目のbroadcastからMULまでの距離とRAM下側の配置、両図の太いタイトル帯・凡例・説明欄は余白削減候補。元の基準SVG座標がないためpx閾値違反とは断定しない。
- FFは矩形＋Clock三角形だが原典照合不可。MAC内部のacc32保持/Feedbackは箱内表記のみ。上位抽象図としては許容、詳細図では元仕様に従い展開する。RAMのread latency、FF段数整合、帯域、物理距離は画像から確定不可。
- 1枚目の動作番号はNet上の転送と演算説明の対応が曖昧（例: FF→MACの2は演算開始なのか完了なのか）。2枚目のbroadcast幹線に動作矢印がなく枝だけ強調される。全経路を追跡できる表現を検討する。
## 追加規則
CX-001 MUST: 単純な反復Lane/Arrayは基礎fixtureに分類し、複雑回路の合格証拠に代用しない。資源数だけでなく非同型機能数、共有資源、分岐/合流、Feedback、階層深さ、選択経路、異なる幅、FF段数比較を計測する。複製だけで規模条件を満たさない。
CX-002 MUST: 複雑回路fixtureは先に入力仕様・正解IRを定義する。元回路にない機能を見栄え目的で追加しない。必要な内部詳細は下位図で示し、親子Portを対応させる。
CX-003 MUST: 初期受入suiteに以下を含める。資源数は展開後の初期目安であり実回路の必須構成ではない。
| Case | 目安 | 必須評価構造 |
|---|---:|---|
| Vector tile詳細 | 30–60 | operand選択、乗算、加算、accumulator Feedback、飽和、FF整合、共有/独立資源（入力仕様に定義） |
| L2 Cache/MSHR | 50–100 | Tag/Data Bank、比較、Hit/Miss、MSHR、Refill、Writeback、Arbiter、MUX、複数階層 |
| NoC Router | 40–80 | 5方向、VC/FIFO、共有Crossbar、合流・分岐、並列経路 |
| DMA | 40–80 | Descriptor、Address Generation、Read/Write、Width conversion、Outstanding、FIFO |
| Softmax/LayerNorm | 40–80 | Reduction、Feedback、共有演算器、複数pass、精度変換 |
| Transformer subsystem | 100–300 | 複数Module、局所/共有SRAM、広幅Bus、帯域/Latency、物理配置候補 |
| Gate-level pipeline | 30–60 | AND/OR/XOR、細身SELと選択値、複数FFパス、意図的段数不一致の負例 |
CX-004 MUST: 各caseに基本図、下位階層図（該当時）、2種類以上の動作図（異なる動作が存在する場合）、検査証跡を保存。物理・帯域評価は該当caseで仮定と出典を明示。
CX-005 MUST: 反復構造の直線性を維持しつつ、接続端子整列とチャネル縮小で空白を削減。タイトルは図外または小型テキストを既定とし、太い装飾帯を標準としない。凡例は必要項目だけ、説明欄は短くする。
CX-006 MUST: 動作図はOP-007〜010の減光を適用し、基本配線より説明矢印が目立つことを画像で確認。並列で同じ番号は許容するが、stepが転送/演算/保持のどれか明記し、Net矢印と資源上の処理を混同しない。共有幹線を含む対象経路を追跡可能にする。
CX-007 MUST: 画像だけのレビューでは規格準拠、接続完全性、FF段数、帯域、固定図差分をPASSにしない。元IR、SVG、基本図、検査結果を要求する。
CX-008 MUST: 基礎fixture合格と複雑回路suite合格を別報告。複雑suite未実施の段階では実務品質達成と称さない。
