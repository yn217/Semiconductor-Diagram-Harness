# 回路の意味検査（CSC）と IR revision の運用（2026-12-13）

独立回路レビュー（docs/circuit-review-axi-noc5.md、docs/circuit-review-dma2-l2c.md）で、4 回路すべてが「全端子接続・幅一致」を満たしながら、動作シナリオを実行できないことが分かった。接続検査だけでは回路の正しさを保証しない。本書は IR に対する意味検査と、IR 修正の運用を定める。作図規則ではなく、回路仕様の検査である。

## 1. 検査（CSC、Circuit Semantic Check）
すべて MUST。未実装の間は NOT_CHECKED として報告し、PASS 扱いにしない。

| ID | 内容 | 出典となった指摘 |
|---|---|---|
| CSC-001 | FIFO/Queue は push と pop の両方を持ち、生産側に full、消費側に empty/valid を返す。深さが有限なら full の消費者が存在する。 | AX-3/4, D-3, D-4, NOC-1, L-7, L-9 |
| CSC-002 | Arbiter は要求ごとに grant を返し、敗者側に保持（stall）経路がある。 | D-5, L-4 |
| CSC-003 | 2 つ以上の書き込み元を持つ記憶要素は、選択信号を持つ。例外: 増加・減少のストローブを持つ up/down カウンタは、同時更新時の規則（例: 相殺）を IR の detail に明記すれば選択信号を不要とする。 | D-5 (ctx)、r2 review (cred, idw/idr) |
| CSC-004 | エントリごとの状態ビット（valid/complete/dirty 等）は set と clear の両方の経路を持つ。 | D-1, L-2 |
| CSC-005 | Stall/backpressure は、資源を確保する前の全段に届く（確保後に満杯を知る構造を禁止）。 | L-1, D-4 |
| CSC-006 | 選択信号と、それが選ぶデータは同じパイプライン段にある（レジスタスライスの前後で食い違わない）。 | AX-1 |
| CSC-007 | ready/full/busy の極性を IR に明記し、接続先と一致させる。 | L-11, L-14 |
| CSC-009 | 状態ポインタ（ラウンドロビン等）の更新は、ハンドシェイク成立（fire/valid）を enable とする。毎サイクル無条件に読み込まない。 | AXN-3, NOC5N-3 |
| CSC-008 | 文書（understanding.md、spec）の主張に、対応する Net または状態がある（例: 「優先」には優先を実装する信号）。 | D-10, AX-2 |

## 2. シナリオ追跡（MUST）
各回路の understanding.md に、主要シナリオ（通常動作、競合、満杯、順序保証）を Net ID の列として書く。独立レビューはその列を IR 上でたどり、pass/fail を記録する。追跡できないシナリオがある回路を、複雑回路ベンチマークとして使わない。

## 3. IR revision の運用
- 回路の修正は新しい revision として別フォルダ（例: `examples/axi-xbar-r2`）に置く。元の revision は削除しない。
- 配置比較の途中で、比較対象の IR を変更しない。Layout Plan は `circuit_revision` で対象を固定する。
- r2 では、レビューの CIRCUIT 指摘への対応を表にまとめる（指摘 ID、対応、未対応の理由）。
- 出典は 3 区分で記録する: (a) 実際に読んで確認した資料（URL と短い引用）、(b) 引用したが読んでいない資料、(c) 独自の設計判断。検索結果の抜粋は (a) に数えない。
- revision を作るときは understanding.md 全体を更新する。前の revision の記述を残したまま追記しない（記述と IR の食い違いを防ぐ）。
- r2 も独立レビューを受ける。作成者の自己確認だけで「修正済み」としない。

## 4. 作図との関係
- DRAWING 指摘（制御線が非表示のため役割が見えない等）は作図側で扱う。標準データパス図で制御線を非表示にする方針は維持し、Flow Control View（docs/36 の範囲外、別途）で表示する。
- Executor の操作不足（サブモジュールの Layout Plan、view、channels）は、IR の問題と混同せず別に記録する。
