# 動作説明Overlay詳細仕様
OP-001 MUST: 基本図のCircuit revision、Layout hash、Symbol/style versionを固定。Overlayは別データと別SVG layerに保存。
OP-002 MUST: 実Netを参照する半透明矢印を実配線からずらす。初期opacity 0.35〜0.55、offset 6〜12px、幅6〜10px。曲がりや分岐でも追跡可能にする。
OP-003 MUST: 矢印が文字・資源・他経路を隠さない。余地不足ならoffset変更、短い番号、別動作図を選ぶ。基本配置を動かさない。
OP-004 MUST: 注釈は動作図だけに置く。初期padding左右3〜5px、上下2〜3px、原則1〜2行。長い説明は図外の番号対応表へ。
OP-005 MUST: 並列stepは同一段番号や枝番号、反復は回数/条件、共有資源は同一IDで示す。存在しないNetを矢印で接続しない。
OP-006 MUST: 基本図とOverlay図の資源座標、Port座標、基本経路、基本ラベル位置を比較し差分ゼロ。表示の強調/減光は許容。
受入: Read/Write/Retryの3図で基本hash一致、注釈衝突ゼロ。