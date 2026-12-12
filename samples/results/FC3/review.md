# FC3　CHANGES_REQUIRED

[入力仕様](spec.md)・[IR](circuit.json)・[参照計算](functional-test.json)・[サイクル表](timing/blocked.csv)・[CLI検査](validation.json)・[再現と比較](../../astra/flow.md)

![目視対象](overlays/op-Resume.png)

- 正例の期待動作は 閾値10で到着済み10語と追加6語が容量16に収まり、停止解除後 c34 に送出を再開する。負例は閾値11。
- 自動基本図の配線は 64 bit、5本、239 px。曲がり0、交差0。単一階層を明記した独立リンクなので内部モジュール展開は N/A。制御レジスタは回路の一部であり非表示資源として削除しない。
- 目視した図は overlays/op-Resume.png。再開の番号1〜4がデータの到達順を示すが、上段 react からの解除が見えない。上段左の r1 (0.5, −100) からの制御接続は標準図では意図的に隠れる。専用ビューは未提供。重大 C01 は比較資料に記録。
- Transfer、Drain、Resume は経路説明でサイクル波形ではない。枯渇・停止の専用図は未生成。その他の動作図の個別目視、独立した機能検証、性能実測は未実施。総合 BLOCKED、必須未解決108件。
