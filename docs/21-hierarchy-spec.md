# モジュール階層と端子追跡

CLI 0.3.0 は HIER-001〜003、GRP-001・004〜007、OP-006、T01・T02・T06 を対象に、定義とインスタンスを分離して描画する。入出力 IR の schema_version は 0.1。旧版では読めない新しい指定があるため、生成済み run の上書きはしない。

## 3階層をたどる

```sh
node harness/cli.js generate examples/tile runs/tile-01
node harness/cli.js validate runs/tile-01
node --test tests/hierarchy.test.js
```

最初の2行は未承認の候補で終了コード2を返す。各行を個別に実行する。入力は [Tile 作例](../examples/tile/)、再構築用スクリプトは [build-tile.js](../examples/build-tile.js)。

1. index.html の [cluster](previews/cluster.svg) で Tile 0 の箱か図下のボタンを選ぶ。画面上部の階層表示が cluster / tile0 に変わる。
2. [tile](previews/tile.svg) の端子表で read0 → pair → args が32 bit、result → result → lane0 が16 bitであることを確認する。端子表の列は方向によらず親側、端子、内部の順。出力は右から左に読む。
3. MAC pipeline を開き、[macPipe](previews/macPipe.svg) の Accumulate を選ぶ。累積レジスタから外部出力と加算器に同じ値を送る。番号は説明の順序を示す。サイクル数は未定義。
4. 上部の cluster から戻って Tile 1 を選ぶ。共有する定義の座標・経路は同一で、親側のネットが read1 と lane1 に変わる。RAM は内部未定義なので宣言端子と親側ネットだけを表示する。

## 入力と検査

- インスタンスの type を module とし、module_ref に子モジュールの定義 ID を書く。インスタンスの ports は子の宣言と ID、方向、種別、幅の全てが一致する必要がある。参照循環は禁止。実際のフィードバックはネットで表す。
- モジュール内で自分の境界端子を参照するときは `{"instance_id":null,"port_id":"pair"}` を使う。入力端子は内部ネットの source、出力端子は sinks の要素になる。親から見た入出力の向きは変更しない。最上位も同じ規則。リセット等を図から省いても、端子の存在と接続を検査する。
- 内部が未定義の場合だけ、モジュールに `"black_box":true` を明記して instances、nets、groups を空配列にする。定義のない資源を補完しない。最上位をブラックボックスにはできない。
- データ・アドレスの境界端子は図の中で `boundary_端子ID` という表示専用の箱になる。例は boundary_pair。論理資源の個数や circuit.json は変わらない。同名の実インスタンスと衝突する場合は生成を拒否する。実際の外周に固定するフロアプランには対応していない。
- 同じ資源に複数の機能分類がある場合、表示しない Group に `"display":false` を付ける。所属と根拠は回路に残す。表示するグループ間の重複は拒否する。入れ子の表示には未対応。
- placement.json 直下は最上位の配置。modules の各キーを下位モジュールの定義 ID とし、値には通常の配置指定を置く。記載のない下位定義は自動配置。モジュール内の手動座標指定では表示対象の境界箱も centers に含める。異なる revision、未到達・未定義の配置指定は拒否する。
- operations.json のキーは最上位では動作名、子では `定義ID/動作名`。例は `macPipe/Accumulate`。ネット ID の解決、座標のハッシュ、基本図の比較は定義ごとに行う。同一定義の各インスタンスで同じ動作一覧を使い、上位へ戻ると上位で選んだ動作表示を復元する。

## 成果物と制約

hierarchy.json は root、definitions、unused を持つ。children[].links の parent_net、id、child_net から親子の接続を追跡する。表示対象外の制御線も端子表で参照できる。資源と境界箱は resources と boundaries に分離する。ルートから到達しない定義は参照を検査し、unused に列挙する。

同じ定義を何度参照しても、下位図の SVG、PNG、layout.json は modules/ に定義ごとに一式だけ保存する。ファイル名は Windows の大文字小文字の衝突を防ぐため定義 ID の UTF-8 バイトを16進表記する。実際のパスは hierarchy.json に記載。index.html は単独で開ける。階層パスは閲覧時に構成する。全パスを事前展開しないため、多数の同型インスタンスを持つ回路で出力の重複を避けられる。

個別インスタンスごとの配置変更、パラメータで幅が異なる同一定義の展開、親子をまたぐ連続した動作の自動推論、双方向境界端子には未対応。異なる幅は別定義で明示する。親子端子の宣言一致は検査するが、RTL との等価性は別途確認する。

## 確認記録

2026-12-12、Windows、Node 24.18.0、Arial、乱数なし。独自の合成作例で3階層の基本図・動作図を画像確認し、生成物を再照合した。テスト4件が通過。端子不一致、未接続、誤った階層参照、未定義内部への配置などの拒否、表示グループ選択、定義ごとの基本図一致、模擬 DOM での実行時パス切替と親側ネットの更新を確認した。実ブラウザのクリック位置とフォント差、独立レビューは未検査。判定は BLOCKED。
