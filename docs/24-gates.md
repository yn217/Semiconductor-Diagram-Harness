# ゲート記号とFF段数検査（CLI 0.6）

[受入条件](19-gate-level-pipeline-spec.md) の T14 に対応する試作。単一モジュールのデータ接続を調べ、指定した合流点ごとにFF列を比較する。段数が一致していても、機能やタイミングの正しさまでは保証しない。

## 例題と期待値

[正常例](../examples/gates/) は32ビットのマスク演算回路。Launch の8語をそれぞれ反転し、2語ずつ順に AND、OR、XOR、AND に入れる。各項を独立に3段保持し、上2項を NAND、下2項を NOR に入れる。mode が1なら上、0なら下を選択し、最後に反転する。全入力は同じトランザクションで、mode は転送中一定と仮定した。全30資源のうち12個が32ビットのD型FFバンク。上位の制御線は回路入力に保持する。D型FFは立ち上がりエッジを仮定し、クロックドメインを指定する。

![正常例](previews/gates.svg)

[負例](../examples/gates-short/) は最下段の p3r3 だけを省いた別入力。右側の NOR（pairB）の端子 b に2段のデータが到達し、端子 a の3段と一致しない。比較図では一致を緑、不一致を赤で示す。選択器にもこの差が伝わる。1個のFFバンクの不足に対して、入力2語 × 合流点2か所で計4件の経路警告となる。自動修正は行わない。

![合流での1段差](previews/gates-short-pair.svg)

## 生成と結果の見方

```sh
node harness/cli.js generate examples/gates runs/gates-01
node harness/cli.js generate examples/gates-short runs/short-01
node harness/cli.js validate runs/short-01
```

- index.html で基本図と High、Low の転送経路を切り替える。転送番号とFF段番号は別々に読む。入力側の長辺にある1と0がSELの選択値。各記号のIDはSVGの title と node-* に残す。
- pipeline.md は合流ごとの比較図と経路表。quality/path-*.svg は単独でも閲覧可能。複数の判定が混在する共有ネットは通常色を維持する。枝が同一ネットの場合は表で宛先を確認する。
- pipeline.json に起点、合流点、条件、クロック、通過ネット、FF列、実段数、基準との差 nominal_delta、個別期待値との差 delta を記録する。validation.json の metrics.design_warnings には MISMATCH と UNKNOWN を残す。全体判定は未承認の BLOCKED（終了コード2）。

![下側の転送](previews/gates-low.svg)

## 回路入力

[スキーマ](../schemas/circuit.schema.json) と [生成例](../examples/build-gates.js) を参照。gate は2入力の AND、NAND、OR、NOR、XOR、単入力の NOT、DFF、2入力の SEL を受け付ける。入力は ports のデータ入力の宣言順に上から割り当てる。左右に固定した端子と矛盾する指定は拒否する。DFF は register 型に clock_domain が必要。SEL は switch 型で、select.signal は1ビット制御ネットID、zero と one は相異なるデータ入力端子ID、meaning は信号の意味。出力は各記号1個で全データ端子を同幅とする。

モジュールの pipelines に id、start、end、clock_domain、transaction、condition、expected を指定する。起点と合流点はインスタンスID。起点直後を0段とし、合流自身は含めない。制御を除く接続を逆にたどり、通過した register 1個を幅にかかわらず1段と数える。期待値は全入力に適用する。意図した差だけ exceptions に port、stages、reason を指定する。例外はその合流点の同じ入力端子を通る経路だけに適用し、後段へ自動継承しない。

| 判定 | 意味 |
|---|---|
| MATCH | 申告した同期条件の下で段数が一致 |
| MISMATCH | 期待値に対して過不足あり |
| INTENTIONAL | 理由を明示した個別期待値に一致 |
| UNKNOWN | 単純な段数比較では判定できない |

循環検出時は探索を止める。異なるクロック、FIFO、メモリ、未展開モジュール、別起点、未定義の演算は保留。可変遅延などは timing に stall、enable、variable、multicycle、feedback、cdc を明示する。UNKNOWN の段数は探索区間に限る。経路数の急増に備え、1比較の探索が5万回を超えると生成を中止する。起点や比較によって段番号を一意に決められない場合は FF? と表示する。

## 記号の参照と検証範囲

[MIL-STD-806B（1962年版）](https://www.vincenzov.net/tutorial/elettronica-di-base/Digitale/MIL-STD-806B_Graphical_Symbols_For_Logic_Diagrams_19620226.pdf) の本文4、5、13ページを参照した。§5.1、5.2、5.4〜5.6の例と§7.1の Detail A、C を目視確認。AND は高さ32に対し幅40、出力側半径16。OR は円弧半径32を用いた近似で、XOR は入力側に弧を追加。反転出力には直径6の丸を付ける。細身SELは幅14、高さ32。D型FFは暫定描画。規格のS/C/T型とは区別する。原図の重ね合わせ、NOTとD型FFの個別原図照合、RTLからの選択真理値の独立検証、多入力SEL、階層横断の集計は未実施。規格準拠は未判定。

Windows、Node.js 24.18.0、Arial、固定座標。対象テスト `node --test tests/gates.test.js` の6件を実施し、両作例を再生成して照合した。Low の画像で上1・下0、下側の強調、各列の段番号を確認した。負例の画像で最下段のFFが2個、直上が3個、右側NORへの色分けと注記を確認した。複雑回路全体の受入、独立レビュー、ブラウザー操作は未実施。

v0.12 で Launch と Result に `external_ports: true` を付けた。どちらも回路の外部入出力であり、機能を持つ資源ではない。図では Port 記号として描き（[VIEW-006](32-view-planning.md)）、FF 段数の解析は従来どおり Circuit IR の Launch を起点にする。
