# FC2-16　CHANGES_REQUIRED

[入力仕様](spec.md)・[IR](circuit.json)・[参照計算](functional-test.json)・[サイクル表](timing/blocked.csv)・[CLI検査](validation.json)・[再現と比較](../../astra/flow.md)

![目視対象](overlays/op-Drain.png)

- 正例の期待動作は 片道4段と受信2サイクル、返却4段で最短往復10サイクル。[連続時の表](timing/stream.csv) と対照する。二重返却と片側リセットは禁止。
- 自動基本図の配線は 256 bit、6本、320 px。曲がり0、交差0。単一階層を明記した独立リンクなので内部モジュール展開は N/A。制御レジスタは回路の一部であり非表示資源として削除しない。
- 目視した図は overlays/op-Drain.png。Drain の最初の番号は F1→F2。送出済み語を消費するまでの経路を示す。返却開始サイクルは読み取れない。上段左の r1 (0.5, −100) からの制御接続は標準図では意図的に隠れる。専用ビューは未提供。重大 C01 は比較資料に記録。
- Transfer、Drain、Resume は経路説明でサイクル波形ではない。枯渇・停止の専用図は未生成。その他の動作図の個別目視、独立した機能検証、性能実測は未実施。総合 BLOCKED、必須未解決108件。
