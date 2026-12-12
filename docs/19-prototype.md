# 試作の選定記録（TEST-004）

Python + Pillow/jsonschema は手元で利用できるが、SVG と PNG を同じ描画経路で生成するには別の変換器が要る。今回は既存 Editor と同系の Node.js ESM で独立 CLI を試す。Ajv で契約を検査し、@napi-rs/canvas で文字幅を測り、@resvg/resvg-js で提出 SVG 自体を PNG 化する。ネイティブ依存と OS フォント差があるので lockfile と実行情報を残す。配置エンジンは未決定。まず明示した中心座標と端子から決定的に配線する。

隣接する Semiconductor-Diagram-Editor-cad-v2 の examples/circuit.json は semiconductor-circuit 1.0、topModule / moduleDefinitions / symbols と input/output 表記を使う。Editor の再利用には編集操作・既存資産を活かせる利点がある。今回は docs/16 の契約と検査を GUI から独立して試せるようにする。相互変換・往復試験は未実施。既存ファイルを直接入力しない。

## 作図入力

[Cache の入力一式](../examples/cache/) を別フォルダに複製して編集する。作例そのものを再構築する場合だけ `node examples/build.js` を使う。Schema の定義元は [schemas/build.js](../schemas/build.js)。変更時は `node schemas/build.js` で JSON Schema を更新する。

1. circuit.json に対象モジュールと出典、仮定、資源、ポート、ネット、グループを書く。英字始まりの ID は名前や配置が変わっても維持する。label は1行、detail は任意の2行目。端子幅と physical_width_bits を揃え、payload_width_bits に有効幅を書く。データとアドレスを表示し、制御・クロック・リセットも接続検査する。幅が不明な場合は作図を保留する。
2. 手動配置では placement.json の circuit_revision を合わせ、centers に全資源の中心 [x,y] を px で指定する。右が +x、下が +y。接続先と水平・垂直に揃わない場合は via にネット ID ごとの経由点列を書く。例えば [0,0] から [120,80] に向かう配線は [[120,0]] で右に出て下に曲がる。端子位置の詳細は [複数端子仕様](20-fanout-port-spec.md) を参照する。重なる場合は資源を動かすか経由点を変更する。幅ラベルは長い線分の近くを優先し、余裕を変えて最大3回試す。
3. operations.json は省略可能。例 `{"Read":[["pa","アドレスを分解"],["setTag setData","タグとデータを並列読出し"]]}`。行順が段番号で、同じ段のネット ID は半角空白で区切る。1動作内で同じネットを複数回使う説明は未対応。矢印は参照経路上の空きのある1区間を強調する。注釈は対応番号付きで図外に置く。日本語には Meiryo などのローカルフォントが必要。
4. README の generate で新しい出力先に保存する。後から動作だけ差し替える場合は次を使う。動作一覧は新しい出力に含めたいものをすべて渡す。

```sh
node harness/cli.js overlay runs/cache-01 runs/cache-02 examples/cache/operations.json
node harness/cli.js validate runs/cache-02
```

元の run の再現性と基本 SVG、回路、座標の一致を検査する。異なる環境のフォントやツール版、ルール文書の更新でも差が出る。review.md だけは手書きの所見用で再現性検査から除く。表示を確認するには index.html、仕様書への貼り付けには diagram.svg と overlays/ 内の SVG を使う。

## 評価範囲

- 0.1 は docs/16 の部分実装。トップ境界は interface 資源で表す。CLI 0.3 で [親子境界配線と下位図](21-hierarchy-spec.md) を追加した。単方向の単一ドライバ、単一グループ所属を扱う。0.2 で複数 sink を追加した。端子の重複使用、双方向、入れ子グループは受け付けない。
- 枠の交差、配線の資源貫通、平行線の重複、幅ラベルと配線の衝突等を検査する。全フォントの文字切れ、矢印先端の全衝突、交差部の視認性、実 RTL との一致は未保証。物理推定は [CLI 0.5 の配置比較](23-performance-physical.md) を参照。100点評価、独立レビューは未実装。CLI は PASS を返さない。
- validation.json の metrics.performance はネット別の十進 GB/s。clock_frequency_mhz、transfers_per_cycle、parallel_channels がそろうとピークを、さらに efficiency があれば実効値を計算する。required_GBps 未達は shortage。根拠は source / assumptions に残す。不明値は null。合流や競合は未評価。
- [作例の生成元](../examples/build.js) は今回独自に作成した部分回路。Cache はタグ更新・置換を含まない。NoC は入力側のみ。MAC は各レーン内の累積を一つの演算器として扱う。実製品の仕様や承認済み Golden ではない。

## ローカル確認記録

2026-12-12、Windows、Node 24.18.0、Arial、乱数なし、依存版は package-lock.json に固定。対象を限定した `npm run check:sample` の4件を確認。T01、T02/T04、T07、T06/T09 の一部を扱う。Cache の Read、MAC の Reduce、NoC の基本図を画像で目視し、太線矢印の先端、縦配線とグループ名の間隔を修正した。Cache の overlay と validate で基本図の再利用を確認。3例とも BLOCKED。独立レビュー、ブラウザ操作、全体テストは実施していない。

## 自動配置と自動配線（T03・T04）

以下は初期実装時の記録。CLI 0.4 以降のコスト式と配置調整は [配置の計測と再調整](22-layout-quality.md) を参照。

入力ディレクトリに placement.json を置かなければ自動モードになる。回路のみの最小入力は circuit.json。動作を指定しても基本配置の選択には影響しない。既存の手動図を試す場合は別ディレクトリに circuit.json と必要な operations.json だけを複製する。

一部だけ固定する場合は次の形式を使う。これは examples/mac で mul0 の中心を固定する例。

```json
{
  "schema_version": "0.1",
  "id": "tile_trial",
  "circuit_revision": "demo1",
  "auto": true,
  "centers": {"mul0": [500, 130]},
  "via": {}
}
```

- auto を省略した配置ファイルは従来通り手動指定。auto が true の場合も centers にある座標は動かさない。via に含めたネットは指定経路を固定する。空の点列は直線を要求する。via に含めないネットは自動配線する。
- 機能グループ単位で接続と幅を参照し、列、折り返し、グリッドなど最大5案を比較する。3〜4方向に枝を持つハブは放射状配置も試す。方角はグループ宣言順に上、下、左、右。物理的な方角が重要なら座標を指定する。
- 固定経路、太いバスの順に配線する。直線、L字、資源周囲のチャネルを通る2曲げ、最大3曲げの経路を探索する。先行経路の引き直しは行わない。候補がない場合は診断を確認し、固定座標や経由点を入力側で見直す。ネットや資源は削除しない。
- manifest.json の attempts は候補別に総配線長 length（px）、交差 crossings、曲がり bends、外接面積 area（px²）、縦横比 aspect（幅/高さ）、座標を記録する。実行不能な候補には error が入る。上記4指標と縦横比の偏差で他案に支配されない候補を pareto、採用案を selected とする。暫定コストは length + 32 × bends + 160 × crossings + √area + 100 × |ln(aspect / 1.45)|。物理配線長や品質の合格点には使わない。
- 探索範囲は限定的。0.2 で同一辺の端子指定と1対多に対応した。動作矢印が置けない場合は図を自動的に動かさずエラーを返す。

### 2026-12-12 の確認結果

Windows / Node 24.18.0 / Arial。座標を省略した4件を出力。NoC の基本図、Vector の並列動作図、Cache・MAC の基本図を目視確認。Vector は合成した独立4レーン、各5資源。Vector の再生成照合と `node --test tests/auto.test.js` の3件を実施し、部分固定、矛盾の拒否、障害物回避、放射状配置を確認した。全件が未承認の候補であり、独立レビューは未実施。

| 作例 | 採用案 | 総配線長 px | 曲がり | 交差 |
|---|---|---:|---:|---:|
| Cache | columns | 1443 | 5 | 0 |
| MAC | fold | 586.5 | 0 | 0 |
| NoC | radial | 579.5 | 0 | 0 |
| Vector | columns | 768 | 0 | 0 |

NoC の fold 案は 1188.5 px、曲がり4、面積141185.25 px²。radial 案は面積299692.5 px²。方向の追いやすさと配線長を優先した結果、面積が増えた。Cache の外接縦横比は約3.59で横長化が残る。

