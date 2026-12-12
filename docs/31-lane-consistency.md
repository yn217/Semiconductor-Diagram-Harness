# 31. 同一構造の一致度（v0.11 画像レビュー §5 対応）

画像レビュー §5 では、Lane 一致度 1.0 が実際の視覚的な一致を保証しているかの確認を求められた。
旧定義では保証されていなかった。
本書は一致度を再定義し、旧定義との差を記録する。

## 旧定義の欠落

旧定義（`harness/metrics.js` の `laneShape`、v0.10）は次の 2 つだけを比較していた。
- 記号の相対座標。原点は Lane 内記号の外接矩形
- 両端が Lane 内にある配線の座標列。対応は `l.routes` の配列順

次の項目は比較していなかった。
- 記号の寸法
- Port の位置、側面、順序
- バスラベルの位置
- 機能グループ枠の寸法
- Lane の外へ出入りする配線（Broadcast の分岐、Reduction への出力）
- 枠と記号群の相対位置。原点が記号の外接矩形のため

Lane 0 を正解としていたので、Lane 0 だけが異なる場合は、残り 3 本が揃っていても 0 になった。

## 規則

LC-001 SHOULD: 構造認識で同型と判定した Lane は、記号の相対座標、記号の寸法、Port の相対座標・側面・順序、配線経路、曲がり位置、Feedback 形状、Lane 境界をまたぐ配線の Lane 内部分、バスラベル位置、機能グループ枠の寸法と見出し位置がすべて一致すること。ブロックの並びが同じだけで一致とはしない。

## 判定方法

検査器は `harness/lanes.js` の `laneConsistency(top, layout, structure)` である。
計測専用で、自動配置の候補選択には使っていない。

### 対象と対応付け

- **対象:** `structure.parallel` の全組である。
  - `group`: 型の並びが同じ機能グループ
  - `chain`: 型の並びが同じ直列 Pipeline（`structure.serial_pipelines`）
  - どちらも除外しない
- **記号の対応:** Lane 内での並び順（型の並びが一致することは構造認識で確認済み）で対応付ける。
- **Port の対応:** IR の宣言順で対応付ける。Port 名は `qa0`、`qa1` のように Lane 番号を含むことがあるので、名前では対応付けない。
- **構造の照合:** 先に、Lane 内の全 Net（送信元の記号番号・Port → 受信先の記号番号・Port）がすべての Lane に存在するかを確かめる。欠けていれば構造不一致（`structural`）として、視覚上の不一致とは別に報告する。

### 原点

- `group` は機能グループ枠の左上を原点にする。
- `chain` は記号の外接矩形を 16 px 広げた矩形を枠とみなす。

座標はすべて原点からの相対値を 0.5 px 格子に丸めて完全一致で比べる。
許容幅は設けない。

### 比較項目

| 項目 | 内容 |
|---|---|
| `node_offset` | 記号の左上の相対座標 |
| `node_size` | 記号の幅と高さ |
| `port_offset` | Port の相対座標 |
| `port_side` | Port が記号のどの辺にあるか（座標から判定） |
| `port_order` | 辺ごとの Port の並び |
| `route_path` | 両端が Lane 内にある配線の全座標 |
| `route_bends` | 同じ配線の曲がり点（端点を除く） |
| `feedback_shape` | 上記のうち Feedback Net（`structure.feedback.nets`）の座標 |
| `boundary_route` | 片端だけが Lane 内にある配線の、Lane 側端点から枠を出る点までの部分 |
| `label_position` | Lane 内配線のラベル矩形。境界配線は、ラベルの中心が枠内にあるときだけ比較する |
| `frame_size` | 枠の幅と高さ、見出しの相対位置 |

配線は、送信元と受信先の役割（記号番号.Port、または Lane 外を表す `ext`）で対応付ける。
配列順には依存しない。

境界配線について:
- 比較するのは、その Lane 自身の受信先または送信元を持つ配線だけである。
- 他の Lane へ向かう幹線が枠内を通過していても、比較対象に含めない。
- 枠の外側の経路も比較しない。

### 基準と得点

- **基準:** 要素ごとの多数決で決める。Lane 0 を正解にはしない。
- **項目別の得点（`aspects`）:** その項目で基準と一致した Lane の割合
- **組の一致度（`consistency`）:** 全項目と構造が一致した Lane の割合
- **`lane_consistency`:** 全組の最小値
- **出力:** 不一致は `mismatches[{lane, element, attribute, ref, actual}]` に一覧する。

### 唯一の除外: Broadcast 幹線の終端

共有資源から各 Lane へ分岐する幹線では、最後の Lane だけ分岐点（ドット付きの T 字）がない。
その Lane の配線は、角を曲がって幹線そのものとして続く。
この差は Lane ではなく共有 Net の形に属するので、次の条件をすべて満たすときだけ得点から外す。
外した差は `allowed`（`reason: trunk_end`）に一覧する。
- 基準値を持つ Lane が 2 本以上あり、そのすべてで配線が枠内の同じ Net の分岐点から始まる。
- 対象 Lane の部分配線の先頭が基準と完全に一致し、その後に続きがある。

ラベル位置など他の項目は、この Lane でも通常どおり比較する。

### 旧値

`lane_offset_consistency` として旧定義の値も出力し、過去の報告と比べられるようにする。
本書以前の報告（samples/placement、samples/poc、docs/28、docs/29 の旧版）の `lane_consistency` は旧定義の値である。

## 計測結果（2026-12-13、Vector MAC）

| Layout | 新定義 | 旧定義 | 不一致 |
|---|---|---|---|
| `samples/placement/detail-auto` | 0.75 | 1.0 | Lane 3 の係数入力（Coeff FF → MUL 3）のバスラベル「16」が、Lane 3 の枠外（Lane 0 と Lane 1 の間の幹線上）に置かれている。他の Lane では枠内の分岐線上にある。Lane 3 の幹線終端は `trunk_end` として除外 |
| `samples/placement/detail-hand` | 0.5 | 0.5 | Lane 1・3 の Feedback（Acc → ADD.prev）の形状が Lane 0・2 と異なる（曲がり 1 か所 対 2 か所）。Lane 3 の係数入力の経路とラベル、MUL→P 間ラベルの位置 |

自動配置の 0.75 は画像でも確認した。
Lane 3 の MUL 3 の上には「16」がなく、Lane 0 と Lane 1 の間の幹線に「16」がある。
旧定義はラベルを比べないので 1.0 になっていた。

原因は記号の配置ではなく、ラベルの割り当てである。
- Lane 3 の係数入力の配線は、Broadcast の根元の配線（Coeff FF から幹線を下って MUL 3 に入る 1 本）である。
- 配線 1 本にはラベルが 1 つしかなく、幹線ごとに 1 回だけ表示する規則（RT-006）により、このラベルは幹線上に置かれた。
- そのため、Lane 3 の枝にはラベルが残らない。

記号の位置を動かしても直らない。
直すべきは Broadcast の根元配線のラベル配置で、汎用の処理として扱う（方法は未定）。
個別座標の指定や、検査項目の除外では直さない。
`tests/placer.test.js` の「visually identical lanes」は、それまで todo として残す。
旧定義での 1.0 は `lane_offset_consistency` で引き続き検査する。

他の作例の自動配置で見つかった不一致は次のとおりである（`node scripts/lane-check.js EXAMPLE samples/placement/EXAMPLE-auto.layout.json`）。

| 作例 | 新定義（旧定義） | 不一致の内容 |
|---|---|---|
| mac | 0.5（1） | Lane 1 の MAC 出力 Port が上辺、Lane 0 では下辺。Sum グループを挟んだ上下の鏡像配置（画像で確認） |
| broadcast | 0.5（0.5） | Lane 2・3 の第 3 記号が 1 px 左にずれ、配線長とラベル位置も 1 px 異なる |
| reduction | 0.5（0.5） | 2 組目の Port 側面（左/下、右/下）が 1 組目と異なる |
| gates | 0.75（対象外） | 4 本目の FF 列だけ、バスラベルが配線の下側にある。旧定義は chain 型を計測していなかった |
| noc | 0（0.25） | 東西南北の 4 グループは中央の switch を囲む回転・鏡像配置で（画像で確認）、相対座標がすべて異なる。回転対称を意図した配置を一致とみなす規則はない（未対応を参照） |
| tile | 1（1） | なし |

全作例の値は [samples/placement/README.md](../samples/placement/README.md)、PoC は [samples/poc/table.md](../samples/poc/table.md) にある。
単体の確認: `node scripts/lane-check.js EXAMPLE LAYOUT_JSON [N]`。

## 未対応

- **鏡像配置・回転配置:** 上下反転・回転した Lane は一致とみなさない。NoC の東西南北のように回転対称を意図した配置も 0 になる。対称性を宣言して比較する方式は未実装。
- **枠を通過する他 Net の配線:** Broadcast 幹線などは比較しない。
- **Lane 間の間隔:** `lane_gap_mean` で別に計測する。
- **chain 型の枠:** 外接矩形を 16 px 広げた仮の枠を使う。描画上の枠はない。
- **1 つの Port から Lane 外の複数の宛先へ出る配線:** 役割キーが同じ（例 `m6.p1>ext`）になる。区別のための `#n` は `l.routes` の順序に従うので、この場合だけ配列順への依存が残る。
- **候補選択:** 自動配置の評価関数にはまだ組み込んでいない。候補ごとの評価（`placementCost`）では計算を省くので、配置探索の時間は増えない。計算時間は 1 図あたり Vector MAC で 1.2 ms、gates で 0.5 ms（同じ環境で 200 回の平均）。組み込むと候補選択が変わるため、Hard Gate と全成果物の再確認が必要になる。
