# 既存ルーターの調査: libavoid と ELK で Rip-up / 交渉型配線を賄えるか（2026-12-13）

docs/35 §4.5 の要請に対する調査メモ。**この調査は、実行環境にネットワークがなく、文献と各プロジェクトの公開仕様に関する記憶に基づく。** パッケージ名・バージョン・API は採用前に一次情報で確認すること（下の「要確認」）。実装はしていない。

## 結論
- libavoid も ELK も、**Rip-up and Reroute や混雑の交渉（negotiated congestion）を提供する配線器ではない**。どちらも「障害物を避ける直交配線」と、その後の微調整（nudging、層ごとのエッジ配線）を提供する。
- したがって、これらを入れても「塞いでいる既存配線を外して再配線する」ループは自前で書く必要がある。入れる利点は、独立した配線器で結果を比較できること（診断の第二意見）と、端子制約付き配線の既存実装を借りられることに限られる。
- 推奨: (1) まず docs/35 §4.5 の `routing_failure` を使い、配置へ戻る規則（L3 以上）を運用する。(2) Rip-up が必要と実測で示されたら、現行ルーターの外側に PathFinder 型の小さなループ（失敗 Net の `blocking_nets` を外して、失敗 Net を先に、外した Net を後に再配線し、競合した領域のコストを上げて反復）を置く。(3) libavoid は、(2) と並べて比較する参照実装としてのみ検討する。

## libavoid（Adaptagrams）
- 何か: Monash 大学の Wybrow、Marriott、Stuckey らによる、障害物を避ける直交（および折れ線）コネクタ配線ライブラリ。C++ 実装で、Inkscape と Dunnart が使う。
- できること: 障害物の可視グラフ上の最短経路探索。曲がり・交差・セグメント・共有経路にペナルティを設定できる。障害物が動いたときの増分再配線。並行する配線を離す nudging（後処理）。端子の位置とピンの方向指定。
- できないこと: 配線資源の容量の概念がない（チャネルが何本通せるかを知らない）。失敗した配線のために他の配線を外す機構、交渉による混雑の解消はない。ペナルティは経路選択のコストであり、容量の上限ではない。
- JS から使う道: C++ を WASM にした非公式の npm 配布があるはずだが、保守状況・ライセンス（LGPL 2.1）・バンドルサイズは **要確認**。LGPL はこのリポジトリの配布形態との適合確認が要る。
- 参考: Wybrow, Marriott, Stuckey, "Orthogonal Connector Routing", Graph Drawing 2009（LNCS 5849）。Wybrow, Marriott, Stuckey, "Incremental Connector Routing", Graph Drawing 2005。プロジェクト: Adaptagrams (https://www.adaptagrams.org/)。

## ELK（Eclipse Layout Kernel）
- 何か: Java の階層グラフ描画基盤。`elkjs` は GWT で JS にしたもの。layered アルゴリズムは配置と直交エッジ配線を一体で行う。
- できること: 端子（port）の側・順序の制約、階層の入れ子、エッジの直交配線（層間のトラック割当）、エッジ間隔の設定。
- できないこと: 配線だけを、既存の固定配置に対して行う使い方は主用途でなく、Layout Plan の座標を厳守させるのは難しい（配置も ELK が決める。`fixed` 系の制約には限りがある）。Rip-up、交渉型配線はない。層に割り当てるエッジ配線は、この回路図のように接続が密で層構造を持たないものには向かない。
- 参考: Schulze, Spönemann, von Hanxleden, "Drawing layered graphs with port constraints", J. Visual Languages & Computing 25(2), 2014。ELK (https://eclipse.dev/elk/)、elkjs (https://github.com/kieler/elkjs)。

## 交渉型配線の原典（自前実装する場合）
- McMurchie, Ebeling, "PathFinder: A Negotiation-Based Performance-Driven Router for FPGAs", FPGA 1995。各資源の混雑コストを反復ごとに上げ、全 Net が自分の経路を再選択する方式。
- Rip-up and Reroute は VLSI の迷路配線の古典的手法（Lee、Hightower の流れ。商用ルーターの標準的な後段）。

## 要確認（採用前）
1. libavoid の WASM / JS バインディングの実在、保守、ライセンス。
2. libavoid に、障害物リストの追加（`channels` 相当）と固定端子位置を与えたとき、現行ルーターの出力と同品質の直交配線が出るか。
3. 現行ルーターの失敗の何割が、Rip-up で解消し、何割が配置（L3 以上）を直さないと解消しないか。axi-xbar と l2c-v2 の designer-log の失敗を `routing_failure` の `cause` で集計して判断する。
