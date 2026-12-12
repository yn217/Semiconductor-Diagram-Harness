# 品質評価・Golden Reference仕様

## Hard gates
G01 Schema/ID/参照エラーゼロ。
G02 元モデルと表示ポリシーに対する意図しない資源・データ接続欠落ゼロ。
G03 幅不整合、未接続必須Port、誤Junctionゼロ。
G04 意図しない文字/枠/配線重なり、クリッピング、資源貫通ゼロ。
G05 階層/Group境界の矛盾ゼロ。
G06 基本図固定後のOverlayによる座標・経路変更ゼロ。
G07 帯域計算矛盾、単位誤り、根拠のない確定Latencyゼロ。
G08 フローチャート化、資源重複、無断簡略化なし（意味レビュー）。
未知情報は明示されていれば設計検討図として許容し、検証済み扱いしない。

## スコア初期案
完全性20、グループ15、配線追跡15、物理整合15、密度10、幅/帯域/Latency10、記号/色5、文字5、全体バランス5。90点以上を候補合格とし、Hard gate優先。物理情報が対象外ならN/Aを明示して適用項目で正規化。視覚レビューと機械計測を分離し根拠を記録。

## 計測
交差数（接続Junction除外）、曲げ数、総配線長、面積、縦横比、余白、ラベル占有率、最小文字サイズ、Group内空白、変更前後座標差。文字面積/枠面積35〜65%は初期目安のみ。Macro/Array/多Portは例外。指標改善だけのために回路を削除しない。

## 標準図集
最初は以下の9ケースを作る。最終的には100種類程度を目標候補とする。
| Case | 評価内容 |
|---|---|
| AXI Interconnect | 多対多、合流、帯域 |
| DMA Controller | Read/Write、Descriptor、処理順序 |
| L2 Cache/MSHR | Bank、Tag、Refill、階層 |
| NoC Router | 四方向、FIFO、Crossbar |
| MAC Array | Array、局所SRAM、物理配置 |
| Softmax | 中間値、Reduction、再利用 |
| LayerNorm | Feedback、演算資源共有 |
| Transformer Accelerator | 大規模階層、帯域ボトルネック |
| HBM Controller | Channel、広幅バス、物理近接 |

追加候補: MUX/FF/Arbiter/FIFO/Skid Buffer/CDC/Clock/Power Gating/ROB/Issue Queue/LSU/FMA。
各ケースは入力仕様、正解Circuit IR、基本Layout、SVG/PNG、動作Overlay、期待検査結果、設計根拠、ライセンスを保持。Goldenは人間の承認を経て固定する。簡略図だけで評価しない。

## テスト
正常系に加え、Net欠落、幅不一致、誤分岐、文字衝突、過大余白、Group交差、固定座標移動、Overlay改変、帯域不足、未知PVT、CDCを含む負例を用意。帯域不足は設計警告であり図の正確性エラーとは区別。複数モデルの同一入力比較を行う。初期規模案: 20/100/300資源で評価し、性能目標は計測後確定。


複雑回路の合格はdocs/20 CX-001〜008を追加適用する。独立Laneの反復だけでは複雑回路suite合格としない。


深階層の必須suite H1〜H3はdocs/21に従い、基礎fixtureと別に結果を報告する。


実用アルゴリズムsuiteはdocs/22 ALG-001〜005を適用し、深階層suiteと並行評価する。


docs/25 SQ-001〜010を適用。曲がりゼロ単独では合格不可。MAC/L2の修正前後画像と面積・配線長・交差・曲がり・空白・文字サイズを比較し独立レビューする。
