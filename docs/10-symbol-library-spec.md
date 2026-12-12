# 回路記号ライブラリ仕様
SYM-001 MUST: 実在資源を形状で区別し、フローチャートの開始終了・条件菱形を使用しない。全資源を同一矩形にしない。
初期記号案（標準図承認前の候補）:
| 種別 | 形状・属性 |
|---|---|
| MUX/DEMUX | 台形、入力数/出力数、向き可変 |
| ADD/SUB/MUL/DIV/MAC | 小型演算記号、演算名、幅 |
| Comparator/Min/Max | 比較演算記号、比較種別 |
| Shifter/Width Converter/Quantizer | 変換記号、入出力幅 |
| FF/Register | 小型矩形、幅、Pipeline識別 |
| Register File/SRAM/ROM | 記憶資源枠、容量、Bank、Port |
| FIFO/Queue/Skid | バッファ記号、幅×深さ |
| Crossbar/Arbiter/Scheduler/FSM | 機能固有記号または短い名称の箱 |
| Junction/Splitter/Merger | 接続点、分配/複製/合流を区別 |
| Array/Lane/Tile | 反復記号と個数、展開参照 |
| Synchronizer/Async FIFO | CDC専用記号、段数/Domain |
SYM-002 MUST: Symbol定義はID、viewBox、最小寸法、Port anchor、回転可否、ラベル領域、機能色、凡例を持つ。回転しても文字は正立。
SYM-003 MUST: 記号とPortは論理モデルの型に一致。制御Port非表示でもデータPortを失わない。
SYM-004 SHOULD: 12px基準、最小余白、装飾なし。白黒でも判別できる。内部Clock配線は標準図に描かない。
SYM-005 MUST: D型FFの標準記号は長方形とし、幅:高さ=1:1.15（許容1:1.10〜1:1.20）とする。D端子は左辺中央、Q端子は右辺中央で同じ高さ、クロックの三角記号は左辺下部、FF名は上部中央に置く。クロック配線は標準表示で省略する。同一図内の同種FFは同寸法とし、バス幅で外形を変えない。文字縮小で寸法を合わせない。この比率は IEEE Std 91・IEC 60617 の要求値ではなく、本プロジェクト独自の視認性規則である（IEC 60617 の一般規則では記号の意味は形状と内容で決まり、寸法は意味を持たない）。寸法は Symbol Library（harness/gates.js の DFF）で一元管理する。
受入: 各記号の最小/最大ラベル、四方向、複数Port、白黒、縮小表示をfixtureで確認。実SVGライブラリは未実装。
ゲート・FF・SELの詳細は docs/19-gate-level-pipeline-spec.md を優先する。古典規格記号を忠実に再現し、矩形代用を禁止する。
