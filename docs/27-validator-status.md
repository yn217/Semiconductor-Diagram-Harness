# 規則判定エンジンと Rule Registry の実装状況（v0.9、v0.10〜v0.12 で一部更新）

`harness/rules.js` が docs 内の全規則（現在205件）を判定し、`validation.json` の `rule_results` に記録する。規則の一覧と検査方法は `rules/registry.json`（Rule Registry）で一元管理する。要件は [14-rule-compliance-spec](14-rule-compliance-spec.md) の QA-001〜QA-004 と、開発継続指示 §4。

v0.11 で描画結果の Hard Gate（HG-001〜HG-008、[30-hard-gate](30-hard-gate.md)）を追加した。
HG 規則は、Layout の座標と実際に描画した SVG から判定する。IR の正しさだけでは PASS にしない。
HG の FAIL がある候補は自動配置の比較から除外する。正式生成でも成果物を出力しない。
LC-001（[31-lane-consistency](31-lane-consistency.md)）は同型 Lane の視覚的一致を、記号・Port・配線・曲がり・Feedback・ラベル・枠の項目ごとに判定する（SHOULD、計測専用）。
GL-007（ゲートレベル図は矢印なし）と SYM-005（DFF の縦横比 1:1.15）と SYM-006（ゲート外形が寸法表どおり）と SYM-007（1:N・N:1 の switch を台形で描く）は自動判定する。矢印の方針は図ごとに `arrow_policy` で決まり、HG-007 は方針に合わない矢印も検出する。

v0.12 で View Planning と Interface Bundle の規則（VIEW-001〜VIEW-005、IFB-001〜IFB-007、[32-view-planning](32-view-planning.md)）を追加した。
- IFB-001〜IFB-007 は View IR と Circuit IR の対応、および描画上の Bundle 表現を判定する。HG と同じく、FAIL なら成果物を出力しない。Detail 表示では NOT_APPLICABLE。
- VIEW-001（Circuit IR の不変）と VIEW-004（Port 数だけで伸びた箱）は自動判定する。
- VIEW-002・VIEW-003・VIEW-005 の検査器は未実装（NOT_CHECKED）。

## 判定の種類

| method | status | 意味 |
|---|---|---|
| auto | PASS / FAIL | 計測値と期待値を比較した。`measured`・`expected`・`affected_ids` を記録 |
| auto | NOT_APPLICABLE | 入力から対象がないことを確認できた場合だけ（例: 動作図を生成しない入力の OVL/OP、ゲートのない回路の GL/FF、単一階層の DH） |
| input_missing | NOT_CHECKED | 判定に必要な入力がない（例: analysis.json がない BW/PHY/PL/G07、階層回路なのに expansion 節がない DH）。N/A にはしない |
| partial | NOT_CHECKED | 規則の一部だけ計測した（例: SQ-002 は構造認識のみ、RT-010 は理由の記載あり・代替案未評価） |
| manual | NOT_CHECKED | 意味レビューまたは目視レビューが必要（QA-005）。レビュー前に PASS にしない |
| unimplemented | NOT_CHECKED | 検査器が未実装 |
| error | NOT_CHECKED | 検査器の例外・内部エラー。PASS として扱わない |

全体の判定: MUST の FAIL があれば FAIL（終了コード1）。なければ、MUST の NOT_CHECKED が残る場合は BLOCKED（2）。それ以外は PASS（0）。SHOULD の FAIL は記録するが全体判定を止めない。

## Rule Registry（`rules/registry.json`）

`node harness/cli.js registry` で再生成し、`node harness/cli.js registry --check` で docs との差分を検査する。各規則には次の情報を持たせる。

| 項目 | 内容 |
|---|---|
| rule_id / source / severity | 規則ID、仕様書のファイルと行、MUST/SHOULD |
| applicability | 適用条件（N/A になる条件、または必要な入力） |
| method / implemented | 検査方法と検査器の実装状況 |
| expected / text_hash | 規則本文と、そのハッシュ |
| tests.positive / tests.negative | その規則IDを扱う正例・負例テスト（テスト本文から自動抽出） |
| fix | 修正方法の指針 |
| revisions | 改訂履歴（`rules/revisions.json`） |

計測値・判定結果・対象 ID は実行ごとに変わるので、`validation.json` 側に記録する。

`--check` は次を検出すると終了コード1を返す。

- 規則の追加・削除
- 規則IDの重複
- 改訂履歴のない本文変更
- 重要度の変更
- 数値範囲の矛盾（動作矢印 opacity、基本図 opacity、矢印 offset）

旧 OVL-002 の 0.35〜0.55 が OP-009 の 0.65〜0.85 と矛盾していたケースは、この検出器で再現できることを確認済み。

## 自動判定する規則（56件）

| 規則 | 計測内容 |
|---|---|
| G01 | スキーマ・ID・参照（失敗時は実行を中断して FAIL） |
| G02 / RT-008 / CMP-007 | 描画した資源・ネット・端子の集合が元モデルと一致すること |
| G03 | 端点のポート幅とネット幅の一致。分岐点が同じネットの別の線分上にあること |
| G04 / LAY-003 | 文字と図形の重なり、枠どうしの重なり、他資源への配線貫通 |
| G05 / HIER-003 | グループが入れ子か分離のどちらかであること、メンバーが枠内にあること |
| G06 / OP-006 | 動作図ごとの基本レイヤのハッシュ一致 |
| ARCH-003 | 制御線を描いていないこと（制御線だけを持つ資源は一覧にして目視確認に回す） |
| FLOW-001 | 全シンクが矢印で終わること。データ端子があるのに配線のない資源がないこと |
| FLOW-007 / RT-006 | 並列バスのラベルを区別できること。ラベルに最も近い配線が自ネットであること。幹線上でラベルを重複させないこと |
| LBL-001 | バスラベルの帰属（`harness/labels.js`）。自線まで10px以内、自線との間に他Net線分がない、他Net線の交点から12px以内にない、他Net線が自線以上に近くない（許容1px）。layout.js も同じ判定で候補を選ぶ |
| RT-001 | 直交性、ポートでの始端・終端、貫通なし |
| RT-002 | 異なるネットが線分を共有しないこと |
| RT-003 | 線幅がビット幅に対して単調であること、全バスにラベルがあること |
| RT-013 | 曲がり回数の分布 |
| LAY-002 | 迂回（Feedback 以外の配線長がマンハッタン距離＋max(24px, 25%) 以下）。Feedback は structure.js の SCC で判定 |
| CMP-001 | 5項目を別々に計測: (1) レイアウト領域の幅・高さ、(2) グリフ実寸のクリッピング、(3) 行の重なり、(4) FF のクロック記号・メモリ内枠との干渉、(5) 端子間隔を超える空白 |
| GRP-003 | メンバー1個だけ、または全資源を囲む点線枠がないこと |
| GRP-005 | 親子端子の対応 |
| OVL-002 / OP-002 / OP-009 | 基本図 opacity 0.20〜0.45、基本図文字 0.65〜0.80、矢印 0.65〜0.85、offset 6〜12px、幅 6〜10px、白背景との合成コントラスト（基本図 ≥1.4:1、矢印 ≥ 基本図×1.5） |
| OP-007 | 合成コントラストで基本図が判別でき、矢印が優位であること |
| SQ-008 | 矢印が動作ステップで参照するネットだけに付いていること、ステップのネットに矢印があること |
| GL-004 / GL-005 / GL-006 | SEL の 0/1 表示とピン位置の一致、寸法 12〜16×32px、選択信号・意味・0/1 入力の記録 |
| FF-002 / FF-004 / FF-007 | パイプライン比較の定義、合流点での段数一致（MISMATCH は FAIL、UNKNOWN はレビュー待ち）、記録項目 |
| QA-001〜004 | 判定記録の自己検査 |

部分判定（partial）: RT-010（3曲がり以上。理由がなければ FAIL、理由があれば代替案の評価待ちで NOT_CHECKED）、SQ-002（構造認識のみ）。

## 外部 Layout 検査と負例テスト

`node harness/cli.js check-layout INPUT LAYOUT_JSON NEW_DIR` は、レイアウトエンジンを通さずに外部の layout.json を判定する。エンジンが生成を拒否する不正配置も検査できる。

`tests/cli.test.js` では、CLI が終了コード1と該当する規則の FAIL を返すことを、次の14種類の欠陥で確認している。

| 欠陥 | 検出する規則 |
|---|---|
| 配線欠落 | G02 / RT-008 |
| 接続先間違い | RT-001 / FLOW-001 |
| バス幅不一致 | 入力検査で FAIL |
| 階層境界の接続不一致 | 入力検査で FAIL |
| FF 段数不一致 | FF-004 |
| SEL の 0/1 誤り | GL-004 |
| 文字重なり | LAY-003 |
| 枠重なり | G04 |
| 配線の枠貫通 | RT-001 / G04 |
| 不正な Junction | G03 |
| 過剰な余白 | CMP-001 |
| 不必要に長い配線 | LAY-002 |
| 動作対象外の経路強調 | SQ-008 |
| 基本図と動作図の座標不一致 | overlay / validate が FAIL |

## 回路構造の認識（`harness/structure.js`）

Circuit IR から構造を認識し、生成先の `structure.json` に出力する。現時点では検査（LAY-002 の Feedback 判定）にだけ使っており、構造別の配置方式にはまだ使っていない。

- 認識できる構造: Feedback（Tarjan SCC）、Broadcast、Reduction Tree、直列 Pipeline、並列レーン（同じ型の並びを持つグループやチェーン）、共有資源、分岐・合流、MUX Tree、Bank Array（同一 module_ref の複数インスタンス）、FIFO、CDC、多対多接続、階層間接続
- 未認識: Credit Return、Backpressure、Systolic Array、Butterfly、Arbiter の役割。プロトコルや役割の注釈が IR にないため

作例での結果:

- detail: Feedback 4、Broadcast、Reduction Tree 1、並列4レーン
- H1: Bank Array 1
- gates: 並列チェーン4本

## v0.9 でのエンジン側の修正

| 対象 | 内容 |
|---|---|
| ルーター（RT-010 / LAY-002） | 上辺・下辺の端子へ分岐するとき、分岐点を端子の高さから前後30〜40pxずらした候補も評価し、U 字経路を L 字にした（4レーン積和の係数分岐3本） |
| 動作図の描画（OVL-002 改訂） | 基本図の opacity を 0.40 から 0.30 に変更。矢印に対象ネットと offset を記録し、検査器で照合できるようにした |

## 未解決事項

- **配置エンジン:** v0.10 で構造認識に基づく自動配置と最適化ループを追加した。詳細と残りの課題は [28-placement-engine](28-placement-engine.md) を参照。以下は v0.9 時点の記述:
  - 構造別の配置方式、階層間の協調配置、端子位置の最適化、Graph Compaction、非展開インスタンスの小型化、Issue/Arbiter の巨大な縦長箱の解消（SQ-005）は未実装
  - ELK / libavoid / OR-Tools / Graphviz の比較評価も未実施
- **cache 作例が FAIL（LAY-002）:** requested と allocate の配線が、placement.json の手置きビアで迂回させられている。ビアを外すとルーターが `wire collision` で失敗するため、ルーターの能力不足として残っている。
- **RT-010:** v0.10 から、認識した Feedback ループには理由を自動で付ける（判定は NOT_CHECKED のまま）。v0.9 時点では、detail の係数幹線（weight→mul3、3曲がり）と cache の allocate に理由の記録がない。
- **検査器が未実装の規則（117件）:** LAY-001/004〜008、CMP-002〜006/008/009、FLOW-002〜006、SYM-*、RT-004/005/007/009/011/012/014、OVL-001/003/004、OP-001/003〜005/008/010、GL-001〜003、FF-001/003/005/006、SC-*、QA-006/007、SQ-001/003〜007/009/010、上流で追加された FC-*、ほか。
- **目視レビューが必要な規則（30件）:** G08、QA-005、OP-011、GOLD-*、REF-*、CX-*、TEST-*、ALG-*。独立レビューは未実施。
- **数値範囲の矛盾検出:** 対象は opacity と offset だけ。他のパラメーターには未対応。
- **正例・負例テストの対応付け:** テスト本文から自動抽出しているため、規則IDを含まないテストは対応付けられない。
- **目視所見:** detail の動作図で、Coeff FF 直後の幹線矢印に番号バッジがない。
