# 不採用・未承認の作図アプローチ
ユーザーの画像への指摘と提示ログに基づく。画像は未収録、数値は報告値で独立再計測していない。

|事例|問題|次の候補|
|---|---|---|
|L2 外周迂回・太い線|長い560/144bit線が枠を囲み、経路を追いにくい|共有器とBankの相対配置、端子割当、線幅上限|
|横一列・巨大なFill/Response|直線化のため箱を840相当に伸ばす、横長、交差残存|記号寸法独立、2D候補、物理根拠のない拡大を避ける|
|2×2十字配置|共有器を小さくしても交差12→20、中央集中|中央チャネルの容量を先に評価、縦列等も比較|
|全22ネットを個別表示|根元から並行線が多く、色を付けても混雑、数字の帰属不明|意味を保持したIndexed Interface Bundleと個別展開を比較|
|二重線Bundle|矢印や接続が分かりにくい|単線幹線、明確なtap、方向、channel index|
|単色Indexed Bundle|機能経路の識別が弱い、ラベル位置が曖昧|転送種別の色、単色代替、端点との対応|
|DMA Issue/atomic ticket reservation|Feedback・分岐・合流があり、base 80等のラベルが枠に近い、空白と長い経路|Feedback局所化、端子近傍ラベル、実際の更新・予約動作で配置|

L2の比較資料: [floorplanning](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/astra/complex-evaluation/docs/astra-l2-floorplanning.md)、[compact readability](https://github.com/yn217/Semiconductor-Diagram-Harness/blob/astra/complex-evaluation/docs/astra-compact-readability.md)。リンクは報告されたもの。単線Bundleは改善候補でありユーザーによる最終承認ではない。独立ネットを電気的に短絡したように描くこと、制御線省略を理由に資源を削除すること、検査緩和で合格させることは禁止。
